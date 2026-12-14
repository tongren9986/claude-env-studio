mod audit;
mod cleanup;
mod killswitch;
mod mihomo;
mod models;
mod probe;
mod webrtc_bridge;

use mihomo::ManagedMihomoProcess;
use models::{
    AuditReport, KillswitchStatus, LayerVerdict, ManagedConfigRequest, ManagedConfigResult,
    MarkdownExportResult, MihomoRuntimeStatus, NetworkProbeReport, ResidualInventory,
    WebRtcBridgeInfo, WebRtcResult,
};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, State};
use webrtc_bridge::WebRtcBridgeState;

pub struct AppState {
    pub mihomo: Mutex<ManagedMihomoProcess>,
    pub webrtc: Arc<Mutex<WebRtcBridgeState>>,
    pub last_failure_drill: Mutex<Option<LayerVerdict>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            mihomo: Mutex::new(ManagedMihomoProcess::default()),
            webrtc: Arc::new(Mutex::new(WebRtcBridgeState::default())),
            last_failure_drill: Mutex::new(None),
        }
    }
}

#[tauri::command]
async fn run_preflight_audit() -> Result<AuditReport, String> {
    tokio::task::spawn_blocking(audit::run_preflight_audit)
        .await
        .map_err(|e| format!("体检任务异常: {e}"))?
}

#[tauri::command]
async fn align_system_timezone(iana_tz: String) -> Result<AuditReport, String> {
    tokio::task::spawn_blocking(move || audit::align_system_timezone(&iana_tz))
        .await
        .map_err(|e| format!("时区对齐任务异常: {e}"))?
}

#[tauri::command]
async fn generate_mihomo_config(
    req: ManagedConfigRequest,
    state: State<'_, AppState>,
) -> Result<ManagedConfigResult, String> {
    let mut res = mihomo::generate_managed_config(&req)?;
    let mut should_restart = false;
    {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        guard.mixed_port = req.mixed_port;
        guard.controller_port = req.controller_port;
        if let Some(child) = guard.child.as_mut() {
            if child.try_wait().ok().flatten().is_none() {
                should_restart = true;
            } else {
                guard.child = None;
            }
        }
        if should_restart {
            let _ = mihomo::stop_managed_mihomo(&mut guard);
        }
    }

    if should_restart {
        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        {
            let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
            mihomo::start_managed_mihomo(&mut guard, req.mixed_port, req.controller_port)?;
        }
        tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
        res.auto_restarted = true;
    }

    Ok(res)
}

#[tauri::command]
async fn get_mihomo_status(state: State<'_, AppState>) -> Result<MihomoRuntimeStatus, String> {
    let (mixed_port, controller_port) = {
        let guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        (guard.mixed_port, guard.controller_port)
    };
    let mut tmp = ManagedMihomoProcess {
        child: None,
        mixed_port,
        controller_port,
    };
    let mut status = mihomo::get_mihomo_status(&mut tmp).await;
    if let Ok(mut guard) = state.mihomo.lock() {
        if let Some(child) = guard.child.as_mut() {
            if child.try_wait().ok().flatten().is_some() {
                guard.child = None;
            }
        }
        status.managed_pid = guard.child.as_ref().map(|c| c.id());
        status.managed_running = status.managed_pid.is_some() || status.controller_reachable;
    }
    Ok(status)
}

#[tauri::command]
async fn start_mihomo(
    mixed_port: u16,
    controller_port: u16,
    state: State<'_, AppState>,
) -> Result<MihomoRuntimeStatus, String> {
    {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        mihomo::start_managed_mihomo(&mut guard, mixed_port, controller_port)?;
    }
    tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
    get_mihomo_status(state).await
}

#[tauri::command]
async fn stop_mihomo(state: State<'_, AppState>) -> Result<MihomoRuntimeStatus, String> {
    {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        mihomo::stop_managed_mihomo(&mut guard)?;
    }
    get_mihomo_status(state).await
}

#[tauri::command]
async fn run_network_probe(
    proxy_port: u16,
    home_country: String,
    state: State<'_, AppState>,
) -> Result<NetworkProbeReport, String> {
    let tun_via_route = tokio::task::spawn_blocking(audit::run_preflight_audit)
        .await
        .ok()
        .and_then(|r| r.ok())
        .map(|a| a.default_route_via_tun)
        .unwrap_or(false);

    let webrtc_snapshot = state
        .webrtc
        .lock()
        .ok()
        .and_then(|g| g.last_result.lock().ok().and_then(|r| r.clone()));

    let drill_snapshot = state
        .last_failure_drill
        .lock()
        .ok()
        .and_then(|g| g.clone());

    probe::run_neutral_network_probe(
        proxy_port,
        &home_country,
        tun_via_route,
        webrtc_snapshot.as_ref(),
        drill_snapshot.as_ref(),
    )
    .await
}

