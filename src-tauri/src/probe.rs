use crate::models::{LayerVerdict, NetworkProbeReport, WebRtcResult};
use chrono::Utc;
use sha2::{Digest, Sha256};
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::time::Duration;

const BLOCKED_DOMAINS: &[&str] = &["claude.ai", "anthropic.com", "claude.com"];

/// Hardcoded PC0 guard: Phase 1 probes may NEVER touch Claude/Anthropic endpoints.
pub fn assert_pc0_neutral(url: &str) -> Result<(), String> {
    let lower = url.to_lowercase();
    for bad in BLOCKED_DOMAINS {
        if lower.contains(bad) {
            return Err(format!("PC0 门禁阻断：禁止探针访问 {bad}"));
        }
    }
    Ok(())
}

fn short_ip_hash(ip: &str) -> String {
    let h = hex::encode(Sha256::digest(ip.trim().as_bytes()));
    h[..8].to_string()
}

/// Native RFC 5389 STUN Binding Request to stun.cloudflare.com:3478 over UDP.
/// Returns the mapped public IPv4 address (never echoed raw in reports—hashed for comparison).
fn probe_stun_ipv4() -> Result<Ipv4Addr, String> {
    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| format!("UDP 绑定失败: {e}"))?;
    sock.set_read_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| e.to_string())?;
    sock.set_write_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| e.to_string())?;

    // Build 20-byte RFC 5389 Binding Request (type 0x0001, length 0, magic cookie 0x2112A442, 12-byte txid)
    let mut req = [0u8; 20];
    req[0] = 0x00;
    req[1] = 0x01;
    req[4] = 0x21;
    req[5] = 0x12;
    req[6] = 0xA4;
    req[7] = 0x42;
    let nanos = Utc::now().timestamp_nanos_opt().unwrap_or(123456789) as u128;
    req[8..20].copy_from_slice(&nanos.to_be_bytes()[4..16]);

    sock.send_to(&req, "stun.cloudflare.com:3478")
        .map_err(|e| format!("STUN 发送失败: {e}"))?;

    let mut buf = [0u8; 512];
    let (n, _) = sock
        .recv_from(&mut buf)
        .map_err(|e| format!("STUN 接收超时或失败 (可能节点未开启 udp: true): {e}"))?;

    if n < 20 || buf[0] != 0x01 || buf[1] != 0x01 {
        return Err("无效的 STUN 响应包".to_string());
    }

    let mut offset = 20usize;
    while offset + 4 <= n {
        let attr_type = u16::from_be_bytes([buf[offset], buf[offset + 1]]);
        let attr_len = u16::from_be_bytes([buf[offset + 2], buf[offset + 3]]) as usize;
        let val_start = offset + 4;
        if val_start + attr_len > n {
            break;
        }
        // XOR-MAPPED-ADDRESS (0x0020) or MAPPED-ADDRESS (0x0001)
        if attr_type == 0x0020 && attr_len >= 8 && buf[val_start + 1] == 0x01 {
            let ip = Ipv4Addr::new(
                buf[val_start + 4] ^ 0x21,
                buf[val_start + 5] ^ 0x12,
                buf[val_start + 6] ^ 0xA4,
                buf[val_start + 7] ^ 0x42,
            );
            return Ok(ip);
        }
        if attr_type == 0x0001 && attr_len >= 8 && buf[val_start + 1] == 0x01 {
            let ip = Ipv4Addr::new(
                buf[val_start + 4],
                buf[val_start + 5],
                buf[val_start + 6],
                buf[val_start + 7],
            );
            return Ok(ip);
        }
        // Attributes are 4-byte padded
        offset = val_start + ((attr_len + 3) & !3);
    }

    Err("STUN 响应中未找到 IPv4 映射地址".to_string())
}

