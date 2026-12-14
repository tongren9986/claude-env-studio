import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { AuditReport } from "../types";

interface Props {
  audit: AuditReport | null;
  loading: boolean;
  onRunAudit: () => void;
  onNext: () => void;
}

export const StepAudit: React.FC<Props> = ({ audit, loading, onRunAudit, onNext }) => {
  return (
    <div className="fade-step space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-accent">第 1 步（共 6 步）</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            先检查一下你的电脑现状
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            这一步<strong>只查看、不修改任何设置</strong>，帮你确认网络、时区、防火墙和后台软件有没有隐患。
          </p>
        </div>

        <button
          onClick={onRunAudit}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "正在检查..." : audit ? "重新检查" : "开始检查电脑"}
        </button>
      </div>

      {!audit ? (
        <div className="panel-card rounded-2xl p-10 text-center">
          <Cpu className="mx-auto h-10 w-10 text-accent" />
          <p className="mt-3 text-base font-semibold text-ink">点击右上角「开始检查电脑」</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
            大约需要 3 秒，检查完会直接告诉你哪里已经正常、哪里需要注意。
          </p>
        </div>
      ) : (
        <>
          {(audit.blockers.length > 0 || audit.warnings.length > 0) && (
            <div className="space-y-2.5">
              {audit.blockers.map((b, i) => (
                <div
                  key={`b-${i}`}
                  className="flex items-start gap-2.5 rounded-xl border border-fail/30 bg-fail-soft p-3.5 text-sm text-fail"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{b}</span>
                </div>
              ))}
              {audit.warnings.map((w, i) => (
                <div
                  key={`w-${i}`}
                  className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn-soft p-3.5 text-sm text-warn"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* 3 Clean Summary Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="panel-card rounded-xl p-4">
              <div className="text-xs text-ink-muted">电脑类型</div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="font-mono text-base font-bold text-ink">{audit.machineName}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    audit.isOrgManaged ? "bg-fail-soft text-fail" : "bg-ok-soft text-ok"
                  }`}
                >
                  {audit.isOrgManaged ? "公司/学校托管" : "个人电脑"}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                权限：{audit.isAdmin ? "管理员模式" : "普通模式（可体检和生成配置）"}
              </p>
            </div>

            <div className="panel-card rounded-xl p-4">
              <div className="text-xs text-ink-muted">电脑时区</div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold text-ink">
                  {audit.timezoneDisplay || audit.timezoneId}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                自动校准时区：
                <span className={audit.autoTimezoneDisabled ? "font-semibold text-ok" : "font-semibold text-warn"}>
                  {audit.autoTimezoneDisabled ? "已关闭（推荐）" : "未关闭"}
                </span>
              </p>
            </div>

            <div className="panel-card rounded-xl p-4">
              <div className="text-xs text-ink-muted">当前联网方式</div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-sm font-bold text-ink">
                  {audit.defaultRouteViaTun ? "全电脑走代理" : "普通直连上网"}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    audit.defaultRouteViaTun ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"
                  }`}
                >
                  {audit.defaultRouteViaTun ? "已接管" : "待配置"}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                当前网卡：{audit.defaultRouteInterface || "未识别"}
              </p>
            </div>
          </div>

          {/* Simplified Details */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="panel-card rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <Globe className="h-4 w-4 text-accent" />
                正在使用的网卡
              </div>
              <div className="mt-3 divide-y divide-surface-muted text-sm">
                {audit.adapters.map((a) => (
                  <div key={a.name} className="flex items-center justify-between py-2.5">
                    <div className="min-w-0 pr-3">
                      <div className="font-medium text-ink">{a.name}</div>
                      <div className="truncate text-xs text-ink-muted">{a.description}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        a.ipv6Enabled === false
                          ? "bg-ok-soft text-ok"
                          : a.ipv6Enabled === true
                            ? "bg-warn-soft text-warn"
                            : "bg-surface-muted text-ink-muted"
                      }`}
                    >
                      {a.ipv6Enabled === false ? "已关 IPv6" : a.ipv6Enabled === true ? "开着 IPv6" : "正常"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel-card rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <ShieldCheck className="h-4 w-4 text-accent" />
                系统防火墙 & 后台相关软件
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {audit.firewallProfiles.map((fp) => (
                  <div key={fp.name} className="rounded-lg border border-surface-muted bg-canvas/60 p-2.5">
                    <div className="text-xs font-semibold text-ink">
                      {fp.name === "Domain" ? "域网络" : fp.name === "Private" ? "专用网络" : "公用网络"}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-xs">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 ${
                          fp.defaultOutbound === "Block" ? "text-ok" : "text-ink-muted"
                        }`}
                      />
                      <span>{fp.defaultOutbound === "Block" ? "已拦截直连" : "允许直连"}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-surface-muted pt-3">
                <div className="text-xs text-ink-muted">正在后台运行的相关软件</div>
                {audit.runningProcesses.length === 0 ? (
                  <p className="mt-1.5 text-xs font-medium text-ok">没有冲突软件在运行。</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {audit.runningProcesses.map((p) => (
                      <span
                        key={p.name}
                        className="rounded-md border border-surface-muted bg-canvas px-2.5 py-1 text-xs text-ink"
                      >
                        {p.name}（{p.count} 个）
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              onClick={onNext}
              className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90"
            >
              检查完成，进入第 2 步：配置网络节点 →
            </button>
          </div>
        </>
      )}
    </div>
  );
};
