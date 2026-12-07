// The desktop app's window: what a browser tab gets from the browser and a webview does not.
// Installed once from main.ts when isDesktop (flag.ts).
//
//   downloads        every <a download> of a blob: or data: URL (exports, plots, library files) asks where to save
//   links            http(s) and mailto links, and window.open of them, go to the system browser, never into the app's window
//   closing          a window with unsaved worksheets asks before it closes (the browser's beforeunload guard does not run)
//   title            the window title follows document.title (the unsaved mark included)
//   files to open    paths given on the command line or by the system (file association) open as tabs

import { invoke } from '@tauri-apps/api/core';
import { t } from '../i18n';
import { saveDownload } from './disk';

const EXTERNAL = /^(https?|mailto):/i;

async function openExternal(url: string): Promise<void> {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
}

async function reportError(text: string): Promise<void> {
    const { message } = await import('@tauri-apps/plugin-dialog');
    await message(text, { title: 'CivilKit Calcs', kind: 'error' });
}

function interceptDownloads(): void {
    // Blob URLs are often revoked right after a.click(), so keep the Blob itself for a while.
    const blobs = new Map<string, Blob>();
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource): string => {
        const url = create(obj);
        if (obj instanceof Blob) {
            blobs.set(url, obj);
            setTimeout(() => blobs.delete(url), 60_000);
        }
        return url;
    };
    const save = (a: HTMLAnchorElement): boolean => {
        if (!a.hasAttribute('download') || !/^(blob|data):/i.test(a.href)) return false;
        const name = a.download || 'download';
        const href = a.href;
        const blob = blobs.get(href);
        void (async () => {
            try {
                await saveDownload(name, blob ?? await (await fetch(href)).blob());
            } catch (e) {
                await reportError(t('shell.saveFailed', { name, reason: e instanceof Error ? e.message : String(e) }));
            }
        })();
        return true;
    };
    // Most downloads are a detached <a> clicked from code, which no document listener sees.
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        if (!save(this)) click.call(this);
    };
    document.addEventListener('click', (e) => {
        const a = (e.target as Element | null)?.closest?.('a');
        if (!a) return;
        if (save(a as HTMLAnchorElement)) {
            e.preventDefault();
            return;
        }
        const href = (a as HTMLAnchorElement).href;
        if (EXTERNAL.test(href) && new URL(href, location.href).origin !== location.origin) {
            e.preventDefault();
            void openExternal(href);
        }
    }, true);
}

function interceptWindowOpen(): void {
    const open = window.open.bind(window);
    window.open = (url?: string | URL, target?: string, features?: string): Window | null => {
        const href = url === undefined ? '' : String(url);
        if (EXTERNAL.test(href)) {
            void openExternal(href);
            return null;
        }
        return open(url, target, features);
    };
}

async function guardClose(isDirty: () => boolean): Promise<void> {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().onCloseRequested(async (e) => {
        if (!isDirty()) return;
        const { ask } = await import('@tauri-apps/plugin-dialog');
        const discard = await ask(t('shell.unsaved.text'), {
            title: t('shell.unsaved.title'), kind: 'warning', okLabel: t('shell.unsaved.close'), cancelLabel: t('shell.unsaved.cancel'),
        });
        if (!discard) e.preventDefault();
    });
}

async function followTitle(): Promise<void> {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    let last = '';
    const sync = () => {
        const t = document.title || 'CivilKit Calcs';
        if (t !== last) void win.setTitle(last = t);
    };
    new MutationObserver(sync).observe(document.head, { subtree: true, childList: true, characterData: true });
    sync();
}

export interface DesktopShellOptions {
    /** True while any tab has unsaved changes. */
    isDirty: () => boolean;
}

/** Downloads, links, the close guard and the title: as early as possible, before anything can download. */
export function installDesktopShell(o: DesktopShellOptions): void {
    interceptDownloads();
    interceptWindowOpen();
    void guardClose(o.isDirty);
    void followTitle();
}

/**
 * Files the app was asked to open: those given at start (command line, a double-click on a
 * .cpd or .sheet) and, on macOS, those opened while it runs. Call once the file layer is ready.
 */
export async function openRequestedFiles(open: (paths: string[]) => Promise<void>): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    await listen<string[]>('desktop://open-paths', (e) => void open(e.payload));
    const paths = await invoke<string[]>('take_open_paths');
    if (paths.length) await open(paths);
}
