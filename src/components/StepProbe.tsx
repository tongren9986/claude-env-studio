import React from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  ExternalLink,
  PowerOff,
  Radio,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { LayerVerdict, NetworkProbeReport, WebRtcBridgeInfo, WebRtcResult } from "../types";
import { isTauriRuntime } from "../lib/tauriBridge";

interface Props {
  probeReport: NetworkProbeReport | null;
  webrtcBridge: WebRtcBridgeInfo | null;
  webrtcResult: WebRtcResult | null;
  failureDrillResult: LayerVerdict | null;
  loading: boolean;
  onRunProbe: () => Promise<void>;
  onRunFailureDrill: () => Promise<void>;
  onStartWebRtc: () => Promise<void>;
  onPollWebRtc: () => Promise<void>;
  onSimulatePreviewWebRtc: () => void;
  onPrev: () => void;
  onNext: () => void;
}

const friendlyLabel = (id: string, fallback: string) => {
  const map: Record<string, string> = {
    tun: "全电脑流量接管",
    exit_ipv4: "网络出口一致性",
    ipv6_probe: "IPv6 防泄露检查",
    dns: "网址解析防泄露",
    udp_stun: "底层通道一致性",
    webrtc: "浏览器防漏测试",
    failure_drill: "断代理自动断网测试",
  };
  return map[id] || fallback;
};

const statusLabel = (status: string) => {
  switch (status) {
    case "pass":
      return { text: "通过", cls: "bg-ok-soft text-ok" };
    case "fail":
      return { text: "有问题", cls: "bg-fail-soft text-fail" };
    case "not_run":
      return { text: "待测试", cls: "bg-surface-muted text-ink-muted" };
    default:
      return { text: "待确认", cls: "bg-warn-soft text-warn" };
  }
};

