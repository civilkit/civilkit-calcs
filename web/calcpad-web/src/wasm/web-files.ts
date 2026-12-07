// calcpad-rs: files in the browser build. Upstream's file handling (open, save, recent files,
// drag and drop) is wired to Tauri's native dialogs only; this module gives the web build its
// own, without a server:
//
//   File menu (ribbon, top)        New, Open, Samples, Save, Save As, Recent, Print, Export, the library
//   Ctrl+O / Ctrl+S / Ctrl+Shift+S open and save
//   drag and drop                   .cpd opens in the editor, any other file joins the library
//
// Saving uses the File System Access API where the browser has it (the file is written in
// place) and falls back to a download. Recent files are listed in localStorage; where the
// API exists their handles are kept in IndexedDB so they reopen without a picker. Every
// opened worksheet and every added file goes into the library (library.ts), which is what
// #include and #read resolve against. Files a worksheet writes are added to the library and
// downloaded when their content changes.
//
// The desktop app (src/desktop) gives the same code native pickers and real paths: a DiskHandle
// stands in for the browser's file handle, recent files reopen from disk, and #write files are
// written next to the worksheet instead of downloaded.

import { replaceCStyleOperators } from './c-style';
import { isSheetText, withMarker } from './sheet';
import { newSheet } from './sheet-ui';
import type { FileLibrary } from './library';
import { hasMatlabBlock, isFunctionFile, MATLAB_ENABLED } from './matlab-blocks';
import { buildMatlabProject } from './matlab-export';
import { buildCpz, readCpz } from './cpz';
import { dbRequest, libraryPath, STORE_HANDLES } from './library';
import { hostMode } from '../host/flag';
import type { EngineFile } from './transport';
import { isDesktop } from '../desktop/flag';
import * as disk from '../desktop/disk';

/** The parts of calcpad-web's TabManager this module uses. */
export interface TabsLike {
    readonly activeTab: { id: string; title: string; filePath: string | null; dirty: boolean } | null;
    readonly activeModel: { getValue(): string } | null;
    findByPath(filePath: string): { id: string } | null;
    openFile(filePath: string, content: string): string;
    activate(id: string): void;
    newUntitled(content?: string, title?: string): string;
    markActiveSaved(opts?: { filePath?: string }): void;
}

export interface WebFilesOptions {
    library: FileLibrary;
    /** The active editor group's tabs. */
    tabs: () => TabsLike;
    log: (level: 'info' | 'warn' | 'error', message: string) => void;
    /** Prints the active worksheet's report (the Export tab's Save PDF). */
    print: () => void;
    /** Opens the Samples browser. */
    openSamples?: () => void;
    /** Shows the Export tab (HTML, PDF, Word, #write). */
    openExport?: () => void;
    /** Saves the variables as an Excel workbook (calcpad-rs's own export). */
    exportXlsx?: () => void;
    /** Saves the report as a Word document. */
    exportDocx?: () => void;
    /** Imports foreign worksheets (.xmcd, .mcdx); see worksheet-import.ts. */
    sheetImport?: { pick(): Promise<void> };
    importer?: { pick(): Promise<void>; importFile(file: File): Promise<void>; transformActive(op: 'tidy' | 'markdown'): Promise<void> };
}

const RECENT_KEY = 'calcpad-rs-recent-files';
const MAX_RECENT = 10;
const WORKSHEET_EXT = /\.(cpd|sheet)$/i;
const ACCEPT_ALL = `.cpd,.cpz,.sheet,.txt,.csv,.xlsx,.xlsm,.xmcd,.mcdx${MATLAB_ENABLED ? ',.m' : ''}`;
const MATLAB_FILE = /\.m$/i;
const IMPORT_EXT = /\.(xmcd|mcdx)$/i;

type Handle = FileSystemFileHandle | disk.DiskHandle;
type RecentEntry = { path: string; name: string; time: number };

