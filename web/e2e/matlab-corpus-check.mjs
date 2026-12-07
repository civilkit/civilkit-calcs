// Opens every .m file of the matlivre corpus (matlivre/corpus) in the app as a MATLAB worksheet and
// checks: no MATLAB error line, no check line reads FAIL, and every figure the script makes is drawn (inline SVG or Plotly).
//   node e2e/matlab-corpus-check.mjs [--corpus DIR] [--dist DIR] [--port 4184] [--shots DIR] [--only 07]
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const corpus = resolve(arg('--corpus', join(web, '..', 'matlivre', 'corpus')));
const port = Number(arg('--port', '4184'));
const shots = arg('--shots', '');
const only = arg('--only', '');
const dist = resolve(arg('--dist', join(web, 'calcpad-web', 'dist')));
const origin = `http://127.0.0.1:${port}`;
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, origin).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(dist, p));
    if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' });
    res.end(readFileSync(f));
});
await new Promise(r => server.listen(port, '127.0.0.1', r));
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
async function frames(page) {
    const out = [];
    for (const f of page.frames()) {
        if (f === page.mainFrame()) continue;
        const front = await f.frameElement().then(e => e.evaluate(x => !x.classList.contains('preview-frame-back'))).catch(() => false);
        if (front) out.push(f);
    }
    return out;
}
const textOf = async page => (await Promise.all((await frames(page)).map(f => f.evaluate(() => document.body?.innerText ?? '').catch(() => '')))).join('\n');
const waitFor = async (fn, ms = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await new Promise(r => setTimeout(r, 400)); } return false; };

for (const file of readdirSync(corpus).filter(f => /^\d+.*\.m$/.test(f) && f.includes(only)).sort()) {
    const src = readFileSync(join(corpus, file), 'utf8');
    const wantFigs = (src.match(/^\s*figure\b/gm) ?? []).length || (/\bplot\(|\bsurf\(|\bbar\(/.test(src) ? 1 : 0);
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const errors = [];
    page.on('pageerror', e => { if (!/^Canceled/.test(String(e))) errors.push(String(e)); });
    await page.goto(`${origin}/?nosw&mlms=60000`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async ([name, text]) => { await window.calcpadFiles.files.openFiles([{ file: new File([text], name, { type: 'text/plain' }) }]); }, [file, src]);
    const done = await waitFor(async () => { const t = await textOf(page); return /(PASS|FAIL|SUPPORTED): /.test(t) || /MATLAB error/.test(t) || (wantFigs > 0 && !/PASS|FAIL/.test(src.replace(/fprintf\('PASS: all.*/, '')) && (await page.evaluate(() => document.querySelectorAll('iframe').length)) > 0); });
    // wait for figures to be drawn
    let svgs = 0, plots = 0, drawn = 0, notDrawn = 0;
    await waitFor(async () => {
        svgs = 0; plots = 0; drawn = 0; notDrawn = 0;
        for (const f of await frames(page)) {
            svgs += await f.locator('svg[role=img]').count().catch(() => 0);
            plots += await f.locator('.cprs-plotly').count().catch(() => 0);
            drawn += await f.locator('.cprs-plotly .js-plotly-plot').count().catch(() => 0);
            notDrawn += await f.locator('text').filter({ hasText: 'not drawn here' }).count().catch(() => 0);
        }
        return svgs + plots >= wantFigs && drawn >= plots;
    }, 60000);
    const text = await textOf(page);
    check(done, `${file}: ran`);
    check(!/MATLAB error/.test(text), `${file}: no MATLAB error${/MATLAB error[^\n]*/.exec(text)?.[0] ? ' (' + /MATLAB error[^\n]*/.exec(text)[0].slice(0, 100) + ')' : ''}`);
    check(!/^FAIL: /m.test(text), `${file}: no check line reads FAIL${(text.match(/^FAIL: .*$/gm) ?? []).slice(0, 3).join(' | ')}`);
    if (wantFigs) check(svgs + plots === wantFigs, `${file}: ${wantFigs} figures drawn (svg ${svgs}, plotly ${plots}, plotly drawn ${drawn})`);
    check(notDrawn === 0, `${file}: no "not drawn here" note`);
    check(errors.length === 0, `${file}: no page errors ${errors.slice(0, 2).join('|')}`);
    if (shots && wantFigs) await page.screenshot({ path: join(shots, file.replace(/\.m$/, '.png')) });
    await page.close();
}
await browser.close(); server.close();
console.log(failures.length ? `${failures.length} FAIL` : 'all ok');
process.exit(failures.length ? 1 : 0);
