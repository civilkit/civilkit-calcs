// A document that stops at #input ("Paused! Press F5 to continue") can be resumed: F5 in the editor, F5 or Ctrl+Alt+X in the
// preview, the continue link and the Run button take it past the stop; Esc and the cancel link go back; editing the document goes
// back too. The input form shows the second stage's input after the stop.
//   node e2e/stages-check.mjs [--port 4184] [--dist DIR]
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const port = Number(arg('--port', '4184'));
const dist = resolve(arg('--dist', join(web, 'calcpad-web', 'dist')));
const origin = `http://127.0.0.1:${port}`;
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, origin).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(dist, p));
    if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' });
    res.end(readFileSync(f));
});
await new Promise(r => server.listen(port, '127.0.0.1', r));

// The document of issue 6, with the check on the second stage: a is 2000000000 kN/m, so the first branch runs and b = 1.
const DOC = `#UI L = 10m
#UI k = 2
#post
a = L*k
#if a > 5m
    #input
    #UI b = 1
#else
    #input
    #UI b = 3
#end if
#post
c = b*a
`;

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
const waitFor = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await new Promise(r => setTimeout(r, 150)); } return false; };
const paused = async page => /Paused!/.test(await textOf(page));
const finished = async page => { const t = await textOf(page); return /\bc\b/.test(t) && !/Paused!/.test(t); };

async function open(mode, doc = DOC) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('pageerror', e => { if (!/^Canceled/.test(String(e))) console.log('pageerror', String(e).slice(0, 200)); });
    await page.goto(`${origin}/?nosw`);
    await page.waitForFunction(() => window.calcpadActiveEditor != null, null, { timeout: 90000 });
    await page.evaluate(v => window.calcpadActiveEditor.setValue(v), doc);
    if (mode) await page.getByRole('button', { name: mode, exact: true }).click().catch(() => page.getByText(mode, { exact: true }).first().click());
    return page;
}
const inPreview = async page => { const [f] = await frames(page); await f.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {}); return f; };

// Preview: stops, then F5 in the preview resumes.
{
    const page = await open('Preview');
    check(await waitFor(() => paused(page)), 'preview: the document stops at #input');
    await inPreview(page);
    await page.keyboard.press('F5');
    check(await waitFor(() => finished(page)), 'preview: F5 in the preview resumes it and the result after #input appears');
    check(page.url().startsWith(origin) && (await page.evaluate(() => window.calcpadActiveEditor != null)), 'preview: the page was not reloaded by F5');
    await page.close();
}
// Two stops: F5 passes the first, Esc goes back to it.
{
    const page = await open('Preview', 'a = 1\n#input\n#UI b = 2\n#input\n#UI c = 3\n#post\nd = a + b + c\n');
    await waitFor(() => paused(page));
    check(!/\bb\b/.test(await textOf(page)), 'two stops: b is not shown at the first stop');
    await inPreview(page);
    await page.keyboard.press('F5');
    check(await waitFor(async () => /\bb\b/.test(await textOf(page)) && (await paused(page))), 'two stops: F5 passes the first stop and shows the second');
    await inPreview(page);
    await page.keyboard.press('Escape');
    check(await waitFor(async () => !/\bb\b/.test(await textOf(page)) && (await paused(page))), 'two stops: Esc goes back to the first stop');
    await page.close();
}
// The continue link and the Ctrl+Alt+X key.
{
    const page = await open('Preview');
    await waitFor(() => paused(page));
    const [f] = await frames(page);
    await f.locator('a[data-text="continue"]').click();
    check(await waitFor(() => finished(page)), 'preview: the continue link resumes it');
    // Editing the document starts again from the first stop.
    await page.evaluate(() => { const e = window.calcpadActiveEditor; e.setValue(e.getValue() + '\n'); });
    check(await waitFor(() => paused(page)), 'preview: editing the document goes back to the first stop');
    await inPreview(page);
    await page.keyboard.press('Control+Alt+x');
    check(await waitFor(() => finished(page)), 'preview: Ctrl+Alt+X resumes it');
    await page.close();
}
// F5 with the editor focused.
{
    const page = await open('Preview');
    await waitFor(() => paused(page));
    await page.evaluate(() => window.calcpadActiveEditor.focus());
    await page.keyboard.press('F5');
    check(await waitFor(() => finished(page)), 'editor: F5 in the editor resumes it');
    await page.close();
}
// Input mode: the second stage's input is on the form only after continuing.
{
    const page = await open('Input');
    const vars = async () => (await Promise.all((await frames(page)).map(f => f.evaluate(() => [...document.querySelectorAll('[data-ui-var]')].map(e => e.getAttribute('data-ui-var'))).catch(() => [])))).flat();
    check(await waitFor(async () => (await vars()).some(v => v.startsWith('k:'))), 'input: the first stage shows L and k');
    check(!(await vars()).some(v => v.startsWith('b:')), 'input: b is not on the form before the stop is passed');
    await inPreview(page);
    await page.keyboard.press('F5');
    check(await waitFor(async () => (await vars()).some(v => v.startsWith('b:'))), 'input: F5 in the form shows the input after the stop');
    await page.close();
}

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall ok');
process.exit(failures.length ? 1 : 0);
