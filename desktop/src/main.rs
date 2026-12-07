// CivilKit Calcs desktop app: one Tauri window around the browser build (web/calcpad-web, built with
// `--mode desktop`). The engine is the same wasm module as in the browser; this shell only adds what a
// webview lacks: reading and writing files by path, and the files the system asks the app to open.
// The frontend half is web/calcpad-web/src/desktop. See docs/desktop.md.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use percent_encoding::percent_decode_str;
use serde::Deserialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
#[cfg(target_os = "macos")]
use tauri::Emitter;

/// What the page may read and write. The page never names a path of its own: a file or folder is added
/// here only when the user chose it in a dialog the shell showed, or the system asked the app to open it
/// (command line, file association). Everything is kept as a canonical path, so symlinks and `..` cannot
/// lead out of a grant.
///
///   files  read, and write in place (a worksheet opened or saved by the user)
///   dirs   write below (the folder of a worksheet: where `#write` puts its files)
#[derive(Default)]
struct Grants {
    files: HashSet<PathBuf>,
    dirs: HashSet<PathBuf>,
}

/// The grants, kept across runs in the app's data folder so recent files open again after a restart.
struct Access {
    grants: Mutex<Grants>,
    store: Option<PathBuf>,
}

/// Files to open that the frontend has not taken yet (command line, file association).
#[derive(Default)]
struct OpenPaths(Mutex<Vec<String>>);

/// Extensions that run or load as code. Never written below a granted folder (`#write`) and never opened from a link.
const EXECUTABLE: &[&str] = &[
    "exe", "dll", "bat", "cmd", "com", "msi", "scr", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "lnk", "reg", "jar",
    "sh", "bash", "zsh", "command", "app", "desktop", "appimage", "pkg", "dmg", "so", "dylib", "plist", "service",
];

fn is_executable(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXECUTABLE.iter().any(|x| x.eq_ignore_ascii_case(e)))
}

/// `path` made absolute with no `..`, its nearest existing folder resolved through symlinks.
/// The file itself may not exist yet.
fn resolve(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() {
        return Err(format!("{}: not an absolute path", path.display()));
    }
    if path.components().any(|c| c == Component::ParentDir) {
        return Err(format!("{}: `..` is not allowed", path.display()));
    }
    let mut tail = Vec::new();
    let mut head = path;
    loop {
        match head.canonicalize() {
            Ok(real) => return Ok(tail.iter().rev().fold(real, |p, c| p.join(c))),
            Err(_) => {
                let (Some(name), Some(parent)) = (head.file_name(), head.parent()) else {
                    return Err(format!("{}: no such folder", path.display()));
                };
                tail.push(name.to_owned());
                head = parent;
            }
        }
    }
}

impl Access {
    fn load(store: Option<PathBuf>) -> Self {
        let mut g = Grants::default();
        if let Some(text) = store.as_ref().and_then(|p| std::fs::read_to_string(p).ok()) {
            if let Ok(saved) = serde_json::from_str::<Saved>(&text) {
                g.files = saved.files.into_iter().map(PathBuf::from).collect();
                g.dirs = saved.dirs.into_iter().map(PathBuf::from).collect();
            }
        }
        Access { grants: Mutex::new(g), store }
    }

    /// Lets the page read and write `path` in place and, with `folder`, write below its folder.
    fn grant(&self, path: &Path, folder: bool) {
        let Ok(real) = resolve(path) else { return };
        let mut g = self.grants.lock().unwrap();
        g.files.insert(real.clone());
        if folder {
            if let Some(dir) = real.parent() {
                g.dirs.insert(dir.to_owned());
            }
        }
        if let Some(store) = &self.store {
            let saved = Saved {
                files: g.files.iter().map(|p| p.to_string_lossy().into_owned()).collect(),
                dirs: g.dirs.iter().map(|p| p.to_string_lossy().into_owned()).collect(),
            };
            if let (Some(dir), Ok(text)) = (store.parent(), serde_json::to_string(&saved)) {
                let _ = std::fs::create_dir_all(dir);
                let _ = std::fs::write(store, text);
            }
        }
    }