interface PickerWindow {
    showOpenFilePicker?: (o?: unknown) => Promise<Handle[]>;
    showSaveFilePicker?: (o?: unknown) => Promise<Handle>;
}

const picker = (isDesktop ? disk : window) as unknown as PickerWindow;

function readRecent(): RecentEntry[] {
    try {
        const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
        return Array.isArray(v) ? v.filter(e => e && typeof e.path === 'string') : [];
    } catch {
        return [];
    }
}

function writeRecent(list: RecentEntry[]): void {
    if (hostMode) return;   // host mode keeps no list of files: the host owns the document
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
    } catch {
        // Storage may be unavailable; the list is a convenience.
    }
}

function download(name: string, data: BlobPart, type = 'application/octet-stream'): void {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function baseName(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}

/** `<input type=file>` for browsers without showOpenFilePicker. */
function pickWithInput(accept: string, multiple: boolean): Promise<File[]> {
    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.multiple = multiple;
        input.style.display = 'none';
        input.onchange = () => {
            resolve(Array.from(input.files ?? []));
            input.remove();
        };
        input.addEventListener('cancel', () => {
            resolve([]);
            input.remove();
        });
        document.body.appendChild(input);
        input.click();
    });
}

export class WebFiles {
    private handles = new Map<string, Handle>();
    private menu: HTMLDivElement | null = null;

    constructor(readonly o: WebFilesOptions) {}

    install(): void {
        this.installButton();
        window.addEventListener('keydown', e => this.onKey(e), true);
        if (hostMode) return;   // no dropping a file onto the page: the host owns the document
        document.addEventListener('dragover', e => {
            if (e.dataTransfer?.types.includes('Files')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                this.showDropHint(true);
            }
        }, true);
        document.addEventListener('dragleave', e => {
            // Only when the pointer leaves the window (relatedTarget is null), not between elements.
            if (!e.relatedTarget) this.showDropHint(false);
        }, true);
        document.addEventListener('drop', e => {
            this.showDropHint(false);
            if (!e.dataTransfer?.files.length) return;
            e.preventDefault();
            e.stopPropagation();
            void this.openFiles(Array.from(e.dataTransfer.files).map(f => ({ file: f })));
        }, true);
    }

    private dropHint: HTMLDivElement | null = null;

    /** A full-window hint while files are dragged over the page. */
    private showDropHint(on: boolean): void {
        if (!on) {
            this.dropHint?.remove();
            this.dropHint = null;
            return;
        }
        if (this.dropHint) return;
        const d = document.createElement('div');
        d.setAttribute('data-cprs-drop-hint', '');
        d.style.cssText = 'position:fixed;inset:8px;z-index:3000;pointer-events:none;display:flex;align-items:center;justify-content:center;' +
            'border:3px dashed var(--vscode-focusBorder,#0060c0);border-radius:10px;background:rgba(0,96,192,.10);' +
            'font:600 18px system-ui,sans-serif;color:var(--vscode-foreground,#222)';
        d.textContent = this.o.importer ? 'Drop to open a worksheet (.cpd) or import one (.xmcd, .mcdx)' : 'Drop to open a worksheet';
        document.body.appendChild(d);
        this.dropHint = d;
    }

    // ----- written files -------------------------------------------------------------------

    /** Files a render's #write/#append produced: kept in the library, downloaded when new. */
    async onFilesWritten(files: EngineFile[]): Promise<void> {
        for (const f of files) {
            const changed = await this.o.library.put(f.path, f.data);
            if (changed && hostMode) {
                this.o.log('info', `#write: ${baseName(f.path)} is kept for this session only (the host owns the files).`);
            } else if (isDesktop && !hostMode) {
                // Every time, not only on a change: the copy on disk may have been edited or deleted since. Files are written
                // only by a report or Write to Disk, never by the live preview, so this is no extra work while typing.
                await this.writeBesideWorksheet(f);
            } else if (changed) {
                download(baseName(f.path), f.data as BlobPart);
                this.o.log('info', `#write: ${baseName(f.path)} downloaded and kept in the library.`);
            }
        }
    }

