mod login_credentials;
mod usage_receipt;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(usage_receipt::UsageReceiptState::default())
        .invoke_handler(tauri::generate_handler![
            login_credentials::load_remembered_login,
            login_credentials::save_remembered_login,
            login_credentials::clear_remembered_login,
            usage_receipt::open_usage_receipt,
            usage_receipt::usage_receipt_state,
            usage_receipt::close_usage_receipt,
            usage_receipt::resize_usage_receipt
        ])
        .on_window_event(|window, event| {
            if window.label() == "usage-receipt" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    usage_receipt::hide(window.app_handle());
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
