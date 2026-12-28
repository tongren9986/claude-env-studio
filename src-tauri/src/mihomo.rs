use crate::models::{ManagedConfigRequest, ManagedConfigResult, MihomoRuntimeStatus};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct ManagedMihomoProcess {
    pub child: Option<Child>,
    pub mixed_port: u16,
    pub controller_port: u16,
}

impl Default for ManagedMihomoProcess {
    fn default() -> Self {
        Self {
            child: None,
            mixed_port: 43182,
            controller_port: 43192,
        }
    }
}

pub fn app_data_root() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir()
        .ok_or_else(|| "无法定位本地应用数据目录 (LOCALAPPDATA)".to_string())?;
    let root = base.join("ClaudeEnvStudio");
    fs::create_dir_all(root.join("mihomo")).map_err(|e| format!("创建数据目录失败: {e}"))?;
    fs::create_dir_all(root.join("bin")).map_err(|e| format!("创建 bin 目录失败: {e}"))?;
    Ok(root)
}

pub fn managed_config_path() -> Result<PathBuf, String> {
    Ok(app_data_root()?.join("mihomo").join("config.yaml"))
}

/// Locate a usable Mihomo binary (bundled sidecar -> local bin dir -> existing Verge core fallback).
pub fn find_mihomo_binary() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe_dir) = std::env::current_exe().map(|p| p.parent().map(Path::to_path_buf)) {
        if let Some(dir) = exe_dir {
            candidates.push(dir.join("resources").join("mihomo.exe"));
            candidates.push(dir.join("mihomo.exe"));
            candidates.push(dir.join("binaries").join("mihomo-x86_64-pc-windows-msvc.exe"));
        }
    }
    if let Ok(root) = app_data_root() {
        candidates.push(root.join("bin").join("mihomo.exe"));
    }
    candidates.push(PathBuf::from(r"E:\clash verge\verge-mihomo.exe"));
    candidates.push(PathBuf::from(r"C:\Program Files\Clash Verge\verge-mihomo.exe"));

    candidates.into_iter().find(|p| p.is_file())
}