    /** Desktop: a #write file goes to the worksheet's folder (as in Calcpad's desktop app), or stays in the library for an unsaved one. */
    private async writeBesideWorksheet(f: EngineFile): Promise<void> {
        const tab = this.o.tabs().activeTab;
        const handle = tab?.filePath ? this.handles.get(tab.filePath) : undefined;
        const onDisk = handle instanceof disk.DiskHandle ? handle : null;
        const dir = onDisk ? disk.diskDirName(onDisk.path) : null;
        const parts = f.path.split('/').filter(Boolean);
        // One plain relative path: no `..` or `.`, and no backslash, drive letter or NUL (a Windows separator is not split on above).
        if (!onDisk || !dir || !parts.length || parts.some(p => p === '..' || p === '.' || /[\\:\0]/.test(p))) {
            this.o.log('info', `#write: ${baseName(f.path)} is kept in the library. Save the worksheet to write its files next to it.`);
            return;
        }
        if (!(await this.mayWriteBeside(onDisk.path, dir, parts.join('/')))) {
            this.o.log('info', `#write: ${baseName(f.path)} is kept in the library; writing files next to the worksheet was declined.`);
            return;
        }
        const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
        const target = [dir, ...parts].join(sep);
        try {
            await disk.writeDisk(target, f.data);
            this.o.log('info', `#write: ${target}`);
        } catch (e) {
            this.o.log('error', `#write: could not write ${target}: ${e instanceof Error ? e.message : String(e)}`);
        }
    }

    /** Worksheets (by path) that may write next to themselves, as the user answered the first time in this session. */
    private writeBeside = new Map<string, boolean>();

    /** A worksheet writes files with #write on its own, so the first time per worksheet the user is asked. */
    private async mayWriteBeside(worksheet: string, dir: string, example: string): Promise<boolean> {
        const known = this.writeBeside.get(worksheet);
        if (known !== undefined) return known;
        const { ask } = await import('@tauri-apps/plugin-dialog');
        const ok = await ask(`This worksheet writes files with #write, next to itself:\n\n${dir}\n(for example ${example})\n\nAllow it to write files there?`, {
            title: 'Write files next to the worksheet', kind: 'warning', okLabel: 'Allow', cancelLabel: 'Keep in library',
        });
        this.writeBeside.set(worksheet, ok);
        return ok;
    }

