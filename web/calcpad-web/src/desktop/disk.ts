// Files on disk in the desktop app: reading and writing go through two commands of the Rust
// shell (desktop/src/main.rs: read_file, write_file), the pickers through Tauri's dialog plugin.
//
// DiskHandle has the part of FileSystemFileHandle that web-files.ts uses (name, getFile,
// createWritable), so opening, saving in place and recent files work as they do in a browser
// with the File System Access API. The pickers take the same options as showOpenFilePicker and
// showSaveFilePicker and throw on cancel, as those do.

import { invoke } from '@tauri-apps/api/core';

export function diskBaseName(path: string): string {
    return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

/** The folder of `path`, with its own separator, or null for a bare name. */
export function diskDirName(path: string): string | null {
    const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    return i > 0 ? path.slice(0, i) : null;
}

export async function readDisk(path: string): Promise<Uint8Array> {
    return new Uint8Array(await invoke<ArrayBuffer>('read_file', { path }));
}

/** Writes the whole file, creating its folder if needed. */
export async function writeDisk(path: string, data: Uint8Array | string): Promise<void> {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    await invoke('write_file', bytes, { headers: { path: encodeURIComponent(path) } });
}

export class DiskHandle {
    readonly kind = 'file';
    constructor(readonly path: string) {}

    get name(): string {
        return diskBaseName(this.path);
    }

    async getFile(): Promise<File> {
        return new File([await readDisk(this.path) as BlobPart], this.name);
    }

    /** Collects what is written and writes the file once, on close. */
    async createWritable(): Promise<{ write(data: string | Uint8Array | Blob): Promise<void>; close(): Promise<void> }> {
        const parts: BlobPart[] = [];
        return {
            write: async (data) => { parts.push(data as BlobPart); },
            close: async () => { await writeDisk(this.path, new Uint8Array(await new Blob(parts).arrayBuffer())); },
        };
    }
}

/** What is kept in IndexedDB for a recent file: the path (a DiskHandle itself would lose its methods). */
export interface DiskRecord { diskPath: string }

export function isDiskRecord(v: unknown): v is DiskRecord {
    return typeof v === 'object' && v !== null && typeof (v as DiskRecord).diskPath === 'string';
}

interface PickerType { description?: string; accept?: Record<string, string[]> }
type Filter = { name: string; extensions: string[] };

function filtersOf(types: PickerType[] | undefined): Filter[] {
    const filters = (types ?? []).map(t => ({
        name: t.description ?? 'Files',
        extensions: Object.values(t.accept ?? {}).flat().map(e => e.replace(/^\./, '')),
    })).filter(f => f.extensions.length);
    return filters.length ? [...filters, { name: 'All files', extensions: ['*'] }] : [];
}

class Cancelled extends Error {
    constructor() { super('The user cancelled.'); this.name = 'AbortError'; }
}

export async function showOpenFilePicker(o: { multiple?: boolean; types?: PickerType[] } = {}): Promise<DiskHandle[]> {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({ multiple: !!o.multiple, directory: false, filters: filtersOf(o.types) });
    const paths = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
    if (!paths.length) throw new Cancelled();
    return paths.map(p => new DiskHandle(p));
}

export async function showSaveFilePicker(o: { suggestedName?: string; types?: PickerType[] } = {}): Promise<DiskHandle> {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: o.suggestedName, filters: filtersOf(o.types) });
    if (!path) throw new Cancelled();
    return new DiskHandle(path);
}

/** A download: asks where to save `name` and writes it. Resolves to the path, or null if cancelled. */
export async function saveDownload(name: string, data: Blob | Uint8Array | string): Promise<string | null> {
    const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1];
    let handle: DiskHandle;
    try {
        handle = await showSaveFilePicker({ suggestedName: name, types: ext ? [{ description: `${ext.toUpperCase()} file`, accept: { '*/*': [`.${ext}`] } }] : [] });
    } catch {
        return null;
    }
    const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
    await writeDisk(handle.path, bytes);
    return handle.path;
}
