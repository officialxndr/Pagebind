use std::sync::Mutex;
use tauri_plugin_updater::{Update, UpdaterExt};

/// The newer version that was found, kept until someone asks for it.
pub struct Found(pub Mutex<Option<Update>>);

/// Asks GitHub for a newer version. Gives back its number and what changed, or nothing.
#[tauri::command]
pub async fn update_look(app: tauri::AppHandle, found: tauri::State<'_, Found>) -> Result<Option<(String, String)>, String> {
    let new = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let told = new.as_ref().map(|u| (u.version.clone(), u.body.clone().unwrap_or_default()));
    *found.0.lock().unwrap() = new;
    Ok(told)
}

/// Downloads the version that was found and starts its installer, which closes the app and opens it again.
/// The updater refuses a file that is not signed with our key.
#[tauri::command]
pub async fn update_get(found: tauri::State<'_, Found>) -> Result<(), String> {
    let new = found.0.lock().unwrap().clone().ok_or("There is no update to get.")?;
    new.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())
}
