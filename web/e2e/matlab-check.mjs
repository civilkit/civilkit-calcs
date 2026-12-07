// The MATLAB samples in a VITE_MATLAB=1 build: each worksheet's #matlab block runs in the MatLivre module and the
// results and the Calcpad lines after it are on the page, with no error line.   node e2e/matlab-check.mjs [--port 4183] [--dist DIR]
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const port = Number(arg('--port', '4183'));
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

const manifest = JSON.parse(readFileSync(join(dist, 'samples', 'manifest.json'), 'utf8'));
const list = manifest.samples.filter(s => s.group === 'MATLAB');
check(manifest.groups.includes('MATLAB') && list.length === 6, `the MATLAB group lists ${list.length} samples`);

// What each sample must show: [text that must appear]
const EXPECT = {
    'matlab-simply-supported-beam': [/Maximum moment 54\.00 kN\*m at x = 3\.00 m/, /Maximum deflection 12\.656 mm/, /54\s*kN\s*\S\s*m\b/, /12\.66\s*mm/],
    'matlab-frame-modes': [/f = 3.1/, /3\.5415/, /Periods read back/, /0\.28\d*\s*s/],
    'matlab-roots-ode': [/r = 2\.0946/, /A = 0\.7468/, /final = 0\.0789/],
    'matlab-beam-diagrams': [/Maximum moment 54\.0 kN\*m at x = 3\.0 m/, /Mmax = 54/],
    'matlab-plate-surface': [/Centre deflection 2\.50 mm/, /wc = 2\.5/],
    'matlab-symbolic-beam': [/V = -w\*x/, /y = -\(w\*x\^4\)\/\(24\*EI\)/, /A numeric check/],
};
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
const waitFor = async (fn, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await new Promise(r => setTimeout(r, 300)); } return false; };

