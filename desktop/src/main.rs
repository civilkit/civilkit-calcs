// CivilKit Calcs desktop app: one Tauri window around the browser build (web/calcpad-web, built with
// `--mode desktop`). The engine is the same wasm module as in the browser; this shell only adds what a
// webview lacks: reading and writing files by path, and the files the system asks the app to open.
// The frontend half is web/calcpad-web/src/desktop. See docs/desktop.md.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::sync::Mutex;

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request, Response};
#[cfg(target_os = "macos")]
use tauri::{Emitter, Manager};

/// Files to open that the frontend has not taken yet (command line, file association).
#[derive(Default)]
struct OpenPaths(Mutex<Vec<String>>);

/// Arguments that name an existing file, as absolute paths.
fn file_args(args: impl IntoIterator<Item = String>, cwd: Option<PathBuf>) -> Vec<String> {
    args.into_iter()
        .filter(|a| !a.starts_with('-'))
        .map(PathBuf::from)
        .map(|p| match (&cwd, p.is_absolute()) {
            (Some(cwd), false) => cwd.join(p),
            _ => p,
        })
        .filter(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// The whole file, as raw bytes (an ArrayBuffer in the page).
#[tauri::command]
async fn read_file(path: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || std::fs::read(&path).map_err(|e| format!("{path}: {e}")))
        .await
        .map_err(|e| e.to_string())?
        .map(Response::new)
}

/// Writes the raw request body to the file named by the `path` header (percent-encoded), creating its folder.
#[tauri::command]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("write_file expects the file's bytes as the body".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(|v| percent_decode_str(v).decode_utf8_lossy().into_owned())
        .filter(|p| !p.is_empty())
        .ok_or("write_file needs a path header")?;
    let path = PathBuf::from(path);
    if !path.is_absolute() {
        return Err(format!("{}: not an absolute path", path.display()));
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    std::fs::write(&path, data).map_err(|e| format!("{}: {e}", path.display()))
}

/// The files waiting to be opened; each is handed out once.
#[tauri::command]
fn take_open_paths(state: tauri::State<'_, OpenPaths>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

fn main() {
    let at_start = file_args(std::env::args().skip(1), std::env::current_dir().ok());
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(OpenPaths(Mutex::new(at_start)))
        .invoke_handler(tauri::generate_handler![read_file, write_file, take_open_paths])
        .build(tauri::generate_context!())
        .expect("could not start CivilKit Calcs");
    app.run(|_app, _event| {
        // macOS hands documents to a running app (Finder, the Dock) as an event, not as arguments.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
            if paths.is_empty() {
                return;
            }
            _app.state::<OpenPaths>()
                .0
                .lock()
                .unwrap()
                .extend(paths.iter().cloned());
            let _ = _app.emit("desktop://open-paths", paths);
        }
    });
}
