mod back;
#[cfg_attr(desktop, allow(dead_code, unused_macros))]
mod keep;
#[cfg(desktop)]
mod update;
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::Duration;
#[cfg(desktop)]
use tauri::Manager;

/// Google sends people back to this computer after they sign in. This is where the app listens for that, and only then.
struct Back(Mutex<Option<TcpListener>>);

#[tauri::command]
fn google_listen(back: tauri::State<Back>) -> Result<u16, String> {
    let (l, port) = back::open()?;
    *back.0.lock().unwrap() = Some(l);
    Ok(port)
}

/// Waits up to ten minutes and gives back the address that was asked for, such as "/?state=…&code=…".
#[tauri::command]
async fn google_wait(back: tauri::State<'_, Back>) -> Result<String, String> {
    let l = back.0.lock().unwrap().take().ok_or("Nothing is being waited for.")?;
    tauri::async_runtime::spawn_blocking(move || back::wait(l, Duration::from_secs(600)))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg_attr(mobile, allow(unused_mut))]
    let mut app = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // Opening Pagebind twice brings the open window forward.
        app = app.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Found(Mutex::new(None)));
    }
    // The opener plugin sends web links to the default browser.
    app.plugin(tauri_plugin_opener::init())
        .manage(Back(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            google_listen,
            google_wait,
            #[cfg(mobile)]
            keep::keep_file,
            #[cfg(desktop)]
            update::update_look,
            #[cfg(desktop)]
            update::update_get
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pagebind");
}
