import * as monaco from 'monaco-editor';
import { t } from '../i18n';
import { buildInsertSnippet, hasSnippetPlaceholders } from 'calcpad-frontend/text/snippet-insert';
import type { InsertItem } from 'calcpad-frontend/types/snippets';
import { getActiveDocumentKey, type EditorBridge } from './bridge';
import { parseDirectiveLine } from 'calcpad-frontend';
import { buildBuiltinDocMarkdown, extractFunctionName } from './builtin-docs';
import { compileSheetNow, loadSheet } from '../wasm/sheet';
import { toSheetExpr } from '../wasm/sheet-insert';
import { completionContext, type Syntax } from './nav/context';
import { scanSheet } from './nav/doc-index';
import { cachedValues, formatValue, loadValues } from './nav/values';
import type { VarValue } from './nav/values';
import type { FileContextProvider } from './diagnostics';

/**
 * One completion provider for both editors (Calcpad worksheets and sheets). What it offers depends
 * on where the cursor is (nav/context.ts): names defined ABOVE the cursor with their last calculated
 * value, the parameters of the function being written, built-in functions with signature and a
 * one-line description, units after a number, `#` directives and `$` commands in a Calcpad
 * worksheet, block keywords and format markers at the start of a sheet line. In a comment, a text
 * line, a string, a note, a Markdown/HTML/Python block or sheet prose it offers nothing.
 *
 * The built-in entries are the editor's snippet library (the data the Insert tab and the generated
 * function reference use), so what completes is what the reference lists.
 */
export function registerCompletionProvider(bridge: EditorBridge, getFileContext?: FileContextProvider): monaco.IDisposable {
    const make = (syntax: Syntax): monaco.languages.CompletionItemProvider => ({
        triggerCharacters: syntax === 'calcpad' ? ['#', '$', '.'] : ['>', '`', '<', '$', '-'],
        async provideCompletionItems(model, position) {
            const items = await complete(bridge, getFileContext, model, position, syntax);
            return { suggestions: items };
        },
    });
    const a = monaco.languages.registerCompletionItemProvider('calcpad', make('calcpad'));
    const b = monaco.languages.registerCompletionItemProvider('calcpad-sheet', make('sheet'));
    return { dispose() { a.dispose(); b.dispose(); } };
}

const K = monaco.languages.CompletionItemKind;
const SNIPPET = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;

interface Builtins {
    functions: InsertItem[];
    constants: InsertItem[];
    directives: InsertItem[];
    commands: InsertItem[];
    settings: InsertItem[];
    units: InsertItem[];
}

let builtinCache: { src: InsertItem[]; sets: Builtins } | null = null;

/** The snippet library sorted into the groups completion uses. */
export function builtins(bridge: EditorBridge): Builtins | null {
    if (!bridge.snippets.isLoaded()) return null;
    const src = bridge.snippets.getAllItems();
    if (builtinCache && builtinCache.src === src) return builtinCache.sets;
    const sets: Builtins = { functions: [], constants: [], directives: [], commands: [], settings: [], units: [] };
    for (const item of src) {
        switch (item.keywordType) {
            case 'Function': sets.functions.push(item); break;
            case 'Constant': sets.constants.push(item); break;
            case 'Keyword': case 'ControlBlockKeyword': case 'EndKeyword': sets.directives.push(item); break;
            case 'Command': sets.commands.push(item); break;
            case 'Setting': sets.settings.push(item); break;
            case 'Unit': sets.units.push(item); break;
            default: break;
        }
    }
    builtinCache = { src, sets };
    return sets;
}

const docCache = new WeakMap<InsertItem, string>();
function docOf(item: InsertItem): string {
    let d = docCache.get(item);
    if (d === undefined) { d = buildBuiltinDocMarkdown(item); docCache.set(item, d); }
    return d;
}

/** `(x; y)` for a built-in function. */
export function signature(item: InsertItem, sheet: boolean): string {
    const ps = item.parameters ?? [];
    return `(${ps.map(p => (p.isVariadic ? '...' : '') + p.name).join(sheet ? ', ' : '; ')})`;
}

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega'];