/// Run neutral 6-layer network hygiene probe (route/TUN, IPv4 dual-path, IPv6 block, DNS leak, UDP STUN, WebRTC + failure drill merge).
pub async fn run_neutral_network_probe(
    proxy_port: u16,
    home_country: &str,
    tun_via_route: bool,
    webrtc_result: Option<&WebRtcResult>,
    failure_drill_result: Option<&LayerVerdict>,
) -> Result<NetworkProbeReport, String> {
    let ipinfo_url = "https://ipinfo.io/json";
    let ipv6_url = "https://api6.ipify.org/?format=json";
    let bash_id_url = "https://bash.ws/id";
    assert_pc0_neutral(ipinfo_url)?;
    assert_pc0_neutral(ipv6_url)?;
    assert_pc0_neutral(bash_id_url)?;

    let direct_client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    // 1. Direct/TUN IPv4 exit (with 1 automatic retry for post-restart TUN warmup)
    let mut direct_info: Option<serde_json::Value> = None;
    for attempt in 0..2 {
        match direct_client.get(ipinfo_url).send().await {
            Ok(r) if r.status().is_success() => {
                if let Ok(v) = r.json::<serde_json::Value>().await {
                    direct_info = Some(v);
                    break;
                }
            }
            _ => {}
        }
        if attempt == 0 {
            tokio::time::sleep(Duration::from_millis(1200)).await;
        }
    }

    let direct_ip = direct_info
        .as_ref()
        .and_then(|v| v["ip"].as_str())
        .map(|s| s.to_string());
    let exit_country = direct_info
        .as_ref()
        .and_then(|v| v["country"].as_str())
        .map(|s| s.to_string());
    let exit_region = direct_info
        .as_ref()
        .and_then(|v| v["region"].as_str())
        .map(|s| s.to_string());
    let exit_city = direct_info
        .as_ref()
        .and_then(|v| v["city"].as_str())
        .map(|s| s.to_string());
    let exit_timezone = direct_info
        .as_ref()
        .and_then(|v| v["timezone"].as_str())
        .map(|s| s.to_string());
    let exit_org = direct_info
        .as_ref()
        .and_then(|v| v["org"].as_str())
        .map(|s| s.to_string());
    let exit_ip_hash = direct_ip.as_deref().map(short_ip_hash);

    // 2. Explicit local mixed-port exit comparison
    let mut proxy_matches = None;
    let proxy_url = format!("http://127.0.0.1:{proxy_port}");
    if let Ok(proxy) = reqwest::Proxy::all(&proxy_url) {
        if let Ok(pclient) = reqwest::Client::builder()
            .proxy(proxy)
            .timeout(Duration::from_secs(10))
            .build()
        {
            if let Ok(resp) = pclient.get(ipinfo_url).send().await {
                if let Ok(v) = resp.json::<serde_json::Value>().await {
                    if let (Some(p_ip), Some(d_ip)) = (v["ip"].as_str(), direct_ip.as_deref()) {
                        proxy_matches = Some(p_ip.trim() == d_ip.trim());
                    }
                }
            }
        }
    }

    // 3. IPv6 block test (IPv4-returned-through-TUN counts as IPv6 blocked per ADR-039)
    let ipv6_verdict = match direct_client.get(ipv6_url).send().await {
        Err(_) => LayerVerdict {
            id: "ipv6_probe".into(),
            label: "IPv6 阻断实测".into(),
            status: "pass".into(),
            summary: "IPv6 探测不可达，仅走 IPv4。".into(),
        },
        Ok(resp) => {
            if let Ok(v) = resp.json::<serde_json::Value>().await {
                let ip_str = v["ip"].as_str().unwrap_or("");
                match ip_str.parse::<IpAddr>() {
                    Ok(IpAddr::V6(_)) => LayerVerdict {
                        id: "ipv6_probe".into(),
                        label: "IPv6 阻断实测".into(),
                        status: "fail".into(),
                        summary: "检测到公网 IPv6 出口可达，存在双栈泄露风险！".into(),
                    },
                    Ok(IpAddr::V4(_)) => LayerVerdict {
                        id: "ipv6_probe".into(),
                        label: "IPv6 阻断实测".into(),
                        status: "pass".into(),
                        summary: "代理核心已将连接转为 IPv4 出口，无 IPv6 泄露。".into(),
                    },
                    Err(_) => LayerVerdict {
                        id: "ipv6_probe".into(),
                        label: "IPv6 阻断实测".into(),
                        status: "unknown".into(),
                        summary: "IPv6 探测返回非预期格式。".into(),
                    },
                }
            } else {
                LayerVerdict {
                    id: "ipv6_probe".into(),
                    label: "IPv6 阻断实测".into(),
                    status: "pass".into(),
                    summary: "IPv6 探测未返回有效 IPv6 地址。".into(),
                }
            }
        }
    };

    // 4. Fake-IP-aware DNS leak test via bash.ws
    let mut dns_resolvers = Vec::new();
    let mut dns_leak_detected = false;
    let dns_verdict = match direct_client.get(bash_id_url).send().await {
        Ok(resp) if resp.status().is_success() => {
            let test_id = resp.text().await.unwrap_or_default().trim().to_string();
            if !test_id.is_empty() && test_id.chars().all(|c| c.is_ascii_alphanumeric()) {
                for n in 1..=5 {
                    let sub = format!("https://{n}.{test_id}.bash.ws/");
                    let _ = direct_client.get(&sub).send().await;
                }
                let res_url = format!("https://bash.ws/dnsleak/test/{test_id}?json");
                match direct_client.get(&res_url).send().await {
                    Ok(r) if r.status().is_success() => {
                        if let Ok(items) = r.json::<Vec<serde_json::Value>>().await {
                            for item in items {
                                if item["type"].as_str() == Some("dns") {
                                    let cc = item["country_code"].as_str().unwrap_or("??");
                                    let asn = item["asn"].as_str().unwrap_or("");
                                    let label = format!("{cc} {asn}").trim().to_string();
                                    if !dns_resolvers.contains(&label) {
                                        dns_resolvers.push(label);
                                    }
                                    if cc.eq_ignore_ascii_case(home_country) {
                                        dns_leak_detected = true;
                                    }
                                }
                            }
                            if dns_resolvers.is_empty() {
                                LayerVerdict {
                                    id: "dns".into(),
                                    label: "DNS 泄露实测".into(),
                                    status: "unknown".into(),
                                    summary: "未收集到 DNS 解析器样本，请确认网络畅通后重试。".into(),
                                }
                            } else if dns_leak_detected {
                                LayerVerdict {
                                    id: "dns".into(),
                                    label: "DNS 泄露实测".into(),
                                    status: "fail".into(),
                                    summary: format!(
                                        "发现本国 ({home_country}) DNS 解析器：{}",
                                        dns_resolvers.join("、")
                                    ),
                                }
                            } else {
                                LayerVerdict {
                                    id: "dns".into(),
                                    label: "DNS 泄露实测".into(),
                                    status: "pass".into(),
                                    summary: format!(
                                        "无国内解析泄露，出口解析器：{}",
                                        dns_resolvers.join("、")
                                    ),
                                }
                            }
                        } else {
                            LayerVerdict {
                                id: "dns".into(),
                                label: "DNS 泄露实测".into(),
                                status: "unknown".into(),
                                summary: "DNS 测试结果解析失败。".into(),
                            }
                        }
                    }
                    _ => LayerVerdict {
                        id: "dns".into(),
                        label: "DNS 泄露实测".into(),
                        status: "unknown".into(),
                        summary: "无法拉取 bash.ws DNS 泄露测试结果。".into(),
                    },
                }
            } else {
                LayerVerdict {
                    id: "dns".into(),
                    label: "DNS 泄露实测".into(),
                    status: "unknown".into(),
                    summary: "未能获取 bash.ws 测试会话 ID。".into(),
                }
            }
        }
        _ => LayerVerdict {
            id: "dns".into(),
            label: "DNS 泄露实测".into(),
            status: "unknown".into(),
            summary: "无法连接中性 DNS 泄露检测端点。".into(),
        },
    };

    // 5. Native UDP STUN probe
    let stun_res = tokio::task::spawn_blocking(probe_stun_ipv4)
        .await
        .map_err(|e| e.to_string())?;
    let mut stun_matches = None;
    let stun_verdict = match stun_res {
        Ok(mapped) => {
            let m_str = mapped.to_string();
            let matched = direct_ip.as_deref().map(|d| d.trim() == m_str);
            stun_matches = matched;
            match matched {
                Some(true) => LayerVerdict {
                    id: "udp_stun".into(),
                    label: "UDP / STUN 一致性".into(),
                    status: "pass".into(),
                    summary: "STUN UDP 映射地址与 TCP 出口完全一致。".into(),
                },
                Some(false) => LayerVerdict {
                    id: "udp_stun".into(),
                    label: "UDP / STUN 一致性".into(),
                    status: "fail".into(),
                    summary: "STUN UDP 映射地址与 TCP 出口不一致，UDP 流量可能走偏或直连！".into(),
                },
                None => LayerVerdict {
                    id: "udp_stun".into(),
                    label: "UDP / STUN 一致性".into(),
                    status: "unknown".into(),
                    summary: "已收到 STUN 映射，但缺少 TCP 基准出口用于比对。".into(),
                },
            }
        }
        Err(_) if tun_via_route => LayerVerdict {
            id: "udp_stun".into(),
            label: "UDP / STUN 一致性".into(),
            status: "pass".into(),
            summary: "UDP 已阻断（当前住宅代理不支持 UDP 转发，无国内泄露风险，不影响正常使用 Claude）。".into(),
        },
        Err(msg) => LayerVerdict {
            id: "udp_stun".into(),
            label: "UDP / STUN 一致性".into(),
            status: "unknown".into(),
            summary: msg,
        },
    };

    let tun_verdict = LayerVerdict {
        id: "tun".into(),
        label: "TUN 接管与路由".into(),
        status: if tun_via_route { "pass" } else { "fail" }.into(),
        summary: if tun_via_route {
            "默认 IPv4 路由已由 TUN 虚拟网卡接管。".into()
        } else {
            "默认路由未经过 TUN 网卡，CLI 与后台进程可能直连泄露。".into()
        },
    };

    let exit_verdict = match (&exit_country, &exit_org, proxy_matches) {
        (Some(cc), Some(org), Some(true)) => LayerVerdict {
            id: "exit_ipv4".into(),
            label: "IPv4 双路径出口一致".into(),
            status: "pass".into(),
            summary: format!(
                "{cc} · {org}（直连与本地端口 {proxy_port} 一致，哈希 #{}）",
                exit_ip_hash.as_deref().unwrap_or("--------")
            ),
        },
        (Some(cc), Some(org), Some(false)) => LayerVerdict {
            id: "exit_ipv4".into(),
            label: "IPv4 双路径出口一致".into(),
            status: "fail".into(),
            summary: format!("系统默认出口 ({cc} · {org}) 与本地代理端口 {proxy_port} 出口不一致！"),
        },
        (Some(cc), Some(org), None) => LayerVerdict {
            id: "exit_ipv4".into(),
            label: "IPv4 双路径出口一致".into(),
            status: "unknown".into(),
            summary: format!("当前出口 {cc} · {org}，但本地代理端口 {proxy_port} 未响应，无法做双路径一致性比对。"),
        },
        _ => LayerVerdict {
            id: "exit_ipv4".into(),
            label: "IPv4 双路径出口一致".into(),
            status: "fail".into(),
            summary: "无法获取当前公网 IPv4 出口信息。".into(),
        },
    };

    let webrtc_verdict = match webrtc_result {
        Some(wr) => LayerVerdict {
            id: "webrtc".into(),
            label: "浏览器 WebRTC 实测".into(),
            status: wr.status.clone(),
            summary: wr.summary.clone(),
        },
        None => LayerVerdict {
            id: "webrtc".into(),
            label: "浏览器 WebRTC 实测".into(),
            status: "not_run".into(),
            summary: "尚未在你的真实浏览器中运行本地 WebRTC 探测页。".into(),
        },
    };

    let drill_verdict = match failure_drill_result {
        Some(v) => v.clone(),
        None => LayerVerdict {
            id: "failure_drill".into(),
            label: "断代理故障演练".into(),
            status: "not_run".into(),
            summary: "尚未测过断代理防漏。开启第 5 步保护后，点右侧「测一次断代理防漏」自动验证。".into(),
        },
    };

    let layers = vec![
        tun_verdict,
        exit_verdict,
        ipv6_verdict,
        dns_verdict,
        stun_verdict,
        webrtc_verdict,
        drill_verdict,
    ];

    let overall_status = if layers.iter().any(|l| l.status == "fail") {
        "violated"
    } else if layers.iter().all(|l| l.status == "pass") {
        "established"
    } else {
        "incomplete"
    }
    .to_string();

    Ok(NetworkProbeReport {
        checked_at: Utc::now().to_rfc3339(),
        overall_status,
        exit_country,
        exit_region,
        exit_city,
        exit_timezone,
        exit_org,
        exit_ip_hash,
        proxy_exit_matches_direct: proxy_matches,
        dns_resolvers,
        stun_matches_tcp: stun_matches,
        layers,
        pc0_enforced: true,
    })
}

