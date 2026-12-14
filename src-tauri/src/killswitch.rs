use crate::models::{FirewallProfileSummary, KillswitchStatus};
use chrono::{Duration as ChronoDuration, Utc};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const FUSE_TASK_NAME: &str = "ClaudeEnvStudio_KillswitchFuse";
const FW_GROUP: &str = "ClaudeEnvStudio";

fn app_data_dir() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir().ok_or_else(|| "无法定位 LocalAppData 目录".to_string())?;
    let dir = base.join("ClaudeEnvStudio");
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    Ok(dir)
}

fn fuse_marker_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("killswitch-fuse.txt"))
}

fn rollback_script_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("rollback-killswitch.ps1"))
}

fn run_ps(script: &str) -> Result<String, String> {
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("无法执行系统 PowerShell: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let msg = if !stderr.is_empty() { stderr } else { stdout };
        return Err(if msg.is_empty() {
            "系统防火墙命令执行失败".to_string()
        } else {
            msg
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn write_rollback_script() -> Result<PathBuf, String> {
    let path = rollback_script_path()?;
    let marker = fuse_marker_path()?;
    let marker_str = marker.to_string_lossy().replace('\'', "''");
    let content = format!(
        r#"$ErrorActionPreference = 'SilentlyContinue'
$validAliases = @(Get-NetAdapter | ForEach-Object {{ $_.Name }})
foreach ($p in @('Domain','Private','Public')) {{
    $prof = Get-NetFirewallProfile -Name $p
    if ($prof.DisabledInterfaceAliases) {{
        $keep = @($prof.DisabledInterfaceAliases | Where-Object {{ $validAliases -contains $_ }})
        if ($keep.Count -ne $prof.DisabledInterfaceAliases.Count) {{
            if ($keep.Count -eq 0) {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $null
            }} else {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $keep
            }}
        }}
    }}
}}
Get-NetFirewallRule -Group '{FW_GROUP}' | Remove-NetFirewallRule
Set-NetFirewallProfile -Profile Domain,Private,Public -DefaultOutboundAction Allow
Unregister-ScheduledTask -TaskName '{FUSE_TASK_NAME}' -Confirm:$false
Remove-Item -LiteralPath '{marker_str}' -Force
"#
    );
    fs::write(&path, content.as_bytes()).map_err(|e| format!("写入自动回滚脚本失败: {e}"))?;
    Ok(path)
}

pub fn get_killswitch_status() -> Result<KillswitchStatus, String> {
    let script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$validAliases = @(Get-NetAdapter | ForEach-Object {{ $_.Name }})
$profiles = @(Get-NetFirewallProfile | ForEach-Object {{
    $stale = 0
    if ($_.DisabledInterfaceAliases) {{
        foreach ($alias in $_.DisabledInterfaceAliases) {{
            if ($validAliases -notcontains $alias) {{ $stale++ }}
        }}
    }}
    [PSCustomObject]@{{
        name = $_.Name
        enabled = [bool]$_.Enabled
        defaultOutbound = $_.DefaultOutboundAction.ToString()
        staleDisabledInterfaces = $stale
    }}
}})
$ruleCount = @(Get-NetFirewallRule -Group '{FW_GROUP}').Count
$fuseTask = Get-ScheduledTask -TaskName '{FUSE_TASK_NAME}'
$claudeProcs = @(Get-Process | Where-Object {{
    $n = $_.ProcessName.ToLower()
    ($n -eq 'claude' -or $n -like 'claude-code*' -or $n -eq 'claude desktop') -and $n -ne 'claude-env-studio'
}} | Select-Object -ExpandProperty ProcessName -Unique)
[PSCustomObject]@{{
    isAdmin = $isAdmin
    profiles = $profiles
    ruleCount = $ruleCount
    fuseTaskActive = ($null -ne $fuseTask)
    runningClaudeProcesses = $claudeProcs
}} | ConvertTo-Json -Depth 4 -Compress
"#
    );

    let raw = run_ps(&script)?;
    let v: serde_json::Value =
        serde_json::from_str(&raw).map_err(|e| format!("解析防火墙状态失败: {e}"))?;

    let is_admin = v["isAdmin"].as_bool().unwrap_or(false);
    let rule_count = v["ruleCount"].as_u64().unwrap_or(0) as usize;
    let fuse_task_active = v["fuseTaskActive"].as_bool().unwrap_or(false);

    let mut profiles = Vec::new();
    if let Some(arr) = v["profiles"].as_array() {
        for item in arr {
            profiles.push(FirewallProfileSummary {
                name: item["name"].as_str().unwrap_or("").to_string(),
                enabled: item["enabled"].as_bool().unwrap_or(false),
                default_outbound: item["defaultOutbound"].as_str().unwrap_or("Allow").to_string(),
                stale_disabled_interfaces: item["staleDisabledInterfaces"].as_u64().unwrap_or(0)
                    as usize,
            });
        }
    }

    let running_claude_processes = match &v["runningClaudeProcesses"] {
        serde_json::Value::Array(arr) => arr
            .iter()
            .filter_map(|x| x.as_str().map(|s| s.to_string()))
            .collect(),
        serde_json::Value::String(s) if !s.is_empty() => vec![s.clone()],
        _ => Vec::new(),
    };

    let all_profiles_blocked = profiles.len() == 3
        && profiles
            .iter()
            .all(|p| p.enabled && p.default_outbound == "Block");

    let fuse_expires_at = if fuse_task_active {
        fuse_marker_path()
            .ok()
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    let (state, message) = if all_profiles_blocked && fuse_task_active {
        (
            "armed_pending_keep".to_string(),
            "防断线保护已临时开启，请确认能正常上网后点击「确认保留」，否则 180 秒后自动恢复原状。".to_string(),
        )
    } else if all_profiles_blocked {
        (
            "active".to_string(),
            "防断线保护已正式生效：代理一旦停止，整机立刻断网，绝不走国内直连。".to_string(),
        )
    } else {
        (
            "off".to_string(),
            "当前未开启防断线保护（允许普通直连）。开启前请确保第 2 步内置代理已启动。".to_string(),
        )
    };

    Ok(KillswitchStatus {
        state,
        is_admin,
        all_profiles_blocked,
        rule_count,
        fuse_task_active,
        fuse_expires_at,
        running_claude_processes,
        profiles,
        message,
    })
}

pub fn enable_killswitch(mihomo_binary_path: &str) -> Result<KillswitchStatus, String> {
    let status = get_killswitch_status()?;
    if !status.is_admin {
        return Err("开启防断线保护需要管理员权限：请关闭本软件，右键点击 exe 选择「以管理员身份运行」。".to_string());
    }
    if mihomo_binary_path.trim().is_empty() {
        return Err("未找到内置代理核心路径，请先在第 2 步确认核心就绪并启动代理。".to_string());
    }

    let rollback_path = write_rollback_script()?;
    let rollback_str = rollback_path.to_string_lossy().replace('\'', "''");
    let mihomo_str = mihomo_binary_path.replace('\'', "''");

    let expires_at = (Utc::now() + ChronoDuration::seconds(180)).to_rfc3339();
    if let Ok(marker) = fuse_marker_path() {
        let _ = fs::write(marker, &expires_at);
    }

    let script = format!(
        r#"
$ErrorActionPreference = 'Stop'

# 1. Clean stale DisabledInterfaceAliases to prevent HRESULT 0x80070057
$validAliases = @(Get-NetAdapter -ErrorAction SilentlyContinue | ForEach-Object {{ $_.Name }})
foreach ($p in @('Domain','Private','Public')) {{
    $prof = Get-NetFirewallProfile -Name $p
    if ($prof.DisabledInterfaceAliases) {{
        $keep = @($prof.DisabledInterfaceAliases | Where-Object {{ $validAliases -contains $_ }})
        if ($keep.Count -ne $prof.DisabledInterfaceAliases.Count) {{
            if ($keep.Count -eq 0) {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $null
            }} else {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $keep
            }}
        }}
    }}
}}

# 2. Register 180-second auto-rollback safety fuse BEFORE blocking outbound
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{rollback_str}"'
$trigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddSeconds(180))
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName '{FUSE_TASK_NAME}' -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force | Out-Null

# 3. Replace ClaudeEnvStudio outbound allow rules cleanly
Get-NetFirewallRule -Group '{FW_GROUP}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue

New-NetFirewallRule -DisplayName 'ClaudeEnvStudio Allow Mihomo Core' -Group '{FW_GROUP}' -Direction Outbound -Action Allow -Profile Any -Program '{mihomo_str}' | Out-Null
New-NetFirewallRule -DisplayName 'ClaudeEnvStudio Allow TUN Adapter' -Group '{FW_GROUP}' -Direction Outbound -Action Allow -Profile Any -InterfaceAlias 'ClaudeStudioTun' | Out-Null
New-NetFirewallRule -DisplayName 'ClaudeEnvStudio Allow Loopback' -Group '{FW_GROUP}' -Direction Outbound -Action Allow -Profile Any -RemoteAddress 127.0.0.0/8 | Out-Null
New-NetFirewallRule -DisplayName 'ClaudeEnvStudio Allow LAN' -Group '{FW_GROUP}' -Direction Outbound -Action Allow -Profile Any -RemoteAddress 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 | Out-Null
New-NetFirewallRule -DisplayName 'ClaudeEnvStudio Allow DHCP' -Group '{FW_GROUP}' -Direction Outbound -Action Allow -Profile Any -Protocol UDP -RemotePort 67,68 | Out-Null

# 4. Switch default outbound policy to Block on all 3 profiles
Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True -DefaultOutboundAction Block
"#
    );

    run_ps(&script)?;
    get_killswitch_status()
}

