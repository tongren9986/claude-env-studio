use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdapterStatus {
    pub name: String,
    pub description: String,
    pub status: String,
    pub ipv6_enabled: Option<bool>,
    pub is_tun: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FirewallProfileSummary {
    pub name: String,
    pub enabled: bool,
    pub default_outbound: String,
    pub stale_disabled_interfaces: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessCount {
    pub name: String,
    pub count: usize,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditReport {
    pub checked_at: String,
    pub machine_name: String,
    pub os_version: String,
    pub is_admin: bool,
    pub is_org_managed: bool,
    pub timezone_id: String,
    pub timezone_display: String,
    pub auto_timezone_disabled: Option<bool>,
    pub default_route_via_tun: bool,
    pub default_route_interface: String,
    pub adapters: Vec<AdapterStatus>,
    pub firewall_profiles: Vec<FirewallProfileSummary>,
    pub enabled_outbound_allow_count: usize,
    pub guardian_rules_present: usize,
    pub running_processes: Vec<ProcessCount>,
    pub blockers: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayNodeInput {
    pub enabled: bool,
    pub name: String,
    pub protocol: String, // "ss" | "trojan" | "vless" | "vmess" | "raw"
    pub server: String,
    pub port: u16,
    pub cipher: Option<String>,
    pub password_or_uuid: String,
    pub udp: bool,
    pub raw_yaml_snippet: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SocksExitInput {
    pub name: String,
    pub server: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub udp: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedConfigRequest {
    pub mixed_port: u16,
    pub controller_port: u16,
    pub enable_tun: bool,
    pub strict_route: bool,
    pub relay: RelayNodeInput,
    pub socks_exit: Option<SocksExitInput>,
    pub use_chain: bool,
    #[serde(default)]
    pub full_raw_yaml: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedConfigResult {
    pub config_path: String,
    pub sha256_prefix: String,
    pub masked_yaml_preview: String,
    pub active_route_summary: String,
    pub warnings: Vec<String>,
    pub auto_restarted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MihomoRuntimeStatus {
    pub binary_found: bool,
    pub binary_path: Option<String>,
    pub managed_running: bool,
    pub managed_pid: Option<u32>,
    pub controller_reachable: bool,
    pub core_version: Option<String>,
    pub config_exists: bool,
    pub config_path: String,
    pub tun_active: bool,
    pub mixed_port: u16,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerVerdict {
    pub id: String,
    pub label: String,
    pub status: String, // "pass" | "fail" | "not_run" | "unknown"
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkProbeReport {
    pub checked_at: String,
    pub overall_status: String, // "established" | "incomplete" | "violated"
    pub exit_country: Option<String>,
    pub exit_region: Option<String>,
    pub exit_city: Option<String>,
    pub exit_timezone: Option<String>,
    pub exit_org: Option<String>,
    pub exit_ip_hash: Option<String>,
    pub proxy_exit_matches_direct: Option<bool>,
    pub dns_resolvers: Vec<String>,
    pub stun_matches_tcp: Option<bool>,
    pub layers: Vec<LayerVerdict>,
    pub pc0_enforced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebRtcBridgeInfo {
    pub running: bool,
    pub url: Option<String>,
    pub expires_in_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebRtcResult {
    pub received_at: String,
    pub profile_alias: String,
    pub status: String, // "pass" | "fail" | "unknown"
    pub host_mdns_only: bool,
    pub srflx_ipv4_count: usize,
    pub srflx_ipv6_count: usize,
    pub matches_expected_exit: Option<bool>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResidualItem {
    pub id: String,
    pub label: String,
    pub path: String,
    pub tier: String, // "cache" | "credential" | "desktop" | "conversation" | "protected"
    pub exists: bool,
    pub size_mb: f64,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSessionInfo {
    pub project_dir: String,
    pub file_name: String,
    pub full_path: String,
    pub title: String,
    pub size_mb: f64,
    pub modified_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResidualInventory {
    pub scanned_at: String,
    pub claude_process_running: bool,
    pub items: Vec<ResidualItem>,
    pub sessions: Vec<ChatSessionInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownExportResult {
    pub output_path: String,
    pub exported_turns: usize,
    pub output_kb: f64,
    pub ip_trace_warning_count: usize,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KillswitchStatus {
    pub state: String, // "off" | "armed_pending_keep" | "active"
    pub is_admin: bool,
    pub all_profiles_blocked: bool,
    pub rule_count: usize,
    pub fuse_task_active: bool,
    pub fuse_expires_at: Option<String>,
    pub running_claude_processes: Vec<String>,
    pub profiles: Vec<FirewallProfileSummary>,
    pub message: String,
}