    /** Desktop: opens files from disk by path (command line, file association). */
    async openPaths(paths: string[]): Promise<void> {
        const items: { file: File; handle: Handle }[] = [];
        for (const p of paths) {
            const handle = new disk.DiskHandle(p);
            try {
                items.push({ file: await handle.getFile(), handle });
            } catch (e) {
                this.o.log('error', `Could not open ${p}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
        await this.openFiles(items);
    }

    // ----- commands ------------------------------------------------------------------------

    newWorksheet(): void {
        this.o.tabs().newUntitled('');
    }

    async open(): Promise<void> {
        if (hostMode) return;
        if (picker.showOpenFilePicker) {
            let handles: Handle[];
            try {
                handles = await picker.showOpenFilePicker({
                    multiple: true,
                    types: [{
                        description: 'Calcpad worksheets and data',
                        accept: { 'text/plain': ['.cpd', '.sheet', '.txt', '.csv'], 'application/vnd.ms-excel': ['.xlsx', '.xlsm'], 'application/xml': ['.xmcd', '.mcdx'], ...(MATLAB_ENABLED ? { 'text/x-matlab': ['.m'] } : {}) },
                    }],
                });
            } catch {
                return; // cancelled
            }
            await this.openFiles(await Promise.all(handles.map(async h => ({ file: await h.getFile(), handle: h }))));
        } else {
            await this.openFiles((await pickWithInput(ACCEPT_ALL, true)).map(file => ({ file })));
        }
    }

    /** File > Save as MATLAB project: a zip with the worksheet's MATLAB code, its function and data files and the calculated report. */
    async saveMatlabProject(): Promise<void> {
        const tabs = this.o.tabs();
        const tab = tabs.activeTab;
        const text = tabs.activeModel?.getValue() ?? '';
        if (!tab || !hasMatlabBlock(text)) { this.o.log('info', 'This worksheet has no #matlab block to save as a MATLAB project.'); return; }
        let reportHtml: string | undefined;
        try {
            const res = await fetch(`${window.location.origin}/api/calcpad/convert`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: text, extraFiles: {}, sourceFilePath: tab.filePath ?? '/worksheet.cpd', includeLineAnchors: false }),
            });
            if (res.ok) reportHtml = await res.text();
        } catch { /* the zip is made without the report */ }
        const { name, zip } = buildMatlabProject({ title: /^untitled/i.test(tab.title || '') ? (/^"\s*(.+)$/m.exec(text)?.[1] ?? tab.title) : (tab.title || 'worksheet'), worksheet: text, library: this.o.library, reportHtml });
        download(`${name}.zip`, zip as BlobPart, 'application/zip');
        this.o.log('info', `Saved ${name}.zip: the MATLAB code, its function files and the report.`);
    }

    /** File > Save with its files (.cpz): the worksheet and the library files it uses, in one zip that opens here again. */
    async saveBundle(): Promise<void> {
        const tabs = this.o.tabs();
        const tab = tabs.activeTab;
        const text = tabs.activeModel?.getValue() ?? '';
        if (!tab) return;
        const title = /^untitled/i.test(tab.title || '') ? (/^"\s*(.+)$/m.exec(text)?.[1] ?? tab.title ?? 'worksheet') : (tab.title || 'worksheet');
        const { name, zip } = buildCpz({ title, worksheet: text, sheet: /\.sheet$/i.test(tab.filePath ?? '') || isSheetText(text), library: this.o.library });
        download(`${name}.cpz`, zip as BlobPart, 'application/zip');
        this.o.log('info', `Saved ${name}.cpz: the worksheet and the files it uses. Open it here to get them all back.`);
    }

    async addToLibrary(): Promise<void> {
        const files = await pickWithInput('', true);
        for (const f of files) await this.o.library.put(f.name, new Uint8Array(await f.arrayBuffer()));
        if (files.length) this.o.log('info', `Added ${files.map(f => f.name).join(', ')} to the library.`);
    }

    /** Worksheets open in the editor; every file goes into the library. */
    async openFiles(items: { file: File; handle?: Handle }[]): Promise<void> {
        for (const { file, handle } of items) {
            if (/\.cpz$/i.test(file.name)) {
                try {
                    const b = await readCpz(new Uint8Array(await file.arrayBuffer()));
                    for (const f of b.files) await this.o.library.put(libraryPath(f.path), f.data);
                    this.openTab(libraryPath(b.main), b.text);
                    this.o.log('info', `${file.name} opened: ${b.main}${b.files.length ? ` and ${b.files.length} file${b.files.length > 1 ? 's' : ''} in the library` : ''}.`);
                } catch (e) {
                    this.o.log('error', `${file.name} could not be opened: ${e instanceof Error ? e.message : String(e)}`);
                }
                continue;
            }
            if (MATLAB_ENABLED && MATLAB_FILE.test(file.name) && isFunctionFile(new TextDecoder().decode(await file.arrayBuffer()))) {
                // A function file is kept for the #matlab blocks that call it (matlab-blocks.ts withHelpers); it is not a worksheet.
                await this.o.library.put(libraryPath(file.name), new Uint8Array(await file.arrayBuffer()));
                this.o.log('info', `${file.name} is a function file: it is in the library, and a #matlab block that calls ${file.name.replace(MATLAB_FILE, '')} uses it.`);
                continue;
            }
            if (MATLAB_ENABLED && MATLAB_FILE.test(file.name)) {
                // A plain MATLAB script opens as a worksheet that holds it in a #matlab block (matlab-blocks.ts); a `% export:` line
                // names what the worksheet below the block should receive.
                const code = new TextDecoder().decode(await file.arrayBuffer()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
                const path = libraryPath(file.name.replace(MATLAB_FILE, '.cpd'));
                this.openTab(path, `"${file.name}\n#matlab\n${code}\n% export:\n#end matlab\n`);
                this.o.log('info', `${file.name} opened as a worksheet with a #matlab block. Name the variables to hand to Calcpad on the % export: line.`);
                continue;
            }
            if (this.o.importer && IMPORT_EXT.test(file.name)) {
                await this.o.importer.importFile(file);
                continue;
            }
            const data = new Uint8Array(await file.arrayBuffer());
            const path = libraryPath(file.name);
            await this.o.library.put(path, data);
            if (WORKSHEET_EXT.test(file.name)) {
                if (handle) await this.rememberHandle(path, handle);
                this.openTab(path, new TextDecoder().decode(data));
                this.addRecent(path);
            } else {
                this.o.log('info', `${file.name} is in the library, for #read or #include.`);
            }
        }
    }

    /** A MATLAB file of the library opens in the editor as it is (no Calcpad operator shortcuts), and saves back to the library. */
    openMatlabFile(path: string): void {
        const text = this.o.library.text(path);
        if (text === undefined) return;
        const tabs = this.o.tabs();
        const existing = tabs.findByPath(path);
        if (existing) { tabs.activate(existing.id); return; }
        tabs.openFile(path, text);
    }

    private openTab(path: string, content: string): void {
        const tabs = this.o.tabs();
        const existing = tabs.findByPath(path);
        if (existing) {
            tabs.activate(existing.id);
            return;
        }
        // As the desktop app opens a file: C-style operator shortcuts ("%%", "==") become Calcpad's.
        // A sheet keeps its own operators; a .sheet file gets the marker line the editor goes by.
        tabs.openFile(path, /\.sheet$/i.test(path) ? withMarker(content) : isSheetText(content) ? content : replaceCStyleOperators(content));
    }

    async openRecent(entry: RecentEntry): Promise<void> {
        const stored = this.handles.get(entry.path) ?? await dbRequest<Handle | disk.DiskRecord>(STORE_HANDLES, 'readonly', s => s.get(entry.path));
        const handle = disk.isDiskRecord(stored) ? (isDesktop ? new disk.DiskHandle(stored.diskPath) : undefined) : stored;
        if (handle) {
            try {
                const h = handle as Handle & { requestPermission?: (o: unknown) => Promise<string> };
                if (h.requestPermission && await h.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('denied');
                await this.openFiles([{ file: await handle.getFile(), handle }]);
                return;
            } catch {
                // Fall back to the library copy below.
            }
        }
        const text = this.o.library.text(entry.path);
        if (text !== undefined) {
            this.openTab(entry.path, text);
            this.addRecent(entry.path);
        } else {
            this.o.log('warn', `${entry.name} is no longer in the library; open it again.`);
            await this.open();
        }
    }

    async save(saveAs = false): Promise<boolean> {
        if (hostMode) { window.dispatchEvent(new Event('civilkit-host-save')); return true; }   // host.ts answers with civilkit-save-request
        const tabs = this.o.tabs();
        const tab = tabs.activeTab;
        if (!tab) return false;
        const content = tabs.activeModel?.getValue() ?? '';
        let path = tab.filePath;
        let handle = path ? this.handles.get(path) : undefined;
        if (saveAs || !path) {
            const isSheet = isSheetText(content);
            const ext = isSheet ? 'sheet' : 'cpd';
            const suggested = path ? baseName(path) : `${tab.title.replace(/\.(cpd|sheet)$/i, '')}.${ext}`;
            if (picker.showSaveFilePicker) {
                try {
                    handle = await picker.showSaveFilePicker({
                        suggestedName: suggested,
                        types: [isSheet ? { description: 'Sheet (Markdown style)', accept: { 'text/plain': ['.sheet'] } } : { description: 'Calcpad worksheet', accept: { 'text/plain': ['.cpd'] } }],
                    });
                } catch {
                    return false; // cancelled
                }
                path = libraryPath(handle.name);
            } else {
                const name = window.prompt('Save as', suggested);
                if (!name) return false;
                handle = undefined;
                path = libraryPath(/\.\w+$/.test(name) ? name : `${name}.${ext}`);
            }
        }
        if (handle) {
            try {
                const writable = await handle.createWritable();
                await writable.write(content);
                await writable.close();
                await this.rememberHandle(path!, handle);
            } catch (e) {
                this.o.log('error', `Could not save ${baseName(path!)}: ${e instanceof Error ? e.message : String(e)}`);
                return false;
            }
        } else {
            download(baseName(path!), content, 'text/plain;charset=utf-8');
        }
        await this.o.library.putText(path!, content);
        tabs.markActiveSaved({ filePath: path! });
        this.addRecent(path!);
        return true;
    }

    private async rememberHandle(path: string, handle: Handle): Promise<void> {
        this.handles.set(path, handle);
        const record: FileSystemFileHandle | disk.DiskRecord = handle instanceof disk.DiskHandle ? { diskPath: handle.path } : handle;
        await dbRequest(STORE_HANDLES, 'readwrite', s => s.put(record, path));
    }

    private addRecent(path: string): void {
        const list = readRecent().filter(e => e.path !== path);
        list.unshift({ path, name: baseName(path), time: Date.now() });
        writeRecent(list);
    }

    private onKey(e: KeyboardEvent): void {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const key = e.key.toLowerCase();
        if (key === 'o' && !e.shiftKey) {
            if (hostMode) return;
            e.preventDefault();
            e.stopPropagation();
            void this.open();
        } else if (key === 's') {
            e.preventDefault();
            e.stopPropagation();
            void this.save(e.shiftKey);
        }
    }

    // ----- the menu --------------------------------------------------------------------------

    private installButton(): void {
        const style = document.createElement('style');
        style.textContent = `
body{display:flex;flex-direction:column}
#app{height:auto!important;flex:1;min-height:0}
.cprs-menu{position:fixed;left:4px;top:28px;z-index:1001;min-width:260px;max-height:80vh;overflow:auto;
  background:var(--vscode-menu-background,#fff);color:var(--vscode-menu-foreground,#222);
  border:1px solid var(--vscode-menu-border,#c8c8c8);box-shadow:0 4px 16px rgba(0,0,0,.2);font-size:13px;padding:4px 0}
.cprs-menu button{display:flex;justify-content:space-between;gap:16px;width:100%;border:0;background:none;
  color:inherit;font:inherit;text-align:left;padding:5px 14px;cursor:pointer}
.cprs-menu button:hover{background:var(--vscode-menu-selectionBackground,#0060c0);color:var(--vscode-menu-selectionForeground,#fff)}
.cprs-menu .cprs-key{opacity:.7}
.cprs-menu hr{border:0;border-top:1px solid var(--vscode-menu-separatorBackground,#ddd);margin:4px 0}
.cprs-menu .cprs-head{padding:4px 14px;font-size:11px;text-transform:uppercase;opacity:.7}
.cprs-menu .cprs-row{display:flex;align-items:center}
.cprs-menu .cprs-row button:first-child{flex:1}
.cprs-menu .cprs-row button.cprs-x{width:auto;padding:5px 10px}
.cprs-menu .cprs-empty{padding:4px 14px;opacity:.6}`;
        document.head.appendChild(style);
        document.addEventListener('mousedown', e => {
            if (this.menu && !this.menu.contains(e.target as Node) && !this.anchor?.contains(e.target as Node)) this.closeMenu();
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') this.closeMenu();
        });
    }

    private anchor: HTMLElement | null = null;

    private closeMenu(): void {
        this.menu?.remove();
        this.menu = null;
    }

    /** The full file menu (recent files, the library), dropped from `anchor`. */
    toggleMenu(anchor?: HTMLElement): void {
        if (this.menu) return this.closeMenu();
        this.anchor = anchor ?? null;
        const menu = document.createElement('div');
        menu.className = 'cprs-menu';
        menu.setAttribute('role', 'menu');
        const item = (label: string, action: () => void, key = '') => {
            const b = document.createElement('button');
            b.setAttribute('role', 'menuitem');
            b.innerHTML = '<span></span><span class="cprs-key"></span>';
            (b.firstChild as HTMLElement).textContent = label;
            (b.lastChild as HTMLElement).textContent = key;
            b.addEventListener('click', () => {
                this.closeMenu();
                action();
            });
            menu.appendChild(b);
            return b;
        };
        const head = (text: string) => {
            const d = document.createElement('div');
            d.className = 'cprs-head';
            d.textContent = text;
            menu.appendChild(d);
        };
        const empty = (text: string) => {
            const d = document.createElement('div');
            d.className = 'cprs-empty';
            d.textContent = text;
            menu.appendChild(d);
        };
        const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
        // In a browser Ctrl+O and Ctrl+N belong to the browser (main.ts), so only Save shows a shortcut there.
        item('New sheet', () => newSheet(this.o.tabs()));
        item('New Calcpad worksheet', () => this.newWorksheet());
        item('Open...', () => void this.open(), isDesktop ? `${mod}+O` : '');
        if (this.o.importer) item('Import worksheet...', () => void this.o.importer!.pick());
        if (this.o.sheetImport) item('Import spreadsheet...', () => void this.o.sheetImport!.pick());
        if (this.o.openSamples) item('Samples...', () => this.o.openSamples!());
        item('Save', () => void this.save(), `${mod}+S`);
        item('Save as...', () => void this.save(true), `${mod}+Shift+S`);
        item('Save with its files (.cpz)...', () => void this.saveBundle());
        if (MATLAB_ENABLED) item('Save as MATLAB project (.zip)...', () => void this.saveMatlabProject());
        menu.appendChild(document.createElement('hr'));
        head('Recent');
        const recent = readRecent();
        if (!recent.length) empty('No recent worksheets');
        for (const r of recent) item(r.name, () => void this.openRecent(r), new Date(r.time).toLocaleDateString());
        menu.appendChild(document.createElement('hr'));
        item('Print PDF...', () => this.o.print());
        if (this.o.openExport) item('Export...', () => this.o.openExport!());
        if (this.o.exportXlsx) item('Export Excel...', () => this.o.exportXlsx!());
        menu.appendChild(document.createElement('hr'));
        head('Library (#include and #read)');
        const files = this.o.library.list();
        if (!files.length) empty('Empty. Open or add files.');
        for (const f of files) {
            const row = document.createElement('div');
            row.className = 'cprs-row';
            menu.appendChild(row);
            const isM = MATLAB_ENABLED && MATLAB_FILE.test(f.name);
            const open = item(f.path.slice(1), () => {
                if (isM) this.openMatlabFile(f.path);
                else if (WORKSHEET_EXT.test(f.name)) this.openTab(f.path, new TextDecoder().decode(f.data));
                else download(f.name, f.data as BlobPart);
            }, isM || WORKSHEET_EXT.test(f.name) ? 'open' : 'download');
            const x = document.createElement('button');
            x.className = 'cprs-x';
            x.title = `Remove ${f.name} from the library`;
            x.textContent = '×';
            x.addEventListener('click', () => {
                this.closeMenu();
                void this.o.library.remove(f.path);
            });
            row.append(open, x);
        }
        item('Add files to the library...', () => void this.addToLibrary());
        document.body.appendChild(menu);
        if (anchor) {
            const r = anchor.getBoundingClientRect();
            menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - menu.offsetWidth - 4))}px`;
            menu.style.top = `${r.bottom}px`;
        }
        this.menu = menu;
    }
}