function kindWord(kind: 'variable' | 'function' | 'macro' | 'param'): string {
    return kind === 'variable' ? t('nav.kind.variable') : kind === 'function' ? t('nav.kind.function') : kind === 'macro' ? t('nav.kind.macro') : t('editor.completion.parameter');
}

interface Named { name: string; detail: string; value?: VarValue; line: number; doc: string; params?: string[]; kind: 'variable' | 'function' | 'macro' | 'param' }

function userItem(n: Named, range: monaco.IRange, sheet: boolean): monaco.languages.CompletionItem {
    const val = formatValue(n.value);
    const fn = n.kind === 'function' || n.kind === 'macro';
    const sig = fn ? `(${(n.params ?? []).join(sheet ? ', ' : '; ')})` : '';
    const sort = n.kind === 'param' ? '0' : n.kind === 'variable' ? '1' : '2';
    const insert = fn
        ? `${n.name}(${(n.params ?? []).map((p, i) => '${' + (i + 1) + ':' + p.replace(/[\\$}]/g, '\\$&') + '}').join(sheet ? ', ' : '; ')})`
        : n.name;
    return {
        // The value goes right after the name so a narrow list still shows it; the description is on the right.
        label: fn ? { label: n.name, detail: sig, description: n.detail } : { label: n.name, detail: val ? ` = ${val}` : '', description: val ? undefined : n.detail },
        kind: n.kind === 'param' ? K.TypeParameter : n.kind === 'variable' ? K.Variable : K.Function,
        insertText: insert,
        insertTextRules: fn ? SNIPPET : undefined,
        detail: n.kind === 'param' ? t('editor.completion.parameter') : n.line >= 0 ? t('nav.palette.kindLine', { kind: kindWord(n.kind), line: n.line + 1 }) : kindWord(n.kind),
        documentation: { value: n.doc },
        sortText: sort + n.name,
        filterText: n.name,
        range,
    };
}

function userDoc(name: string, expr: string | undefined, value: VarValue | undefined, sig = ''): string {
    let d = '```calcpad\n' + name + sig + (expr ? ' = ' + expr : '') + '\n```';
    const v = formatValue(value);
    if (v) d += `\n\nLast calculated value: \`${v}\``;
    return d;
}

/** The names defined above the cursor in a Calcpad worksheet, from the engine's definitions. */
function calcpadNames(bridge: EditorBridge, line0: number, values: Map<string, VarValue> | null): Named[] {
    const defs = bridge.definitions.getCachedDefinitions(getActiveDocumentKey());
    const out: Named[] = [];
    if (!defs) return out;
    const above = (src: string, n: number) => src !== 'local' || n < line0;
    const seen = new Set<string>();
    for (const m of defs.macros) {
        if (!above(m.source, m.lineNumber) || seen.has(m.name)) continue;
        seen.add(m.name);
        out.push({ name: m.name, kind: 'macro', detail: m.description || t('nav.kind.macro'), line: m.source === 'local' ? m.lineNumber : -1, params: m.parameters, doc: userDoc(m.name, undefined, undefined, `(${m.parameters.join('; ')})`) });
    }
    for (const f of defs.functions) {
        if (!above(f.source, f.lineNumber) || seen.has(f.name)) continue;
        seen.add(f.name);
        out.push({ name: f.name, kind: 'function', detail: f.description || f.expression || t('nav.kind.function'), line: f.source === 'local' ? f.lineNumber : -1, params: f.parameters.map(p => p.split(':')[0].trim()), doc: userDoc(f.name, f.expression, undefined, `(${f.parameters.join('; ')})`) });
    }
    for (const v of defs.variables) {
        if (!above(v.source, v.lineNumber) || seen.has(v.name)) continue;
        seen.add(v.name);
        const value = values?.get(v.name);
        out.push({ name: v.name, kind: 'variable', detail: v.description || (v.expression ? v.expression : t('nav.kind.variable')), value, line: v.source === 'local' ? v.lineNumber : -1, doc: userDoc(v.name, v.expression, value) });
    }
    return out;
}