export const StepProbe: React.FC<Props> = ({
  probeReport,
  webrtcBridge,
  webrtcResult,
  failureDrillResult,
  loading,
  onRunProbe,
  onRunFailureDrill,
  onStartWebRtc,
  onPollWebRtc,
  onSimulatePreviewWebRtc,
  onPrev,
  onNext,
}) => {
  return (
    <div className="fade-step space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-accent">第 3 步（共 6 步）</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            检测网络是否干净、不漏真实地址
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            一键检查出口国家、有没有漏出国内网络和 IPv6，全程只连公共检测站，<strong>绝不接触 Claude</strong>。
          </p>
        </div>

        <button
          onClick={onRunProbe}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/90 disabled:opacity-50"
        >
          <Activity className={`h-4 w-4 ${loading ? "animate-pulse" : ""}`} />
          {loading ? "正在检测..." : "一键检测网络"}
        </button>
      </div>

      {/* Plain-English Exit Summary */}
      {probeReport && (
        <div className="panel-card-strong rounded-2xl p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <div className="text-xs text-ink-muted">当前出口地区</div>
              <div className="mt-1 text-base font-bold text-ink">
                {[probeReport.exitCountry, probeReport.exitRegion, probeReport.exitCity]
                  .filter(Boolean)
                  .join(" · ") || "未获取到"}
              </div>
              <div className="truncate text-xs text-ink-muted">
                运营商：{probeReport.exitOrg || "未知"}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">出口所在时区</div>
              <div className="mt-1 font-mono text-sm font-bold text-ink">
                {probeReport.exitTimezone || "未知"}
              </div>
              <div className="text-xs text-ink-muted">下一步会帮你核对电脑时区</div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">检测结论</div>
              <div className="mt-1">
                <span
                  className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
                    probeReport.overallStatus === "established"
                      ? "bg-ok-soft text-ok"
                      : probeReport.overallStatus === "violated"
                        ? "bg-fail-soft text-fail"
                        : "bg-warn-soft text-warn"
                  }`}
                >
                  {probeReport.overallStatus === "established"
                    ? "全部通过"
                    : probeReport.overallStatus === "violated"
                      ? "发现风险项，需先处理"
                      : "基础项已过，还差浏览器/断网测试"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Checklist Results */}
        <div className="panel-card rounded-xl p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">逐项检测结果</h3>
            <span className="text-xs text-ink-muted">隐私保护：不显示明文 IP</span>
          </div>

          {!probeReport ? (
            <div className="mt-6 rounded-lg border border-dashed border-surface-muted p-8 text-center text-xs text-ink-muted">
              点击右上角「一键检测网络」，几秒钟即可看到所有项目的红绿灯结果。
            </div>
          ) : (
            <div className="mt-3 divide-y divide-surface-muted">
              {probeReport.layers.map((layer) => {
                const badge = statusLabel(layer.status);
                return (
                  <div key={layer.id} className="flex items-start justify-between gap-4 py-3">
                    <div className="flex items-start gap-2.5">
                      {layer.status === "pass" ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                      ) : layer.status === "fail" ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-fail" />
                      ) : (
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                      )}
                      <div>
                        <div className="text-sm font-semibold text-ink">
                          {friendlyLabel(layer.id, layer.label)}
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted">{layer.summary}</div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Real Browser Check */}
        <div className="space-y-4 lg:col-span-5">
          <div className="panel-card rounded-xl p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Radio className="h-4 w-4 text-accent" />
              用你的浏览器测一次防漏
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              点下面按钮生成一个本机测试网页，在你平时登 Claude 的浏览器里打开并点“开始”，结果会自动传回这里。
            </p>

            <div className="mt-3.5 flex flex-wrap gap-2">
              <button
                onClick={onStartWebRtc}
                className="rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink/90"
              >
                生成浏览器测试页
              </button>
              {webrtcBridge?.running && (
                <button
                  onClick={onPollWebRtc}
                  className="rounded-lg border border-ink px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  读取测试结果
                </button>
              )}
              {!isTauriRuntime() && webrtcBridge?.running && (
                <button
                  onClick={onSimulatePreviewWebRtc}
                  className="rounded-lg bg-accent-soft px-3 py-2 text-xs font-semibold text-accent"
                >
                  模拟测试通过
                </button>
              )}
            </div>

            {webrtcBridge?.url && (
              <div className="mt-3 rounded-lg border border-surface-muted bg-canvas p-3">
                <div className="text-xs text-ink-muted">请在你的浏览器里打开下面链接：</div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-xs font-semibold text-accent">
                    {webrtcBridge.url}
                  </code>
                  <a
                    href={webrtcBridge.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink hover:text-accent"
                  >
                    打开 <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            {webrtcResult && (
              <div className="mt-3 rounded-lg border border-ok/30 bg-ok-soft/60 p-3 text-xs">
                <div className="font-semibold text-ok">浏览器测试已回传（通过）</div>
                <p className="mt-1 text-ink">{webrtcResult.summary}</p>
              </div>
            )}
          </div>

          {/* Real Failure Drill Card */}
          <div className="panel-card rounded-xl p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <PowerOff className="h-4 w-4 text-accent" />
              测一次断代理自动断网
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              点击后软件会自动<strong>暂停代理 3 秒</strong>，测试电脑是否彻底断网无直连，测完立刻自动恢复代理。
              <span className="text-ink">（建议先在第 5 步开启防断线保护后再测）</span>
            </p>
            <div className="mt-3">
              <button
                onClick={onRunFailureDrill}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                <PowerOff className="h-3.5 w-3.5" />
                {loading ? "正在暂停测试并恢复..." : "一键测断代理防漏"}
              </button>
            </div>
            {failureDrillResult && (
              <div
                className={`mt-3 rounded-lg border p-3 text-xs ${
                  failureDrillResult.status === "pass"
                    ? "border-ok/30 bg-ok-soft/60 text-ok"
                    : "border-fail/30 bg-fail-soft text-fail"
                }`}
              >
                <div className="font-semibold">
                  {failureDrillResult.status === "pass" ? "断网演练通过" : "断网演练未通过"}
                </div>
                <p className="mt-1 text-ink">{failureDrillResult.summary}</p>
              </div>
            )}
          </div>

          <div className="panel-card rounded-xl p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <ShieldCheck className="h-4 w-4 text-ok" />
              登录前的最终人工检查
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              全部变绿且时区改好后，由你本人在浏览器打开{" "}
              <a
                href="https://ip.net.coffee/claude/"
                target="_blank"
                rel="noreferrer"
                className="font-mono font-semibold text-accent underline"
              >
                ip.net.coffee/claude
              </a>{" "}
              确认除“语言”外全绿即可（测完按 <kbd className="rounded border px-1 font-mono">Ctrl+H</kbd> 删掉浏览记录）。
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          onClick={onPrev}
          className="rounded-lg border border-surface-muted bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          ← 上一步
        </button>
        <button
          onClick={onNext}
          className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90"
        >
          下一步：时区与旧记录 →
        </button>
      </div>
    </div>
  );
};
