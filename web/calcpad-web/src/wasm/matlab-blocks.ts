// `#matlab` ... `#end matlab` blocks (builds with VITE_MATLAB=1; book/src/matlab.md). Like a `#python` block, a block is run
// before the engine and replaced by its results: the text it printed or displayed, then one definition line per exported name.
//
//   #matlab                a line holding only this (any case) opens a block
//   % export: M_max, K     a comment line inside the block names the variables handed to the worksheet as Calcpad variables
//   #end matlab            closes it; no nesting; a block left open runs to the end
//
// The block runs the MatLivre engine (a MATLAB language implementation) in a worker; nothing else is exposed to it, so it has no
// file or network access. The worksheet's own variables are not visible to the block: values go out through `% export:`.

import { t, tn } from '../i18n';
import { figureSvg, type FigureJson } from './matlab-figure';
import { figurePlotly, needsPlotly, type FigureFull } from './matlab-plotly';
import { definitionLine, plotlyMarkup, type ExportValue, type EngineError, type Substitution } from './python-blocks';

export const MATLAB_ENABLED = import.meta.env.VITE_MATLAB === '1';

// `?mlms=1500` shortens the limit (and sets the longer one to six times it) so the checks need not wait.
const OVERRIDE = (() => { try { return Number(new URLSearchParams(location.search).get('mlms')) || 0; } catch { return 0; } })();
export const MATLAB_BLOCK_MS = OVERRIDE || 20_000;
export const MATLAB_LONG_BLOCK_MS = OVERRIDE ? OVERRIDE * 6 : 120_000;

export interface MlBlock { start: number; end: number; code: string; first: number }

const OPEN = /^\s*#matlab\s*$/i;
const CLOSE = /^\s*#end\s+matlab\s*$/i;
const EXPORT = /^\s*%\s*export\s*:?\s*(.*)$/i;

export function hasMatlabBlock(text: string): boolean {
    return MATLAB_ENABLED && /^[ \t]*#matlab[ \t]*\r?$/im.test(text);
}

export function findMatlabBlocks(text: string): MlBlock[] {
    const lines = text.split('\n');
    const blocks: MlBlock[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (!OPEN.test(lines[i])) continue;
        let end = -1;
        for (let j = i + 1; j < lines.length; j++) if (CLOSE.test(lines[j])) { end = j; break; }
        const stop = end < 0 ? lines.length : end;
        blocks.push({ start: i, end, code: lines.slice(i + 1, stop).join('\n').replace(/\r/g, ''), first: i + 1 });
        i = stop;
    }
    return blocks;
}

/** The names a block exports: every `% export: a, b c` comment line. */
export function exportedNames(code: string): string[] {
    const names: string[] = [];
    for (const line of code.split('\n')) {
        const m = EXPORT.exec(line);
        if (!m) continue;
        for (const n of m[1].split(/[\s,;]+/)) if (/^[\p{L}][\p{L}\p{N}_]*$/u.test(n) && !names.includes(n)) names.push(n);
    }
    return names;
}

/**
 * The editor must not read a block as Calcpad: same number of lines, every line of a block blank, except that each exported name
 * becomes a `name = 0` line so the lines after the block can use it (the same rule as the Python blocks).
 */
export function maskMatlab(text: string): string {
    if (!hasMatlabBlock(text)) return text;
    const lines = text.split('\n');
    for (const b of findMatlabBlocks(text)) {
        const stop = b.end < 0 ? lines.length - 1 : b.end;
        const names = exportedNames(b.code);
        for (let i = b.start; i <= stop; i++) lines[i] = '';
        names.slice(0, Math.max(0, stop - b.start + 1)).forEach((n, k) => { lines[b.start + k] = `${n} = 0`; });
    }
    return lines.join('\n');
}

/** A MATLAB function file: its first code line (after comments and blanks) starts with `function`. */
export function isFunctionFile(text: string): boolean {
    for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith('%')) continue;
        return /^function\b/.test(t);
    }
    return false;
}

/**
 * Function files the library holds (`/name.m`) and the code calls by name are added to the end of the code as local functions,
 * and so are the ones they call in turn. `read` returns a library file's text. A name that is already defined in the code, or whose
 * file is a script, is left alone.
 */
