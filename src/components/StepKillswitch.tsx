import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import type { KillswitchStatus } from "../types";

interface Props {
  killswitch: KillswitchStatus | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onEnable: () => Promise<void>;
  onConfirmKeep: () => Promise<void>;
  onDisable: (force?: boolean) => Promise<void>;
  onGoToProbe: () => void;
  onPrev: () => void;
  onNext: () => void;
}

export const StepKillswitch: React.FC<Props> = ({
  killswitch,
  busy,
  onRefresh,
  onEnable,
  onConfirmKeep,
  onDisable,
  onGoToProbe,
  onPrev,
  onNext,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (killswitch?.state !== "armed_pending_keep" || !killswitch.fuseExpiresAt) {
      setSecondsLeft(null);
      return;
    }
    const expiresMs = Date.parse(killswitch.fuseExpiresAt);
    if (Number.isNaN(expiresMs)) return;

    const tick = () => {
      const diff = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [killswitch?.state, killswitch?.fuseExpiresAt]);

  const state = killswitch?.state ?? "off";
  const isProtected = state === "active" || state === "armed_pending_keep";

  return (
    <div className="fade-step space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-accent">第 5 步（共 6 步）</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            防断线直连保护（代理一断就自动断网）
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            防止代理闪退、重启或开机那几秒里，电脑偷偷用国内宽带直连 Claude。开启一次后重启电脑也会一直有效。
          </p>
        </div>

        <button
          onClick={onRefresh}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-surface-muted bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
          刷新状态
        </button>
      </div>

      {/* Admin notice if not elevated */}
      {killswitch && !killswitch.isAdmin && (
        <div className="flex items-start gap-3 rounded-xl border border-warn/40 bg-warn-soft p-4 text-xs text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">当前不是管理员权限，无法修改 Windows 防火墙</div>
            <p className="mt-0.5 text-ink">
              请关闭本软件，右键点击 <code className="font-mono">claude-env-studio.exe</code> 选择「以管理员身份运行」，再回来一键开启。
            </p>
          </div>
        </div>
      )}

      {/* Live Status & Action Card */}
      <div className="panel-card-strong rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                state === "active"
                  ? "bg-ok-soft text-ok"
                  : state === "armed_pending_keep"
                    ? "bg-warn-soft text-warn"
                    : "bg-surface-muted text-ink-muted"
              }`}
            >
              {isProtected ? <Lock className="h-6 w-6" /> : <Unlock className="h-6 w-6" />}
            </div>
            <div>
              <div className="text-base font-bold text-ink">
                当前状态：
                {state === "active"
                  ? "保护已正式开启（代理断开时自动断网）"
                  : state === "armed_pending_keep"
                    ? "已临时开启（等待你确认保留）"
                    : "保护未开启（当前允许普通直连）"}
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {killswitch?.message || "请先确认第 2 步内置代理正在运行，再点击下方按钮开启保护。"}
              </p>
            </div>
          </div>

          <span
            className={`rounded-full px-3.5 py-1 text-xs font-bold ${
              state === "active"
                ? "bg-ok-soft text-ok"
                : state === "armed_pending_keep"
                  ? "bg-warn-soft text-warn"
                  : "bg-surface-muted text-ink-muted"
            }`}
          >
            {state === "active"
              ? "保护生效中"
              : state === "armed_pending_keep"
                ? `待确认${secondsLeft !== null ? ` (${secondsLeft}s)` : ""}`
                : "未开启"}
          </span>
        </div>

        {/* Armed 180s Fuse Countdown Banner */}
        {state === "armed_pending_keep" && (
          <div className="mt-5 rounded-xl border border-warn/40 bg-warn-soft/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink">
                <div className="font-bold text-warn">
                  安全保险丝运行中{secondsLeft !== null ? `：剩余 ${secondsLeft} 秒` : ""}
                </div>
                <p className="mt-1 leading-relaxed text-ink-muted">
                  请现在随便打开一个海外网页确认网络正常。如果正常，点右侧<strong>「确认保留」</strong>；如果连不上网，什么都不用做（或点「立刻恢复」），系统会自动还原回原来的联网状态。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={onConfirmKeep}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ok px-4 py-2 text-xs font-bold text-white hover:bg-ok/90 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  网络正常，确认保留 (KEEP)
                </button>
                <button
                  onClick={() => onDisable(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-fail bg-white px-3.5 py-2 text-xs font-semibold text-fail hover:bg-fail-soft disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  立刻恢复
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {state === "off" && (
            <button
              onClick={onEnable}
              disabled={busy || (killswitch !== null && !killswitch.isAdmin)}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-45"
            >
              <Lock className="h-4 w-4" />
              {busy ? "正在配置防火墙..." : "开启防断线保护（带 180 秒防锁死保险）"}
            </button>
          )}

          {state === "active" && (
            <>
              <button
                onClick={() => onDisable(false)}
                disabled={busy || (killswitch !== null && !killswitch.isAdmin)}
                className="inline-flex items-center gap-2 rounded-lg border border-fail bg-white px-4 py-2.5 text-sm font-semibold text-fail transition hover:bg-fail-soft disabled:opacity-45"
              >
                <Unlock className="h-4 w-4" />
                {busy ? "正在关闭保护..." : "关闭保护（恢复正常直连）"}
              </button>
              <button
                onClick={onGoToProbe}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ok px-4 py-2.5 text-sm font-semibold text-white hover:bg-ok/90"
              >
                去第 3 步做「断代理自动断网测试」 →
              </button>
            </>
          )}
        </div>

        {/* Claude Running Warning */}
        {killswitch && killswitch.runningClaudeProcesses.length > 0 && state === "active" && (
          <div className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
            检测到后台正在运行：{killswitch.runningClaudeProcesses.join(", ")}。关闭保护前请先彻底退出 Claude，避免恢复直连时暴露国内 IP。
          </div>
        )}

        {/* 3 Windows Firewall Profiles */}
        {killswitch && killswitch.profiles.length > 0 && (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {killswitch.profiles.map((fp) => (
              <div key={fp.name} className="rounded-xl border border-surface-muted bg-canvas/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    {fp.name === "Domain" ? "域网络" : fp.name === "Private" ? "专用网络" : "公用网络"}
                  </span>
                  <CheckCircle2
                    className={`h-4 w-4 ${fp.defaultOutbound === "Block" ? "text-ok" : "text-ink-muted"}`}
                  />
                </div>
                <div className="mt-1.5 text-xs text-ink-muted">
                  当前策略：
                  <strong className="text-ink">
                    {fp.defaultOutbound === "Block" ? "拦截非代理直连" : "允许直连"}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Plain explanation of what it protects */}
      <div className="panel-card rounded-xl p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <Shield className="h-4 w-4 text-accent" />
          开启保护后的 3 个核心作用
        </div>
        <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-surface-muted bg-canvas/50 p-3.5 text-xs">
            <div className="font-bold text-ink">1. 代理闪退不露馅</div>
            <p className="mt-1 leading-relaxed text-ink-muted">
              代理软件一旦崩溃或手滑关掉，整台电脑立刻断网，后台开着的 Claude 不会把国内真实地址发出去。
            </p>
          </div>
          <div className="rounded-lg border border-surface-muted bg-canvas/50 p-3.5 text-xs">
            <div className="font-bold text-ink">2. 开机重启自动保持</div>
            <p className="mt-1 leading-relaxed text-ink-muted">
              开一次就长期生效，不用每次开机重新点。平时不用 Claude 需要直连时，先退出 Claude 再点「关闭保护」。
            </p>
          </div>
          <div className="rounded-lg border border-surface-muted bg-canvas/50 p-3.5 text-xs">
            <div className="font-bold text-ink">3. 防锁死 180 秒自动恢复</div>
            <p className="mt-1 leading-relaxed text-ink-muted">
              开启后有 3 分钟确认窗口：万一连不上网不用慌，不点确认系统会自动还原回原来的联网状态。
            </p>
          </div>
        </div>
      </div>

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
          下一步：安全注册与订阅清单 →
        </button>
      </div>
    </div>
  );
};