/** The names a sheet defines above the cursor. */
function sheetNames(text: string, lines: string[], line0: number, values: Map<string, VarValue> | null): Named[] | null {
    const c = compileSheetNow(text);
    if (!c) { void loadSheet(); return null; }
    const idx = scanSheet(lines, c);
    const spelled = new Map(c.defs.map(d => [d.name, d.calcpad]));
    const out: Named[] = [];
    for (const s of idx.syms.values()) {
        if (s.local || s.defLine < 0 || s.defLine >= line0) continue;
        if (!spelled.has(s.name)) continue;
        const defText = lines[s.defLine] ?? '';
        const head = /^\s*[\p{L}][\p{L}\p{N}_′″₀-₉]*(?:\(([^)]*)\))?\s*(?::|=(?!=))\s*(.*)$/u.exec(defText);
        const params = head?.[1] !== undefined ? head[1].split(',').map(p => p.trim()).filter(Boolean) : undefined;
        const note = defText.indexOf('|') >= 0 ? defText.slice(defText.indexOf('|') + 1).trim() : '';
        const value = values?.get(spelled.get(s.name)!);
        const expr = head?.[2]?.replace(/\s*\|.*$/, '').replace(/\s*->.*$/, '');
        out.push({
            name: s.name, kind: params ? 'function' : 'variable', detail: note || expr || t('editor.completion.definedHere'), value,
            line: s.defLine, params, doc: userDoc(s.name, expr, value, params ? `(${params.join(', ')})` : ''),
        });
    }
    return out;
}

