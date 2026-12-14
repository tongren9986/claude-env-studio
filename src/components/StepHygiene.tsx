import React, { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FolderCheck,
  HardDrive,
  RefreshCw,
  Shield,
  Wand2,
} from "lucide-react";
import type {
  AuditReport,
  MarkdownExportResult,
  NetworkProbeReport,
  ResidualInventory,
} from "../types";

interface Props {
  audit: AuditReport | null;
  probe: NetworkProbeReport | null;
  inventory: ResidualInventory | null;
  exportResult: MarkdownExportResult | null;
  busy: boolean;
  onAlignTimezone: (ianaTz: string) => Promise<void>;
  onScanResiduals: () => Promise<void>;
  onExportSession: (jsonlPath: string) => Promise<void>;
  onPrev: () => void;
  onNext: () => void;
}

const IANA_TO_WIN_TZ: Record<string, string[]> = {
  "America/New_York": ["Eastern Standard Time"],
  "America/Detroit": ["Eastern Standard Time"],
  "America/Toronto": ["Eastern Standard Time"],
  "America/Indiana/Indianapolis": ["Eastern Standard Time"],
  "America/Chicago": ["Central Standard Time"],
  "America/Winnipeg": ["Central Standard Time"],
  "America/Denver": ["Mountain Standard Time"],
  "America/Edmonton": ["Mountain Standard Time"],
  "America/Phoenix": ["US Mountain Standard Time"],
  "America/Los_Angeles": ["Pacific Standard Time"],
  "America/Vancouver": ["Pacific Standard Time"],
  "America/Anchorage": ["Alaskan Standard Time"],
  "Pacific/Honolulu": ["Hawaiian Standard Time"],
  "Australia/Sydney": ["AUS Eastern Standard Time"],
  "Australia/Melbourne": ["AUS Eastern Standard Time"],
  "Australia/Canberra": ["AUS Eastern Standard Time"],
  "Australia/Brisbane": ["E. Australia Standard Time"],
  "Australia/Adelaide": ["Cen. Australia Standard Time"],
  "Australia/Perth": ["W. Australia Standard Time"],
  "Pacific/Auckland": ["New Zealand Standard Time"],
  "Asia/Tokyo": ["Tokyo Standard Time"],
  "Asia/Seoul": ["Korea Standard Time"],
  "Asia/Singapore": ["Singapore Standard Time"],
  "Asia/Kuala_Lumpur": ["Singapore Standard Time"],
  "Asia/Taipei": ["Taipei Standard Time"],
  "Asia/Hong_Kong": ["China Standard Time"],
  "Asia/Shanghai": ["China Standard Time"],
  "Asia/Kolkata": ["India Standard Time"],
  "Europe/London": ["GMT Standard Time"],
  "Europe/Dublin": ["GMT Standard Time"],
  "Europe/Lisbon": ["GMT Standard Time"],
  "Europe/Paris": ["Romance Standard Time"],
  "Europe/Brussels": ["Romance Standard Time"],
  "Europe/Madrid": ["Romance Standard Time"],
  "Europe/Berlin": ["W. Europe Standard Time"],
  "Europe/Amsterdam": ["W. Europe Standard Time"],
  "Europe/Zurich": ["W. Europe Standard Time"],
  "Europe/Vienna": ["W. Europe Standard Time"],
  "Europe/Stockholm": ["W. Europe Standard Time"],
  "Europe/Rome": ["W. Europe Standard Time"],
  "Europe/Warsaw": ["Central European Standard Time"],
  "Europe/Prague": ["Central European Standard Time"],
  "Europe/Helsinki": ["FLE Standard Time"],
  "Europe/Bucharest": ["FLE Standard Time"],
  "Europe/Athens": ["FLE Standard Time"],
};

const evaluateTimezone = (
  winTz?: string,
  ianaTz?: string | null,
): "missing" | "matched" | "mismatched" | "unmapped" => {
  if (!winTz || !ianaTz) return "missing";
  const expected = IANA_TO_WIN_TZ[ianaTz.trim()];
  if (!expected) return "unmapped";
  return expected.includes(winTz) ? "matched" : "mismatched";
};