fn sanitize_yaml_str(input: &str) -> String {
    input.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Generate a single-source-of-truth hardened Mihomo YAML (never touched by third-party GUIs).
pub fn generate_managed_config(req: &ManagedConfigRequest) -> Result<ManagedConfigResult, String> {
    let mut warnings = Vec::new();
    let cfg_path = managed_config_path()?;

    // Mode 4: Full Clash/Mihomo YAML import (preserves multi-node & dialer-proxy chains while injecting hardening)
    if let Some(raw_full) = req.full_raw_yaml.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let (full_yaml, active_route_summary, mut extra_warnings) =
            harden_full_clash_yaml(raw_full, req)?;
        warnings.append(&mut extra_warnings);
        if !req.strict_route {
            warnings.push("strict-route 未开启，建议开启作为故障防直连第二道防线。".to_string());
        }
        return finalize_and_write_config(&cfg_path, &full_yaml, active_route_summary, warnings);
    }

    let mut proxy_blocks: Vec<String> = Vec::new();
    let mut group_members: Vec<String> = Vec::new();

    let mut relay_name = if req.relay.name.trim().is_empty() {
        "Relay-VPS".to_string()
    } else {
        req.relay.name.trim().to_string()
    };

    if req.relay.enabled {
        match req.relay.protocol.as_str() {
            "raw" => {
                let raw = req
                    .relay
                    .raw_yaml_snippet
                    .as_deref()
                    .unwrap_or("");
                let (normalized, detected_name) = extract_and_normalize_raw_proxy(raw)?;
                if let Some(name) = detected_name {
                    relay_name = name;
                }
                proxy_blocks.push(normalized);
            }
            "ss" => {
                if req.relay.server.trim().is_empty() || req.relay.password_or_uuid.trim().is_empty() {
                    return Err("Shadowsocks 中转节点的服务器地址与密码不能为空。".to_string());
                }
                let cipher = req.relay.cipher.as_deref().unwrap_or("aes-256-gcm");
                proxy_blocks.push(format!(
                    "  - name: \"{}\"\n    type: ss\n    server: {}\n    port: {}\n    cipher: {}\n    password: \"{}\"\n    udp: {}",
                    sanitize_yaml_str(&relay_name),
                    req.relay.server.trim(),
                    req.relay.port,
                    cipher,
                    sanitize_yaml_str(req.relay.password_or_uuid.trim()),
                    req.relay.udp
                ));
            }
            "trojan" => {
                if req.relay.server.trim().is_empty() || req.relay.password_or_uuid.trim().is_empty() {
                    return Err("Trojan 中转节点的服务器地址与密码不能为空。".to_string());
                }
                proxy_blocks.push(format!(
                    "  - name: \"{}\"\n    type: trojan\n    server: {}\n    port: {}\n    password: \"{}\"\n    udp: {}\n    skip-cert-verify: false",
                    sanitize_yaml_str(&relay_name),
                    req.relay.server.trim(),
                    req.relay.port,
                    sanitize_yaml_str(req.relay.password_or_uuid.trim()),
                    req.relay.udp
                ));
            }
            "vless" => {
                if req.relay.server.trim().is_empty() || req.relay.password_or_uuid.trim().is_empty() {
                    return Err("VLESS 中转节点的服务器地址与 UUID 不能为空。".to_string());
                }
                proxy_blocks.push(format!(
                    "  - name: \"{}\"\n    type: vless\n    server: {}\n    port: {}\n    uuid: \"{}\"\n    tls: true\n    udp: {}",
                    sanitize_yaml_str(&relay_name),
                    req.relay.server.trim(),
                    req.relay.port,
                    sanitize_yaml_str(req.relay.password_or_uuid.trim()),
                    req.relay.udp
                ));
            }
            other => {
                return Err(format!("不支持的中转协议类型: {other}"));
            }
        }
        if !req.relay.udp {
            warnings.push("中转节点未开启 udp: true，STUN / WebRTC 探测可能失败。".to_string());
        }
    }

    let active_route_summary: String;

    if let Some(socks) = &req.socks_exit {
        if socks.server.trim().is_empty() || socks.port == 0 {
            return Err("静态住宅 SOCKS5 的 IP 和端口无效。".to_string());
        }
        let base_name = if socks.name.trim().is_empty() {
            "Residential-Exit".to_string()
        } else {
            socks.name.trim().to_string()
        };

        if req.use_chain && req.relay.enabled {
            let chain_name = format!("{base_name}-Via-Relay");
            proxy_blocks.push(format!(
                "  - name: \"{}\"\n    type: socks5\n    server: {}\n    port: {}\n    username: \"{}\"\n    password: \"{}\"\n    udp: {}\n    dialer-proxy: \"{}\"",
                sanitize_yaml_str(&chain_name),
                socks.server.trim(),
                socks.port,
                sanitize_yaml_str(socks.username.trim()),
                sanitize_yaml_str(socks.password.trim()),
                socks.udp,
                sanitize_yaml_str(&relay_name)
            ));
            group_members.push(chain_name.clone());
            active_route_summary = format!("本机托管 Mihomo → {relay_name} (加密中转) → {chain_name}");
        } else {
            proxy_blocks.push(format!(
                "  - name: \"{}\"\n    type: socks5\n    server: {}\n    port: {}\n    username: \"{}\"\n    password: \"{}\"\n    udp: {}",
                sanitize_yaml_str(&base_name),
                socks.server.trim(),
                socks.port,
                sanitize_yaml_str(socks.username.trim()),
                sanitize_yaml_str(socks.password.trim()),
                socks.udp
            ));
            group_members.push(base_name.clone());
            active_route_summary = format!("本机托管 Mihomo → {base_name} (直连 SOCKS5)");
            warnings.push("裸 SOCKS5 跨境明文易受干扰，建议启用前置加密中转节点串联 (dialer-proxy)。".to_string());
        }
    } else if req.relay.enabled {
        group_members.push(relay_name.clone());
        active_route_summary = format!("本机托管 Mihomo → {relay_name} (单跳节点)");
    } else {
        return Err("请至少配置一个中转节点或静态住宅 SOCKS5 出口。".to_string());
    }

    if !req.strict_route {
        warnings.push("strict-route 未开启，建议开启作为故障防直连第二道防线。".to_string());
    }

    let members_yaml = group_members
        .iter()
        .map(|m| format!("      - \"{}\"", sanitize_yaml_str(m)))
        .collect::<Vec<_>>()
        .join("\n");

    let full_yaml = format!(
        r#"# Generated by Claude Env Studio (Managed Single-Source-of-Truth Mihomo Config)
mixed-port: {mixed_port}
allow-lan: false
mode: rule
ipv6: false
unified-delay: true
log-level: warning
external-controller: 127.0.0.1:{ctrl_port}

tun:
  enable: {enable_tun}
  stack: gvisor
  device: ClaudeStudioTun
  auto-route: true
  auto-detect-interface: true
  strict-route: {strict_route}
  mtu: 1500
  dns-hijack:
    - any:53
    - tcp://any:53

dns:
  enable: true
  ipv6: false
  listen: :53
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter-mode: blacklist
  respect-rules: true
  fake-ip-filter:
    - '*.lan'
    - '*.local'
    - '*.arpa'
    - 'time.*.com'
    - 'ntp.*.com'
    - '+.market.xiaomi.com'
    - 'localhost.ptlogin2.qq.com'
    - '*.msftncsi.com'
    - 'www.msftconnecttest.com'
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  nameserver:
    - https://1.1.1.1/dns-query
    - https://dns.google/dns-query
  proxy-server-nameserver:
    - https://dns.alidns.com/dns-query
    - 223.5.5.5

proxies:
{proxies}

proxy-groups:
  - name: "Claude Exit"
    type: select
    proxies:
{members}

rules:
  - IP-CIDR6,::/0,REJECT,no-resolve
  - AND,((NETWORK,UDP),(DST-PORT,443)),REJECT
  - AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT
  - AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT
  - AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT
  - MATCH,Claude Exit
"#,
        mixed_port = req.mixed_port,
        ctrl_port = req.controller_port,
        enable_tun = req.enable_tun,
        strict_route = req.strict_route,
        proxies = proxy_blocks.join("\n"),
        members = members_yaml
    );

    finalize_and_write_config(&cfg_path, &full_yaml, active_route_summary, warnings)
}

