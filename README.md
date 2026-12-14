# Claude Env Studio (Windows)

Windows 桌面端引导式 Claude 使用环境配置工具，基于 **Tauri v2（Rust + React / TypeScript + Tailwind CSS）** 构建，内置托管 Mihomo 代理核心、全链路防漏体检与原生 Windows 防火墙防断线直连保护。

- 📖 普通用户上手教程：[使用说明书.md](./使用说明书.md)
- 📱 安卓端配套配置方案：[ANDROID_GUIDE.md](./ANDROID_GUIDE.md)

---

## 核心特性（6 步全流程引导）

1. **第 1 步 · 电脑现状体检**：只读检测管理员权限、系统时区与自动校准开关、活动网卡 IPv6、默认路由 TUN 状态、Windows 防火墙三档策略及冲突后台进程。
2. **第 2 步 · 内置托管代理核心**：
   - 支持 3 种常见场景一键切换：**中转 + 海外住宅出口（双跳推荐）** / **单节点或自建 VPS** / **单住宅代理直连**；
   - 支持 **一键导入现有 Clash YAML 文件**（自动提取 VLESS+Reality / Trojan / SS 节点并剥离旧规则）与 `IP:端口:用户名:密码` 一行式自动拆分；
   - 自动生成防漏加固配置（`ipv6: false`、`tun.strict-route: true`、`dns.respect-rules: true`、DoH 解析、`IP-CIDR6,::/0,REJECT,no-resolve`、`dialer-proxy` 双跳），修改保存时自动热重启内核，界面预览全程脱敏隐藏密码与密钥。
3. **第 3 步 · 7 项中立网络防漏体检（严格 PC0 隔离）**：
   - 准备与检测期间**绝不访问任何 `claude.ai` / `anthropic.com` / `claude.com` 域名**；
   - 原生 Rust 实现 TUN 接管检测、直连与本地代理双路径出口一致性、IPv6 阻断、DNS 泄露、RFC 5389 UDP STUN、本机回环真实浏览器 WebRTC 检测，以及一键 **「断代理自动断网演练」**。
4. **第 4 步 · 一键对齐时区 & 聊天记录备份**：
   - 支持 30+ 常见出海地区 **一键对齐 Windows 系统时区** 并自动关闭“自动设置时区”；
   - 只读扫描本机 `~/.claude` 残留，支持将 Claude Code `.jsonl` 对话记录无损离线导出为清爽 Markdown 笔记。
5. **第 5 步 · 原生 Windows 防断线直连保护（Killswitch）**：
   - 自动清理失效网卡残影（规避 `HRESULT 0x80070057` 报错），将三档出站策略切换为仅放行托管代理核心与 TUN 网卡；
   - 内置 **180 秒自动回滚保险丝**（不点确认自动还原，防断网锁死）与关闭前 Claude 进程检测；
   - 支持 **智能退出弹窗**：关闭窗口时一键选择「后台继续保持」或「关闭保护 + 停止代理并恢复国内直连」。
6. **第 6 步 · 人工注册与订阅合规清单**：清晰列出人工操作规范与最终自检流程。

---

## 安全与合规边界

- 本软件**仅用于本机网络卫生、防泄露检测、时区对齐与备份辅助**；
- 绝不代注册账号、绝不代付款、绝不伪造账单/身份信息、不绕过验证码、不修改硬件指纹，也不作“100% 免封”承诺；
- 所有节点配置与密钥仅保存在本机 `%LOCALAPPDATA%\ClaudeEnvStudio\`，绝不上传任何远程服务器。

---

## 从源码构建（Windows）

### 前置依赖
- Node.js 20+ & `pnpm`
- Rust 工具链（`rustup`）与 Visual Studio 2022 C++ Build Tools

### 开发与打包

```powershell
# 1. 安装前端依赖
pnpm install

# 2. 仅浏览器预览 UI（模拟数据）
pnpm dev

# 3. 放入 Mihomo 核心（如需打入开箱即用安装包）
# 将官方 Windows amd64 版 mihomo.exe 放到 src-tauri/resources/mihomo.exe

# 4. 运行 Rust 单元测试
cd src-tauri
cargo test
cd ..

# 5. 启动桌面开发版 / 打包 Windows NSIS 安装包
pnpm tauri dev
pnpm tauri build
```
