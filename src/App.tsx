import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Cpu,
  HardDrive,
  Lock,
  Network,
  Power,
  ShieldCheck,
} from "lucide-react";
import { isTauriRuntime, studioApi } from "./lib/tauriBridge";
import type {
  AuditReport,
  KillswitchStatus,
  LayerVerdict,
  ManagedConfigRequest,
  ManagedConfigResult,
  MarkdownExportResult,
  MihomoRuntimeStatus,
  NetworkProbeReport,
  ResidualInventory,
  WebRtcBridgeInfo,
  WebRtcResult,
} from "./types";
import { StepAudit } from "./components/StepAudit";
import { StepMihomo } from "./components/StepMihomo";
import { StepProbe } from "./components/StepProbe";
import { StepHygiene } from "./components/StepHygiene";
import { StepKillswitch } from "./components/StepKillswitch";
import { StepChecklist } from "./components/StepChecklist";

type StepId = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS: Array<{
  id: StepId;
  code: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  { id: 1, code: "1", title: "检查电脑", subtitle: "看清本机现状", icon: <Cpu className="h-4 w-4" /> },
  { id: 2, code: "2", title: "配置网络节点", subtitle: "填入代理并启动", icon: <Network className="h-4 w-4" /> },
  { id: 3, code: "3", title: "检测网络防漏", subtitle: "确认出口干净", icon: <Activity className="h-4 w-4" /> },
  { id: 4, code: "4", title: "时区与旧记录", subtitle: "对齐时间 · 备份聊天", icon: <HardDrive className="h-4 w-4" /> },
  { id: 5, code: "5", title: "防断线直连", subtitle: "断代理自动断网", icon: <Lock className="h-4 w-4" /> },
  { id: 6, code: "6", title: "注册与订阅", subtitle: "按清单安全开通", icon: <ClipboardCheck className="h-4 w-4" /> },
];

