use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};
use tauri::{Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

const WINDOW_LABEL: &str = "usage-receipt";
const WINDOW_WIDTH: f64 = 440.0;
const INITIAL_HEIGHT: f64 = 680.0;
const MIN_HEIGHT: f64 = 240.0;
const RECEIPT_UPDATED_EVENT: &str = "assistant:usage-receipt-update";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageReceiptPayload {
    pub title: String,
    pub owner_name: String,
    pub owner_initials: String,
    pub usage: Value,
    #[serde(default)]
    pub open_seq: u64,
}

#[derive(Default)]
pub struct UsageReceiptState {
    payload: Mutex<Option<UsageReceiptPayload>>,
    seq: AtomicU64,
}

fn target_monitor(app: &tauri::AppHandle) -> Result<tauri::Monitor, String> {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        return Ok(monitor);
    }

    app.available_monitors()
        .map_err(|error| error.to_string())?
        .into_iter()
        .next()
        .ok_or_else(|| "未找到可用显示器".to_string())
}

#[cfg(target_os = "macos")]
fn elevate_above_menubar(window: &tauri::WebviewWindow) {
    use objc2_app_kit::NSWindow;

    if let Ok(ns_window_ptr) = window.ns_window() {
        // Keep the overlay above the menu bar so it can join the MacBook notch.
        let ns_window = unsafe { &*(ns_window_ptr as *const NSWindow) };
        ns_window.setLevel(25);
    }
}

fn position_window(app: &tauri::AppHandle, logical_height: f64) -> Result<(), String> {
    let window = app
        .get_webview_window(WINDOW_LABEL)
        .ok_or("小票窗口不存在")?;
    let monitor = target_monitor(app)?;
    let scale = monitor.scale_factor();
    let screen_pos = monitor.position();
    let screen_size = monitor.size();
    let max_logical_height = ((screen_size.height as f64) / scale - 24.0).max(MIN_HEIGHT);
    let height = logical_height.clamp(MIN_HEIGHT, max_logical_height);
    let width = WINDOW_WIDTH.min(screen_size.width as f64 / scale);

    #[cfg(target_os = "macos")]
    elevate_above_menubar(&window);

    window
        .set_size(tauri::LogicalSize::new(width, height))
        .map_err(|error| error.to_string())?;

    let x = screen_pos.x as f64 + (screen_size.width as f64 - width * scale) / 2.0;
    #[cfg(target_os = "macos")]
    let y = screen_pos.y as f64;
    #[cfg(not(target_os = "macos"))]
    let y = monitor.work_area().position.y as f64;

    window
        .set_position(tauri::PhysicalPosition::new(
            x.round() as i32,
            y.round() as i32,
        ))
        .map_err(|error| error.to_string())
}

fn ensure_window(app: &tauri::AppHandle) -> tauri::Result<()> {
    if app.get_webview_window(WINDOW_LABEL).is_some() {
        return Ok(());
    }

    let window = WebviewWindowBuilder::new(
        app,
        WINDOW_LABEL,
        WebviewUrl::App("index.html?view=notch-receipt".into()),
    )
    .title("AI Usage Receipt")
    .inner_size(WINDOW_WIDTH, INITIAL_HEIGHT)
    .decorations(false)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .shadow(false)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .visible(false);

    #[cfg(target_os = "macos")]
    let window = window.visible_on_all_workspaces(true);

    window.build()?;
    Ok(())
}

pub fn hide(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
        let _ = window.hide();
    }
}

#[tauri::command]
pub fn open_usage_receipt(
    app: tauri::AppHandle,
    caller: tauri::WebviewWindow,
    state: State<'_, UsageReceiptState>,
    mut receipt: UsageReceiptPayload,
) -> Result<(), String> {
    if caller.label() != "main" {
        return Err("仅主窗口可以打开小票".into());
    }

    receipt.open_seq = state.seq.fetch_add(1, Ordering::SeqCst) + 1;
    *state.payload.lock().map_err(|error| error.to_string())? = Some(receipt.clone());
    ensure_window(&app).map_err(|error| error.to_string())?;
    position_window(&app, INITIAL_HEIGHT)?;
    let window = app
        .get_webview_window(WINDOW_LABEL)
        .ok_or("小票窗口不存在")?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    let _ = app.emit_to(WINDOW_LABEL, RECEIPT_UPDATED_EVENT, receipt);
    Ok(())
}

#[tauri::command]
pub fn usage_receipt_state(
    window: tauri::WebviewWindow,
    state: State<'_, UsageReceiptState>,
) -> Result<Option<UsageReceiptPayload>, String> {
    if window.label() != WINDOW_LABEL {
        return Err("仅小票窗口可以读取小票数据".into());
    }

    state
        .payload
        .lock()
        .map(|payload| payload.clone())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn close_usage_receipt(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != WINDOW_LABEL {
        return Err("仅小票窗口可以关闭小票".into());
    }

    hide(window.app_handle());
    Ok(())
}

#[tauri::command]
pub fn resize_usage_receipt(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    height: f64,
) -> Result<(), String> {
    if window.label() != WINDOW_LABEL || !height.is_finite() {
        return Err("无效小票窗口尺寸".into());
    }

    position_window(&app, height)
}
