(() => {
  const $ = (sel) => document.querySelector(sel);
  const bridge = window.AndroidBridge || null;

  let generatedYaml = "";
  let lastAudit = null;
  let lastExitTz = null;
  let yamlMode = "chain";
  let toastTimer = null;

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function switchTab(id) {
    document.querySelectorAll("#tabs button").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === id);
    });
    document.querySelectorAll("main > section").forEach((s) => {
      s.hidden = s.id !== `tab-${id}`;
    });
  }

  document.querySelectorAll("#tabs button").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.dataset.tab));
  });
  document.querySelectorAll("[data-go]").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.dataset.go));
  });

  function kvRow(label, value, statusClass, statusText) {
    const div = document.createElement("div");
    div.className = "kv-item";
    const left = document.createElement("div");
    left.innerHTML = `<div class="kv-label">${escapeHtml(label)}</div><div class="kv-val" style="text-align:left">${escapeHtml(value)}</div>`;
    const tag = document.createElement("span");
    tag.className = `tag ${statusClass}`;
    tag.textContent = statusText;
    div.append(left, tag);
    return div;
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // Step 1: Native Android Device Audit
  function runAudit() {
    const grid = $("#audit-grid");
    grid.replaceChildren();
    let info;
    if (bridge && bridge.getDeviceAudit) {
      info = JSON.parse(bridge.getDeviceAudit());
    } else {
      info = {
        androidVersion: "Web 预览模式",
        deviceModel: navigator.platform || "Browser",
        vpnActive: false,
        hasInternet: navigator.onLine,
        timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone || "Unknown",
        timezoneDisplay: "",
        autoTimezoneEnabled: true,
        locale: navigator.language || "zh-CN",
        proxyAppPackage: ""
      };
    }
    lastAudit = info;

    grid.append(
      kvRow("系统设备", `${info.deviceModel} · ${info.androidVersion}`, "ok", "已识别"),
      kvRow(
        "手机 VPN 接管状态",
        info.vpnActive ? "已检测到系统 VPN 通道运行中" : "未检测到 VPN（请在 FlClash 启动节点）",
        info.vpnActive ? "ok" : "warn",
        info.vpnActive ? "已接管" : "未开启"
      ),
      kvRow(
        "手机当前时区",
        info.timezoneId + (info.autoTimezoneEnabled ? "（自动时区开启）" : "（已关闭自动时区）"),
        info.autoTimezoneEnabled ? "warn" : "ok",
        info.autoTimezoneEnabled ? "建议关闭自动" : "手动锁定"
      ),
      kvRow(
        "已装代理客户端",
        info.proxyAppPackage ? `已检测到 ${info.proxyAppPackage}` : "未检测到 FlClash（可点下方下载）",
        info.proxyAppPackage ? "ok" : "warn",
        info.proxyAppPackage ? "已就绪" : "待安装"
      )
    );
    updateTzCompare();
  }

  function updateTzCompare() {
    const el = $("#tz-compare");
    if (!lastAudit) return;
    if (!lastExitTz) {
      el.textContent = `当前手机时区：${lastAudit.timezoneId}（请先在第 3 步检测出口时区后再核对）。`;
      return;
    }
    if (lastAudit.timezoneId === lastExitTz) {
      el.textContent = `✅ 手机时区（${lastAudit.timezoneId}）与出口时区完全一致！`;
    } else {
      el.textContent = `⚠️ 当前手机时区为 ${lastAudit.timezoneId}，但出口时区为 ${lastExitTz}，请点下方按钮改为一致。`;
    }
  }

  // Step 2: Hardened Chain YAML Builder (zero-secret preview, UTF-8 clean)
  document.querySelectorAll("#yaml-mode button").forEach((b) => {
    b.addEventListener("click", () => {
      yamlMode = b.dataset.mode;
      document.querySelectorAll("#yaml-mode button").forEach((x) => x.classList.toggle("active", x === b));
      $("#mode-chain").hidden = yamlMode !== "chain";
      $("#mode-full").hidden = yamlMode !== "full";
    });
  });

  function extractFirstProxy(raw) {
    const lines = raw.replace(/\uFEFF/g, "").replace(/\r\n/g, "\n").split("\n");
    let start = 0;
    let foundHeader = false;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() === "proxies:") {
        start = i + 1;
        foundHeader = true;
        break;
      }
    }
    const collected = [];
    let seenFirst = false;
    let firstIndent = null;
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = line.length - line.trimStart().length;
      if (indent === 0 && !trimmed.startsWith("-") && trimmed.endsWith(":")) {
        if (foundHeader || seenFirst) break;
      }
      if (trimmed.startsWith("- ")) {
        if (seenFirst && indent === firstIndent) break;
        if (!seenFirst) {
          seenFirst = true;
          firstIndent = indent;
        }
      }
      collected.push(line);
    }
    if (!collected.length) throw new Error("未能从第 1 跳 YAML 中识别到有效节点");
    const minIndent = Math.min(...collected.map((l) => l.length - l.trimStart().length));
    const normalized = collected.map((l) => "  " + l.slice(minIndent)).join("\n");
    const m = normalized.match(/^\s*-\s*name:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
    const name = m ? m[1].trim() : "Relay-Node";
    return { normalized, name };
  }

  function hardenedHeader(port) {
    return `# Generated by Claude Env Studio (Android Hardened Chain)
mixed-port: ${port}
allow-lan: false
mode: rule
ipv6: false
unified-delay: true
log-level: warning

dns:
  enable: true
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  respect-rules: true
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  proxy-server-nameserver:
    - https://dns.alidns.com/dns-query
    - 223.5.5.5
  nameserver:
    - https://1.1.1.1/dns-query
    - https://dns.google/dns-query
`;
  }

  const ANTI_LEAK_RULES = [
    "  - IP-CIDR6,::/0,REJECT,no-resolve",
    "  - AND,((NETWORK,UDP),(DST-PORT,443)),REJECT",
    "  - AND,((NETWORK,UDP),(DST-PORT,3478)),REJECT",
    "  - AND,((NETWORK,UDP),(DST-PORT,5349)),REJECT",
    "  - AND,((NETWORK,UDP),(DST-PORT,19302)),REJECT"
  ];

  function hardenFullYaml(raw, port) {
    const lines = raw.replace(/\uFEFF/g, "").replace(/\r\n/g, "\n").split("\n");
    const strip = new Set([
      "mixed-port", "port", "socks-port", "redir-port", "tproxy-port",
      "allow-lan", "mode", "ipv6", "unified-delay", "log-level",
      "external-controller", "secret", "tun", "dns"
    ]);
    const kept = [];
    let skipping = false;
    let inRules = false;
    let hasProxies = false;
    let hasRules = false;

    for (const line of lines) {
      const trimmed = line.trim();
      const indent = line.length - line.trimStart().length;
      if (indent === 0 && trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("-")) {
        const idx = trimmed.indexOf(":");
        if (idx > 0) {
          const key = trimmed.slice(0, idx).trim();
          inRules = false;
          if (strip.has(key)) {
            skipping = true;
            continue;
          }
          skipping = false;
          if (key === "proxies") hasProxies = true;
          if (key === "rules") {
            hasRules = true;
            inRules = true;
            kept.push(line);
            ANTI_LEAK_RULES.forEach((r) => kept.push(r));
            continue;
          }
        }
      }
      if (skipping) continue;
      if (inRules && trimmed.startsWith("- ")) {
        if (ANTI_LEAK_RULES.some((r) => r.trim() === trimmed)) continue;
        kept.push("  " + trimmed);
        continue;
      }
      kept.push(line);
    }
    if (!hasProxies) throw new Error("未在粘贴的 YAML 中找到 proxies: 节点段");
    let body = kept.join("\n").trim();
    if (!hasRules) {
      body += "\n\nrules:\n" + ANTI_LEAK_RULES.join("\n") + "\n  - MATCH,PROXY";
    }
    return hardenedHeader(port) + "\n" + body + "\n";
  }

  function redactPreview(yamlText) {
    return yamlText.replace(
      /^(\s*(?:password|username|uuid|server|public-key|short-id):\s*)(.+)$/gm,
      "$1<已隐藏>"
    );
  }

  $("#btn-gen-yaml").addEventListener("click", () => {
    try {
      const port = Math.max(1024, Math.min(65535, Number($("#in-port").value) || 43182));
      let yaml = "";
      let summary = "";
      if (yamlMode === "chain") {
        const relayRaw = $("#in-relay").value.trim();
        const ispRaw = $("#in-isp").value.trim();
        if (!relayRaw) throw new Error("请先粘贴第 1 跳中转节点 YAML");
        const parts = ispRaw.split(":");
        if (parts.length < 4 || !/^\d+$/.test(parts[1].trim())) {
          throw new Error("住宅 IP 请按「主机:端口:用户名:密码」格式粘贴");
        }
        const { normalized, name: relayName } = extractFirstProxy(relayRaw);
        const host = parts[0].trim();
        const ispPort = Number(parts[1].trim());
        const user = parts[2].trim().replace(/"/g, '\\"');
        const pass = parts.slice(3).join(":").trim().replace(/"/g, '\\"');
        const proto = $("#in-proto").value;
        const udpLine = proto === "socks5" ? "\n    udp: true" : "";
        const safeRelay = relayName.replace(/"/g, '\\"');

        yaml = `${hardenedHeader(port)}
proxies:
${normalized}
  - name: "ISP-Exit-Chain"
    type: ${proto}
    server: ${host}
    port: ${ispPort}
    username: "${user}"
    password: "${pass}"${udpLine}
    dialer-proxy: "${safeRelay}"

proxy-groups:
  - name: "Claude-ISP"
    type: select
    proxies:
      - "ISP-Exit-Chain"

rules:
${ANTI_LEAK_RULES.join("\n")}
  - MATCH,Claude-ISP
`;
        summary = `已生成链式加固配置：FlClash → ${relayName} → 独享住宅出口（端口 ${port}，已拦截 IPv6 / QUIC / WebRTC STUN）`;
      } else {
        const fullRaw = $("#in-full").value.trim();
        if (!fullRaw) throw new Error("请先粘贴完整 Clash YAML 内容");
        yaml = hardenFullYaml(fullRaw, port);
        summary = `已完成整份 YAML 防漏加固（端口 ${port}，保留原链式与分组，已拦截 IPv6 / QUIC / WebRTC STUN）`;
      }

      generatedYaml = yaml;
      $("#yaml-summary").textContent = summary;
      $("#yaml-preview").textContent = redactPreview(yaml);
      $("#yaml-preview-wrap").hidden = false;
      $("#btn-share-yaml").disabled = false;
      $("#btn-copy-yaml").disabled = false;
      toast("配置已生成，点「分享导入 FlClash」即可使用");
    } catch (e) {
      toast(e.message || "生成失败，请检查输入格式");
    }
  });

  $("#btn-share-yaml").addEventListener("click", () => {
    if (!generatedYaml) return;
    if (bridge && bridge.shareYaml) {
      const ok = bridge.shareYaml("Claude-ISP-Chain.yaml", generatedYaml);
      toast(ok ? "请在弹出菜单中选择 FlClash 或保存文件" : "分享失败，请改用复制 YAML");
    } else {
      toast("请在安卓手机端使用原生分享功能");
    }
  });

  $("#btn-copy-yaml").addEventListener("click", async () => {
    if (!generatedYaml) return;
    if (bridge && bridge.copyText) {
      toast(bridge.copyText(generatedYaml) ? "完整 YAML 已复制到剪贴板" : "复制失败");
    } else {
      await navigator.clipboard.writeText(generatedYaml);
      toast("完整 YAML 已复制到剪贴板");
    }
  });

  // Step 3: Live Neutral Probe (PC0 compliant: never touches Claude/Anthropic)
  async function fetchExitInfo() {
    const sources = [
      async () => {
        const r = await fetch("https://ipwho.is/");
        const d = await r.json();
        if (!d.success) throw new Error("ipwho fail");
        return {
          country: d.country_code,
          region: d.region,
          city: d.city,
          org: (d.connection && (d.connection.isp || d.connection.org)) || "Unknown",
          tz: (d.timezone && d.timezone.id) || ""
        };
      },
      async () => {
        const r = await fetch("https://ipinfo.io/json");
        const d = await r.json();
        if (!d.country) throw new Error("ipinfo fail");
        return {
          country: d.country,
          region: d.region || "",
          city: d.city || "",
          org: d.org || "Unknown",
          tz: d.timezone || ""
        };
      },
      async () => {
        const r = await fetch("https://ipapi.co/json/");
        const d = await r.json();
        if (!d.country_code) throw new Error("ipapi fail");
        return {
          country: d.country_code,
          region: d.region || "",
          city: d.city || "",
          org: d.org || "Unknown",
          tz: d.timezone || ""
        };
      }
    ];
    for (const fn of sources) {
      try {
        return await fn();
      } catch (_) {}
    }
    throw new Error("出口探测失败，请检查 FlClash 代理是否已连通");
  }

  async function checkIpv6Blocked() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const r = await fetch("https://api6.ipify.org?format=json", { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) return false;
      return true;
    } catch (_) {
      return true;
    }
  }

  $("#btn-probe").addEventListener("click", async () => {
    const btn = $("#btn-probe");
    const list = $("#probe-list");
    const banner = $("#probe-summary");
    btn.disabled = true;
    btn.textContent = "检测中…";
    list.replaceChildren();
    banner.hidden = true;

    runAudit();
    try {
      const [exitInfo, ipv6Blocked] = await Promise.all([fetchExitInfo(), checkIpv6Blocked()]);
      lastExitTz = exitInfo.tz || null;
      updateTzCompare();

      const blockedRegions = new Set(["CN", "HK", "MO", "RU", "BY", "KP", "IR", "SY"]);
      const regionOk = exitInfo.country && !blockedRegions.has(exitInfo.country.toUpperCase());
      const tzOk = Boolean(lastAudit && exitInfo.tz && lastAudit.timezoneId === exitInfo.tz);

      list.append(
        kvRow(
          "当前出口地区（隐藏明文 IP）",
          [exitInfo.country, exitInfo.region, exitInfo.city].filter(Boolean).join(" · "),
          regionOk ? "ok" : "fail",
          regionOk ? "支持地区" : "高危地区"
        ),
        kvRow("出口运营商 / ASN", exitInfo.org, "ok", "已识别"),
        kvRow(
          "IPv6 防泄漏",
          ipv6Blocked ? "IPv6 探测不可达（仅走 IPv4）" : "检测到 IPv6 可达，存在双栈泄露风险",
          ipv6Blocked ? "ok" : "fail",
          ipv6Blocked ? "通过" : "有泄露"
        ),
        kvRow(
          "时区一致性",
          `出口 ${exitInfo.tz || "未知"} ↔ 手机 ${lastAudit ? lastAudit.timezoneId : "未知"}`,
          tzOk ? "ok" : "warn",
          tzOk ? "已对齐" : "未对齐"
        )
      );

      banner.hidden = false;
      if (regionOk && ipv6Blocked && tzOk && lastAudit?.vpnActive) {
        banner.className = "banner ok";
        banner.textContent = "✅ 手机基础防漏项已全部通过！去第 4 步确认系统断线保护即可。";
      } else if (!regionOk || !ipv6Blocked) {
        banner.className = "banner fail";
        banner.textContent = "❌ 检测到高危出口或 IPv6 泄露，请先在 FlClash 启用防漏配置后再重测。";
      } else {
        banner.className = "banner warn";
        banner.textContent = "⚠️ 出口已通，请按提示确认 VPN 接管或去第 4 步对齐手机时区。";
      }
    } catch (e) {
      banner.hidden = false;
      banner.className = "banner fail";
      banner.textContent = e.message || "网络探测失败";
    } finally {
      btn.disabled = false;
      btn.textContent = "一键检测网络";
    }
  });

  // Native Android actions
  $("#btn-audit").addEventListener("click", () => {
    runAudit();
    toast("已刷新手机状态");
  });
  $("#btn-open-flclash").addEventListener("click", () => {
    if (bridge && bridge.openProxyApp) bridge.openProxyApp();
    else window.open("https://github.com/chen08209/FlClash/releases/latest", "_blank");
  });
  $("#btn-vpn-settings").addEventListener("click", () => {
    if (bridge && bridge.openVpnSettings) bridge.openVpnSettings();
    else toast("请在安卓手机「设置 → 网络和互联网 → VPN」中开启");
  });
  $("#btn-date-settings").addEventListener("click", () => {
    if (bridge && bridge.openDateSettings) bridge.openDateSettings();
    else toast("请在安卓手机「设置 → 系统 → 日期和时间」中修改");
  });
  const openCoffee = () => {
    if (bridge && bridge.openExternalUrl) bridge.openExternalUrl("https://ip.net.coffee/claude");
    else window.open("https://ip.net.coffee/claude", "_blank");
  };
  $("#btn-open-ipcoffee").addEventListener("click", openCoffee);
  $("#btn-open-ipcoffee-2").addEventListener("click", openCoffee);

  runAudit();
})();