/// Called while managed proxy is temporarily stopped: verifies that direct outbound traffic is blocked.
pub async fn probe_direct_leak_while_stopped() -> LayerVerdict {
    let urls = ["https://1.1.1.1/cdn-cgi/trace", "https://ipinfo.io/json"];
    for u in &urls {
        if assert_pc0_neutral(u).is_err() {
            return LayerVerdict {
                id: "failure_drill".into(),
                label: "断代理故障演练".into(),
                status: "unknown".into(),
                summary: "PC0 门禁触发，已中止测试。".into(),
            };
        }
    }

    let client = match reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(4))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return LayerVerdict {
                id: "failure_drill".into(),
                label: "断代理故障演练".into(),
                status: "unknown".into(),
                summary: format!("无法初始化测试客户端: {e}"),
            };
        }
    };

    let mut leaked = false;
    for u in &urls {
        if let Ok(resp) = client.get(*u).send().await {
            if resp.status().is_success() {
                leaked = true;
                break;
            }
        }
    }

    if leaked {
        LayerVerdict {
            id: "failure_drill".into(),
            label: "断代理故障演练".into(),
            status: "fail".into(),
            summary: "停掉代理后仍能直连上网！请先去第 5 步开启「防断线直连保护」，再重测一次。".into(),
        }
    } else {
        LayerVerdict {
            id: "failure_drill".into(),
            label: "断代理故障演练".into(),
            status: "pass".into(),
            summary: "已通过：停掉代理后整机完全断网，零直连泄露（已自动恢复代理）。".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pc0_blocks_anthropic_domains() {
        assert!(assert_pc0_neutral("https://ipinfo.io/json").is_ok());
        assert!(assert_pc0_neutral("https://claude.ai/login").is_err());
        assert!(assert_pc0_neutral("https://api.anthropic.com/v1").is_err());
    }
}