    fn can_read(&self, path: &Path) -> Result<PathBuf, String> {
        let real = resolve(path)?;
        if self.grants.lock().unwrap().files.contains(&real) {
            Ok(real)
        } else {
            Err(format!("{}: not a file you opened or saved", path.display()))
        }
    }

    fn can_write(&self, path: &Path) -> Result<PathBuf, String> {
        let real = resolve(path)?;
        let g = self.grants.lock().unwrap();
        if g.files.contains(&real) {
            return Ok(real);
        }
        let hidden = real.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with('.'));
        if !hidden && !is_executable(&real) && g.dirs.iter().any(|d| real.starts_with(d)) {
            return Ok(real);
        }
        Err(format!("{}: outside the folders of your worksheets", path.display()))
    }
}

#[derive(serde::Serialize, Deserialize, Default)]
struct Saved {
    files: Vec<String>,
    dirs: Vec<String>,
}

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

#[derive(Deserialize)]
struct Filter {
    name: String,
    extensions: Vec<String>,
}

fn add_filters<R: tauri::Runtime>(mut b: tauri_plugin_dialog::FileDialogBuilder<R>, filters: &[Filter]) -> tauri_plugin_dialog::FileDialogBuilder<R> {
    for f in filters {
        let ext: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        b = b.add_filter(&f.name, &ext);
    }
    b
}

/// The system's open dialog. The files chosen, and their folders' `#write` rights, are granted to the page.
#[tauri::command]
async fn pick_open(app: AppHandle, multiple: bool, filters: Vec<Filter>) -> Result<Vec<String>, String> {
    let dialog = add_filters(app.dialog().file(), &filters);
    let picked = if multiple {
        dialog.blocking_pick_files().unwrap_or_default()
    } else {
        dialog.blocking_pick_file().into_iter().collect()
    };
    let access = app.state::<Access>();
    let mut out = Vec::new();
    for p in picked {
        let path = p.into_path().map_err(|e| e.to_string())?;
        access.grant(&path, true);
        out.push(path.to_string_lossy().into_owned());
    }
    Ok(out)
}

