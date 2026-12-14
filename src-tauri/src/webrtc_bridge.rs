use crate::models::{WebRtcBridgeInfo, WebRtcResult};
use chrono::Utc;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::oneshot;

const PROBE_HTML: &str = r#"<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Claude Env Studio — 真实浏览器 WebRTC 探测桥</title>
  <style>
    body { font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif; background: #F5F2EB; color: #16181A; margin: 0; padding: 32px; }
    .card { max-width: 680px; margin: 0 auto; background: #FFF; border: 1px solid #D8D2C5; border-radius: 14px; padding: 28px; box-shadow: 0 8px 24px rgba(22,24,26,0.06); }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 14px; color: #5C6168; line-height: 1.6; }
    label { display: block; font-size: 13px; font-weight: 600; margin-top: 14px; }
    input[type=text] { width: 100%; box-sizing: border-box; padding: 10px 12px; margin-top: 6px; border: 1px solid #C8C1B4; border-radius: 8px; font-size: 14px; }
    .consent { display: flex; gap: 10px; align-items: flex-start; margin-top: 16px; padding: 12px; background: #F8F6F1; border-radius: 8px; font-size: 13px; }
    button { margin-top: 18px; padding: 11px 20px; background: #16181A; color: #FFF; border: 0; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    pre { margin-top: 16px; background: #16181A; color: #E8E5DC; padding: 14px; border-radius: 8px; font-size: 12px; overflow-x: auto; white-space: pre-wrap; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #E2F4EC; color: #0E855B; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">LOOPBACK 127.0.0.1 · 仅测真实浏览器 WebRTC · 不接触 Claude</span>
    <h1>真实浏览器 WebRTC ICE 探测</h1>
    <p>本页加载时不做任何网络请求。点击开始后仅向 <code>stun:stun.cloudflare.com:3478</code> 发起一次 10 秒 ICE 探测，并把脱敏摘要（不含原始 IP）自动回传给桌面端 Claude Env Studio。</p>
    <label for="alias">浏览器配置代号（如 edge-main / chrome-work）</label>
    <input id="alias" type="text" value="edge-main" placeholder="edge-main" />
    <div class="consent">
      <input id="agree" type="checkbox" />
      <span>我同意在当前真实浏览器配置文件中发起一次 STUN WebRTC 探测，并将脱敏结果回传本机桌面应用。</span>
    </div>
    <button id="runBtn" disabled>开始 WebRTC 探测并回传</button>
    <pre id="out">等待确认并点击开始...</pre>
  </div>
  <script>
    const agree = document.getElementById('agree');
    const runBtn = document.getElementById('runBtn');
    const out = document.getElementById('out');
    agree.addEventListener('change', () => { runBtn.disabled = !agree.checked; });

    runBtn.addEventListener('click', async () => {
      const alias = (document.getElementById('alias').value || 'browser-main').trim();
      runBtn.disabled = true;
      out.textContent = '正在收集 ICE 候选（最多 10 秒）...';

      let hostMdnsOnly = true;
      let srflxV4 = 0;
      let srflxV6 = 0;
      const seen = new Set();

      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
      pc.createDataChannel('probe');

      pc.onicecandidate = (ev) => {
        if (!ev.candidate || !ev.candidate.candidate) return;
        const line = ev.candidate.candidate;
        if (seen.has(line)) return;
        seen.add(line);
        const parts = line.split(' ');
        const addr = parts[4] || '';
        const typIdx = parts.indexOf('typ');
        const typ = typIdx >= 0 ? parts[typIdx + 1] : '';
        if (typ === 'host') {
          if (!addr.endsWith('.local')) hostMdnsOnly = false;
        } else if (typ === 'srflx') {
          if (addr.includes(':')) srflxV6 += 1;
          else if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) srflxV4 += 1;
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 9000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') {
            clearTimeout(timer);
            resolve();
          }
        };
      });
      pc.close();

      let status = 'pass';
      let summary = `host=${hostMdnsOnly ? '仅 mDNS' : '暴露局域网IP'}, IPv4 srflx=${srflxV4}, IPv6 srflx=${srflxV6}`;
      if (srflxV6 > 0) {
        status = 'fail';
        summary = '检测到 IPv6 WebRTC srflx 候选泄露！' + summary;
      } else if (srflxV4 === 0 && !hostMdnsOnly) {
        status = 'unknown';
        summary = '未收到公网 srflx 候选且暴露了内网地址；' + summary;
      }

      const payload = {
        profileAlias: alias,
        status,
        hostMdnsOnly,
        srflxIpv4Count: srflxV4,
        srflxIpv6Count: srflxV6,
        matchesExpectedExit: null,
        summary
      };

      try {
        await fetch('/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        out.textContent = '已完成并自动回传给 Claude Env Studio！\n\n' + JSON.stringify(payload, null, 2);
      } catch (e) {
        out.textContent = '探测完成，但回传桌面端失败（可能本地桥已关闭）：' + e;
      }
      runBtn.disabled = false;
    });
  </script>
</body>
</html>
"#;

pub struct WebRtcBridgeState {
    pub url: Option<String>,
    pub shutdown_tx: Option<oneshot::Sender<()>>,
    pub last_result: Arc<Mutex<Option<WebRtcResult>>>,
}

impl Default for WebRtcBridgeState {
    fn default() -> Self {
        Self {
            url: None,
            shutdown_tx: None,
            last_result: Arc::new(Mutex::new(None)),
        }
    }
}

pub async fn start_bridge(
    state: &Arc<Mutex<WebRtcBridgeState>>,
    duration_secs: u64,
) -> Result<WebRtcBridgeInfo, String> {
    let clamped = duration_secs.clamp(30, 600);

    // Stop any previous listener cleanly
    {
        let mut guard = state.lock().map_err(|_| "状态锁异常".to_string())?;
        if let Some(tx) = guard.shutdown_tx.take() {
            let _ = tx.send(());
        }
        guard.url = None;
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("无法监听回环端口: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();
    let url = format!("http://127.0.0.1:{port}/webrtc-probe.html");

    let (tx, mut rx) = oneshot::channel::<()>();
    let result_slot = {
        let mut guard = state.lock().map_err(|_| "状态锁异常".to_string())?;
        guard.url = Some(url.clone());
        guard.shutdown_tx = Some(tx);
        Arc::clone(&guard.last_result)
    };
    let state_cleanup = Arc::clone(state);

    tokio::spawn(async move {
        let deadline = tokio::time::sleep(std::time::Duration::from_secs(clamped));
        tokio::pin!(deadline);

        loop {
            tokio::select! {
                _ = &mut deadline => break,
                _ = &mut rx => break,
                accept_res = listener.accept() => {
                    if let Ok((mut stream, _)) = accept_res {
                        let slot = Arc::clone(&result_slot);
                        tokio::spawn(async move {
                            let mut buf = [0u8; 8192];
                            if let Ok(n) = stream.read(&mut buf).await {
                                let req = String::from_utf8_lossy(&buf[..n]);
                                if req.starts_with("POST /report ") {
                                    if let Some((_, body)) = req.split_once("\r\n\r\n") {
                                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(body.trim()) {
                                            let res = WebRtcResult {
                                                received_at: Utc::now().to_rfc3339(),
                                                profile_alias: v["profileAlias"].as_str().unwrap_or("browser").to_string(),
                                                status: v["status"].as_str().unwrap_or("unknown").to_string(),
                                                host_mdns_only: v["hostMdnsOnly"].as_bool().unwrap_or(false),
                                                srflx_ipv4_count: v["srflxIpv4Count"].as_u64().unwrap_or(0) as usize,
                                                srflx_ipv6_count: v["srflxIpv6Count"].as_u64().unwrap_or(0) as usize,
                                                matches_expected_exit: v["matchesExpectedExit"].as_bool(),
                                                summary: v["summary"].as_str().unwrap_or("").to_string(),
                                            };
                                            if let Ok(mut g) = slot.lock() {
                                                *g = Some(res);
                                            }
                                        }
                                    }
                                    let resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}";
                                    let _ = stream.write_all(resp.as_bytes()).await;
                                } else {
                                    let body = PROBE_HTML.as_bytes();
                                    let hdr = format!(
                                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                        body.len()
                                    );
                                    let _ = stream.write_all(hdr.as_bytes()).await;
                                    let _ = stream.write_all(body).await;
                                }
                            }
                        });
                    }
                }
            }
        }
        if let Ok(mut guard) = state_cleanup.lock() {
            guard.url = None;
            guard.shutdown_tx = None;
        }
    });

    Ok(WebRtcBridgeInfo {
        running: true,
        url: Some(url),
        expires_in_seconds: clamped,
    })
}

pub fn stop_bridge(state: &Arc<Mutex<WebRtcBridgeState>>) {
    if let Ok(mut guard) = state.lock() {
        if let Some(tx) = guard.shutdown_tx.take() {
            let _ = tx.send(());
        }
        guard.url = None;
    }
}