#[tauri::command]
async fn run_failure_drill(state: State<'_, AppState>) -> Result<LayerVerdict, String> {
    let (was_running, mixed_port, controller_port) = {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        let running = if let Some(child) = guard.child.as_mut() {
            if child.try_wait().ok().flatten().is_some() {
                guard.child = None;
                false
            } else {
                true
            }
        } else {
            false
        };
        (running, guard.mixed_port, guard.controller_port)
    };

    if !was_running {
        return Err("请先在第 2 步启动内置代理，再进行断代理自动断网测试。".to_string());
    }

    // 1. Temporarily stop managed Mihomo
    {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        mihomo::stop_managed_mihomo(&mut guard)?;
    }

    // 2. Wait for TUN teardown
    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;

    // 3. Probe whether direct internet is blocked (PC0 neutral endpoints only)
    let verdict = probe::probe_direct_leak_while_stopped().await;

    // 4. Always restore managed Mihomo and allow TUN + TLS warmup
    {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        let _ = mihomo::start_managed_mihomo(&mut guard, mixed_port, controller_port);
    }
    tokio::time::sleep(std::time::Duration::from_millis(3200)).await;

    if let Ok(mut slot) = state.last_failure_drill.lock() {
        *slot = Some(verdict.clone());
    }

    Ok(verdict)
}

#[tauri::command]
async fn get_killswitch_status() -> Result<KillswitchStatus, String> {
    tokio::task::spawn_blocking(killswitch::get_killswitch_status)
        .await
        .map_err(|e| format!("读取防火墙状态失败: {e}"))?
}

#[tauri::command]
async fn enable_killswitch(state: State<'_, AppState>) -> Result<KillswitchStatus, String> {
    // Ensure managed Mihomo is actually running before blocking direct outbound!
    let is_running = {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        if let Some(child) = guard.child.as_mut() {
            if child.try_wait().ok().flatten().is_some() {
                guard.child = None;
                false
            } else {
                true
            }
        } else {
            false
        }
    };
    if !is_running {
        return Err("请先在第 2 步启动内置代理并确认联网正常后，再开启防断线保护（否则整机将直接断网）。".to_string());
    }

    let bin_path = mihomo::find_mihomo_binary()
        .ok_or_else(|| "未找到内置代理核心路径。".to_string())?
        .to_string_lossy()
        .to_string();

    tokio::task::spawn_blocking(move || killswitch::enable_killswitch(&bin_path))
        .await
        .map_err(|e| format!("开启防断线保护失败: {e}"))?
}

#[tauri::command]
async fn confirm_killswitch_keep() -> Result<KillswitchStatus, String> {
    tokio::task::spawn_blocking(killswitch::confirm_killswitch_keep)
        .await
        .map_err(|e| format!("确认保留保护失败: {e}"))?
}

#[tauri::command]
async fn disable_killswitch(force: Option<bool>) -> Result<KillswitchStatus, String> {
    let f = force.unwrap_or(false);
    tokio::task::spawn_blocking(move || killswitch::disable_killswitch(f))
        .await
        .map_err(|e| format!("关闭防断线保护失败: {e}"))?
}

#[tauri::command]
async fn exit_app(
    stop_proxy: bool,
    disable_protection: bool,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if disable_protection {
        tokio::task::spawn_blocking(|| killswitch::disable_killswitch(false))
            .await
            .map_err(|e| format!("关闭防断线保护失败: {e}"))??;
    }
    if stop_proxy {
        let mut guard = state.mihomo.lock().map_err(|_| "状态锁异常".to_string())?;
        mihomo::stop_managed_mihomo(&mut guard)?;
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn start_webrtc_bridge(
    duration_secs: Option<u64>,
    state: State<'_, AppState>,
) -> Result<WebRtcBridgeInfo, String> {
    let bridge = Arc::clone(&state.webrtc);
    webrtc_bridge::start_bridge(&bridge, duration_secs.unwrap_or(300)).await
}

#[tauri::command]
fn stop_webrtc_bridge(state: State<'_, AppState>) -> Result<(), String> {
    webrtc_bridge::stop_bridge(&state.webrtc);
    Ok(())
}

#[tauri::command]
fn get_webrtc_result(state: State<'_, AppState>) -> Result<Option<WebRtcResult>, String> {
    let guard = state.webrtc.lock().map_err(|_| "状态锁异常".to_string())?;
    let res = guard
        .last_result
        .lock()
        .map_err(|_| "结果锁异常".to_string())?
        .clone();
    Ok(res)
}

#[tauri::command]
async fn scan_local_residuals() -> Result<ResidualInventory, String> {
    tokio::task::spawn_blocking(cleanup::scan_local_residuals)
        .await
        .map_err(|e| format!("残留扫描失败: {e}"))?
}

#[tauri::command]
async fn export_session_markdown(jsonl_path: String) -> Result<MarkdownExportResult, String> {
    tokio::task::spawn_blocking(move || cleanup::export_session_to_markdown(&jsonl_path))
        .await
        .map_err(|e| format!("离线导出失败: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("close-requested", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            run_preflight_audit,
            align_system_timezone,
            generate_mihomo_config,
            get_mihomo_status,
            start_mihomo,
            stop_mihomo,
            run_network_probe,
            run_failure_drill,
            get_killswitch_status,
            enable_killswitch,
            confirm_killswitch_keep,
            disable_killswitch,
            exit_app,
            start_webrtc_bridge,
            stop_webrtc_bridge,
            get_webrtc_result,
            scan_local_residuals,
            export_session_markdown,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Claude Env Studio");
}
