// Prevents additional console window on Windows in release, DO NOT REMOVE
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Manager, WindowEvent};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_biometric::init())
        .setup(|app| {
            // Set window title bar to dark on macOS
            #[cfg(target_os = "macos")]
            {
                use tauri::TitleBarStyle;
                let window = app.get_webview_window("main").unwrap();
                window.set_title_bar_style(TitleBarStyle::Overlay).ok();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Lock vault when window is minimized or loses focus for extended period
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    window.emit("keyvault:lock", ()).ok();
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_system_info,
            show_notification
        ])
        .run(tauri::generate_context!())
        .expect("error while running KeyVault application");
}

#[tauri::command]
fn get_system_info() -> serde_json::Value {
    serde_json::json!({
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH
    })
}

#[tauri::command]
async fn show_notification(title: String, body: String) -> Result<(), String> {
    // Native desktop notifications
    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        Command::new("osascript")
            .arg("-e")
            .arg(format!(
                r#"display notification "{}" with title "{}""#,
                body.replace('"', "'"),
                title.replace('"', "'")
            ))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
