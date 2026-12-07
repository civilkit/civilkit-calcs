// "Save as MATLAB project": a zip that unpacks to one folder MATLAB runs as it is (matlab-blocks.ts).
//   <name>/<name>.m    the worksheet's #matlab blocks in order, one `%% Block n` section each
//   <name>/<helper>.m  every function file the code uses, at the top level so MATLAB finds it with no path setup
//   <name>/<file>      every other library file the code names (data, text), beside the script so relative names work
//   <name>/report.html the worksheet as calculated, Calcpad lines and units included
//   <name>/README.txt  how to run it and what is not in it

import { findMatlabBlocks, withHelpers } from './matlab-blocks';
import { zipStore } from './zip-store';

/** A MATLAB script name: letters, digits and underscores, starting with a letter. */
export function scriptName(title: string): string {
    const base = title.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    return /^[A-Za-z]/.test(base) ? base : `ws_${base || 'worksheet'}`;
}

export interface LibraryLike { list(): { path: string; name: string; data: Uint8Array }[] }

export function matlabScript(worksheet: string, name: string): string {
    const blocks = findMatlabBlocks(worksheet);
    // An empty `% export:` line (added when a .m file was opened) is not part of the user's code.
    const parts = blocks.map((b, k) => `${blocks.length > 1 ? `%% Block ${k + 1}\n` : ''}${b.code.replace(/^[ \t]*%[ \t]*export[ \t]*:?[ \t]*$/gim, '').replace(/\n+$/, '')}`);
    return `% ${name}.m: the MATLAB code of the worksheet "${name}" (CivilKit Calcs).\n% The lines of "% export:" name the values the worksheet received as Calcpad variables.\n\n${parts.join('\n\n')}\n`;
}

export function buildMatlabProject(opts: { title: string; worksheet: string; library: LibraryLike; reportHtml?: string }): { name: string; zip: Uint8Array } {
    const name = scriptName(opts.title);
    const enc = new TextEncoder();
    const script = matlabScript(opts.worksheet, name);
    const byPath = new Map(opts.library.list().map(f => [f.path, f]));
    const read = (p: string) => { const f = byPath.get(p); return f ? new TextDecoder().decode(f.data) : undefined; };
    const code = findMatlabBlocks(opts.worksheet).map(b => b.code).join('\n');
    const { helpers } = withHelpers(code, read);
    const files: { name: string; data: Uint8Array }[] = [{ name: `${name}/${name}.m`, data: enc.encode(script) }];
    const have = new Set<string>([`${name}.m`]);
    for (const h of helpers) { const f = byPath.get(`/${h}`); if (f && !have.has(h)) { have.add(h); files.push({ name: `${name}/${h}`, data: f.data }); } }
    // A library file the code names in a string ('data.csv') travels too.
    const data: string[] = [];
    for (const f of opts.library.list()) {
        if (have.has(f.name) || /\.(cpd|sheet|m)$/i.test(f.name)) continue;
        if (code.includes(f.name)) { have.add(f.name); data.push(f.name); files.push({ name: `${name}/${f.name}`, data: f.data }); }
    }
    if (opts.reportHtml) files.push({ name: `${name}/report.html`, data: enc.encode(opts.reportHtml) });
    const readme = [
        `${name}`,
        '',
        `Run ${name}.m in MATLAB or Octave with this folder as the current folder.`,
        helpers.length ? `Function files used: ${helpers.join(', ')} (kept in this folder, so MATLAB finds them).` : 'No other function files are used.',
        data.length ? `Data files used: ${data.join(', ')}.` : 'No data files are used.',
        opts.reportHtml ? 'report.html is the worksheet as it calculated in CivilKit Calcs, with its units and formulas; open it in a browser.' : '',
        '',
        'Not in this folder: the Calcpad lines of the worksheet (units, formulas, tables) do not become MATLAB code, and a Calcpad',
        'variable that a block does not receive is not visible inside the script. Values that went from the script to the worksheet',
        'are the names on the "% export:" lines.',
        '',
        'Made with CivilKit Calcs. The MATLAB language engine behind the #matlab blocks is an independent implementation; MATLAB is a',
        'trademark of The MathWorks, Inc.',
        '',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
    files.push({ name: `${name}/README.txt`, data: enc.encode(readme) });
    return { name, zip: zipStore(files) };
}
