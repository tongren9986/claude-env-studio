import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  FileUp,
  Link2,
  Play,
  RefreshCw,
  Shield,
  Square,
  Wand2,
} from "lucide-react";
import type {
  ManagedConfigRequest,
  ManagedConfigResult,
  MihomoRuntimeStatus,
} from "../types";

interface Props {
  mihomoStatus: MihomoRuntimeStatus | null;
  configResult: ManagedConfigResult | null;
  busy: boolean;
  onGenerateConfig: (req: ManagedConfigRequest) => Promise<void>;
  onStartMihomo: (mixedPort: number, controllerPort: number) => Promise<void>;
  onStopMihomo: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onPrev: () => void;
  onNext: () => void;
}

export const StepMihomo: React.FC<Props> = ({
  mihomoStatus,
  configResult,
  busy,
  onGenerateConfig,
  onStartMihomo,
  onStopMihomo,
  onRefreshStatus,
  onPrev,
  onNext,
}) => {
  const [mode, setMode] = useState<"chain" | "relay_only" | "socks_only" | "full_yaml">("chain");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [mixedPort, setMixedPort] = useState(43182);
  const [controllerPort, setControllerPort] = useState(43192);
  const [enableTun, setEnableTun] = useState(true);
  const [strictRoute, setStrictRoute] = useState(true);
  const [fullRawYaml, setFullRawYaml] = useState("");
  const [fullYamlNote, setFullYamlNote] = useState<string | null>(null);
  const fullYamlInputRef = useRef<HTMLInputElement | null>(null);

  const [relayName, setRelayName] = useState("中转服务器");
  const [relayProtocol, setRelayProtocol] = useState<"ss" | "trojan" | "vless" | "raw">("ss");
  const [relayServer, setRelayServer] = useState("");
  const [relayPort, setRelayPort] = useState(8443);
  const [relayCipher, setRelayCipher] = useState("aes-256-gcm");
  const [relaySecret, setRelaySecret] = useState("");
  const [relayUdp, setRelayUdp] = useState(true);
  const [rawSnippet, setRawSnippet] = useState("");

  const [oneLineSocks, setOneLineSocks] = useState("");
  const [socksName, setSocksName] = useState("海外住宅出口");
  const [socksServer, setSocksServer] = useState("");
  const [socksPort, setSocksPort] = useState(21035);
  const [socksUser, setSocksUser] = useState("");
  const [socksPass, setSocksPass] = useState("");
  const [socksUdp, setSocksUdp] = useState(true);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [yamlImportNote, setYamlImportNote] = useState<string | null>(null);
  const yamlInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportYamlFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (!content.trim()) {
        setYamlImportNote("文件内容为空，请检查是否选对了 Clash 配置文件。");
        return;
      }
      setRelayProtocol("raw");
      setRawSnippet(content);
      const nameMatch = content.match(/^\s*-\s*name:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
      if (nameMatch?.[1]) {
        const detected = nameMatch[1].trim();
        setRelayName(detected);
        setYamlImportNote(`已导入节点「${detected}」（来自 ${file.name}），直接点下方「保存并生成安全配置」即可。`);
      } else {
        setYamlImportNote(`已导入 ${file.name}，直接点下方「保存并生成安全配置」即可。`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImportFullYamlFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (!content.trim()) {
        setFullYamlNote("文件内容为空，请检查是否选对了 Clash 配置文件。");
        return;
      }
      setFullRawYaml(content);
      const hasChain = content.includes("dialer-proxy:");
      setFullYamlNote(
        `已读取完整配置「${file.name}」${hasChain ? "（检测到链式代理 dialer-proxy，将完整保留）" : ""}，点下方「保存并生成安全配置」即可自动加固并接管。`
      );
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const relayEnabled = mode === "chain" || mode === "relay_only";
  const useSocksExit = mode === "chain" || mode === "socks_only";
  const useChain = mode === "chain";
  const isFullYaml = mode === "full_yaml";

  const handleParseOneLine = () => {
    const trimmed = oneLineSocks.trim();
    const parts = trimmed.split(":");
    if (parts.length === 4 && /^\d+$/.test(parts[1])) {
      setSocksServer(parts[0].trim());
      setSocksPort(Number(parts[1]));
      setSocksUser(parts[2].trim());
      setSocksPass(parts[3].trim());
      setParseFeedback("已自动填好地址、端口、账号和密码（仅保存在你本机）。");
    } else {
      setParseFeedback("请按「IP:端口:用户名:密码」的格式粘贴（中间用英文冒号分隔）。");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const req: ManagedConfigRequest = {
      mixedPort,
      controllerPort,
      enableTun,
      strictRoute,
      relay: {
        enabled: relayEnabled,
        name: relayName,
        protocol: relayProtocol,
        server: relayServer,
        port: relayPort,
        cipher: relayCipher,
        passwordOrUuid: relaySecret,
        udp: relayUdp,
        rawYamlSnippet: relayProtocol === "raw" ? rawSnippet : undefined,
      },
      socksExit: useSocksExit
        ? {
            name: socksName,
            server: socksServer,
            port: socksPort,
            username: socksUser,
            password: socksPass,
            udp: socksUdp,
          }
        : null,
      useChain,
      fullRawYaml: isFullYaml ? fullRawYaml : undefined,
    };
    await onGenerateConfig(req);
  };

  return (
    <div className="fade-step space-y-5">
      <div>
        <div className="text-xs font-semibold text-accent">第 2 步（共 6 步）</div>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
          填入你的网络节点并启动代理
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          你只需要填节点信息，软件会自动帮你配好<strong>防国内解析泄露、关闭 IPv6、全电脑接管</strong>，不用再手动改配置文件。
        </p>
      </div>

      {/* Managed Core Simple Strip */}
      <div className="panel-card-strong rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  mihomoStatus?.managedRunning && mihomoStatus.controllerReachable
                    ? "bg-ok"
                    : mihomoStatus?.binaryFound
                      ? "bg-warn"
                      : "bg-fail"
                }`}
              />
              <span className="text-sm font-bold text-ink">内置代理核心</span>
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">
                {mihomoStatus?.managedRunning ? "运行中" : "未启动"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {mihomoStatus?.message || "填好下方节点、保存配置后，点右侧「启动代理」即可。"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-surface-muted bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </button>
            {!mihomoStatus?.managedRunning ? (
              <button
                type="button"
                onClick={() => onStartMihomo(mixedPort, controllerPort)}
                disabled={busy || !mihomoStatus?.binaryFound}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ok px-4 py-2 text-xs font-semibold text-white transition hover:bg-ok/90 disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                启动代理
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopMihomo}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-fail px-4 py-2 text-xs font-semibold text-white transition hover:bg-fail/90 disabled:opacity-45"
              >
                <Square className="h-3.5 w-3.5" />
                停止代理
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4-Scenario Selector */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-ink">
          先选一下你手头有哪些代理资源（选完后下面只显示你需要填的项）：
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              id: "chain" as const,
              title: "普通节点 + 住宅出口",
              badge: "最稳推荐",
              desc: "先用机场/VPS加密提速，再走干净的海外住宅 IP 访问 Claude。",
            },
            {
              id: "full_yaml" as const,
              title: "导入完整 Clash YAML",
              badge: "整份导入",
              desc: "已有配好的单节点/多节点/链式 YAML？整份一键导入，自动加固防漏。",
            },
            {
              id: "relay_only" as const,
              title: "只有一个节点 / 自建 VPS",
              badge: "单节点",
              desc: "适合已有干净的独享 VPS 或专用机场节点，不额外挂住宅出口。",
            },
            {
              id: "socks_only" as const,
              title: "只有一个住宅代理",
              badge: "直连模式",
              desc: "适合国内可以直接连上该住宅代理（IP:端口:账号:密码）的情况。",
            },
          ].map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-accent bg-accent-soft/60 shadow-sm"
                    : "border-surface-muted bg-white hover:border-ink/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-bold ${active ? "text-accent" : "text-ink"}`}>
                    {item.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      active ? "bg-accent text-white" : "bg-surface-muted text-ink-muted"
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Node Configuration Form */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          {/* Full Clash YAML Import Card */}
          {isFullYaml && (
            <div className="panel-card rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <FileCode2 className="h-4 w-4 text-accent" />
                  整份导入已有 Clash / Mihomo 配置文件
                </div>
                <div>
                  <input
                    ref={fullYamlInputRef}
                    type="file"
                    accept=".yaml,.yml,.txt"
                    onChange={handleImportFullYamlFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fullYamlInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent bg-accent px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-accent/90"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    选择本地 .yaml 文件
                  </button>
                </div>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                完整保留你文件里的 <code>proxies</code>、<code>dialer-proxy</code> 链式代理与分组；保存时软件会自动改用冷门端口 <code>{mixedPort}</code>（避开 7890/7897）、强制开启托管 TUN、防国内 DNS 泄露，并自动拦截 IPv6 / QUIC / WebRTC STUN。
              </p>

              {fullYamlNote && (
                <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs font-medium text-ok">
                  {fullYamlNote}
                </div>
              )}

              <div className="mt-3">
                <label className="block text-xs text-ink-muted">
                  或直接粘贴完整 YAML 内容（仅保存在你本机）：
                </label>
                <textarea
                  rows={8}
                  value={fullRawYaml}
                  onChange={(e) => setFullRawYaml(e.target.value)}
                  placeholder={"proxies:\n  - name: ...\nproxy-groups:\n  - name: ...\nrules:\n  - MATCH,..."}
                  className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 p-3 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Relay Card */}
          {relayEnabled && (
            <div className="panel-card rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Shield className="h-4 w-4 text-accent" />
                  {mode === "chain"
                    ? "第 1 跳：中转服务器（机场节点或 VPS）"
                    : "你的节点 / 自建 VPS 信息"}
                </div>
                <div>
                  <input
                    ref={yamlInputRef}
                    type="file"
                    accept=".yaml,.yml,.txt"
                    onChange={handleImportYamlFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => yamlInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent bg-accent-soft/70 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent hover:text-white"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    一键导入 Clash YAML
                  </button>
                </div>
              </div>

              {yamlImportNote && (
                <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs font-medium text-ok">
                  {yamlImportNote}
                </div>
              )}

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-ink-muted">节点名称</label>
                  <input
                    value={relayName}
                    onChange={(e) => setRelayName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 text-xs focus:border-ink focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-ink-muted">连接协议</label>
                  <select
                    value={relayProtocol}
                    onChange={(e) =>
                      setRelayProtocol(e.target.value as "ss" | "trojan" | "vless" | "raw")
                    }
                    className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 text-xs focus:border-ink focus:bg-white focus:outline-none"
                  >
                    <option value="ss">Shadowsocks</option>
                    <option value="trojan">Trojan</option>
                    <option value="vless">VLESS</option>
                    <option value="raw">手动粘贴配置片段（适合 Clash 复杂节点）</option>
                  </select>
                </div>

                {relayProtocol === "raw" ? (
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-ink-muted">粘贴原 Clash 配置文件里 proxies: 下的一条节点</label>
                    <textarea
                      rows={4}
                      value={rawSnippet}
                      onChange={(e) => setRawSnippet(e.target.value)}
                      placeholder={'  - name: "中转服务器"\n    type: vless\n    server: ...'}
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 p-3 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs text-ink-muted">服务器 IP 或域名</label>
                      <input
                        value={relayServer}
                        onChange={(e) => setRelayServer(e.target.value)}
                        placeholder="例如 203.0.113.10"
                        className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-ink-muted">端口号</label>
                      <input
                        type="number"
                        value={relayPort}
                        onChange={(e) => setRelayPort(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                      />
                    </div>
                    {relayProtocol === "ss" && (
                      <div>
                        <label className="block text-xs text-ink-muted">加密方式</label>
                        <input
                          value={relayCipher}
                          onChange={(e) => setRelayCipher(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                    <div className={relayProtocol === "ss" ? "" : "sm:col-span-2"}>
                      <label className="block text-xs text-ink-muted">
                        {relayProtocol === "vless" ? "连接密钥 (UUID)" : "连接密码"}
                      </label>
                      <input
                        type="password"
                        value={relaySecret}
                        onChange={(e) => setRelaySecret(e.target.value)}
                        placeholder="仅存在你本机，不上传"
                        className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Residential Exit Card */}
          {useSocksExit && (
            <div className="panel-card rounded-xl p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Link2 className="h-4 w-4 text-accent" />
                  {mode === "chain"
                    ? "第 2 跳：海外住宅出口（最终给 Claude 看到的干净 IP）"
                    : "海外住宅代理信息（直连出口）"}
                </div>
              </div>

              <div className="mt-3.5 space-y-3">
                <div>
                  <label className="block text-xs text-ink-muted">
                    快速粘贴一整行代理（格式：IP:端口:用户名:密码）
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="password"
                      value={oneLineSocks}
                      onChange={(e) => setOneLineSocks(e.target.value)}
                      placeholder="把商家给的一整行粘到这里点解析"
                      className="w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleParseOneLine}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      自动拆分
                    </button>
                  </div>
                  {parseFeedback && <p className="mt-1 text-xs text-accent">{parseFeedback}</p>}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs text-ink-muted">出口名称</label>
                    <input
                      value={socksName}
                      onChange={(e) => setSocksName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted">出口 IP 地址</label>
                    <input
                      value={socksServer}
                      onChange={(e) => setSocksServer(e.target.value)}
                      placeholder="自动填入或手填"
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted">端口</label>
                    <input
                      type="number"
                      value={socksPort}
                      onChange={(e) => setSocksPort(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted">用户名</label>
                    <input
                      value={socksUser}
                      onChange={(e) => setSocksUser(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-ink-muted">密码</label>
                    <input
                      type="password"
                      value={socksPass}
                      onChange={(e) => setSocksPass(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-surface-muted bg-canvas/50 px-3 py-2 font-mono text-xs focus:border-ink focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {mode === "chain" && (
                  <p className="rounded-lg bg-ok-soft/70 px-3 py-2 text-xs text-ok">
                    已自动开启双跳串联：流量会先经「中转服务器」加密提速，再从「海外住宅出口」访问 Claude。
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Collapsible Advanced Options */}
          <div className="panel-card rounded-xl p-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <span>高级网络选项（默认已按最稳方案配好，普通用户不用改）</span>
              {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showAdvanced && (
              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-surface-muted pt-3 text-xs text-ink-muted">
                <label className="flex items-center gap-1.5">
                  本地代理端口
                  <input
                    type="number"
                    value={mixedPort}
                    onChange={(e) => setMixedPort(Number(e.target.value))}
                    className="w-20 rounded border border-surface-muted bg-canvas px-2 py-1 font-mono text-xs text-ink"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  控制端口
                  <input
                    type="number"
                    value={controllerPort}
                    onChange={(e) => setControllerPort(Number(e.target.value))}
                    className="w-20 rounded border border-surface-muted bg-canvas px-2 py-1 font-mono text-xs text-ink"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={enableTun}
                    onChange={(e) => setEnableTun(e.target.checked)}
                    className="accent-accent"
                  />
                  全电脑接管
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={strictRoute}
                    onChange={(e) => setStrictRoute(e.target.checked)}
                    className="accent-accent"
                  />
                  严格防漏路由
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={relayUdp && socksUdp}
                    onChange={(e) => {
                      setRelayUdp(e.target.checked);
                      setSocksUdp(e.target.checked);
                    }}
                    className="accent-accent"
                  />
                  开启 UDP 转发
                </label>
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50"
              >
                <FileCode2 className="h-4 w-4" />
                保存并生成安全配置
              </button>
            </div>
          </div>
        </div>

        {/* Right Preview Card */}
        <div className="panel-card flex flex-col rounded-xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-ink">配置预览（密码已隐藏）</span>
            {configResult && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-0.5 text-xs font-semibold text-ok">
                <CheckCircle2 className="h-3.5 w-3.5" />
                已保存校验
              </span>
            )}
          </div>
          {configResult ? (
            <>
              {configResult.autoRestarted && (
                <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs font-semibold text-ok">
                  已自动重启内置代理并加载这份新配置，无需手动停止再启动！
                </div>
              )}
              <div className="mt-3 rounded-lg bg-accent-soft/70 px-3 py-2 text-xs font-medium text-accent">
                流量走向：{configResult.activeRouteSummary}
              </div>
              <pre className="mt-3 flex-1 overflow-auto rounded-lg bg-ink p-3.5 font-mono text-[11px] leading-relaxed text-[#E7E3D9]">
                {configResult.maskedYamlPreview}
              </pre>
            </>
          ) : (
            <div className="mt-6 flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-surface-muted p-6 text-center text-xs text-ink-muted">
              <FileCode2 className="h-8 w-8 text-ink-muted/60" />
              <p className="mt-2 font-semibold text-ink">填好左侧节点后点「保存并生成安全配置」</p>
              <p className="mt-1.5 leading-relaxed">
                生成时会自动帮你关闭 IPv6、拦截国内解析、开启全电脑接管，密码和地址都不会明文显示。
              </p>
            </div>
          )}
        </div>
      </form>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onPrev}
          className="rounded-lg border border-surface-muted bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          ← 上一步
        </button>
        <button
          type="button"
          onClick={onNext}
          className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90"
        >
          下一步：检测网络防漏 →
        </button>
      </div>
    </div>
  );
};