export function withHelpers(code: string, read: ((path: string) => string | undefined) | null): { code: string; helpers: string[] } {
    const helpers: string[] = [];
    if (!read) return { code, helpers };
    const have = new Set<string>();
    for (const m of code.matchAll(/^\s*function\b[^\n]*?\b([A-Za-z_]\w*)\s*(?:\(|$)/gm)) have.add(m[1]);
    let extra = '';
    let scan = code;
    for (let round = 0; round < 8; round++) {
        let added = '';
        for (const id of new Set(scan.match(/\b[A-Za-z_]\w*\b/g) ?? [])) {
            if (have.has(id) || helpers.length >= 30) continue;
            const text = read(`/${id}.m`);
            if (text === undefined || !isFunctionFile(text)) continue;
            have.add(id);
            helpers.push(`${id}.m`);
            added += `\n${text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '')}\n`;
        }
        if (!added) break;
        extra += added;
        scan = added;
    }
    return { code: extra ? `${code}\n${extra}` : code, helpers };
}

interface MlAnswer { figures?: FigureJson[]; out?: string[]; errors?: string[]; vars?: Record<string, number | { rows: number; cols: number; data: number[] }>; files?: Record<string, string> }

export interface MlResult { figures?: string[]; written?: string[]; text: string; exports: { name: string; value: ExportValue }[]; error: { message: string; line: number | null; timedOut?: boolean } | null }

/** A column-major matrix from the module as a Calcpad value: a scalar, a vector (one row or column) or a matrix of rows. */
export function toExport(v: number | { rows: number; cols: number; data: number[] }): ExportValue {
    if (typeof v === 'number') return v;
    if (v.data.length === 1) return v.data[0];
    if (v.rows === 1 || v.cols === 1) return v.data;
    const rows: number[][] = [];
    for (let r = 0; r < v.rows; r++) { const row: number[] = []; for (let c = 0; c < v.cols; c++) row.push(v.data[c * v.rows + r]); rows.push(row); }
    return rows;
}

/** Runs blocks one at a time in a worker; a block that runs over the limit stops the worker, and the next block starts a new one. */
function toB64(d: Uint8Array): string {
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return btoa(s);
}

/**
 * The files a block can read: every string in the code that looks like a file name (data.csv, 'results/run1.txt') and is either in
 * the library or was written by an earlier block. They go into the module's in-memory file system under the name the code uses.
 */
export function attachedFiles(code: string, produced: Map<string, string>, readBytes: ((path: string) => Uint8Array | undefined) | null): Record<string, string> {
    const out: Record<string, string> = {};
    let total = 0;
    for (const m of code.matchAll(/(['"])([^'"\n]{1,200}\.[A-Za-z0-9]{1,5})\1/g)) {
        const name = m[2];
        if (name in out || /^https?:/i.test(name)) continue;
        const clean = name.replace(/^\.\//, '').replace(/^\/+/, '');
        let b64 = produced.get(clean);
        if (b64 === undefined && readBytes) {
            const d = readBytes(`/${clean}`);
            if (d && total + d.length <= 40_000_000) { b64 = toB64(d); total += d.length; }
        }
        if (b64 !== undefined) out[name] = b64;
    }
    return out;
}

export class MatlabRunner {
    private worker: Worker | null = null;
    private seq = 0;
    private pending = new Map<number, { resolve: (a: MlAnswer) => void; reject: (e: Error) => void }>();

    /** The limit per block in ms; `useLongLimit` raises it once the reader has agreed to wait longer. */
    timeoutMs = MATLAB_BLOCK_MS;
    get longLimit(): boolean { return this.timeoutMs === MATLAB_LONG_BLOCK_MS; }
    useLongLimit(): void { this.timeoutMs = MATLAB_LONG_BLOCK_MS; }

    constructor(private readonly base: string) {}

    private start(): Worker {
        if (this.worker) return this.worker;
        const w = new Worker(new URL('./matlab-worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<{ id: number; answer?: string; error?: string }>) => {
            const p = this.pending.get(e.data.id);
            if (!p) return;
            this.pending.delete(e.data.id);
            if (e.data.error !== undefined) p.reject(new Error(e.data.error));
            else { try { p.resolve(JSON.parse(e.data.answer ?? '') as MlAnswer); } catch { p.reject(new Error(t('matlab.error.unreadable'))); } }
        };
        w.onerror = (e: ErrorEvent) => {
            const err = new Error(t('matlab.error.load', { reason: e.message || t('matlab.error.notInBuild') }));
            for (const p of this.pending.values()) p.reject(err);
            this.pending.clear();
            this.reset();
        };
        this.worker = w;
        return w;
    }

    private reset(): void { this.worker?.terminate(); this.worker = null; }

    /** Files a script wrote (path -> base64), kept for the blocks that follow in the same sheet. */
    produced = new Map<string, string>();

    private call(src: string, files: Record<string, string> = {}): Promise<MlAnswer> {
        return new Promise((resolve, reject) => {
            const id = ++this.seq;
            const timer = setTimeout(() => {
                if (!this.pending.delete(id)) return;
                this.reset();
                reject(Object.assign(new Error(t('matlab.error.timeout', { seconds: this.timeoutMs / 1000 })), { timedOut: true }));
            }, this.timeoutMs);
            this.pending.set(id, { resolve: (a) => { clearTimeout(timer); resolve(a); }, reject: (e) => { clearTimeout(timer); reject(e); } });
            this.start().postMessage({ id, base: this.base, src, files: Object.keys(files).length ? JSON.stringify(files) : undefined });
        });
    }

    async run(block: MlBlock, read: ((path: string) => string | undefined) | null = null, readBytes: ((path: string) => Uint8Array | undefined) | null = null): Promise<MlResult> {
        let a: MlAnswer;
        const { code, helpers } = withHelpers(block.code, read);
        const files = attachedFiles(code, this.produced, readBytes);
        try { a = await this.call(code, files); } catch (e) { return { text: '', exports: [], error: { message: e instanceof Error ? e.message : String(e), line: null, timedOut: (e as { timedOut?: boolean })?.timedOut === true } }; }
        const figures = (a.figures ?? []).map(f => { try { return needsPlotly(f as FigureFull) ? plotlyMarkup(JSON.stringify(figurePlotly(f as FigureFull)), f.axes.find(x => x.title)?.title ?? '') : figureSvg(f); } catch { return '<p><i>A figure could not be drawn.</i></p>'; } });
        let text = (a.out ?? []).map(t => (t.endsWith('\n') ? t : `${t}\n`)).join('').trimEnd();
        const written = Object.keys(a.files ?? {});
        for (const [k, v] of Object.entries(a.files ?? {})) this.produced.set(k, v);
        if (written.length) text += `${text ? '\n' : ''}[Files written: ${written.join(', ')}]`;
        const first = (a.errors ?? [])[0];
        if (first) {
            const m = /^line (\d+): (.*)$/s.exec(first);
            let message = m ? m[2] : first;
            const unknown = /Unrecognized function or variable '([^']+)'/.exec(message);
            if (unknown && read && read(`/${unknown[1]}.m`) === undefined) message += ` If ${unknown[1]} is a function file, add ${unknown[1]}.m to the library (File > Open, or drop it on the page).`;
            if (helpers.length) message += ` (Function files included: ${helpers.join(', ')}.)`;
            const inBlock = m ? Number(m[1]) <= block.code.split('\n').length : false;
            return { figures, text, exports: [], error: { message, line: m && inBlock ? block.first + Number(m[1]) - 1 : null } };
        }
        const exports: MlResult['exports'] = [];
        const missing: string[] = [];
        for (const n of exportedNames(block.code)) {
            const v = a.vars?.[n];
            if (v === undefined) missing.push(n); else exports.push({ name: n, value: toExport(v) });
        }
        if (missing.length) return { figures, text, exports: [], error: { message: tn('matlab.error.missing', missing.length, { names: missing.join(', ') }), line: null } };
        return { figures, written, text, exports, error: null };
    }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const PRE_STYLE = 'font-family:monospace;white-space:pre-wrap;margin:4pt 0;padding:4pt 8pt;border-left:3pt solid #8a8a8a;background:rgba(128,128,128,.12)';

function replacement(res: MlResult, blockLine: number): string[] {
    const html: string[] = [];
    // Text and figures in the order the script made them: a figure is marked in the text where it first appeared.
    const pieces = res.text.split(/\u0001FIG(\d+)\u0001/);
    pieces.forEach((piece, i) => {
        if (i % 2 === 0) {
            const t = piece.replace(/^\n+|\n+$/g, '');
            if (t.length) html.push(`<pre class="cprs-py-out cprs-ml-out" style="${PRE_STYLE}">${escapeHtml(t).replace(/\n/g, '&#10;')}</pre>`);
        } else {
            const svg = res.figures?.[Number(piece)];
            if (svg) html.push(`<div class="cprs-py-fig cprs-ml-fig" style="margin:4pt 0">${svg}</div>`);
        }
    });
    if (res.error) {
        const where = res.error.line != null ? ` on line ${res.error.line + 1}` : ` in the block at line ${blockLine + 1}`;
        html.push(`<p><span class="err">MATLAB error${where}: ${escapeHtml(res.error.message)}</span></p>`);
    }
    const lines: string[] = [];
    if (html.length) lines.push(`'${html.join('')}`);
    if (!res.error) for (const e of res.exports) lines.push(definitionLine(e.name, e.value));
    return lines;
}

export function substituteMatlab(content: string, blocks: MlBlock[], results: MlResult[]): Substitution {
    const lines = content.split('\n');
    const out: string[] = [];
    const map: number[] = [];
    let at = 0;
    blocks.forEach((b, k) => {
        for (; at < b.start; at++) { out.push(lines[at]); map.push(at); }
        for (const l of replacement(results[k], b.start)) { out.push(l); map.push(b.start); }
        at = b.end < 0 ? lines.length : b.end + 1;
    });
    for (; at < lines.length; at++) { out.push(lines[at]); map.push(at); }
    return { content: out.join('\n'), map };
}

export function matlabErrors(blocks: MlBlock[], results: MlResult[]): EngineError[] {
    const out: EngineError[] = [];
    results.forEach((r, k) => {
        if (!r.error) return;
        out.push({ message: `MATLAB: ${r.error.message}`, sourceLine: (r.error.line ?? blocks[k].start) + 1, outputLine: 0, source: 'MATLAB' });
    });
    return out;
}