async function complete(
    bridge: EditorBridge,
    getFileContext: FileContextProvider | undefined,
    model: monaco.editor.ITextModel,
    position: monaco.Position,
    syntax: Syntax,
): Promise<monaco.languages.CompletionItem[]> {
    const lineToCursor = model.getLineContent(position.lineNumber).substring(0, position.column - 1);
    // Inside a #include/#read/#write path only the file suggestions apply.
    if (syntax === 'calcpad' && parseDirectiveLine(lineToCursor)) return [];
    const lines = model.getLinesContent();
    const text = lines.join('\n');
    const compiled = syntax === 'sheet' ? compileSheetNow(text) : null;
    if (syntax === 'sheet' && !compiled) void loadSheet();
    const line0 = position.lineNumber - 1;
    const col0 = position.column - 1;
    const ctx = completionContext(lines, line0, col0, syntax, compiled);
    if (ctx.kind === 'none') return [];
    const sheet = syntax === 'sheet';
    const sets = builtins(bridge);

    if (ctx.kind === 'marker') {
        const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: ctx.start + 1, endColumn: position.column };
        return markerItems(range, line0 === 0);
    }
    const range: monaco.IRange = {
        startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
        startColumn: ctx.start + 1, endColumn: position.column,
    };
    const out: monaco.languages.CompletionItem[] = [];

    // Units after a number.
    if (ctx.unit) {
        for (const u of sets?.units ?? []) {
            out.push({ label: { label: u.tag, description: u.description }, kind: K.Unit, insertText: u.tag, detail: u.categoryPath ?? t('editor.completion.unit'), documentation: { value: `**${u.description}**` }, sortText: '0' + u.tag, filterText: u.tag, range });
        }
        const defs = syntax === 'calcpad' ? bridge.definitions.getCachedDefinitions(getActiveDocumentKey()) : undefined;
        for (const u of defs?.customUnits ?? []) {
            out.push({ label: { label: u.name, description: u.expression ? `= ${u.expression}` : t('editor.completion.customUnit') }, kind: K.Unit, insertText: u.name, detail: t('editor.completion.customUnit'), sortText: '0' + u.name, filterText: u.name, range });
        }
        return out;
    }

    // Values: the last calculated ones are used when there are any; a calculation is started
    // (or waited for, briefly) when the text has moved on.
    const key = model.uri.toString();
    const ctxFile = getFileContext ? await getFileContext(text).catch(() => ({} as { sourceFilePath?: string })) : {};
    const values = await loadValues(key, text, ctxFile.sourceFilePath, 250) ?? cachedValues(key);

    // The parameters of the function being written on this line.
    const before = lines[line0].slice(0, col0);
    const hm = sheet
        ? /^\s*[\p{L}][\p{L}\p{N}_′″₀-₉]*\(([^)]*)\)\s*(?::|=(?!=))/u.exec(before)
        : /^\s*[\p{L}][\p{L}\p{N}_′″₀-₉]*\(([^)]*)\)\s*=(?!=)/u.exec(before);
    if (hm) {
        for (const p of hm[1].split(sheet ? ',' : ';').map(x => x.trim().split(':')[0].replace(/[$?]$/, '')).filter(Boolean)) {
            out.push(userItem({ name: p, kind: 'param', detail: t('editor.completion.parameter'), line: line0, doc: t('editor.completion.parameterDoc') }, range, sheet));
        }
    }

    const names = sheet ? sheetNames(text, lines, line0, values) ?? [] : calcpadNames(bridge, line0, values);
    if (!ctx.directive) {
        for (const n of names) out.push(userItem(n, range, sheet));
    }

    if (sets && !ctx.directive) {
        for (const f of sets.functions) {
            const name = extractFunctionName(f.tag);
            if (!name) continue;
            const snip = hasSnippetPlaceholders(f) ? buildInsertSnippet(f) : f.tag;
            out.push({
                label: { label: name, detail: signature(f, sheet), description: f.description },
                kind: K.Function,
                insertText: sheet ? toSheetExpr(snip) : snip,
                insertTextRules: hasSnippetPlaceholders(f) ? SNIPPET : undefined,
                detail: f.categoryPath ?? t('editor.completion.function'),
                documentation: { value: docOf(f) },
                sortText: '3' + name,
                filterText: name,
                range,
            });
        }
        for (const c of sets.constants) {
            out.push({ label: { label: c.tag, description: c.description }, kind: K.Constant, insertText: c.tag, detail: t('editor.completion.constant'), documentation: { value: `**${c.description}**` }, sortText: '4' + c.tag, filterText: c.tag, range });
        }
    }
    if (sets && syntax === 'calcpad') {
        if (ctx.directive || ctx.lineStart) {
            for (const d of sets.directives) {
                if (!d.tag.startsWith('#')) continue;
                out.push(directiveItem(d, range));
            }
        }
        if (ctx.directive || ctx.lineStart) {
            for (const d of sets.commands) out.push(directiveItem(d, range));
        }
        if (ctx.lineStart && !ctx.directive) {
            for (const s of sets.settings) out.push({ label: { label: s.tag.split(/\s*=/)[0], description: s.description }, kind: K.Property, insertText: s.tag, detail: s.categoryPath ?? t('editor.completion.setting'), sortText: '7' + s.tag, filterText: s.tag.split(/\s*=/)[0], range });
        }
    }
    if (sheet && !ctx.directive) {
        for (const g of GREEK) {
            out.push({ label: { label: g, description: t('editor.completion.greek') }, kind: K.Text, insertText: g, detail: t('editor.completion.greek'), sortText: '8' + g, range });
        }
    }
    return out;
}

