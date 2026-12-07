// Runs every corpus/*.m through the matlivre wasm (node build) and prints one line per file:
//   file  time  PASS/FAIL counts  figures  first error.   node corpus/run_corpus.js [pattern]
// Build the node glue first:  wasm-bindgen --target nodejs --out-dir node-out --out-name m <matlivre_wasm.wasm>
const fs = require('fs'), path = require('path');
const m = require('../node-out/m.js');
const dir = __dirname;
const pat = process.argv[2] || '';
const rows = [];
for (const f of fs.readdirSync(dir).filter(f => /\.m$/.test(f) && f.includes(pat)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const t = Date.now();
    let r;
    try { r = JSON.parse(m.run(src, '{}')); } catch (e) { r = { out: [], errors: ['CRASH ' + String(e).slice(0, 160)], figures: [] }; }
    const secs = (Date.now() - t) / 1000;
    const text = r.out.map(t => (t.endsWith('\n') ? t : t + '\n')).join('');
    const pass = (text.match(/^PASS:/gm) || []).length;
    const failLines = (text.match(/^FAIL:.*$/gm) || []);
    const kinds = {};
    for (const fig of r.figures || []) for (const ax of fig.axes) for (const s of ax.series) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    rows.push({ f, secs, pass, fail: failLines.length, failLines, figs: (r.figures || []).length, kinds, err: (r.errors || [])[0] || '' });
}
for (const r of rows) {
    console.log(`${r.f.padEnd(34)} ${r.secs.toFixed(2).padStart(6)}s  pass ${String(r.pass).padStart(3)}  fail ${r.fail}  figs ${r.figs}  ${r.err ? 'ERROR ' + r.err.slice(0, 110) : ''}`);
    for (const l of r.failLines) console.log('      ' + l);
}
const tot = rows.reduce((a, r) => ({ p: a.p + r.pass, f: a.f + r.fail, e: a.e + (r.err ? 1 : 0), s: a.s + r.secs }), { p: 0, f: 0, e: 0, s: 0 });
console.log(`TOTAL files ${rows.length}  pass ${tot.p}  fail ${tot.f}  files with errors ${tot.e}  ${tot.s.toFixed(1)}s`);
if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(rows, null, 1));
