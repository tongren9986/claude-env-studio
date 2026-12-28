export interface AdapterStatus {
  name: string;
  description: string;
  status: string;
  ipv6Enabled: boolean | null;
  isTun: boolean;
}

export interface FirewallProfileSummary {
  name: string;
  enabled: boolean;
  defaultOutbound: string;
  staleDisabledInterfaces: number;
}

export interface ProcessCount {
  name: string;
  count: number;
  category: string;
}

export interface AuditReport {
  checkedAt: string;
  machineName: string;
  osVersion: string;
  isAdmin: boolean;
  isOrgManaged: boolean;
  timezoneId: string;
  timezoneDisplay: string;
  autoTimezoneDisabled: boolean | null;
  defaultRouteViaTun: boolean;
  defaultRouteInterface: string;
  adapters: AdapterStatus[];
  firewallProfiles: FirewallProfileSummary[];
  enabledOutboundAllowCount: number;
  guardianRulesPresent: number;
  runningProcesses: ProcessCount[];
  blockers: string[];
  warnings: string[];
}

export interface RelayNodeInput {
  enabled: boolean;
  name: string;
  protocol: "ss" | "trojan" | "vless" | "raw";
  server: string;
  port: number;
  cipher?: string;
  passwordOrUuid: string;
  udp: boolean;
  rawYamlSnippet?: string;
}

export interface SocksExitInput {
  name: string;
  server: string;
  port: number;
  username: string;
  password: string;
  udp: boolean;
}

export interface ManagedConfigRequest {
  mixedPort: number;
  controllerPort: number;
  enableTun: boolean;
  strictRoute: boolean;
  relay: RelayNodeInput;
  socksExit: SocksExitInput | null;
  useChain: boolean;
  fullRawYaml?: string;
}

export interface ManagedConfigResult {
  configPath: string;
  sha256Prefix: string;
  maskedYamlPreview: string;
  activeRouteSummary: string;
  warnings: string[];
  autoRestarted: boolean;
}

export interface MihomoRuntimeStatus {
  binaryFound: boolean;
  binaryPath: string | null;
  managedRunning: boolean;
  managedPid: number | null;
  controllerReachable: boolean;
  coreVersion: string | null;
  configExists: boolean;
  configPath: string;
  tunActive: boolean;
  mixedPort: number;
  message: string;
}

export interface LayerVerdict {
  id: string;
  label: string;
  status: "pass" | "fail" | "not_run" | "unknown";
  summary: string;
}

export interface NetworkProbeReport {
  checkedAt: string;
  overallStatus: "established" | "incomplete" | "violated";
  exitCountry: string | null;
  exitRegion: string | null;
  exitCity: string | null;
  exitTimezone: string | null;
  exitOrg: string | null;
  exitIpHash: string | null;
  proxyExitMatchesDirect: boolean | null;
  dnsResolvers: string[];
  stunMatchesTcp: boolean | null;
  layers: LayerVerdict[];
  pc0Enforced: boolean;
}

export interface WebRtcBridgeInfo {
  running: boolean;
  url: string | null;
  expiresInSeconds: number;
}

export interface WebRtcResult {
  receivedAt: string;
  profileAlias: string;
  status: "pass" | "fail" | "unknown";
  hostMdnsOnly: boolean;
  srflxIpv4Count: number;
  srflxIpv6Count: number;
  matchesExpectedExit: boolean | null;
  summary: string;
}

export interface ResidualItem {
  id: string;
  label: string;
  path: string;
  tier: "cache" | "credential" | "desktop" | "conversation" | "protected";
  exists: boolean;
  sizeMb: number;
  recommendation: string;
}

export interface ChatSessionInfo {
  projectDir: string;
  fileName: string;
  fullPath: string;
  title: string;
  sizeMb: number;
  modifiedAt: string;
}

export interface ResidualInventory {
  scannedAt: string;
  claudeProcessRunning: boolean;
  items: ResidualItem[];
  sessions: ChatSessionInfo[];
}

export interface MarkdownExportResult {
  outputPath: string;
  exportedTurns: number;
  outputKb: number;
  ipTraceWarningCount: number;
  summary: string;
}

export interface KillswitchStatus {
  state: "off" | "armed_pending_keep" | "active";
  isAdmin: boolean;
  allProfilesBlocked: boolean;
  ruleCount: number;
  fuseTaskActive: boolean;
  fuseExpiresAt: string | null;
  runningClaudeProcesses: string[];
  profiles: FirewallProfileSummary[];
  message: string;
}