for (const s of list) {
    const src = readFileSync(join(dist, s.file), 'utf8');
    const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
    const errors = [];
    page.on('pageerror', e => { if (!/^Canceled/.test(String(e))) errors.push(String(e)); });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null, null, { timeout: 90000 });
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), src);
    const want = EXPECT[s.id] ?? [];
    const ran = await waitFor(async () => { const t = await textOf(page); return want.every(re => re.test(t)); });
    const text = await textOf(page);
    check(ran, `${s.title}: expected results are on the page`);
    if (!ran) console.log(text.slice(0, 900));
    check(!/MATLAB error/.test(text), `${s.title}: no MATLAB error`);
    if (s.id === 'matlab-plate-surface') {
        let wraps = 0, drawn = 0;
        const ok = await waitFor(async () => { wraps = 0; drawn = 0; for (const f of await frames(page)) { wraps += await f.locator('.cprs-plotly').count().catch(() => 0); drawn += await f.locator('.cprs-plotly .js-plotly-plot, .cprs-plotly .plotly').count().catch(() => 0); } return wraps === 4 && drawn >= 4; }, 60000);
        check(wraps === 4, `${s.title}: four Plotly figures (${wraps})`);
        check(ok, `${s.title}: the charts are drawn by Plotly (${drawn})`);
        if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2, fullPage: false });
    }
    if (s.id === 'matlab-beam-diagrams') {
        let figs = 0;
        for (const f of await frames(page)) figs += await f.locator('svg[role=img]').count().catch(() => 0);
        check(figs === 2, `${s.title}: two figures are drawn (${figs})`);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
    }
    let errs = [];
    for (const f of await frames(page)) errs.push(...await f.evaluate(() => [...document.querySelectorAll('.err')].map(e => e.textContent.trim().slice(0, 160))).catch(() => []));
    check(errs.length === 0, `${s.title}: no error line ${errs.join('|')}`);
    check(errors.length === 0, `${s.title}: no page errors ${errors.join('|')}`);
    await page.close();
}
// a block with an error names its line and stops nothing else
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null, null, { timeout: 90000 });
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), '#matlab\nx = 1;\ny = nosuchfunction(3)\n#end matlab\na = 2 + 3\n');
    const ok = await waitFor(async () => /MATLAB error on line 3/.test(await textOf(page)));
    check(ok, 'a MATLAB error names the worksheet line');
    check(/\b5\b/.test(await textOf(page)), 'the lines after a failed block still calculate');
    await page.close();
}
// a plain .m file opens as a worksheet with a #matlab block and runs
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        const f = new File(['A = magic(4);\nt = trace(A)\ns = sum(A(:));\n% export: t, s\n'], 'magic_square.m', { type: 'text/plain' });
        await window.calcpadFiles.files.openFiles([{ file: f }]);
    });
    const opened = await page.evaluate(() => window.calcpadActiveEditor.getValue());
    check(/^"magic_square\.m\n#matlab\n/.test(opened) && /#end matlab\n$/.test(opened), 'a .m file opens as a worksheet holding a #matlab block');
    check(await waitFor(async () => /t = 34/.test(await textOf(page))), 'the opened .m script runs and prints its result');
    await page.close();
}
// function files in the library are used by the block that calls them
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        const mk = (n, t) => new File([t], n, { type: 'text/plain' });
        await window.calcpadFiles.files.openFiles([
            { file: mk('scaleUp.m', '% scales a value\nfunction r = scaleUp(x)\n  r = 3*bump(x);\nend\n') },
            { file: mk('bump.m', 'function r = bump(x)\n  r = x + 1;\nend\n') },
        ]);
    });
    check(await page.evaluate(() => window.calcpadFiles.library.get('/scaleUp.m') !== undefined && window.calcpadActiveEditor.getValue().indexOf('scaleUp') < 0), 'a function file goes to the library and does not open as a worksheet');
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), '#matlab\nq = scaleUp(4)\n% export: q\n#end matlab\nq2 = q + 1\nq2\n');
    check(await waitFor(async () => /q = 15/.test(await textOf(page)) && /q2 = 15 \+ 1 = 16/.test(await textOf(page).then(t => t.replace(/\s+/g, ' ')))) || await waitFor(async () => /q = 15/.test(await textOf(page))), 'a library function (and the one it calls) is used by the block');
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), '#matlab\nz = missingHelper(2)\n#end matlab\n');
    check(await waitFor(async () => /add missingHelper\.m to the library/.test(await textOf(page))), 'a missing function file is named in the error');
    await page.close();
}
// a function file of the library opens in the editor untouched, not as Calcpad
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        const f = new File(['function r = cmp(x)\n  if x == 1\n    r = x %% 2;\n  end\nend\n'], 'cmp.m', { type: 'text/plain' });
        await window.calcpadFiles.files.openFiles([{ file: f }]);
        window.calcpadFiles.files.openMatlabFile('/cmp.m');
    });
    await new Promise(r => setTimeout(r, 1500));
    const v = await page.evaluate(() => ({ text: window.calcpadActiveEditor.getValue(), lang: window.calcpadActiveEditor.getModel().getLanguageId() }));
    check(v.text.includes('if x == 1') && v.text.includes('x %% 2;'), 'the function file opens with its == and %% untouched');
    check(v.lang === 'plaintext', `the editor treats it as plain text (${v.lang})`);
    await page.close();
}
// a block over the time limit: the question offers a longer one, and a block that never ends is stopped again
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw&mlms=1500`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null, null, { timeout: 90000 });
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), '#matlab\nwhile true\nend\n#end matlab\nok = 1 + 1\n');
    check(await waitFor(async () => (await page.locator('#cprs-python-longer-yes').count()) > 0, 30000), 'a block over the limit asks whether to run longer');
    const label = await page.locator('#cprs-python-longer').innerText().catch(() => '');
    check(/MATLAB block/.test(label) && /1\.5 s/.test(label), 'the question names MATLAB and the limit');
    await page.locator('#cprs-python-longer-yes').click();
    check(await waitFor(async () => /ran longer than 9 seconds/.test(await textOf(page)), 40000), 'with the longer limit a block that never ends is stopped again, with a message');
    check(/\b2\b/.test(await textOf(page)), 'the lines after it still calculate');
    await page.close();
}
// typing == and && in a #matlab block leaves them alone; outside a block they still become the Calcpad signs
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null, null, { timeout: 90000 });
    await page.evaluate(v => { window.calcpadActiveEditor.setValue(v); window.calcpadActiveEditor.focus(); window.calcpadActiveEditor.setPosition({ lineNumber: 2, column: 1 }); }, '#matlab\n\n#end matlab\n\n');
    await page.keyboard.type('if a == b && c ~= d');
    await page.evaluate(() => window.calcpadActiveEditor.setPosition({ lineNumber: 5, column: 1 }));
    await page.keyboard.type('a == b');
    const v = await page.evaluate(() => window.calcpadActiveEditor.getValue().split('\n'));
    check(v[1] === 'if a == b && c ~= d', `typed MATLAB operators stay as typed in a block (${v[1]})`);
    check(/≡/.test(v[4]), `outside a block == still becomes the Calcpad sign (${v[4]})`);
    await page.close();
}
// Save as MATLAB project: a zip with the script, the function files it uses, a data file it names, the report and a README
{
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        const mk = (n, t) => new File([t], n, { type: 'text/plain' });
        await window.calcpadFiles.files.openFiles([
            { file: mk('scaleUp.m', 'function r = scaleUp(x)\n  r = 3*x;\nend\n') },
            { file: mk('unused.m', 'function r = unused(x)\n  r = x;\nend\n') },
            { file: mk('loads.csv', '1,2\n3,4\n') },
        ]);
        window.calcpadActiveEditor.setValue('"Homework 3\n#matlab\nA = readmatrix(\'loads.csv\');\nq = scaleUp(sum(A(:)))\n% export: q\n#end matlab\nq\n');
    });
    await waitFor(async () => /q = 30/.test(await textOf(page)));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.calcpadFiles.files.saveMatlabProject())]);
    const dir = mkdtempSync(join(tmpdir(), 'mlzip-'));
    const zipPath = join(dir, dl.suggestedFilename());
    await dl.saveAs(zipPath);
    check(/^Homework_3\.zip$/.test(dl.suggestedFilename()), `the zip is named after the worksheet (${dl.suggestedFilename()})`);
    let listing = '';
    try { listing = execFileSync('unzip', ['-t', zipPath]).toString(); } catch (e) { listing = String(e.stdout ?? e); }
    check(/No errors detected/.test(listing), 'the zip passes unzip -t');
    for (const f of ['Homework_3/Homework_3.m', 'Homework_3/scaleUp.m', 'Homework_3/loads.csv', 'Homework_3/report.html', 'Homework_3/README.txt']) check(listing.includes(f), `the zip holds ${f}`);
    check(!listing.includes('unused.m'), 'a function file the code does not call is left out');
    const script = execFileSync('unzip', ['-p', zipPath, 'Homework_3/Homework_3.m']).toString();
    check(/readmatrix\('loads\.csv'\)/.test(script) && /% export: q/.test(script), 'the script holds the block code');
    await page.close();
}
// attached data files: a CSV in the library is read by readmatrix / load-style calls; a file one block writes is read by the next
{
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        const mk = (n, t) => new File([t], n, { type: 'text/plain' });
        await window.calcpadFiles.files.openFiles([{ file: mk('loads.csv', '1,2\n3,4\n5,6\n') }]);
        window.calcpadActiveEditor.setValue('"Data files\n#matlab\nA = readmatrix(\'loads.csv\');\ntotal = sum(A(:))\nwritematrix(A * 2, \'doubled.csv\');\n% export: total\n#end matlab\n#matlab\nB = readmatrix(\'doubled.csv\');\ntotal2 = sum(B(:))\n#end matlab\n');
    });
    check(await waitFor(async () => /total = 21/.test(await textOf(page))), 'a block reads an attached CSV');
    check(await waitFor(async () => /total2 = 42/.test(await textOf(page))), 'a file one block writes is read by the next');
    check(await waitFor(async () => /Files written: doubled\.csv/.test(await textOf(page))), 'written files are listed');
    await page.close();
}
// a .cpz bundle: saved with its data file, opened again on a fresh page, and it runs
{
    const { mkdtempSync, readFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { execFileSync } = await import('node:child_process');
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    await page.evaluate(async () => {
        await window.calcpadFiles.files.openFiles([{ file: new File(['1,2\n3,4\n5,6\n'], 'loads.csv', { type: 'text/plain' }) }, { file: new File(['9,9\n'], 'other.csv', { type: 'text/plain' }) }]);
        window.calcpadActiveEditor.setValue('"Bundle test\n#matlab\nA = readmatrix(\'loads.csv\');\ntotal = sum(A(:))\n#end matlab\n');
    });
    await waitFor(async () => /total = 21/.test(await textOf(page)));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.calcpadFiles.files.saveBundle())]);
    const zipPath = join(mkdtempSync(join(tmpdir(), 'cpz-')), dl.suggestedFilename());
    await dl.saveAs(zipPath);
    check(dl.suggestedFilename() === 'Bundle_test.cpz', `the bundle is named after the worksheet (${dl.suggestedFilename()})`);
    const listing = execFileSync('unzip', ['-l', zipPath]).toString();
    check(/cpz\.json/.test(listing) && /Bundle_test\.cpd/.test(listing) && /loads\.csv/.test(listing), 'the bundle holds the manifest, the worksheet and the data file');
    check(!/other\.csv/.test(listing), 'a library file the worksheet does not name is left out');
    await page.close();
    const p2 = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await p2.goto(`${origin}/?nosw`);
    await p2.waitForFunction(() => window.calcpadActiveEditor != null && window.calcpadFiles != null, null, { timeout: 90000 });
    const b64 = readFileSync(zipPath).toString('base64');
    await p2.evaluate(async (b) => {
        const bin = Uint8Array.from(atob(b), c => c.charCodeAt(0));
        await window.calcpadFiles.files.openFiles([{ file: new File([bin], 'Bundle_test.cpz') }]);
    }, b64);
    check(await p2.evaluate(() => window.calcpadActiveEditor.getValue().includes('readmatrix')), 'opening the bundle opens the worksheet');
    check(await p2.evaluate(() => window.calcpadFiles.library.get('/loads.csv') !== undefined), 'and puts the data file in the library');
    check(await waitFor(async () => /total = 21/.test(await textOf(p2))), 'the reopened worksheet calculates');
    await p2.close();
}
await browser.close(); server.close();
console.log(failures.length ? `${failures.length} FAIL` : 'all ok');
process.exit(failures.length ? 1 : 0);
