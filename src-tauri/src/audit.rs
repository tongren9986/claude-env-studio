use crate::models::{AdapterStatus, AuditReport, FirewallProfileSummary, ProcessCount};
use chrono::Utc;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn run_ps(script: &str) -> Result<String, String> {
    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
    ]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().map_err(|e| format!("PowerShell 无法启动: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("只读审计命令失败: {stderr}"));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Phase 1 Read-Only Windows Pre-Flight Audit (A-Tier: zero system writes, zero Anthropic contact).
pub fn run_preflight_audit() -> Result<AuditReport, String> {
    let ps_script = r#"
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$machine = [Environment]::MachineName
$osVer = [System.Environment]::OSVersion.VersionString
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

$cs = Get-CimInstance Win32_ComputerSystem
$partOfDomain = [bool]$cs.PartOfDomain

$tz = Get-TimeZone
$tzAutoReg = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\tzautoupdate' -Name Start
$autoTzDisabled = if ($null -ne $tzAutoReg.Start) { $tzAutoReg.Start -eq 4 } else { $null }

$routes = @(Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric, InterfaceMetric)
$topRoute = if ($routes.Count -gt 0) { $routes[0].InterfaceAlias } else { '' }

$adaptersRaw = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -or $_.InterfaceDescription -match 'TUN|Wintun|Meta Tunnel|Mihomo|FlClash|VPN' })
$v6Bindings = @{}
foreach ($b in @(Get-NetAdapterBinding -ComponentID ms_tcpip6)) {
    $v6Bindings[$b.Name] = [bool]$b.Enabled
}
$adapters = @()
$routeViaTun = $false
foreach ($a in $adaptersRaw) {
    $isTun = ($a.Name -match 'Mihomo|Meta|FlClash|Wintun|tun') -or ($a.InterfaceDescription -match 'Meta Tunnel|Wintun|TUN')
    if ($isTun -and $a.Name -eq $topRoute) { $routeViaTun = $true }
    $adapters += [ordered]@{
        name = [string]$a.Name
        description = [string]$a.InterfaceDescription
        status = [string]$a.Status
        ipv6Enabled = if ($v6Bindings.ContainsKey($a.Name)) { $v6Bindings[$a.Name] } else { $null }
        isTun = $isTun
    }
}

$activeProfiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore)
$persistProfiles = @{}
foreach ($pp in @(Get-NetFirewallProfile -PolicyStore PersistentStore)) {
    $persistProfiles[$pp.Name] = @($pp.DisabledInterfaceAliases | Where-Object { $_ -and $_.ToString().Trim() -ne '' }).Count
}
$fwProfiles = @()
foreach ($fp in $activeProfiles) {
    $fwProfiles += [ordered]@{
        name = [string]$fp.Name
        enabled = [bool]$fp.Enabled
        defaultOutbound = [string]$fp.DefaultOutboundAction
        staleDisabledInterfaces = if ($persistProfiles.ContainsKey($fp.Name)) { [int]$persistProfiles[$fp.Name] } else { 0 }
    }
}

$allowRules = @(Get-NetFirewallRule -PolicyStore ActiveStore -Direction Outbound -Enabled True -Action Allow)
$guardianRules = @(Get-NetFirewallRule -PolicyStore PersistentStore -Name 'guardian-*')

$procTargets = @(
    @{ Pattern = '^(claude|Claude)$'; Category = 'claude' },
    @{ Pattern = '^msedge$'; Category = 'browser' },
    @{ Pattern = '^chrome$'; Category = 'browser' },
    @{ Pattern = '^(clash-verge|verge-mihomo|mihomo|flclash|cage)$'; Category = 'proxy' }
)
$allProcs = @(Get-Process)
$procSummary = @()
foreach ($g in ($allProcs | Group-Object ProcessName)) {
    foreach ($t in $procTargets) {
        if ($g.Name -match $t.Pattern) {
            $procSummary += [ordered]@{
                name = [string]$g.Name
                count = [int]$g.Count
                category = $t.Category
            }
            break
        }
    }
}

