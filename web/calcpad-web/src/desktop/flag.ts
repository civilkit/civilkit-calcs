// The CivilKit desktop app (desktop/, a Tauri 2 shell) loads the browser build made with
// `vite build --mode desktop`. It runs the same code as the browser (the wasm engine, the ribbon,
// the library); src/desktop only swaps what a browser cannot do natively: open and save files on
// disk, save downloads through a save dialog, open links in the system browser, and ask before
// closing a window with unsaved changes. See docs/desktop.md.
//
// Both the build flag and the Tauri runtime must be there, so the desktop build opened in a plain
// browser (`npm run dev -- --mode desktop`) behaves as the web app.

export const isDesktop: boolean = import.meta.env.VITE_DESKTOP === '1'
    && typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined';
