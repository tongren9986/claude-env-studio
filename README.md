<div align="center">

<img src="docs/images/hero-banner.png" alt="Claude Env Studio Banner" width="100%" />

<br />
<br />

[![Latest Release](https://img.shields.io/github/v/release/tongren9986/claude-env-studio?style=for-the-badge&color=C45D3A&label=Latest%20Release)](https://github.com/tongren9986/claude-env-studio/releases/latest)
[![Build Android APK](https://img.shields.io/github/actions/workflow/status/tongren9986/claude-env-studio/build-android-apk.yml?style=for-the-badge&label=Android%20APK%20CI&logo=android)](https://github.com/tongren9986/claude-env-studio/actions/workflows/build-android-apk.yml)
[![Windows](https://img.shields.io/badge/Windows-10%2F11%20x64-1E1D1A?style=for-the-badge&logo=windows)](https://github.com/tongren9986/claude-env-studio/releases/latest)
[![Android](https://img.shields.io/badge/Android-7.0%2B%20APK-1F7A53?style=for-the-badge&logo=android)](https://github.com/tongren9986/claude-env-studio/releases/latest)
[![Tauri v2](https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app/)

<p>
  <strong>开箱即用的 Claude 网络环境引导、7 层防泄漏体检与原生防火墙断线保护工作台</strong><br />
  内置托管 Mihomo 内核 · 一键导入链式 Clash YAML · 拦截 IPv6 / QUIC / WebRTC STUN · 全程本地离线保存密钥
</p>

<p>
  <a href="#-一键下载安装即用"><strong>立即下载</strong></a> ·
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-核心工作流">核心工作流</a> ·
  <a href="./使用说明书.md">中文使用说明书</a> ·
  <a href="./ANDROID_GUIDE.md">安卓配套指南</a>
</p>

</div>

---

## 📦 一键下载（安装即用）

| 平台 | 安装包 | 说明 | 直链下载 |
| :--- | :--- | :--- | :---: |
| **Windows 10 / 11 (x64)** | `Claude-Env-Studio_0.2.1_x64-setup.exe` | 已内置官方 Mihomo 内核，无需额外下载组件，建议以管理员身份运行 | [⬇️ 下载 Windows 版](https://github.com/tongren9986/claude-env-studio/releases/download/v0.2.1/Claude-Env-Studio_0.2.1_x64-setup.exe) |
| **Android 7.0+ 手机** | `Claude-Env-Studio_0.2.2_android.apk` | 原生 VPN 状态体检 + 链式 YAML 生成导出 FlClash + 一键跳转系统防断线 | [⬇️ 下载 Android APK](https://github.com/tongren9986/claude-env-studio/releases/download/v0.2.1/Claude-Env-Studio_0.2.2_android.apk) |

> 💡 **查看所有历史版本与更新日志**：前往 [GitHub Releases](https://github.com/tongren9986/claude-env-studio/releases)

---

## ✨ 为什么做 Claude Env Studio？

很多人在搭 Claude 环境时最容易踩的并不是“不会买节点”，而是那些肉眼看不见的细节漏洞：

- ❌ **代理闪断 1 秒就走国内直连**：切节点、休眠唤醒或软件崩溃时，后台进程直接用真实宽带发包；
- ❌ **浏览器 QUIC / WebRTC STUN 泄露真实 IP**：尤其在公网 IPv4 / 校园网下，HTTP 代理无法转发 UDP，导致检测页出现国内 UDP 出口；
- ❌ **国内 DNS 泄露或 DoH 直连超时**：部分代理客户端在 TUN 模式下丢失 `respect-rules: true`，导致全网 `ERR_NAME_NOT_RESOLVED`；
- ❌ **默认 7890 / 7897 代理端口暴露** 与 **本机时区与出口地区不一致**；
- ❌ **换号前不敢清理旧记录**：怕把以前重要的 Claude Code 对话笔记误删。

**Claude Env Studio** 把这些零碎的排雷步骤收拢成 **6 步傻瓜式引导 + 原生底层防护**，全程零黑框命令行，准备期严格不碰任何 Claude 域名。

---

## 🖼️ 界面预览

### Windows 桌面端 · 节点与完整链式 YAML 一键导入（第 2 步）
支持 **普通节点 + 住宅出口串联**、**整份导入已有 Clash / Mihomo 链式 YAML**、**单 VPS 节点** 与 **直连住宅代理** 4 种模式；自动改用冷门高位端口 `43182`（避开 `7890 / 7897`）、注入托管 TUN、防国内 DNS 泄露与 QUIC/STUN 全拦截，界面预览自动隐藏密码与密钥。

<img src="docs/images/desktop-step2-nodes.png" alt="Windows Step 2 - 节点配置与整份 Clash YAML 导入" width="100%" />

### Windows 桌面端 · 7 层中立防泄漏体检（第 3 步）
全自动检测 **TUN 全机接管、直连/代理双路径出口一致性、IPv6 阻断、DNS 防泄露、RFC 5389 UDP STUN、真实浏览器本地回环 WebRTC 检测** 以及 **一键断代理自动断网演练**（严格 PC0 隔离，准备期绝不访问 `claude.ai` / `anthropic.com`）。

<img src="docs/images/desktop-step3-probe.png" alt="Windows Step 3 - 7 层网络防漏体检" width="100%" />

### Windows 桌面端 · 原生防火墙防断线直连保护（第 5 步）
基于 Windows 原生防火墙实现真正的 **Fail-Closed Killswitch**：代理一旦停止，整机立即断网、零国内直连；内置 **180 秒自动回滚保险丝**（不点确认自动还原，绝不锁死网络），自动清理失效网卡残影（规避 `HRESULT 0x80070057`），并配备智能退出确认弹窗。

<img src="docs/images/desktop-step5-killswitch.png" alt="Windows Step 5 - 原生防火墙防断线直连保护" width="100%" />

### Android 手机端 · 原生伴侣 App（5 步闭环）
专为手机端设计的 2.3 MB 轻量原生伴侣应用：自动识别系统 `TRANSPORT_VPN` 接管与 FlClash 安装状态，支持手机端直接生成防漏链式 YAML 一键分享导入 **FlClash**，并可一键直达安卓系统 **「始终开启 VPN + 阻止不使用 VPN 的连接」** 与 **时区设置**。

<img src="docs/images/android-showcase.png" alt="Android 手机端三屏预览" width="100%" />

---

## 🧭 流量与防泄漏架构

```mermaid
flowchart LR
    A["本地设备 (Windows / Android)"] --> B["全机 TUN 虚拟网卡<br/>端口 43182 · 拦截 IPv6 / QUIC / STUN"]
    B --> C["第 1 跳：加密高速中转<br/>(VLESS+Reality / AnyTLS / Trojan)"]
    C --> D["第 2 跳：独享海外住宅 ISP<br/>(dialer-proxy 固定出口)"]
    D --> E["目标服务<br/>仅见纯净住宅出口 · 零真实 IP 暴露"]
    F["原生断线保护 (Killswitch)<br/>Windows Firewall / Android Always-on VPN"] -.->|"代理断开即刻断网"| A
```

---

## 📋 核心工作流

### Windows 6 步引导
1. **检查电脑**：只读体检管理员权限、系统时区、物理网卡 IPv6、默认路由 TUN、防火墙策略与冲突后台进程。
2. **配置网络节点**：4 种模式任选（含整份导入多节点/链式 Clash YAML），自动热重启内置 Mihomo 内核。
3. **检测网络防漏**：7 项实测全部变绿，含真实浏览器回环 WebRTC 与自动化断代理断网演练。
4. **时区与旧记录**：30+ 地区**一键对齐 Windows 系统时区**；离线扫描 `~/.claude` 残留并一键导出重要聊天记录为 Markdown。
5. **防断线直连保护**：开启原生防火墙出站拦截（带 180 秒防锁死保险丝），退出软件时自动弹出智能退出选择框。
6. **注册与订阅清单**：按合规清单完成最终人工核对后安心使用。

### Android 5 步伴侣
1. **手机现状体检**：实时读取安卓 VPN 状态、系统时区、自动时区开关与 FlClash 安装情况。
2. **链式 YAML 生成**：支持「中转 + 住宅 IP」串联或整份 YAML 加固，一键分享导入 **FlClash**。
3. **防漏实时检测**：中立检测出口国家、运营商、IPv6 阻断与手机时区一致性（界面隐藏明文 IP）。
4. **系统断线保护**：一键跳转系统 VPN 设置开启「始终开启 VPN + 阻止不使用 VPN 的连接」与时区设置。
5. **注册与使用清单**：勾选完成终检后开始使用。

---

## 🛡️ 安全与合规边界

- 本项目**仅用于个人合法的网络卫生检测、防泄露加固、时区对齐与本地记录备份**；
- **绝不**代注册账号、**绝不**代付款、**绝不**伪造身份/账单信息、**绝不**绕过验证码或注入篡改第三方客户端，也不作“100% 免封”承诺；
- 所有节点配置、账号密码与密钥**100% 仅保存在你本机本地目录**，不上传任何远程服务器；
- 准备与检测阶段严格执行 **PC0 隔离**，软件内置域名拦截器禁止在体检期间访问任何 Claude / Anthropic 域名。

---

## 🛠️ 从源码构建

### Windows 桌面端（Tauri v2 + Rust + React）
```powershell
# 1. 安装依赖
pnpm install

# 2. 将官方 Windows amd64 版 mihomo.exe 放入 src-tauri/resources/mihomo.exe

# 3. 运行 Rust 单元测试
cd src-tauri && cargo test && cd ..

# 4. 启动开发预览 / 打包一体化 NSIS 安装包
pnpm tauri dev
pnpm tauri build
```

### Android 手机端（Kotlin + Gradle）
- 仓库已内置 `.github/workflows/build-android-apk.yml`，推送代码到 `main` 分支即可在 **Actions → Build Android APK** 自动编译并通过 `apksigner` 校验产出 APK。
- 本地构建：
```bash
cd android
gradle assembleDebug
```

---

<div align="center">
  <sub>Made with Rust, Tauri v2, React & Kotlin · 如果这个项目帮到了你，欢迎点一颗 ⭐ Star</sub>
</div>
