# Desktop app

`desktop/` is a Tauri 2 window around the browser build. It runs the same code as the browser: the wasm engine,
the ribbon, the library, samples, Python blocks and the exports. The browser build is made with
`vite build --mode desktop` (`npm run build:desktop` in `web/calcpad-web`), and the window loads it from disk. Only
what a webview cannot do natively is different, and that is all in `web/calcpad-web/src/desktop` and `desktop/src/main.rs`.

## Build and run

Needs what the browser build needs (Rust with `wasm32-unknown-unknown`, `wasm-bindgen`, Node), and on Linux the webview
libraries (`libwebkit2gtk-4.1-dev`, `librsvg2-dev`; see the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```sh
tools/build_wasm.sh                        # web/calcpad-web/public/wasm, as for the browser
(cd web && npm install)
cd desktop && npm install
npm run dev                                # the window on the vite dev server (port 5173), with hot reload
npm run build                              # installers in desktop/target/release/bundle/
npx tauri build --no-bundle                # only the program, desktop/target/release/civilkit-calcs
```

`desktop/` is a Cargo workspace of its own, so the root's `cargo build` and `cargo test` do not need Tauri or the
webview libraries. Its version is `web/calcpad-web/package.json`'s (`tauri.conf.json` reads it), which
`tools/set_version.mjs` already sets.

Installers for Windows (MSI and NSIS), macOS (a universal `.dmg`) and Linux (`.deb`, `.rpm`, AppImage) are built by
`.github/workflows/desktop.yml`: a `v*` tag attaches them to a draft release; a pull request or push to `main` that
changes the desktop app, and "Run workflow", keep them as workflow artifacts. They are not code-signed yet, so Windows SmartScreen and macOS Gatekeeper warn on first start.

## What differs from the browser

`src/desktop/flag.ts` `isDesktop` is true only in the desktop build running inside Tauri; the desktop build opened in a
plain browser behaves as the web app.

| | Browser | Desktop |
|---|---|---|
| Open, Save, Save As | File System Access API, else `<input type=file>` and a download | Native dialogs; files are read and written by path (`src/desktop/disk.ts` `DiskHandle`) |
| Recent files | Handles in IndexedDB, when the browser has them | The path in IndexedDB; reopens from disk, or from the library if the file is gone |
| `#write`, `#append` | Kept in the library, downloaded when the content changes | Written next to the worksheet, every time, after the user allows it once per worksheet (an unsaved worksheet keeps them in the library) |
| Downloads (exports, plots, library files) | Browser download | Save dialog (`src/desktop/shell.ts` patches `<a download>` of `blob:` and `data:` URLs) |
| Links (`http`, `mailto`, `window.open`) | New tab | System browser; a `file:` link in a worksheet opens with the system's program, after the usual prompt |
| Leaving with unsaved changes | `beforeunload` prompt | The window asks before it closes |
| Window title | `document.title` | Follows `document.title` |
| Shortcuts the browser owns (Ctrl+O, Ctrl+1..6, Ctrl+L, ...) | Left to the browser | The app's |
| Service worker, update notice | Yes | None (an update is a new install) |
| Suite bar | Wide screens | None |
| Files to open at start | `?sample=` | Command-line arguments, and `.cpd` and `.sheet` opened from the file manager (file association) |

The Rust side has these commands: `pick_open` and `pick_save` (the system's file dialogs), `read_file` and `write_file`
(raw bytes, so no file-system plugin), `take_open_paths` (the files named at start; on macOS, files opened while the app
runs also arrive as the `desktop://open-paths` event) and `may_open_path` (a link to a program or script is not opened).
Tauri's dialog and opener plugins do the rest; the window's permissions are in `desktop/capabilities/main.json`.
`dragDropEnabled` is off in `tauri.conf.json` so that dropping a file reaches the page, as in the browser.

**File access.** The page never names a path of its own. `read_file` and `write_file` accept only a file the user chose
in `pick_open` or `pick_save`, or the system asked the app to open (command line, file association), and, for `#write`,
files below the folder of such a worksheet. Paths are made absolute and resolved through symlinks before they are checked,
`..` is refused, and programs, scripts and dot-files are never written below a worksheet's folder. The grants are kept in
`file-access.json` in the app's data folder, so recent files reopen after a restart. A worksheet that writes files with
`#write` asks once, per worksheet and session, before the first one. Not yet done: a Content-Security-Policy
(`csp` is `null`); it needs a run of the built app on each platform to find what the preview frames and the editor need.

The `isTauri` branch in `main.ts`, `services/tauri-bridge.ts` and `services/server-manager.ts` are upstream
CalcpadCE's desktop app (a .NET `Calcpad.Server` beside the window). They are not used: `isTauri` is `false`.

## Checked (2026-11-30, Linux, WebKitGTK 2.52)

The release program driven by `tauri-driver` and `WebKitWebDriver`, with a worksheet given on the command line:
the app starts on the wasm engine with no service worker, the worksheet opens in a tab with its text from disk,
the results show `b = a·3 = 2·3 = 6`, Write to Disk puts `#write M to out.csv` next to the worksheet (twice in a
row, with the same content), Ctrl+S saves the edited text in place and clears the marker, the window title follows the
document, and the recent file is kept by its path. The same 14 checks passed on the x86_64 AppImage built by CI
(run 46517910193, which also built Windows, macOS and ARM64 Linux). Not checked yet: running on Windows and macOS,
the native dialogs themselves (they cannot be driven), the close prompt, and Python blocks in WebKit.

**One WebKit on Linux at a time.** The AppImage carries the WebKitGTK of Ubuntu 22.04; the `.deb` and `.rpm` use the
system's. Both keep their data in the same folder (`~/.local/share/io.civilkit.calcs`), and an older WebKit cannot
open the IndexedDB a newer one wrote: the AppImage started after a `.deb` on a newer system runs, but without the
library and the recent files' paths (`library.ts` falls back to memory). Settings in localStorage are kept.