fn finalize_and_write_config(
    cfg_path: &Path,
    full_yaml: &str,
    active_route_summary: String,
    warnings: Vec<String>,
) -> Result<ManagedConfigResult, String> {
    if cfg_path.exists() {
        let bak_path = cfg_path.with_extension("yaml.bak");
        let _ = fs::copy(cfg_path, &bak_path);
    }

    fs::write(cfg_path, full_yaml.as_bytes()).map_err(|e| format!("写入托管配置失败: {e}"))?;

    let readback = fs::read(cfg_path).map_err(|e| format!("回读配置失败: {e}"))?;
    let hash = hex::encode(Sha256::digest(&readback));
    let masked_preview = redact_yaml_secrets(full_yaml);

    Ok(ManagedConfigResult {
        config_path: cfg_path.to_string_lossy().to_string(),
        sha256_prefix: hash[..12].to_string(),
        masked_yaml_preview: masked_preview,
        active_route_summary,
        warnings,
        auto_restarted: false,
    })
}

fn harden_full_clash_yaml(
    raw_yaml: &str,
    req: &ManagedConfigRequest,
) -> Result<(String, String, Vec<String>), String> {
    let normalized = raw_yaml.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let lines: Vec<&str> = normalized.lines().collect();

    let strip_keys = [
        "mixed-port",
        "port",
        "socks-port",
        "redir-port",
        "tproxy-port",
        "allow-lan",
        "mode",
        "ipv6",
        "unified-delay",
        "log-level",
        "external-controller",
        "secret",
        "tun",
        "dns",
    ];

    let mut kept_lines: Vec<String> = Vec::new();
    let mut skipping_section = false;
    let mut in_rules_section = false;
    let mut has_proxies = false;
    let mut has_proxy_groups = false;
    let mut has_rules = false;
    let mut injected_rules = false;

    let anti_leak_rules = [
        "  - IP-CIDR6,::/0,REJECT,no-resolve",
        "  - AND,((NETWORK,UDP),(DST-PORT,443)),REJECT",
        "  - AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT",
        "  - AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT",
        "  - AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT",
    ];

    for line in &lines {
        let trimmed = line.trim();
        let indent = line.len() - line.trim_start_matches(' ').len();

        if indent == 0 && !trimmed.is_empty() && !trimmed.starts_with('#') && !trimmed.starts_with('-') {
            if let Some(colon_idx) = trimmed.find(':') {
                let key = trimmed[..colon_idx].trim();
                in_rules_section = false;
                if strip_keys.contains(&key) {
                    skipping_section = true;
                    continue;
                } else {
                    skipping_section = false;
                    if key == "proxies" {
                        has_proxies = true;
                    } else if key == "proxy-groups" {
                        has_proxy_groups = true;
                    } else if key == "rules" {
                        has_rules = true;
                        in_rules_section = true;
                        kept_lines.push((*line).to_string());
                        if !injected_rules {
                            for r in &anti_leak_rules {
                                kept_lines.push((*r).to_string());
                            }
                            injected_rules = true;
                        }
                        continue;
                    }
                }
            }
        }

        if skipping_section {
            continue;
        }
        // Normalize rule list indentation (handles 0-space indented YAML from PyYAML/etc.) and deduplicate
        if in_rules_section && trimmed.starts_with("- ") {
            if trimmed == "- IP-CIDR6,::/0,REJECT,no-resolve"
                || trimmed == "- AND,((NETWORK,UDP),(DST-PORT,443)),REJECT"
                || trimmed == "- AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT"
                || trimmed == "- AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT"
                || trimmed == "- AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT"
            {
                continue;
            }
            kept_lines.push(format!("  {trimmed}"));
            continue;
        }
        kept_lines.push((*line).to_string());
    }

    if !has_proxies {
        return Err("导入的完整 YAML 中未找到 `proxies:` 节点列表，请确认选择了有效的 Clash 配置文件。".to_string());
    }

    let body = kept_lines.join("\n").trim().to_string();
    let mut tail = String::new();
    let mut warnings = Vec::new();

    if !has_proxy_groups {
        let name_re = regex::Regex::new(r#"(?m)^\s*-\s*name:\s*["']?([^"'\r\n]+?)["']?\s*$"#).unwrap();
        let first_name = name_re
            .captures(&body)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
            .unwrap_or_else(|| "Imported-Proxy".to_string());
        tail.push_str(&format!(
            "\n\nproxy-groups:\n  - name: \"Claude Exit\"\n    type: select\n    proxies:\n      - \"{}\"\n",
            sanitize_yaml_str(&first_name)
        ));
        if !has_rules {
            tail.push_str("\nrules:\n");
            for r in &anti_leak_rules {
                tail.push_str(r);
                tail.push('\n');
            }
            tail.push_str("  - MATCH,Claude Exit\n");
            has_rules = true;
        }
    }

    if !has_rules {
        warnings.push("导入的 YAML 未包含 rules 段，已自动补充全局防漏规则。".to_string());
        tail.push_str("\n\nrules:\n");
        for r in &anti_leak_rules {
            tail.push_str(r);
            tail.push('\n');
        }
        tail.push_str("  - MATCH,PROXY\n");
    }

    let header = format!(
        r#"# Generated by Claude Env Studio (Hardened Full-YAML Managed Mode)
mixed-port: {mixed_port}
allow-lan: false
mode: rule
ipv6: false
unified-delay: true
log-level: warning
external-controller: 127.0.0.1:{ctrl_port}

tun:
  enable: {enable_tun}
  stack: gvisor
  device: ClaudeStudioTun
  auto-route: true
  auto-detect-interface: true
  strict-route: {strict_route}
  mtu: 1500
  dns-hijack:
    - any:53
    - tcp://any:53

dns:
  enable: true
  ipv6: false
  listen: :53
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter-mode: blacklist
  respect-rules: true
  fake-ip-filter:
    - '*.lan'
    - '*.local'
    - '*.arpa'
    - 'time.*.com'
    - 'ntp.*.com'
    - '+.market.xiaomi.com'
    - 'localhost.ptlogin2.qq.com'
    - '*.msftncsi.com'
    - 'www.msftconnecttest.com'
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  nameserver:
    - https://1.1.1.1/dns-query
    - https://dns.google/dns-query
  proxy-server-nameserver:
    - https://dns.alidns.com/dns-query
    - 223.5.5.5

"#,
        mixed_port = req.mixed_port,
        ctrl_port = req.controller_port,
        enable_tun = req.enable_tun,
        strict_route = req.strict_route,
    );

    let full_yaml = format!("{header}{body}{tail}\n");
    let has_chain = body.contains("dialer-proxy:");
    let summary = if has_chain {
        format!(
            "完整链式 YAML 已接管（端口 {}，已自动加固 TUN + 防 DNS / QUIC / WebRTC 泄露）",
            req.mixed_port
        )
    } else {
        format!(
            "完整 Clash YAML 已接管（端口 {}，已自动加固 TUN + 防 DNS / QUIC / WebRTC 泄露）",
            req.mixed_port
        )
    };

    Ok((full_yaml, summary, warnings))
}

fn extract_and_normalize_raw_proxy(raw: &str) -> Result<(String, Option<String>), String> {
    let raw = raw.replace("\r\n", "\n");
    if raw.trim().is_empty() {
        return Err("已启用中转节点（YAML 导入模式），但未填写节点内容。".to_string());
    }

    let lines: Vec<&str> = raw.lines().collect();
    let mut start_idx = 0usize;
    let mut found_proxies_header = false;
    for (i, line) in lines.iter().enumerate() {
        if line.trim() == "proxies:" {
            start_idx = i + 1;
            found_proxies_header = true;
            break;
        }
    }

    let mut collected: Vec<&str> = Vec::new();
    let mut seen_first_item = false;
    let mut first_item_indent: Option<usize> = None;

    for &line in &lines[start_idx..] {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let indent = line.len() - line.trim_start_matches(' ').len();
        // Stop at next top-level YAML key (e.g. proxy-groups:, rules:, dns:)
        if indent == 0 && !trimmed.starts_with('-') && trimmed.ends_with(':') {
            if found_proxies_header || seen_first_item {
                break;
            }
        }
        // Only take the first proxy entry if a full list has multiple entries
        if trimmed.starts_with("- ") {
            if seen_first_item && Some(indent) == first_item_indent {
                break;
            }
            if !seen_first_item {
                seen_first_item = true;
                first_item_indent = Some(indent);
            }
        }
        collected.push(line);
    }

    if collected.is_empty() {
        return Err("未能从粘贴/导入的 YAML 中识别到有效节点。".to_string());
    }

    let min_indent = collected
        .iter()
        .map(|l| l.len() - l.trim_start_matches(' ').len())
        .min()
        .unwrap_or(0);

    let normalized_lines: Vec<String> = collected
        .iter()
        .map(|l| {
            let stripped = if l.len() >= min_indent { &l[min_indent..] } else { l.trim_start() };
            format!("  {stripped}")
        })
        .collect();

    let name_re = regex::Regex::new(r#"(?m)^\s*-\s*name:\s*["']?([^"'\r\n]+?)["']?\s*$"#).unwrap();
    let normalized = normalized_lines.join("\n");
    let detected_name = name_re
        .captures(&normalized)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())
        .filter(|s| !s.is_empty());

    Ok((normalized, detected_name))
}

fn redact_yaml_secrets(yaml: &str) -> String {
    let re = regex::Regex::new(
        r"(?m)^(\s*(?:password|username|uuid|server|public-key|short-id):\s*)(.+)$",
    )
    .unwrap();
    re.replace_all(yaml, "${1}<REDACTED>").to_string()
}

pub async fn get_mihomo_status(proc_state: &mut ManagedMihomoProcess) -> MihomoRuntimeStatus {
    let binary = find_mihomo_binary();
    let cfg_path = managed_config_path().unwrap_or_else(|_| PathBuf::from("config.yaml"));

    // Reap child if exited
    if let Some(child) = proc_state.child.as_mut() {
        if let Ok(Some(_)) = child.try_wait() {
            proc_state.child = None;
        }
    }
    let managed_pid = proc_state.child.as_ref().map(|c| c.id());
    let managed_running = managed_pid.is_some();

    let ctrl_url = format!("http://127.0.0.1:{}/version", proc_state.controller_port);
    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(2))
        .build();

    let mut controller_reachable = false;
    let mut core_version = None;
    let mut tun_active = false;

    if let Ok(c) = client {
        if let Ok(resp) = c.get(&ctrl_url).send().await {
            if resp.status().is_success() {
                controller_reachable = true;
                if let Ok(v) = resp.json::<serde_json::Value>().await {
                    core_version = v["version"].as_str().map(|s| s.to_string());
                }
            }
        }
        if controller_reachable {
            let cfg_url = format!("http://127.0.0.1:{}/configs", proc_state.controller_port);
            if let Ok(resp) = c.get(&cfg_url).send().await {
                if let Ok(v) = resp.json::<serde_json::Value>().await {
                    tun_active = v["tun"]["enable"].as_bool().unwrap_or(false);
                }
            }
        }
    }

    let message = if binary.is_none() {
        "未找到 mihomo.exe：请将官方 Mihomo (Windows amd64) 放入 %LOCALAPPDATA%\\ClaudeEnvStudio\\bin\\mihomo.exe。".to_string()
    } else if managed_running && controller_reachable {
        format!(
            "托管 Mihomo 内核运行中 (PID {}, {})",
            managed_pid.unwrap_or(0),
            core_version.as_deref().unwrap_or("unknown")
        )
    } else if !cfg_path.exists() {
        "内核已就绪，请先在下方填写节点并生成加固配置文件。".to_string()
    } else {
        "托管 Mihomo 内核未启动（开启 TUN 模式需以管理员身份运行本应用）。".to_string()
    };

    MihomoRuntimeStatus {
        binary_found: binary.is_some(),
        binary_path: binary.map(|p| p.to_string_lossy().to_string()),
        managed_running,
        managed_pid,
        controller_reachable,
        core_version,
        config_exists: cfg_path.is_file(),
        config_path: cfg_path.to_string_lossy().to_string(),
        tun_active,
        mixed_port: proc_state.mixed_port,
        message,
    }
}