function directiveItem(d: InsertItem, range: monaco.IRange): monaco.languages.CompletionItem {
    const asSnippet = hasSnippetPlaceholders(d);
    const label = d.tag.split('\n')[0].replace(/§/g, '').replace(/\s+/g, ' ').trim();
    const word = /^[#$]\w*(?:\s+\w+)?/.exec(label)?.[0] ?? label;
    return {
        label: { label: word, description: d.description },
        kind: d.tag.startsWith('$') ? K.Function : K.Keyword,
        insertText: asSnippet ? buildInsertSnippet(d) : d.tag,
        insertTextRules: asSnippet ? SNIPPET : undefined,
        detail: d.categoryPath ?? t('editor.completion.directive'),
        documentation: { value: docOf(d) },
        sortText: '6' + d.tag,
        filterText: word,
        range,
    };
}

/** Block keywords and format markers at the start of a sheet line. */
function markerItems(range: monaco.IRange, first: boolean): monaco.languages.CompletionItem[] {
    const m = (label: string, text: string, detail: string, doc: string, kind: monaco.languages.CompletionItemKind = K.Snippet, filter = label): monaco.languages.CompletionItem => ({
        label: { label, description: detail }, kind, insertText: text, insertTextRules: SNIPPET, detail, documentation: { value: doc }, sortText: '0' + label, filterText: filter, range,
    });
    const items = [
        m('if', 'if ${1:condition}:\n\t$0', t('editor.marker.if.detail'), t('editor.marker.if.doc'), K.Keyword),
        m('else if', 'else if ${1:condition}:\n\t$0', t('editor.marker.elseIf.detail'), t('editor.marker.elseIf.doc'), K.Keyword),
        m('else', 'else:\n\t$0', t('editor.marker.else.detail'), t('editor.marker.else.doc'), K.Keyword),
        m('for', 'for ${1:i} in ${2:1}..${3:10}:\n\t$0', t('editor.marker.for.detail'), t('editor.marker.for.doc'), K.Keyword),
        m('while', 'while ${1:condition}:\n\t$0', t('editor.marker.while.detail'), t('editor.marker.while.doc'), K.Keyword),
        m('repeat', 'repeat ${1:n}:\n\t$0', t('editor.marker.repeat.detail'), t('editor.marker.repeat.doc'), K.Keyword),
        m('plot', 'plot ${1:f(x)} for ${2:x} in ${3:0}..${4:10}', t('editor.marker.plot.detail'), t('editor.marker.plot.doc'), K.Keyword),
        m('solve', '${1:x0}: solve ${2:f(x)} = ${3:0} for ${4:x} in ${5:0}..${6:10}', t('editor.marker.solve.detail'), t('editor.marker.solve.doc'), K.Snippet),
        m('integral', '${1:A}: integral of ${2:f(x)} for ${3:x} in ${4:0}..${5:10}', t('editor.marker.integral.detail'), t('editor.marker.integral.doc'), K.Snippet),
        m('slope', '${1:k}: slope of ${2:f(x)} at ${3:x} = ${4:1}', t('editor.marker.slope.detail'), t('editor.marker.slope.doc'), K.Snippet),
        m('>>', '>> ', t('editor.marker.raw.detail'), t('editor.marker.raw.doc'), K.Operator),
        m('```calcpad', '```calcpad\n$0\n```', t('editor.marker.rawBlock.detail'), t('editor.marker.rawBlock.doc'), K.Snippet),
        m('```python', '```python\n$0\n```', t('editor.marker.pythonBlock.detail'), t('editor.marker.pythonBlock.doc'), K.Snippet),
        m('$$', '$$\n$0\n$$', t('editor.marker.display.detail'), t('editor.marker.display.doc'), K.Snippet),
        m('input', '${1:name}: ? ${2:6} ${3:m} | ${4:note}', t('editor.marker.input.detail'), t('editor.marker.input.doc'), K.Snippet),
        m('slider', '${1:name}: ? ${2:6} ${3:m} [${4:2} .. ${5:12}] | ${6:note}', t('editor.marker.slider.detail'), t('editor.marker.slider.doc'), K.Snippet),
        m('dropdown', '${1:name}: ? [${2:Steel} = ${3:200}, *${4:Timber} = ${5:11}] | ${6:note}', t('editor.marker.dropdown.detail'), t('editor.marker.dropdown.doc'), K.Snippet),
        m('radio', '${1:name}: ? (${2:Low} = ${3:1}, ${4:High} = ${5:2}) | ${6:note}', t('editor.marker.radio.detail'), t('editor.marker.radio.doc'), K.Snippet),
        m('checkbox', '${1:name}: ? ${2:on} | ${3:note}', t('editor.marker.checkbox.detail'), t('editor.marker.checkbox.doc'), K.Snippet),
        m('break', 'break', t('editor.marker.break.detail'), t('editor.marker.break.doc'), K.Keyword),
        m('continue', 'continue', t('editor.marker.continue.detail'), t('editor.marker.continue.doc'), K.Keyword),
    ];
    if (first) items.unshift(m('<!--sheet-->', '<!--sheet-->', t('editor.marker.sheetMarker.detail'), t('editor.marker.sheetMarker.doc'), K.Keyword));
    return items;
}

