use crate::models::{ChatSessionInfo, MarkdownExportResult, ResidualInventory, ResidualItem};
use chrono::{DateTime, Local, Utc};
use regex::Regex;
use std::collections::HashSet;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};

fn dir_size_bytes(path: &Path) -> u64 {
    if path.is_file() {
        return fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    }
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total = total.saturating_add(dir_size_bytes(&p));
            } else if let Ok(m) = entry.metadata() {
                total = total.saturating_add(m.len());
            }
        }
    }
    total
}

fn to_mb(bytes: u64) -> f64 {
    ((bytes as f64 / (1024.0 * 1024.0)) * 100.0).round() / 100.0
}

/// Phase 1 Read-Only inventory of local Claude residual files & exportable JSONL chat sessions.
pub fn scan_local_residuals() -> Result<ResidualInventory, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法获取用户主目录".to_string())?;
    let local_appdata = dirs::data_local_dir().unwrap_or_else(|| home.join("AppData\\Local"));
    let claude_dir = home.join(".claude");

    let mut items = Vec::new();
    let specs: Vec<(&str, &str, PathBuf, &str, &str)> = vec![
        ("cache", "Claude Code 可再生缓存", claude_dir.join("cache"), "cache", "旧设备换号前建议同盘隔离（无使用损失）"),
        ("telemetry", "遥测与统计缓存", claude_dir.join("telemetry"), "cache", "旧设备换号前建议同盘隔离"),
        ("shell-snapshots", "Shell 快照缓存", claude_dir.join("shell-snapshots"), "cache", "旧设备换号前建议同盘隔离"),
        ("stats-cache", "用量统计缓存", claude_dir.join("stats-cache.json"), "cache", "旧设备换号前建议同盘隔离"),
        ("credentials", "Claude Code 登录凭据 (.credentials.json)", claude_dir.join(".credentials.json"), "credential", "旧被封账号凭据须在登新号前移走隔离"),
        ("projects", "Claude Code 对话记录 (projects)", claude_dir.join("projects"), "conversation", "默认保留！建议先离线导出重要窗口为 Markdown 再决定是否隔离"),
        ("history", "输入提示词历史 (history.jsonl)", claude_dir.join("history.jsonl"), "conversation", "默认保留"),
        ("skills", "自定义 Skills（受保护）", claude_dir.join("skills"), "protected", "始终保护，不纳入自动清理"),
        ("plugins", "已装 Plugins（受保护）", claude_dir.join("plugins"), "protected", "始终保护，不纳入自动清理"),
        ("settings", "全局设置 settings.json（受保护）", claude_dir.join("settings.json"), "protected", "始终保护，不纳入自动清理"),
    ];

    for (id, label, path, tier, rec) in specs {
        let exists = path.exists();
        let size_mb = if exists { to_mb(dir_size_bytes(&path)) } else { 0.0 };
        items.push(ResidualItem {
            id: id.into(),
            label: label.into(),
            path: path.to_string_lossy().to_string(),
            tier: tier.into(),
            exists,
            size_mb,
            recommendation: rec.into(),
        });
    }

    // Detect Claude Desktop MSIX package LocalCache dynamically
    let packages_dir = local_appdata.join("Packages");
    if let Ok(entries) = fs::read_dir(&packages_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("Claude_") {
                let lc = entry.path().join("LocalCache");
                let exists = lc.exists();
                let size_mb = if exists { to_mb(dir_size_bytes(&lc)) } else { 0.0 };
                items.push(ResidualItem {
                    id: "desktop-msix".into(),
                    label: format!("Claude 桌面端 MSIX 本地数据 ({name})"),
                    path: lc.to_string_lossy().to_string(),
                    tier: "desktop".into(),
                    exists,
                    size_mb,
                    recommendation: "换新号登桌面端前，请在 Windows 应用设置点“重置 (Reset)”或同盘隔离以清除旧登录态".into(),
                });
                break;
            }
        }
    }

    // List top 25 largest/newest exportable Claude Code JSONL sessions
    let mut sessions = Vec::new();
    let proj_root = claude_dir.join("projects");
    if proj_root.is_dir() {
        if let Ok(proj_dirs) = fs::read_dir(&proj_root) {
            for pdir in proj_dirs.flatten() {
                if !pdir.path().is_dir() {
                    continue;
                }
                let pdir_name = pdir.file_name().to_string_lossy().to_string();
                if let Ok(files) = fs::read_dir(pdir.path()) {
                    for f in files.flatten() {
                        let fp = f.path();
                        if fp.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                            continue;
                        }
                        if let Ok(meta) = f.metadata() {
                            if meta.len() < 1024 {
                                continue;
                            }
                            let modified_at = meta
                                .modified()
                                .ok()
                                .map(|st| {
                                    let dt: DateTime<Local> = st.into();
                                    dt.format("%Y-%m-%d %H:%M").to_string()
                                })
                                .unwrap_or_default();
                            let title = quick_read_session_title(&fp)
                                .unwrap_or_else(|| f.file_name().to_string_lossy().to_string());
                            sessions.push(ChatSessionInfo {
                                project_dir: pdir_name.clone(),
                                file_name: f.file_name().to_string_lossy().to_string(),
                                full_path: fp.to_string_lossy().to_string(),
                                title,
                                size_mb: to_mb(meta.len()),
                                modified_at,
                            });
                        }
                    }
                }
            }
        }
    }
    sessions.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    sessions.truncate(25);

    Ok(ResidualInventory {
        scanned_at: Utc::now().to_rfc3339(),
        claude_process_running: false,
        items,
        sessions,
    })
}