/// Kill any orphaned Mihomo process launched with our ClaudeEnvStudio config path.
fn kill_orphaned_managed_mihomo() {
    #[cfg(windows)]
    {
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
Get-CimInstance Win32_Process | Where-Object {
    ($_.Name -like '*mihomo*') -and ($_.CommandLine -like '*ClaudeEnvStudio\mihomo*')
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
"#;
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.output();
    }
}

pub fn start_managed_mihomo(
    proc_state: &mut ManagedMihomoProcess,
    mixed_port: u16,
    controller_port: u16,
) -> Result<u32, String> {
    if let Some(mut child) = proc_state.child.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    // Always reap any orphaned managed Mihomo from previous runs so ports 17897/19097 & TUN are never squatted
    kill_orphaned_managed_mihomo();
    std::thread::sleep(std::time::Duration::from_millis(250));

    let bin = find_mihomo_binary().ok_or_else(|| {
        "未找到 mihomo.exe，请先放入 %LOCALAPPDATA%\\ClaudeEnvStudio\\bin\\mihomo.exe".to_string()
    })?;
    let cfg = managed_config_path()?;
    if !cfg.is_file() {
        return Err("尚未生成托管配置文件，请先点击“保存并生成安全配置”。".to_string());
    }
    let work_dir = cfg.parent().unwrap_or_else(|| Path::new("."));

    let mut cmd = Command::new(&bin);
    cmd.args(["-d", &work_dir.to_string_lossy(), "-f", &cfg.to_string_lossy()])
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd
        .spawn()
        .map_err(|e| format!("启动托管 Mihomo 失败（TUN 模式需要管理员权限）: {e}"))?;
    let pid = child.id();
    proc_state.child = Some(child);
    proc_state.mixed_port = mixed_port;
    proc_state.controller_port = controller_port;
    Ok(pid)
}

pub fn stop_managed_mihomo(proc_state: &mut ManagedMihomoProcess) -> Result<(), String> {
    if let Some(mut child) = proc_state.child.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    // Also clean up any orphaned managed Mihomo instances so ports and TUN are 100% released
    kill_orphaned_managed_mihomo();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_secrets_from_preview() {
        let sample = "  - name: test\n    server: 198.51.100.10\n    username: alice\n    password: secret123\n    public-key: \"abc\"\n    short-id: \"def\"\n";
        let masked = redact_yaml_secrets(sample);
        assert!(!masked.contains("198.51.100.10"));
        assert!(!masked.contains("alice"));
        assert!(!masked.contains("secret123"));
        assert!(!masked.contains("\"abc\""));
        assert!(!masked.contains("\"def\""));
        assert!(masked.contains("<REDACTED>"));
    }

    #[test]
    fn extracts_first_proxy_from_full_clash_yaml() {
        let full = "proxies:\n  - name: Demo-VPS\n    type: vless\n    server: 203.0.113.1\n    port: 443\n    reality-opts:\n      public-key: \"xyz\"\nproxy-groups:\n  - name: Proxy\nrules:\n  - MATCH,Proxy\n";
        let (norm, name) = extract_and_normalize_raw_proxy(full).unwrap();
        assert_eq!(name.as_deref(), Some("Demo-VPS"));
        assert!(norm.starts_with("  - name: Demo-VPS"));
        assert!(norm.contains("      public-key: \"xyz\""));
        assert!(!norm.contains("proxy-groups"));
        assert!(!norm.contains("rules:"));
    }

    #[test]
    fn hardens_full_chain_yaml_and_preserves_dialer_proxy() {
        let sample = "\u{feff}mixed-port: 7890\nipv6: true\nproxies:\n- name: Relay-US\n  type: vless\n  server: 203.0.113.1\n  port: 443\n- name: ISP-Exit\n  type: http\n  server: isp.example.com\n  port: 10003\n  dialer-proxy: Relay-US\nproxy-groups:\n- name: Claude-US\n  type: select\n  proxies:\n  - ISP-Exit\nrules:\n- MATCH,Claude-US\n";
        let req = ManagedConfigRequest {
            mixed_port: 43182,
            controller_port: 43192,
            enable_tun: true,
            strict_route: true,
            relay: crate::models::RelayNodeInput {
                enabled: false,
                name: String::new(),
                protocol: "raw".to_string(),
                server: String::new(),
                port: 443,
                cipher: None,
                password_or_uuid: String::new(),
                udp: true,
                raw_yaml_snippet: None,
            },
            socks_exit: None,
            use_chain: false,
            full_raw_yaml: Some(sample.to_string()),
        };
        let (yaml, summary, _) = harden_full_clash_yaml(sample, &req).unwrap();
        assert!(yaml.contains("mixed-port: 43182"));
        assert!(!yaml.contains("mixed-port: 7890"));
        assert!(yaml.contains("dialer-proxy: Relay-US"));
        assert!(yaml.contains("AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT"));
        assert!(yaml.contains("  - MATCH,Claude-US"));
        assert!(!yaml.contains("\n- MATCH,Claude-US"));
        assert!(summary.contains("链式"));
    }
}