$result = [ordered]@{
    machineName = $machine
    osVersion = $osVer
    isAdmin = $isAdmin
    isOrgManaged = $partOfDomain
    timezoneId = [string]$tz.Id
    timezoneDisplay = [string]$tz.DisplayName
    autoTimezoneDisabled = $autoTzDisabled
    defaultRouteViaTun = $routeViaTun
    defaultRouteInterface = [string]$topRoute
    adapters = $adapters
    firewallProfiles = $fwProfiles
    enabledOutboundAllowCount = $allowRules.Count
    guardianRulesPresent = $guardianRules.Count
    runningProcesses = $procSummary
}
$result | ConvertTo-Json -Depth 6 -Compress
"#;

    let raw_json = run_ps(ps_script)?;
    let v: serde_json::Value =
        serde_json::from_str(&raw_json).map_err(|e| format!("解析审计输出失败: {e}"))?;

    let adapters: Vec<AdapterStatus> = serde_json::from_value(
        v.get("adapters").cloned().unwrap_or(serde_json::json!([])),
    )
    .unwrap_or_default();

    let firewall_profiles: Vec<FirewallProfileSummary> = serde_json::from_value(
        v.get("firewallProfiles")
            .cloned()
            .unwrap_or(serde_json::json!([])),
    )
    .unwrap_or_default();

    let running_processes: Vec<ProcessCount> = serde_json::from_value(
        v.get("runningProcesses")
            .cloned()
            .unwrap_or(serde_json::json!([])),
    )
    .unwrap_or_default();

    let is_org_managed = v["isOrgManaged"].as_bool().unwrap_or(false);
    let default_route_via_tun = v["defaultRouteViaTun"].as_bool().unwrap_or(false);
    let auto_timezone_disabled = v["autoTimezoneDisabled"].as_bool();
    let timezone_id = v["timezoneId"].as_str().unwrap_or("Unknown").to_string();

    let mut blockers = Vec::new();
    let mut warnings = Vec::new();

    if is_org_managed {
        blockers.push("检测到域控/组织托管设备，防火墙策略可能受组策略控制，禁止擅自改写。".to_string());
    }
    if !default_route_via_tun {
        warnings.push("当前默认 IPv4 路由未经过 TUN 虚拟网卡，CLI/子进程可能绕过系统代理直连。".to_string());
    }
    if auto_timezone_disabled == Some(false) {
        warnings.push("Windows“自动设置时区”处于开启状态，系统可能自动改回本地时区。".to_string());
    }
    if timezone_id.contains("China") {
        warnings.push("当前系统时区为中国标准时间，正式连接海外出口前请先对齐出口所在时区。".to_string());
    }
    for a in &adapters {
        let lower_name = a.name.to_lowercase();
        let lower_desc = a.description.to_lowercase();
        let is_virtual = a.is_tun
            || lower_name.contains("vethernet")
            || lower_name.contains("wsl")
            || lower_name.contains("radmin")
            || lower_name.contains("vpn")
            || lower_desc.contains("virtual")
            || lower_desc.contains("hyper-v")
            || lower_desc.contains("radmin")
            || lower_desc.contains("oray")
            || lower_desc.contains("vmware")
            || lower_desc.contains("vbox")
            || lower_desc.contains("tailscale")
            || lower_desc.contains("zerotier");
        if !is_virtual && a.status == "Up" && a.ipv6_enabled == Some(true) {
            warnings.push(format!("上网网卡「{}」仍开着 IPv6，建议关闭以防泄露。", a.name));
        }
    }
    let stale_profiles: usize = firewall_profiles
        .iter()
        .filter(|fp| fp.stale_disabled_interfaces > 0)
        .count();
    if stale_profiles > 0 {
        warnings.push("系统防火墙里有旧网卡残留记录（不用手动管，第 5 步开启保护时会自动帮你清掉）。".to_string());
    }
    if running_processes.iter().any(|p| p.category == "claude") {
        warnings.push("检测到正在运行的 Claude 进程，调整网络或清理残留前请先彻底退出。".to_string());
    }
    let proxy_core_count: usize = running_processes
        .iter()
        .filter(|p| p.name == "verge-mihomo" || p.name == "mihomo")
        .map(|p| p.count)
        .sum();
    if proxy_core_count > 1 {
        warnings.push(format!(
            "后台同时开着 {proxy_core_count} 个代理核心，建议去第 2 步点一下「启动代理」自动清理旧残留进程。"
        ));
    }

    Ok(AuditReport {
        checked_at: Utc::now().to_rfc3339(),
        machine_name: v["machineName"].as_str().unwrap_or("Unknown").to_string(),
        os_version: v["osVersion"].as_str().unwrap_or("Windows").to_string(),
        is_admin: v["isAdmin"].as_bool().unwrap_or(false),
        is_org_managed,
        timezone_id,
        timezone_display: v["timezoneDisplay"].as_str().unwrap_or("").to_string(),
        auto_timezone_disabled,
        default_route_via_tun,
        default_route_interface: v["defaultRouteInterface"].as_str().unwrap_or("").to_string(),
        adapters,
        firewall_profiles,
        enabled_outbound_allow_count: v["enabledOutboundAllowCount"].as_u64().unwrap_or(0) as usize,
        guardian_rules_present: v["guardianRulesPresent"].as_u64().unwrap_or(0) as usize,
        running_processes,
        blockers,
        warnings,
    })
}