export const StepHygiene: React.FC<Props> = ({
  audit,
  probe,
  inventory,
  exportResult,
  busy,
  onAlignTimezone,
  onScanResiduals,
  onExportSession,
  onPrev,
  onNext,
}) => {
  const [alignedNote, setAlignedNote] = useState(false);
  const tzState = evaluateTimezone(audit?.timezoneId, probe?.exitTimezone);

  const handleAlignClick = async () => {
    if (!probe?.exitTimezone) return;
    setAlignedNote(false);
    await onAlignTimezone(probe.exitTimezone);
    setAlignedNote(true);
  };

  return (
    <div className="fade-step space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-accent">第 4 步（共 6 步）</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            对齐电脑时区 & 备份重要聊天记录
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            让电脑时间和你的代理出口保持一致；如果这台电脑登过旧账号，可先一键导出重要聊天记录再做清理，不会弄丢资料。
          </p>
        </div>

        <button
          onClick={onScanResiduals}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
          扫描旧残留与聊天记录
        </button>
      </div>

      {/* Timezone Check */}
      <div className="panel-card rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-accent" />
            <div>
              <div className="text-sm font-bold text-ink">电脑时区与网络出口是否一致</div>
              <div className="mt-0.5 text-xs text-ink-muted">
                当前电脑：{audit?.timezoneDisplay || audit?.timezoneId || "未检查"} ｜ 出口地区：
                {probe?.exitTimezone || "未检测"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {tzState === "mismatched" && probe?.exitTimezone && (
              <button
                type="button"
                onClick={handleAlignClick}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy ? "正在对齐..." : "一键对齐系统时区"}
              </button>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                tzState === "matched"
                  ? "bg-ok-soft text-ok"
                  : tzState === "mismatched"
                    ? "bg-fail-soft text-fail"
                    : tzState === "unmapped"
                      ? "bg-warn-soft text-warn"
                      : "bg-surface-muted text-ink-muted"
              }`}
            >
              {tzState === "matched"
                ? "已一致"
                : tzState === "mismatched"
                  ? "时区未对齐"
                  : tzState === "unmapped"
                    ? "请手动核对"
                    : "请先完成第 1、3 步"}
            </span>
          </div>
        </div>
        {tzState === "mismatched" && (
          <p className="mt-3 rounded-lg bg-fail-soft/70 p-3 text-xs text-fail">
            当前电脑时区与出口时区（<code className="font-mono font-semibold">{probe?.exitTimezone}</code>
            ）不一致。直接点右上角<strong>「一键对齐系统时区」</strong>即可自动改好并关闭“自动设置时区”（需要管理员权限），改完重启浏览器生效。
          </p>
        )}
        {tzState === "unmapped" && (
          <p className="mt-3 rounded-lg bg-warn-soft/70 p-3 text-xs text-warn">
            暂未内置 <code className="font-mono font-semibold">{probe?.exitTimezone}</code> 的自动映射，请打开 Windows <strong>设置 → 时间和语言 → 日期和时间</strong> 手动选择对应城市时区。
          </p>
        )}
        {alignedNote && tzState === "matched" && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-xs font-semibold text-ok">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            系统时区已成功对齐并关闭自动校准！如果浏览器开着，重启浏览器后即可生效。
          </div>
        )}
      </div>

      {/* Residuals + Chat Exporter */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="panel-card rounded-xl p-5 lg:col-span-6">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <HardDrive className="h-4 w-4 text-accent" />
            本机旧账号残留检查（只看不删）
          </div>
          {!inventory ? (
            <div className="mt-5 rounded-lg border border-dashed border-surface-muted p-6 text-center text-xs text-ink-muted">
              点右上角「扫描旧残留与聊天记录」，查看本机有没有留着旧账号的登录状态。
            </div>
          ) : (
            <div className="mt-3 divide-y divide-surface-muted">
              {inventory.items.map((item) => (
                <div key={item.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      {item.tier === "protected" && <Shield className="h-3.5 w-3.5 text-ok" />}
                      <span>{item.label}</span>
                    </div>
                    <span className="font-mono text-xs text-ink-muted">
                      {item.exists ? `${item.sizeMb.toFixed(1)} MB` : "已干净"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">{item.recommendation}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel-card rounded-xl p-5 lg:col-span-6">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <FolderCheck className="h-4 w-4 text-accent" />
            重要聊天记录一键导出（离线保存）
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            把旧窗口里的文字对话导出成清爽的笔记文档存到“文档”文件夹，换新号时也能随时翻看，原文件完全不动。
          </p>

          {exportResult && (
            <div className="mt-3 rounded-lg border border-ok/30 bg-ok-soft p-3 text-xs text-ok">
              <div className="font-semibold">{exportResult.summary}</div>
              <div className="mt-1 truncate font-mono text-[11px] text-ink">
                已保存到：{exportResult.outputPath}
              </div>
            </div>
          )}

          {!inventory ? (
            <div className="mt-5 rounded-lg border border-dashed border-surface-muted p-6 text-center text-xs text-ink-muted">
              扫描后会在这里列出你最近的重要聊天窗口。
            </div>
          ) : inventory.sessions.length === 0 ? (
            <p className="mt-4 text-xs text-ink-muted">本机暂无历史聊天记录。</p>
          ) : (
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {inventory.sessions.map((s) => (
                <div
                  key={s.fullPath}
                  className="flex items-center justify-between gap-3 rounded-lg border border-surface-muted bg-canvas/50 p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-ink">{s.title}</div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">
                      {s.modifiedAt} · {s.sizeMb.toFixed(1)} MB
                    </div>
                  </div>
                  <button
                    onClick={() => onExportSession(s.fullPath)}
                    disabled={busy}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-ink bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    导出笔记
                  </button>
                </div>
              ))}
            </div>
          )}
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
          下一步：防断线直连保护 →
        </button>
      </div>
    </div>
  );
};
