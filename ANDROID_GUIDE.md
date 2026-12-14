# 安卓端防漏配置与避坑指南（配套方案）

> 如果你需要在安卓手机上使用或配置干净的海外网络环境，**不需要**另找小众工具：直接用成熟的开源代理客户端（**FlClash** 或 **Clash Meta for Android**）配合 **安卓系统自带的防断线直连开关**，即可达到与 Windows 版同等级别的防漏效果。

---

## 一、推荐客户端

- **FlClash**（推荐，界面清爽，内置 Mihomo 核心）
- **Clash Meta for Android**（老牌稳定，Mihomo 核心）

---

## 二、配置文件（直接复用本软件生成的加固 YAML）

你可以直接在 Windows 版 **Claude Env Studio** 第 2 步生成配置文件（位于 `%LOCALAPPDATA%\ClaudeEnvStudio\mihomo\config.yaml`），复制一份到手机并导入 FlClash / Clash Meta for Android。

导入前只需注意 **1 处改动**：
- 如果原节点里带有 Windows 专属的 `interface-name: WLAN`，在手机上导入前**删掉这一行**（安卓网卡名不是 `WLAN`）。
- 其余防漏项（`ipv6: false`、`dns.respect-rules: true`、DoH 解析、`IP-CIDR6,::/0,REJECT,no-resolve`、`dialer-proxy` 双跳串联）在安卓端完全通用。

---

## 三、开启安卓原生「防断线直连」（系统级 Killswitch）

安卓系统本身就内置了等效于 Windows 防火墙的防断线直连开关，强烈建议开启：

1. 打开手机 **设置 → 网络和互联网（或连接与共享）→ VPN**；
2. 找到你正在使用的 **FlClash** 或 **Clash Meta for Android**，点右侧齿轮图标；
3. 同时打开下面两个开关：
   - **始终开启 VPN（Always-on VPN）**
   - **阻断未通过 VPN 的连接（Block connections without VPN）**

开启后，只要代理意外闪退或关闭，手机会自动断网，不会偷偷切回国内移动数据或国内宽带直连。

---

## 四、安卓端 4 个常见风控避坑提醒

1. **对齐时区与关闭自动时区**：在手机「设置 → 系统 → 日期和时间」里关闭“自动设置时区”，手动改为出口所在城市时区。
2. **避免国内 SIM 卡信号干扰**：如果使用双卡或主力机，注册/关键验证时可开启飞行模式并仅连 Wi-Fi（走全局 VPN），减少运营商地区信号冲突。
3. **不要在同一台触发过风控的安卓机上反复换号试付**：如果该设备或 Google Play 账号已经多次触发 Claude 验证或 Google 支付 KYC，建议改用 Windows 干净环境注册和日常使用。
4. **验证防漏再打开 Claude**：开启代理与防断线后，先在浏览器打开 `https://ip.net.coffee/claude/` 确认出口、DNS、WebRTC、IPv6 全绿，再打开目标应用。