pub fn iana_to_windows_tz(iana: &str) -> Option<&'static str> {
    match iana.trim() {
        "America/New_York" | "America/Detroit" | "America/Toronto" | "America/Indiana/Indianapolis" => {
            Some("Eastern Standard Time")
        }
        "America/Chicago" | "America/Winnipeg" => Some("Central Standard Time"),
        "America/Denver" | "America/Edmonton" => Some("Mountain Standard Time"),
        "America/Phoenix" => Some("US Mountain Standard Time"),
        "America/Los_Angeles" | "America/Vancouver" => Some("Pacific Standard Time"),
        "America/Anchorage" => Some("Alaskan Standard Time"),
        "Pacific/Honolulu" => Some("Hawaiian Standard Time"),
        "Australia/Sydney" | "Australia/Melbourne" | "Australia/Canberra" => {
            Some("AUS Eastern Standard Time")
        }
        "Australia/Brisbane" => Some("E. Australia Standard Time"),
        "Australia/Adelaide" => Some("Cen. Australia Standard Time"),
        "Australia/Perth" => Some("W. Australia Standard Time"),
        "Pacific/Auckland" => Some("New Zealand Standard Time"),
        "Asia/Tokyo" => Some("Tokyo Standard Time"),
        "Asia/Seoul" => Some("Korea Standard Time"),
        "Asia/Singapore" | "Asia/Kuala_Lumpur" => Some("Singapore Standard Time"),
        "Asia/Taipei" => Some("Taipei Standard Time"),
        "Asia/Hong_Kong" | "Asia/Shanghai" => Some("China Standard Time"),
        "Asia/Kolkata" => Some("India Standard Time"),
        "Europe/London" | "Europe/Dublin" | "Europe/Lisbon" => Some("GMT Standard Time"),
        "Europe/Paris" | "Europe/Brussels" | "Europe/Madrid" => Some("Romance Standard Time"),
        "Europe/Berlin" | "Europe/Amsterdam" | "Europe/Zurich" | "Europe/Vienna" | "Europe/Stockholm" | "Europe/Rome" => {
            Some("W. Europe Standard Time")
        }
        "Europe/Warsaw" | "Europe/Prague" => Some("Central European Standard Time"),
        "Europe/Helsinki" | "Europe/Bucharest" | "Europe/Athens" => Some("FLE Standard Time"),
        _ => None,
    }
}

/// Set Windows system timezone to match the exit IANA timezone and disable Windows auto-timezone.
pub fn align_system_timezone(iana_tz: &str) -> Result<AuditReport, String> {
    let win_tz = iana_to_windows_tz(iana_tz).ok_or_else(|| {
        format!("暂未内置「{iana_tz}」的自动映射，请打开 Windows「设置 → 时间和语言 → 日期和时间」手动选择对应城市时区。")
    })?;

    let script = format!(
        r#"
$ErrorActionPreference = 'Stop'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {{
    throw '修改系统时区需要管理员权限：请关闭软件后右键选择「以管理员身份运行」。'
}}
Set-TimeZone -Id '{win_tz}'
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\tzautoupdate' -Name 'Start' -Value 4 -ErrorAction SilentlyContinue
"#
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("无法执行系统时区设置命令: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "设置系统时区失败，请确认已以管理员身份运行。".to_string()
        } else {
            stderr
        });
    }

    run_preflight_audit()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_common_iana_timezones_to_windows_ids() {
        assert_eq!(iana_to_windows_tz("Australia/Sydney"), Some("AUS Eastern Standard Time"));
        assert_eq!(iana_to_windows_tz("America/New_York"), Some("Eastern Standard Time"));
        assert_eq!(iana_to_windows_tz("America/Los_Angeles"), Some("Pacific Standard Time"));
        assert_eq!(iana_to_windows_tz("Asia/Tokyo"), Some("Tokyo Standard Time"));
        assert_eq!(iana_to_windows_tz("Europe/London"), Some("GMT Standard Time"));
    }
}
