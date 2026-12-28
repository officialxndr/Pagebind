//! Saves a file where the phone's Files app shows it, under Pagebind. A phone's web view has no downloads.
use std::path::{Path, PathBuf};
use tauri::{Manager, ipc::{InvokeBody, Request}};

/// The page sends the name as encodeURIComponent makes it.
fn read_name(s: &str) -> String {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::new(), 0);
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| s.get(i + 1..i + 3)).flatten().and_then(|h| u8::from_str_radix(h, 16).ok());
        out.push(hex.unwrap_or(b[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    let clean: String = String::from_utf8_lossy(&out).chars().map(|c| if c.is_control() || "/\\:".contains(c) { ' ' } else { c }).collect();
    let clean = clean.trim().trim_start_matches('.');
    if clean.is_empty() { "File".into() } else { clean.into() }
}

/// "Plan.md", or "Plan 2.md" when there is one already.
fn free(dir: &Path, name: &str) -> PathBuf {
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) if !s.is_empty() => (s, format!(".{e}")), _ => (name, String::new()) };
    (1..).map(|n| dir.join(if n == 1 { name.to_string() } else { format!("{stem} {n}{ext}") })).find(|p| !p.exists()).unwrap()
}

#[tauri::command]
pub async fn keep_file(app: tauri::AppHandle, request: Request<'_>) -> Result<String, String> {
    let name = read_name(request.headers().get("name").and_then(|v| v.to_str().ok()).unwrap_or(""));
    let data = match request.body() {
        InvokeBody::Raw(b) => b.clone(),
        InvokeBody::Json(v) => serde_json::from_value(v.clone()).map_err(|e| e.to_string())?,
    };
    let dir = app.path().document_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let to = free(&dir, &name);
    std::fs::write(&to, data).map_err(|e| e.to_string())?;
    Ok(to.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(read_name("Caf%C3%A9%20list.md"), "Café list.md");
        assert_eq!(read_name("..%2F..%2Fetc%2Fpasswd"), " .. etc passwd");
        assert_eq!(read_name("100%"), "100%");
        assert_eq!(read_name(""), "File");
        assert!(!read_name("a%2Fb%5Cc%3Ad").contains(['/', '\\', ':']));
    }

    #[test]
    fn never_writes_over_a_file() {
        let d = std::env::temp_dir().join(format!("pagebind-keep-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert_eq!(free(&d, "Plan.md"), d.join("Plan.md"));
        std::fs::write(d.join("Plan.md"), "x").unwrap();
        assert_eq!(free(&d, "Plan.md"), d.join("Plan 2.md"));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
