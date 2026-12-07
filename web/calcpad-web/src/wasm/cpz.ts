// A worksheet bundle (.cpz): a zip holding the worksheet and the library files it uses, so one file carries a whole job
// (the worksheet, its data files, MATLAB function files) and opens again here with everything in place.
//   cpz.json      { format: "civilkit-cpz-1", main: "<name>.cpd", files: [...] }
//   <name>.cpd    the worksheet (or .sheet)
//   <other files> at the path they have in the library
// It is an ordinary zip: any unzip tool opens it.

import { withHelpers } from './matlab-blocks';
import { zipStore } from './zip-store';

export interface CpzLibrary { list(): { path: string; name: string; data: Uint8Array }[] }

const FORMAT = 'civilkit-cpz-1';

export function bundleName(title: string): string {
    const base = title.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim().replace(/\s+/g, '_');
    return base || 'worksheet';
}

/** The library files a worksheet uses: those whose path or name appears in its text, and the MATLAB function files its blocks call. */
export function usedFiles(worksheet: string, library: CpzLibrary): { path: string; data: Uint8Array }[] {
    const all = library.list().filter(f => !/\.(cpd|sheet|cpz)$/i.test(f.name));
    const byPath = new Map(all.map(f => [f.path, f]));
    const out = new Map<string, Uint8Array>();
    for (const f of all) {
        if (/\.m$/i.test(f.name)) continue;
        if (worksheet.includes(f.path.replace(/^\//, '')) || worksheet.includes(f.name)) out.set(f.path, f.data);
    }
    const read = (p: string) => { const f = byPath.get(p); return f ? new TextDecoder().decode(f.data) : undefined; };
    for (const h of withHelpers(worksheet, read).helpers) { const f = byPath.get(`/${h}`); if (f) out.set(f.path, f.data); }
    return [...out].map(([path, data]) => ({ path, data }));
}

export function buildCpz(opts: { title: string; worksheet: string; sheet?: boolean; library: CpzLibrary }): { name: string; zip: Uint8Array } {
    const name = bundleName(opts.title);
    const enc = new TextEncoder();
    const main = `${name}${opts.sheet ? '.sheet' : '.cpd'}`;
    const used = usedFiles(opts.worksheet, opts.library).filter(f => f.path.replace(/^\//, '') !== main);
    const manifest = { format: FORMAT, main, files: used.map(f => f.path.replace(/^\//, '')) };
    const files = [
        { name: 'cpz.json', data: enc.encode(JSON.stringify(manifest, null, 2)) },
        { name: main, data: enc.encode(opts.worksheet) },
        ...used.map(f => ({ name: f.path.replace(/^\//, ''), data: f.data })),
    ];
    return { name, zip: zipStore(files) };
}

async function inflate(raw: Uint8Array): Promise<Uint8Array> {
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Blob([raw as BlobPart]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
}

/** Every file of a zip (stored or deflated entries), by name. */
export async function readZip(bytes: Uint8Array): Promise<{ name: string; data: Uint8Array }[]> {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('not a zip file');
    const count = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    const dec = new TextDecoder();
    const out: { name: string; data: Uint8Array }[] = [];
    for (let k = 0; k < count; k++) {
        if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged zip file');
        const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
        const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), lho = v.getUint32(p + 42, true);
        const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
        p += 46 + nlen + xlen + clen;
        if (name.endsWith('/')) continue;
        const ln = v.getUint16(lho + 26, true), lx = v.getUint16(lho + 28, true);
        const raw = bytes.subarray(lho + 30 + ln + lx, lho + 30 + ln + lx + csize);
        if (method === 0) out.push({ name, data: raw.slice() });
        else if (method === 8) out.push({ name, data: await inflate(raw) });
        else throw new Error(`${name}: unsupported zip compression`);
    }
    return out;
}

/** A bundle's worksheet and library files; paths with ".." or a drive are refused. */
export async function readCpz(bytes: Uint8Array): Promise<{ main: string; text: string; files: { path: string; data: Uint8Array }[] }> {
    const entries = (await readZip(bytes)).filter(e => !/(^|\/)\.\.(\/|$)|^[A-Za-z]:|^\//.test(e.name));
    const man = entries.find(e => e.name === 'cpz.json');
    let main = '';
    if (man) { try { const j = JSON.parse(new TextDecoder().decode(man.data)); if (j.format === FORMAT && typeof j.main === 'string') main = j.main; } catch { /* fall through */ } }
    if (!main) main = entries.find(e => /\.(cpd|sheet)$/i.test(e.name))?.name ?? '';
    const m = entries.find(e => e.name === main);
    if (!m) throw new Error('this bundle holds no worksheet');
    return { main, text: new TextDecoder().decode(m.data), files: entries.filter(e => e !== m && e.name !== 'cpz.json').map(e => ({ path: `/${e.name}`, data: e.data })) };
}
