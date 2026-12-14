# Claude Env Studio (Phase 1 MVP)

Windows 优先、内置托管 Mihomo 内核的 **Tauri v2（Rust + React/TypeScript）** 引导式环境配置与 8 层网络卫生工作台。

## 核心设计原则

1. **托管单一配置源（告别 Clash Verge GUI 覆写）**：由本软件直接生成并托管 Mihomo 配置文件（强制 `ipv6: false`、`tun.strict-route: true`、`dns.respect-rules: true`、境外 DoH `1.1.1.1`/`8.8.8.8`、`IP-CIDR6,::/0,REJECT,no-resolve`、`dialer-proxy` 链式串联），并通过本地 Controller API 回读运行时真值。
2. **严格 PC0 隔离**：Rust 网络探针硬编码拦截 `claude.ai`、`anthropic.com`、`claude.com`，仅联系中性检测端点（`ipinfo.io`、`api6.ipify.org`、`bash.ws`、`stun.cloudflare.com:3478`）。
3. **合规人工边界**：软件绝不代注册、绝不代付款、绝不伪造身份/账单地址、不绕过验证码、不轮换设备指纹，也不作“100% 免封”承诺。

## 已实现的 Phase 1 MVP 模块

- `src-tauri/src/audit.rs`：Windows 只读预检（域控/MDM、网卡 IPv6、默认路由 TUN、防火墙三档与无效残影检测、系统时区与 `tzautoupdate`、后台冲突进程）。
- `src-tauri/src/mihomo.rs`：前置中转（SS/Trojan/VLESS/Raw YAML）+ 一行式 `IP:PORT:USER:PASS` 静态住宅 SOCKS5 自动解析、加固 YAML 生成（SHA-256 回读 + UI 自动脱敏）、托管 Mihomo Sidecar 启停与 `/version` `/configs` 运行时核验。
- `src-tauri/src/probe.rs`：原生 Rust 6 层中立网络探针（含原生 `UdpSocket` RFC 5389 STUN 探测与 Fake-IP 感知 DNS 泄露探测，报告仅输出出口 IP 的 SHA-256 前 8 位防飘移哈希）。
- `src-tauri/src/webrtc_bridge.rs`：本机 `127.0.0.1` 临时回环服务，引导用户在真实浏览器中测 WebRTC 并自动把脱敏结果回传桌面端。
- `src-tauri/src/cleanup.rs`：`~/.claude` 与桌面端 MSIX 本地残留分档只读扫描 + Claude Code `.jsonl` 会话离线无损导出 Markdown（过滤 Base64 与原始工具噪音，扫描查 IP 痕迹）。
- `src/`：6 步引导式桌面工作台 UI（React 18 + TypeScript + Tailwind CSS，支持 Tauri 真机运行与浏览器 UI 预览模式）。

## 本地运行与构建

### 1. 仅前端预览（无需 Rust，立刻体验完整 6 步界面）

```powershell
pnpm install
pnpm dev
```

### 2. 编译运行完整 Tauri v2 Windows 桌面版

本机需安装 **Rust 工具链** 与 **Visual Studio C++ Build Tools**（一次性安装）：

```powershell
winget install --id Rustlang.Rustup --source winget --exact
winget install --id Microsoft.VisualStudio.2022.BuildTools --source winget --exact --override "--quiet --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

安装完成后重启终端，把官方 Windows amd64 版 `mihomo.exe` 放入 `%LOCALAPPDATA%\ClaudeEnvStudio\bin\mihomo.exe`（或应用会自动回退识别已安装的 `verge-mihomo.exe`），然后运行：

```powershell
pnpm tauri dev
# 打包 Windows NSIS 安装包
pnpm tauri build
```

## 下一步 Phase 2 规划

- 权限分离的受限 Rust 特权 Helper（Windows COM `INetFwPolicy2` / WFP 原生毫秒级切换 + 自动清理 `DisabledInterfaceAliases` 残影 + 基线漂移增量 Diff 审阅 + 独立 SYSTEM 180 秒回滚保险丝 + 时区一键切换回滚）。