export default function App() {
  const [step, setStep] = useState<StepId>(1);
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [audit, setAudit] = useState<AuditReport | null>(null);
  const [mihomoStatus, setMihomoStatus] = useState<MihomoRuntimeStatus | null>(null);
  const [configResult, setConfigResult] = useState<ManagedConfigResult | null>(null);
  const [probeReport, setProbeReport] = useState<NetworkProbeReport | null>(null);
  const [webrtcBridge, setWebRtcBridge] = useState<WebRtcBridgeInfo | null>(null);
  const [webrtcResult, setWebRtcResult] = useState<WebRtcResult | null>(null);
  const [failureDrillResult, setFailureDrillResult] = useState<LayerVerdict | null>(null);
  const [inventory, setInventory] = useState<ResidualInventory | null>(null);
  const [exportResult, setExportResult] = useState<MarkdownExportResult | null>(null);
  const [killswitch, setKillswitch] = useState<KillswitchStatus | null>(null);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [exitBusy, setExitBusy] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);

  const inTauri = isTauriRuntime();

  useEffect(() => {
    studioApi
      .getMihomoStatus()
      .then(setMihomoStatus)
      .catch(() => {});
    studioApi
      .getKillswitchStatus()
      .then(setKillswitch)
      .catch(() => {});
  }, []);

  const triggerSmartExit = async () => {
    try {
      const [ks, ms] = await Promise.all([
        studioApi.getKillswitchStatus(),
        studioApi.getMihomoStatus(),
      ]);
      setKillswitch(ks);
      setMihomoStatus(ms);
      const hasProtection = ks.state !== "off";
      const hasProxy = ms.managedRunning || ms.controllerReachable;
      if (!hasProtection && !hasProxy) {
        await studioApi.exitApp(false, false);
      } else {
        setExitError(null);
        setExitModalOpen(true);
      }
    } catch {
      setExitError(null);
      setExitModalOpen(true);
    }
  };

  useEffect(() => {
    if (!inTauri) return;
    let unlisten: (() => void) | null = null;
    listen("close-requested", () => {
      void triggerSmartExit();
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [inTauri]);

  const handleConfirmExit = async (stopProxy: boolean, disableProtection: boolean) => {
    setExitError(null);
    setExitBusy(true);
    try {
      await studioApi.exitApp(stopProxy, disableProtection);
    } catch (e) {
      setExitError(e instanceof Error ? e.message : String(e));
      setExitBusy(false);
    }
  };

  const runSafe = async (fn: () => Promise<void>) => {
    setErrorBanner(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRunAudit = () =>
    runSafe(async () => {
      const res = await studioApi.runPreflightAudit();
      setAudit(res);
    });

  const handleAlignTimezone = (ianaTz: string) =>
    runSafe(async () => {
      const updatedAudit = await studioApi.alignSystemTimezone(ianaTz);
      setAudit(updatedAudit);
    });

  const handleGenerateConfig = (req: ManagedConfigRequest) =>
    runSafe(async () => {
      const res = await studioApi.generateMihomoConfig(req);
      setConfigResult(res);
      const st = await studioApi.getMihomoStatus();
      setMihomoStatus(st);
    });

  const handleStartMihomo = (mixedPort: number, controllerPort: number) =>
    runSafe(async () => {
      const st = await studioApi.startMihomo(mixedPort, controllerPort);
      setMihomoStatus(st);
    });

  const handleStopMihomo = () =>
    runSafe(async () => {
      const st = await studioApi.stopMihomo();
      setMihomoStatus(st);
    });

  const handleRefreshMihomo = () =>
    runSafe(async () => {
      const st = await studioApi.getMihomoStatus();
      setMihomoStatus(st);
    });

  const handleRunProbe = () =>
    runSafe(async () => {
      const port = mihomoStatus?.mixedPort ?? 17897;
      const res = await studioApi.runNetworkProbe(port, "cn");
      setProbeReport(res);
    });

  const handleRunFailureDrill = () =>
    runSafe(async () => {
      const verdict = await studioApi.runFailureDrill();
      setFailureDrillResult(verdict);
      const st = await studioApi.getMihomoStatus();
      setMihomoStatus(st);
      const updated = await studioApi.runNetworkProbe(st.mixedPort ?? 17897, "cn");
      setProbeReport(updated);
    });

  const handleRefreshKillswitch = () =>
    runSafe(async () => {
      const ks = await studioApi.getKillswitchStatus();
      setKillswitch(ks);
    });

  const handleEnableKillswitch = () =>
    runSafe(async () => {
      const ks = await studioApi.enableKillswitch();
      setKillswitch(ks);
    });

  const handleConfirmKillswitchKeep = () =>
    runSafe(async () => {
      const ks = await studioApi.confirmKillswitchKeep();
      setKillswitch(ks);
    });

  const handleDisableKillswitch = (force = false) =>
    runSafe(async () => {
      const ks = await studioApi.disableKillswitch(force);
      setKillswitch(ks);
    });

  const handleStartWebRtc = () =>
    runSafe(async () => {
      const info = await studioApi.startWebRtcBridge(300);
      setWebRtcBridge(info);
    });

  const handlePollWebRtc = () =>
    runSafe(async () => {
      const res = await studioApi.getWebRtcResult();
      setWebRtcResult(res);
      if (res && probeReport) {
        const updated = await studioApi.runNetworkProbe(mihomoStatus?.mixedPort ?? 17897, "cn");
        setProbeReport(updated);
      }
    });

  const handleSimulatePreviewWebRtc = () => {
    const res = studioApi.simulatePreviewWebRtcPass();
    setWebRtcResult(res);
  };

  const handleScanResiduals = () =>
    runSafe(async () => {
      const inv = await studioApi.scanLocalResiduals();
      setInventory(inv);
    });

  const handleExportSession = (jsonlPath: string) =>
    runSafe(async () => {
      const res = await studioApi.exportSessionMarkdown(jsonlPath);
      setExportResult(res);
    });

  // Compute step completion booleans for visual progress
  const stepDone: Record<StepId, boolean> = {
    1: audit !== null,
    2: Boolean(configResult && mihomoStatus?.managedRunning),
    3: Boolean(probeReport && probeReport.layers.filter((l) => l.status === "pass").length >= 5),
    4: inventory !== null,
    5: Boolean(
      killswitch?.state === "active" ||
        (audit &&
          audit.firewallProfiles.length === 3 &&
          audit.firewallProfiles.every((p) => p.enabled && p.defaultOutbound === "Block")),
    ),
    6: false,
  };

  // Dynamic plain-language guidance telling the user exactly what to do right now
  const getNextGuidance = (): { text: string; targetStep?: StepId; actionLabel?: string } => {
    if (!audit) {
      return {
        text: "欢迎使用！整个流程共 6 步，按顺序点下去就行。先在第 1 步点「开始检查电脑」，了解本机现状。",
        targetStep: 1,
        actionLabel: step !== 1 ? "回到第 1 步" : undefined,
      };
    }
    if (!configResult) {
      return {
        text: "电脑体检已完成。下一步去第 2 步填入你的代理节点，生成干净配置。",
        targetStep: 2,
        actionLabel: step !== 2 ? "去第 2 步" : undefined,
      };
    }
    if (!mihomoStatus?.managedRunning) {
      return {
        text: "代理配置已生成。请在第 2 步点击「启动代理」，让全电脑流量走新节点。",
        targetStep: 2,
        actionLabel: step !== 2 ? "去第 2 步" : undefined,
      };
    }
    if (!probeReport) {
      return {
        text: "代理已启动！现在去第 3 步做一次全面检测，确认出口地区正确且没有任何泄露。",
        targetStep: 3,
        actionLabel: step !== 3 ? "去第 3 步" : undefined,
      };
    }
    if (!inventory) {
      return {
        text: "网络检测已出结果。下一步去第 4 步核对系统时区，并备份/检查旧账号残留。",
        targetStep: 4,
        actionLabel: step !== 4 ? "去第 4 步" : undefined,
      };
    }
    return {
      text: "环境准备基本就绪！最后查看第 5 步防断线保护，并按第 6 步人工清单安全注册与订阅。",
      targetStep: 6,
      actionLabel: step !== 6 ? "去第 6 步清单" : undefined,
    };
  };

  const guidance = getNextGuidance();
  const completedSteps = [1, 2, 3, 4, 5].filter((i) => stepDone[i as StepId]).length;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between border-b border-[#D8D2C5] bg-white/95 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white shadow-sm">
            <ShieldCheck className="h-5 w-5 text-[#E89B7C]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-ink">
                Claude Env Studio
              </span>
              <span className="rounded bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                Windows 引导版
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              6 步搭好干净、稳定的 Claude 使用环境
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {!inTauri && (
            <span className="rounded-full border border-warn/40 bg-warn-soft px-3 py-1 text-xs font-semibold text-warn">
              界面预览模式（模拟数据）
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-xs font-semibold text-ok">
            <CheckCircle2 className="h-3.5 w-3.5" />
            准备期间不连 Claude
          </span>
          {inTauri && (
            <button
              type="button"
              onClick={() => void triggerSmartExit()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-muted bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <Power className="h-3.5 w-3.5 text-fail" />
              安全退出
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workbench */}
      <div className="flex min-h-0 flex-1">
        {/* Left Step Rail */}
        <aside className="flex w-64 shrink-0 flex-col justify-between border-r border-[#D8D2C5] bg-[#EFECE4]/75 p-4">
          <div>
            <div className="mb-3 px-2">
              <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>总体进度</span>
                <span className="font-mono text-ink">{completedSteps} / 5 项准备</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-ok transition-all duration-300"
                  style={{ width: `${(completedSteps / 5) * 100}%` }}
                />
              </div>
            </div>

            <nav className="space-y-1.5">
              {STEPS.map((s) => {
                const active = step === s.id;
                const done = stepDone[s.id];
                return (
                  <button
                    key={s.id}
                    onClick={() => setStep(s.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      active
                        ? "bg-ink text-white shadow-sm"
                        : "text-ink hover:bg-white/85"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                        active
                          ? "bg-accent text-white"
                          : done
                            ? "bg-ok-soft text-ok"
                            : "bg-surface-muted text-ink-muted"
                      }`}
                    >
                      {done && !active ? <Check className="h-4 w-4" /> : s.code}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{s.title}</div>
                      <div
                        className={`truncate text-[11px] ${
                          active ? "text-white/75" : "text-ink-muted"
                        }`}
                      >
                        {s.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Simple Status Card */}
          <div className="rounded-xl border border-[#D8D2C5] bg-white p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink-muted">内置代理状态</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  mihomoStatus?.managedRunning ? "text-ok" : "text-ink-muted"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    mihomoStatus?.managedRunning ? "bg-ok" : "bg-ink-muted/40"
                  }`}
                />
                {mihomoStatus?.managedRunning ? "运行中" : "未启动"}
              </span>
            </div>
            <div className="mt-1.5 truncate text-[11px] text-ink-muted">
              出口：{probeReport?.exitCountry ? `${probeReport.exitCountry} · ${probeReport.exitCity || ""}` : "待检测"}
            </div>
          </div>
        </aside>

        {/* Right Active Step Stage */}
        <main className="min-w-0 flex-1 overflow-y-auto px-8 py-6">
          <div className="mx-auto max-w-4xl space-y-5">
            {/* Persistent Smart Guidance Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft/65 px-4 py-3">
              <div className="flex items-center gap-2.5 text-sm text-ink">
                <Compass className="h-4 w-4 shrink-0 text-accent" />
                <span>{guidance.text}</span>
              </div>
              {guidance.targetStep && guidance.actionLabel && (
                <button
                  onClick={() => setStep(guidance.targetStep!)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent/90"
                >
                  {guidance.actionLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {errorBanner && (
              <div className="flex items-center justify-between rounded-xl border border-fail/30 bg-fail-soft px-4 py-3 text-xs font-medium text-fail">
                <span>提示：{errorBanner}</span>
                <button
                  onClick={() => setErrorBanner(null)}
                  className="ml-4 font-semibold underline"
                >
                  关闭
                </button>
              </div>
            )}

            {step === 1 && (
              <StepAudit
                audit={audit}
                loading={busy}
                onRunAudit={handleRunAudit}
                onNext={() => setStep(2)}
              />
            )}
            {step === 2 && (
              <StepMihomo
                mihomoStatus={mihomoStatus}
                configResult={configResult}
                busy={busy}
                onGenerateConfig={handleGenerateConfig}
                onStartMihomo={handleStartMihomo}
                onStopMihomo={handleStopMihomo}
                onRefreshStatus={handleRefreshMihomo}
                onPrev={() => setStep(1)}
                onNext={() => setStep(3)}
              />
            )}
            {step === 3 && (
              <StepProbe
                probeReport={probeReport}
                webrtcBridge={webrtcBridge}
                webrtcResult={webrtcResult}
                failureDrillResult={failureDrillResult}
                loading={busy}
                onRunProbe={handleRunProbe}
                onRunFailureDrill={handleRunFailureDrill}
                onStartWebRtc={handleStartWebRtc}
                onPollWebRtc={handlePollWebRtc}
                onSimulatePreviewWebRtc={handleSimulatePreviewWebRtc}
                onPrev={() => setStep(2)}
                onNext={() => setStep(4)}
              />
            )}
            {step === 4 && (
              <StepHygiene
                audit={audit}
                probe={probeReport}
                inventory={inventory}
                exportResult={exportResult}
                busy={busy}
                onAlignTimezone={handleAlignTimezone}
                onScanResiduals={handleScanResiduals}
                onExportSession={handleExportSession}
                onPrev={() => setStep(3)}
                onNext={() => setStep(5)}
              />
            )}
            {step === 5 && (
              <StepKillswitch
                killswitch={killswitch}
                busy={busy}
                onRefresh={handleRefreshKillswitch}
                onEnable={handleEnableKillswitch}
                onConfirmKeep={handleConfirmKillswitchKeep}
                onDisable={handleDisableKillswitch}
                onGoToProbe={() => setStep(3)}
                onPrev={() => setStep(4)}
                onNext={() => setStep(6)}
              />
            )}
            {step === 6 && <StepChecklist onPrev={() => setStep(5)} />}
          </div>
        </main>
      </div>

      {/* Smart Exit Modal when Proxy or Killswitch Protection is ON */}
      {exitModalOpen && (() => {
        const protectionOn = killswitch != null && killswitch.state !== "off";
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-[#D8D2C5] bg-white p-6 shadow-xl">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warn-soft text-warn">
                  <Power className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">
                    {protectionOn
                      ? "防断线保护当前仍开启，准备如何退出？"
                      : "内置代理当前仍在运行，准备如何退出？"}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {protectionOn
                      ? "如果直接停掉代理而不关防火墙保护，电脑会立刻断网。请根据你接下来的打算二选一："
                      : "你可以让代理在后台继续运行，或者直接停止代理并恢复平时国内直连上网："}
                  </p>
                </div>
              </div>

              {exitError && (
                <div className="mt-4 rounded-lg border border-fail/30 bg-fail-soft p-3 text-xs font-medium text-fail">
                  {exitError}
                </div>
              )}

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={exitBusy}
                  onClick={() => handleConfirmExit(false, false)}
                  className="flex w-full flex-col rounded-xl border border-ok/40 bg-ok-soft/60 px-4 py-3 text-left transition hover:bg-ok-soft disabled:opacity-50"
                >
                  <span className="text-sm font-bold text-ok">
                    {protectionOn
                      ? "仅关闭窗口（后台继续保持代理与保护）"
                      : "仅关闭窗口（后台继续保持代理）"}
                  </span>
                  <span className="mt-0.5 text-xs text-ink-muted">
                    适合你接下来要正常使用 Claude，窗口关掉不占屏幕。
                  </span>
                </button>

                <button
                  type="button"
                  disabled={exitBusy}
                  onClick={() => handleConfirmExit(true, protectionOn)}
                  className="flex w-full flex-col rounded-xl border border-fail/30 bg-fail-soft/50 px-4 py-3 text-left transition hover:bg-fail-soft disabled:opacity-50"
                >
                  <span className="text-sm font-bold text-fail">
                    {exitBusy
                      ? "正在清理并退出..."
                      : protectionOn
                        ? "关闭保护 + 停止代理并退出（恢复国内直连）"
                        : "停止代理并退出（恢复国内直连）"}
                  </span>
                  <span className="mt-0.5 text-xs text-ink-muted">
                    适合用完 Claude 了，一键停止后台代理并恢复平时正常上网。
                  </span>
                </button>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  disabled={exitBusy}
                  onClick={() => setExitModalOpen(false)}
                  className="rounded-lg border border-surface-muted px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
