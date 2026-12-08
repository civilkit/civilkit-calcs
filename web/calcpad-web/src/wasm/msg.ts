// calcpad-rs: user-facing messages for modules that plain Node checks load (sheet-import-parse.ts, sheet-import-lines.ts).
// They cannot import the translator (it needs Vue and the JSON catalogue), so they ask this file for the text. It returns the
// English written at the call site until the app registers its translator, so the Node checks see the same words as before.
export type MsgParams = Record<string, string | number>;
type Tr = (key: string, params?: MsgParams, fallback?: string) => string;
type TrN = (key: string, n: number, params?: MsgParams) => string;

let tr: Tr | null = null;
let trn: TrN | null = null;

/** The app calls this once with its translator (sheet-import.ts). */
export function useMsgTranslator(t: Tr, tn: TrN): void { tr = t; trn = tn; }

function fill(s: string, p?: MsgParams): string {
    return p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s;
}

/** The text for `key` in the active language; `english` is the fallback and the text a Node check sees. */
export function msg(key: string, english: string, params?: MsgParams): string {
    return tr ? tr(key, params, english) : fill(english, params);
}

/** A plural: `key_one` / `key_other` in the catalogue; `one` and `other` are the English forms. */
export function msgN(key: string, n: number, one: string, other: string, params?: MsgParams): string {
    return trn ? trn(key, n, params) : fill(n === 1 ? one : other, { count: n, ...params });
}