pub fn confirm_killswitch_keep() -> Result<KillswitchStatus, String> {
    let status = get_killswitch_status()?;
    if !status.is_admin {
        return Err("需要管理员权限来取消自动回滚定时器。".to_string());
    }
    let script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
Unregister-ScheduledTask -TaskName '{FUSE_TASK_NAME}' -Confirm:$false
"#
    );
    let _ = run_ps(&script);
    if let Ok(marker) = fuse_marker_path() {
        let _ = fs::remove_file(marker);
    }
    get_killswitch_status()
}

pub fn disable_killswitch(force: bool) -> Result<KillswitchStatus, String> {
    let status = get_killswitch_status()?;
    if !status.is_admin {
        return Err("关闭防断线保护需要管理员权限：请以「管理员身份」运行本软件。".to_string());
    }
    if !force && !status.running_claude_processes.is_empty() {
        return Err(format!(
            "检测到 Claude 仍在运行（{}）。为防止恢复直连时泄露国内 IP，请先彻底退出 Claude 后再关闭保护。",
            status.running_claude_processes.join(", ")
        ));
    }

    let script = format!(
        r#"
$ErrorActionPreference = 'Stop'
Unregister-ScheduledTask -TaskName '{FUSE_TASK_NAME}' -Confirm:$false -ErrorAction SilentlyContinue
$validAliases = @(Get-NetAdapter -ErrorAction SilentlyContinue | ForEach-Object {{ $_.Name }})
foreach ($p in @('Domain','Private','Public')) {{
    $prof = Get-NetFirewallProfile -Name $p
    if ($prof.DisabledInterfaceAliases) {{
        $keep = @($prof.DisabledInterfaceAliases | Where-Object {{ $validAliases -contains $_ }})
        if ($keep.Count -ne $prof.DisabledInterfaceAliases.Count) {{
            if ($keep.Count -eq 0) {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $null
            }} else {{
                Set-NetFirewallProfile -Name $p -DisabledInterfaceAliases $keep
            }}
        }}
    }}
}}
Get-NetFirewallRule -Group '{FW_GROUP}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
Set-NetFirewallProfile -Profile Domain,Private,Public -DefaultOutboundAction Allow
"#
    );

    run_ps(&script)?;
    if let Ok(marker) = fuse_marker_path() {
        let _ = fs::remove_file(marker);
    }
    get_killswitch_status()
}