fn quick_read_session_title(path: &Path) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let reader = BufReader::new(file);
    let mut first_user: Option<String> = None;
    for (idx, line) in reader.lines().enumerate() {
        if idx > 80 {
            break;
        }
        let Ok(ln) = line else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&ln) else { continue };
        let t = v["type"].as_str().unwrap_or("");
        if t == "custom-title" {
            if let Some(ct) = v["customTitle"].as_str() {
                if !ct.trim().is_empty() {
                    return Some(ct.trim().chars().take(64).collect());
                }
            }
        }
        if t == "user" && first_user.is_none() {
            if let Some(s) = extract_message_text(&v["message"]["content"]) {
                let clean: String = s.replace('\n', " ").chars().take(60).collect();
                if !clean.is_empty() {
                    first_user = Some(clean);
                }
            }
        }
    }
    first_user
}

fn extract_message_text(content: &serde_json::Value) -> Option<String> {
    if let Some(s) = content.as_str() {
        let trimmed = s.trim();
        return if trimmed.is_empty() { None } else { Some(trimmed.to_string()) };
    }
    if let Some(arr) = content.as_array() {
        let mut parts = Vec::new();
        for item in arr {
            match item["type"].as_str() {
                Some("text") => {
                    if let Some(t) = item["text"].as_str() {
                        let tr = t.trim();
                        if !tr.is_empty() {
                            parts.push(tr.to_string());
                        }
                    }
                }
                Some("tool_use") => {
                    let name = item["name"].as_str().unwrap_or("tool");
                    parts.push(format!("> [调用工具: `{name}`]"));
                }
                Some("image") => parts.push("> [图片]".to_string()),
                _ => {}
            }
        }
        if !parts.is_empty() {
            return Some(parts.join("\n\n"));
        }
    }
    None
}

/// Offline exporter: turns a large Claude Code `.jsonl` session into a clean, readable Markdown backup
/// (strips massive base64 image blobs & raw tool outputs, scans text for IP-check traces).
pub fn export_session_to_markdown(jsonl_path: &str) -> Result<MarkdownExportResult, String> {
    let src = PathBuf::from(jsonl_path);
    if !src.is_file() {
        return Err("指定的会话 .jsonl 文件不存在。".to_string());
    }
    let docs_dir = dirs::document_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "无法定位文档目录".to_string())?
        .join("Claude-Chat-Backups");
    fs::create_dir_all(&docs_dir).map_err(|e| format!("创建备份目录失败: {e}"))?;

    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("session");
    let stamp = Local::now().format("%Y%m%d-%H%M%S");
    let dst = docs_dir.join(format!("{stem}_{stamp}.md"));

    let ip_re = Regex::new(
        r"(?i)ipinfo\.io|ip\.sb|ifconfig\.(me|co)|icanhazip|ipify|ip-api\.com|cip\.cc|ip\.net\.coffee|dnsleaktest|ipleak",
    )
    .unwrap();

    let file = fs::File::open(&src).map_err(|e| format!("打开源文件失败: {e}"))?;
    let reader = BufReader::new(file);
    let mut out = fs::File::create(&dst).map_err(|e| format!("创建 Markdown 失败: {e}"))?;

    writeln!(out, "# Claude Code 会话离线备份\n\n- 源文件：`{}`\n\n---\n", stem)
        .map_err(|e| e.to_string())?;

    let mut seen_uuids = HashSet::new();
    let mut turns = 0usize;
    let mut ip_warnings = 0usize;

    for line in reader.lines().flatten() {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else {
            continue;
        };
        let role = v["type"].as_str().unwrap_or("");
        if role != "user" && role != "assistant" {
            continue;
        }
        if v["isMeta"].as_bool().unwrap_or(false) {
            continue;
        }
        if let Some(uid) = v["uuid"].as_str() {
            if !seen_uuids.insert(uid.to_string()) {
                continue;
            }
        }
        if role == "user" && v["message"]["content"].is_array() {
            let has_text = v["message"]["content"]
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .any(|x| x["type"].as_str() == Some("text") && !x["text"].as_str().unwrap_or("").trim().is_empty())
                })
                .unwrap_or(false);
            if !has_text {
                continue;
            }
        }
        let Some(text) = extract_message_text(&v["message"]["content"]) else {
            continue;
        };
        if ip_re.is_match(&text) {
            ip_warnings += 1;
        }
        turns += 1;
        let label = if role == "user" { "User" } else { "Claude" };
        let ts = v["timestamp"]
            .as_str()
            .map(|s| s.chars().take(19).collect::<String>().replace('T', " "))
            .unwrap_or_default();
        writeln!(out, "## {}. {} ({})\n\n{}\n\n---\n", turns, label, ts, text)
            .map_err(|e| e.to_string())?;
    }

    let kb = fs::metadata(&dst).map(|m| m.len() as f64 / 1024.0).unwrap_or(0.0);
    let kb_rounded = (kb * 10.0).round() / 10.0;

    Ok(MarkdownExportResult {
        output_path: dst.to_string_lossy().to_string(),
        exported_turns: turns,
        output_kb: kb_rounded,
        ip_trace_warning_count: ip_warnings,
        summary: format!(
            "已离线导出 {turns} 轮纯文字对话（{kb_rounded} KB），查 IP 站点命中 {ip_warnings} 处（已自动过滤原始工具与 Base64 噪音）。"
        ),
    })
}