/// The system's save dialog. The file chosen is granted to the page; with `beside`, so is writing below its folder
/// (a worksheet saved by the user), which an export is not given.
#[tauri::command]
async fn pick_save(app: AppHandle, suggested_name: Option<String>, filters: Vec<Filter>, beside: bool) -> Result<Option<String>, String> {
    let mut dialog = add_filters(app.dialog().file(), &filters);
    if let Some(name) = suggested_name.filter(|n| !n.is_empty()) {
        dialog = dialog.set_file_name(name);
    }
    let Some(picked) = dialog.blocking_save_file() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    app.state::<Access>().grant(&path, beside);
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Whether a link to `path` may be handed to the system to open: not a program or script.
#[tauri::command]
fn may_open_path(path: String) -> bool {
    !is_executable(Path::new(&path))
}

/// The whole file, as raw bytes (an ArrayBuffer in the page).
#[tauri::command]
async fn read_file(app: AppHandle, path: String) -> Result<Response, String> {
    let real = app.state::<Access>().can_read(Path::new(&path))?;
    tauri::async_runtime::spawn_blocking(move || std::fs::read(&real).map_err(|e| format!("{path}: {e}")))
        .await
        .map_err(|e| e.to_string())?
        .map(Response::new)
}

/// Writes the raw request body to the file named by the `path` header (percent-encoded), creating its folder.
#[tauri::command]
fn write_file(app: AppHandle, request: Request<'_>) -> Result<(), String> {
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
    let path = app.state::<Access>().can_write(Path::new(&path))?;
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
        .manage(OpenPaths(Mutex::new(at_start.clone())))
        .setup(move |app| {
            let store = app.path().app_data_dir().ok().map(|d| d.join("file-access.json"));
            let access = Access::load(store);
            for p in &at_start {
                access.grant(Path::new(p), true);
            }
            app.manage(access);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![pick_open, pick_save, may_open_path, read_file, write_file, take_open_paths])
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
            for p in &paths {
                _app.state::<Access>().grant(Path::new(p), true);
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

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ckc-access-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    #[test]
    fn nothing_is_allowed_until_granted() {
        let dir = scratch("none");
        let a = Access::load(None);
        std::fs::write(dir.join("a.cpd"), "x").unwrap();
        assert!(a.can_read(&dir.join("a.cpd")).is_err());
        assert!(a.can_write(&dir.join("a.cpd")).is_err());
    }

    #[test]
    fn a_granted_file_reads_and_writes_in_place_but_not_its_neighbours() {
        let dir = scratch("file");
        let a = Access::load(None);
        std::fs::write(dir.join("a.cpd"), "x").unwrap();
        std::fs::write(dir.join("b.cpd"), "x").unwrap();
        a.grant(&dir.join("a.cpd"), false);
        assert!(a.can_read(&dir.join("a.cpd")).is_ok());
        assert!(a.can_write(&dir.join("a.cpd")).is_ok());
        assert!(a.can_read(&dir.join("b.cpd")).is_err());
        assert!(a.can_write(&dir.join("b.cpd")).is_err());
    }

    #[test]
    fn a_worksheet_folder_takes_writes_below_it_but_never_reads() {
        let dir = scratch("dir");
        let a = Access::load(None);
        a.grant(&dir.join("w.cpd"), true);
        assert!(a.can_write(&dir.join("out.csv")).is_ok());
        assert!(a.can_write(&dir.join("sub/deeper/out.csv")).is_ok());
        assert!(a.can_read(&dir.join("out.csv")).is_err());
    }

    #[test]
    fn dotdot_and_relative_paths_are_refused() {
        let dir = scratch("dotdot");
        let a = Access::load(None);
        a.grant(&dir.join("w.cpd"), true);
        assert!(a.can_write(&dir.join("sub/../../escape.txt")).is_err());
        assert!(a.can_write(Path::new("relative.txt")).is_err());
    }

    #[test]
    fn programs_and_dotfiles_are_not_written_below_a_folder() {
        let dir = scratch("exec");
        let a = Access::load(None);
        a.grant(&dir.join("w.cpd"), true);
        for bad in ["run.sh", "setup.EXE", "x.bat", ".bashrc", "sub/.ssh", "a.app", "z.desktop"] {
            assert!(a.can_write(&dir.join(bad)).is_err(), "{bad}");
        }
        assert!(a.can_write(&dir.join("table.csv")).is_ok());
    }

    #[cfg(unix)]
    #[test]
    fn a_symlink_out_of_the_folder_does_not_lead_out() {
        let dir = scratch("link");
        let outside = scratch("link-outside");
        std::os::unix::fs::symlink(&outside, dir.join("out")).unwrap();
        std::os::unix::fs::symlink(outside.join("victim.txt"), dir.join("file-link")).unwrap();
        let a = Access::load(None);
        a.grant(&dir.join("w.cpd"), true);
        assert!(a.can_write(&dir.join("out/new.txt")).is_err());
        std::fs::write(outside.join("victim.txt"), "x").unwrap();
        assert!(a.can_write(&dir.join("file-link")).is_err());
    }

    #[test]
    fn grants_survive_a_restart() {
        let dir = scratch("store");
        let store = dir.join("data/file-access.json");
        let a = Access::load(Some(store.clone()));
        a.grant(&dir.join("w.cpd"), true);
        std::fs::write(dir.join("w.cpd"), "x").unwrap();
        let b = Access::load(Some(store));
        assert!(b.can_read(&dir.join("w.cpd")).is_ok());
        assert!(b.can_write(&dir.join("t.csv")).is_ok());
    }

    #[test]
    fn links_to_programs_are_not_opened() {
        assert!(!may_open_path("/Applications/Thing.app".into()));
        assert!(!may_open_path("C:\\x\\setup.exe".into()));
        assert!(may_open_path("/home/me/report.pdf".into()));
    }
}
