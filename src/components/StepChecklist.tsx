import React, { useEffect, useState } from "react";
import { CheckSquare, CreditCard, Smartphone, Square, UserCheck } from "lucide-react";

interface Props {
  onPrev: () => void;
}

interface ChecklistItem {
  id: string;
  group: "register" | "billing" | "mobile";
  title: string;
  detail: string;
}

const ITEMS: ChecklistItem[] = [
  {
    id: "clear-ip-history",
    group: "register",
    title: "注册前删掉浏览器里的查 IP 记录",
    detail: "按 Ctrl+H 删掉刚才访问 ip.net.coffee 的那几条历史即可，不用清空其他网站登录。",
  },
  {
    id: "email-signup",
    group: "register",
    title: "用自己的老 Gmail 或 Outlook 邮箱直接注册",
    detail: "不要混用“使用 Google 继续”和邮箱登录，两者在 Claude 是两个不同账号；不买成品号或成品邮箱。",
  },
  {
    id: "register-stop-loss",
    group: "register",
    title: "注册时如果直接弹手机验证或身份审核，立刻放弃这个号",
    detail: "刚注册就触发审核的新号存活率很低，不要往里面充钱，先换更干净的网络出口再换新邮箱重来。",
  },
  {
    id: "free-warmup",
    group: "register",
    title: "免费版先正常轻度用满 3–7 天，再升级 Pro",
    detail: "新号当天直接充钱最容易触发审核；前两周同时进行的对话/任务控制在 1–3 个以内，只用官方原版客户端。",
  },
  {
    id: "billing-channel",
    group: "billing",
    title: "选一种稳定付款方式，不要频繁换卡或编造假地址",
    detail: "优先海外正规本人银行卡，或单一应用商店内购（Google Play / Apple 内购）；不要用国内银行卡网页直付，也不要找代充。",
  },
  {
    id: "billing-single-try",
    group: "billing",
    title: "付款被拒立刻停手，不要连续反复试刷",
    detail: "连续拒付很容易把新号直接刷进风控；如果内购刚扣款就受限，先取消自动续费并在 48 小时内走商店退款。",
  },
  {
    id: "mobile-align",
    group: "mobile",
    title: "如果用手机 App / 内购：安卓拔掉国内卡、手机出口和时区与电脑一致",
    detail: "手机导入同一份代理配置、时区调到同一地区、拒绝不必要的定位权限；内购账号每周打开手机 App 用一次。",
  },
  {
    id: "daily-shutdown",
    group: "mobile",
    title: "平时想关梯子用国内网：先退 Claude 和浏览器 → 关保护 → 关代理",
    detail: "养成固定顺序，避免后台残余窗口顶着国内宽带直连出去。",
  },
];

const STORAGE_KEY = "claude_env_studio_checklist_v1";

export const StepChecklist: React.FC<Props> = ({ onPrev }) => {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // ignore storage errors
    }
  }, [checked]);

  const toggle = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const doneCount = ITEMS.filter((i) => checked[i.id]).length;

  const groups: Array<{ key: ChecklistItem["group"]; label: string; icon: React.ReactNode }> = [
    { key: "register", label: "注册与前几天养号（由你本人在官网完成）", icon: <UserCheck className="h-4 w-4 text-accent" /> },
    { key: "billing", label: "安全订阅与付款避坑", icon: <CreditCard className="h-4 w-4 text-accent" /> },
    { key: "mobile", label: "手机端配合与日常开关习惯", icon: <Smartphone className="h-4 w-4 text-accent" /> },
  ];

  return (
    <div className="fade-step space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-accent">第 6 步（最后一步）</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            照着清单完成注册与订阅
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            注册和付款都由你本人在官方页面操作，本软件绝不接触你的账号和银行卡。做完一项点一下打勾即可。
          </p>
        </div>

        <div className="rounded-xl border border-surface-muted bg-white px-4 py-2 text-right">
          <div className="text-xs text-ink-muted">已完成</div>
          <div className="font-mono text-lg font-bold text-ink">
            {doneCount} / {ITEMS.length}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {groups.map((grp) => {
          const groupItems = ITEMS.filter((i) => i.group === grp.key);
          return (
            <div key={grp.key} className="panel-card rounded-xl p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                {grp.icon}
                {grp.label}
              </div>
              <div className="mt-3 space-y-2.5">
                {groupItems.map((item) => {
                  const isDone = !!checked[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggle(item.id)}
                      className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left transition ${
                        isDone
                          ? "border-ok/35 bg-ok-soft/45"
                          : "border-surface-muted bg-canvas/40 hover:bg-canvas"
                      }`}
                    >
                      {isDone ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                      )}
                      <div>
                        <div
                          className={`text-sm font-semibold ${
                            isDone ? "text-ok line-through" : "text-ink"
                          }`}
                        >
                          {item.title}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                          {item.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-surface-muted bg-surface-muted/60 p-4 text-xs leading-relaxed text-ink-muted">
        <strong className="text-ink">温馨提示：</strong>
        本工具只帮你把网络、时区、防漏和本地备份整理干净，把能控制的风险降到最低；重度团队或商用开发场景，建议优先考虑官方 API、AWS Bedrock 或 Google Vertex AI。
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onPrev}
          className="rounded-lg border border-surface-muted bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          ← 上一步
        </button>
      </div>
    </div>
  );
};
