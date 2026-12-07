// Draws a MatLivre figure (the JSON the wasm wrapper makes of a figure's last state) as one inline SVG, for a `#matlab` block (matlab-blocks.ts).
// Line, scatter, bar, stairs, area and stem plots, constant lines, text, error bars, legends, titles, axis labels, grids, log axes and
// subplot grids. Other plot types (surfaces, images, contours, 3-D, polar) are not drawn: the axes shows a note instead.
// The SVG is one line with no single quote, so it can sit in a Calcpad text line (`'`).

export interface FigSeries {
    kind: string; x: (number | null)[]; y: (number | null)[]; color: [number, number, number] | null; ls: string; marker: string;
    lw: number; ms: number; name: string | null; label: string; horizontal: boolean; barWidth: number | null; visible: boolean;
    err: [number[], number[]] | null; faceAlpha: number;
}
export interface FigAxes {
    title: string; xlabel: string; ylabel: string; grid: boolean; legend: string[] | null; xlim: [number, number] | null; ylim: [number, number] | null;
    xlog: boolean; ylog: boolean; polar: boolean; xticks: number[] | null; yticks: number[] | null; series: FigSeries[];
}
export interface FigureJson { id: number; name: string; grid: [number, number]; axes: FigAxes[] }

const PALETTE: [number, number, number][] = [[0, 114, 189], [217, 83, 25], [237, 177, 32], [126, 47, 142], [119, 172, 48], [77, 190, 238], [162, 20, 47]];
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/[\r\n]+/g, ' ');
const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;
const num = (v: number) => (Math.round(v * 100) / 100).toString();
const fin = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

function niceStep(raw: number): number {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** Axis limits rounded outwards to a tick step, with the ticks. */
function niceAxis(lo: number, hi: number, want: number, exact: boolean): { lo: number; hi: number; ticks: number[] } {
    if (!(hi > lo)) { const d = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1; lo -= d; hi += d; }
    const step = niceStep((hi - lo) / want);
    const a = exact ? lo : Math.floor(lo / step + 1e-9) * step;
    const b = exact ? hi : Math.ceil(hi / step - 1e-9) * step;
    const ticks: number[] = [];
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { lo: a, hi: b, ticks };
}

function fmtTick(v: number, step: number): string {
    if (v === 0) return '0';
    if (Math.abs(v) >= 1e5 || Math.abs(step) < 1e-4) return v.toExponential(1).replace('e+', 'e');
    const dec = Math.min(6, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
    return v.toFixed(dec);
}

function markerSvg(m: string, x: number, y: number, size: number, color: string): string {
    const r = Math.max(2, size / 2);
    const p = `stroke="${color}" fill="none" stroke-width="1.2"`;
    switch (m) {
        case 'o': return `<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}" ${p}/>`;
        case '.': return `<circle cx="${num(x)}" cy="${num(y)}" r="${num(Math.max(1.5, r / 2))}" fill="${color}"/>`;
        case 's': return `<rect x="${num(x - r)}" y="${num(y - r)}" width="${num(2 * r)}" height="${num(2 * r)}" ${p}/>`;
        case 'd': return `<path d="M${num(x)} ${num(y - r)}L${num(x + r)} ${num(y)}L${num(x)} ${num(y + r)}L${num(x - r)} ${num(y)}Z" ${p}/>`;
        case '+': return `<path d="M${num(x - r)} ${num(y)}H${num(x + r)}M${num(x)} ${num(y - r)}V${num(y + r)}" ${p}/>`;
        case 'x': return `<path d="M${num(x - r)} ${num(y - r)}L${num(x + r)} ${num(y + r)}M${num(x - r)} ${num(y + r)}L${num(x + r)} ${num(y - r)}" ${p}/>`;
        case '*': return `<path d="M${num(x - r)} ${num(y)}H${num(x + r)}M${num(x)} ${num(y - r)}V${num(y + r)}M${num(x - r * 0.7)} ${num(y - r * 0.7)}L${num(x + r * 0.7)} ${num(y + r * 0.7)}M${num(x - r * 0.7)} ${num(y + r * 0.7)}L${num(x + r * 0.7)} ${num(y - r * 0.7)}" ${p}/>`;
        case '^': return `<path d="M${num(x)} ${num(y - r)}L${num(x + r)} ${num(y + r)}L${num(x - r)} ${num(y + r)}Z" ${p}/>`;
        case 'v': return `<path d="M${num(x)} ${num(y + r)}L${num(x + r)} ${num(y - r)}L${num(x - r)} ${num(y - r)}Z" ${p}/>`;
        default: return '';
    }
}

const DASH: Record<string, string> = { '--': '6 4', ':': '2 3', '-.': '6 3 1 3' };

function axesSvg(ax: FigAxes, x0: number, y0: number, w: number, h: number, uid: string): string {
    const out: string[] = [];
    const ml = 58, mr = 16, mt = ax.title ? 30 : 14, mb = ax.xlabel ? 46 : 32;
    const pw = Math.max(40, w - ml - mr), ph = Math.max(40, h - mt - mb);
    const px = x0 + ml, py = y0 + mt;
    const drawn = ax.series.filter(s => s.visible !== false);
    const unsupported = drawn.filter(s => s.kind === 'other' || s.kind === 'barh' || s.kind === 'patch' || s.kind === 'region').length;
    const tx = (v: number) => (ax.xlog ? Math.log10(v) : v);
    const ty = (v: number) => (ax.ylog ? Math.log10(v) : v);

    // data extent
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    let hasBar = false;
    for (const s of drawn) {
        if (s.kind === 'other' || s.kind === 'text' || s.kind === 'barh' || s.kind === 'patch' || s.kind === 'region') continue;
        if (s.kind === 'constline') {
            const v = s.horizontal ? s.y[0] : s.x[0];
            if (fin(v)) { if (s.horizontal) { ymin = Math.min(ymin, ty(v)); ymax = Math.max(ymax, ty(v)); } else { xmin = Math.min(xmin, tx(v)); xmax = Math.max(xmax, tx(v)); } }
            continue;
        }
        if (s.kind === 'bar') hasBar = true;
        s.x.forEach((v, i) => { const yv = s.y[i]; if (fin(v) && fin(yv) && (!ax.xlog || v > 0) && (!ax.ylog || yv > 0)) { xmin = Math.min(xmin, tx(v)); xmax = Math.max(xmax, tx(v)); ymin = Math.min(ymin, ty(yv)); ymax = Math.max(ymax, ty(yv)); } });
        if (s.err) s.y.forEach((yv, i) => { if (fin(yv)) { ymin = Math.min(ymin, ty(yv - (s.err![0][i] ?? 0))); ymax = Math.max(ymax, ty(yv + (s.err![1][i] ?? 0))); } });
        if (s.kind === 'area' || s.kind === 'stem') { ymin = Math.min(ymin, 0); ymax = Math.max(ymax, 0); }
    }
    if (hasBar) { ymin = Math.min(ymin, 0); ymax = Math.max(ymax, 0); }
    if (!Number.isFinite(xmin)) { xmin = 0; xmax = 1; }
    if (!Number.isFinite(ymin)) { ymin = 0; ymax = 1; }
    if (hasBar) { xmin -= 0.6; xmax += 0.6; }
    const XL = ax.xlim && fin(ax.xlim[0]) ? [tx(ax.xlim[0]), tx(ax.xlim[1])] : null;
    const YL = ax.ylim && fin(ax.ylim[0]) ? [ty(ax.ylim[0]), ty(ax.ylim[1])] : null;
    const X = niceAxis(XL ? XL[0] : xmin, XL ? XL[1] : xmax, Math.max(3, pw / 80), !!XL || hasBar);
    const Y = niceAxis(YL ? YL[0] : ymin, YL ? YL[1] : ymax, Math.max(3, ph / 50), !!YL);
    const sx = (v: number) => px + ((tx(v) - X.lo) / (X.hi - X.lo)) * pw;
    const sy = (v: number) => py + ph - ((ty(v) - Y.lo) / (Y.hi - Y.lo)) * ph;
    const sxt = (t: number) => px + ((t - X.lo) / (X.hi - X.lo)) * pw;
    const syt = (t: number) => py + ph - ((t - Y.lo) / (Y.hi - Y.lo)) * ph;

    const xt = ax.xticks?.length ? ax.xticks.map(tx) : X.ticks, yt = ax.yticks?.length ? ax.yticks.map(ty) : Y.ticks;
    const xstep = xt.length > 1 ? Math.abs(xt[1] - xt[0]) : 1, ystep = yt.length > 1 ? Math.abs(yt[1] - yt[0]) : 1;
    out.push(`<rect x="${num(px)}" y="${num(py)}" width="${num(pw)}" height="${num(ph)}" fill="#fff" stroke="#888"/>`);
    for (const t of xt) {
        if (t < X.lo - 1e-9 || t > X.hi + 1e-9) continue;
        const gx = sxt(t);
        if (ax.grid) out.push(`<path d="M${num(gx)} ${num(py)}V${num(py + ph)}" stroke="#ddd" stroke-width="0.8" fill="none"/>`);
        out.push(`<path d="M${num(gx)} ${num(py + ph)}v4" stroke="#555" fill="none"/><text x="${num(gx)}" y="${num(py + ph + 16)}" text-anchor="middle" font-size="11" fill="#333">${esc(ax.xlog ? fmtTick(Math.pow(10, t), Math.pow(10, t)) : fmtTick(t, xstep))}</text>`);
    }
    for (const t of yt) {
        if (t < Y.lo - 1e-9 || t > Y.hi + 1e-9) continue;
        const gy = syt(t);
        if (ax.grid) out.push(`<path d="M${num(px)} ${num(gy)}H${num(px + pw)}" stroke="#ddd" stroke-width="0.8" fill="none"/>`);
        out.push(`<path d="M${num(px - 4)} ${num(gy)}h4" stroke="#555" fill="none"/><text x="${num(px - 7)}" y="${num(gy + 4)}" text-anchor="end" font-size="11" fill="#333">${esc(ax.ylog ? fmtTick(Math.pow(10, t), Math.pow(10, t)) : fmtTick(t, ystep))}</text>`);
    }
    out.push(`<clipPath id="${uid}"><rect x="${num(px)}" y="${num(py)}" width="${num(pw)}" height="${num(ph)}"/></clipPath><g clip-path="url(#${uid})">`);

    const legend: { label: string; s: FigSeries; color: [number, number, number] }[] = [];
    let ci = 0;
    const barSeries = drawn.filter(s => s.kind === 'bar');
    drawn.forEach((s) => {
        if (s.kind === 'other' || s.kind === 'barh' || s.kind === 'patch' || s.kind === 'region') return;
        const color = s.color ?? PALETTE[ci % PALETTE.length];
        if (s.kind !== 'text' && s.kind !== 'constline') ci++;
        const c = rgb(color);
        const lw = Math.max(1.2, (s.lw || 0.5) * 3.2);
        const dash = DASH[s.ls] ? ` stroke-dasharray="${DASH[s.ls]}"` : '';
        const pts = s.x.map((v, i) => [v, s.y[i]] as [number | null, number | null]);
        const path = (map: (v: number, y: number) => [number, number]) => {
            let d = '', pen = false;
            for (const [v, yv] of pts) { if (!fin(v) || !fin(yv) || (ax.xlog && v <= 0) || (ax.ylog && yv <= 0)) { pen = false; continue; } const [a, b] = map(v, yv); d += `${pen ? 'L' : 'M'}${num(a)} ${num(b)}`; pen = true; }
            return d;
        };
        if (s.kind === 'line' || s.kind === 'scatter' || s.kind === 'errorbar') {
            if (s.ls !== 'none' && s.kind !== 'scatter') out.push(`<path d="${path((v, yv) => [sx(v), sy(yv)])}" fill="none" stroke="${c}" stroke-width="${num(lw)}"${dash}/>`);
            const mk = s.marker || (s.kind === 'scatter' ? 'o' : '');
            if (mk) for (const [v, yv] of pts) if (fin(v) && fin(yv)) out.push(markerSvg(mk, sx(v), sy(yv), s.ms || 6, c));
            if (s.err) s.y.forEach((yv, i) => { const xv = s.x[i]; if (fin(xv) && fin(yv)) out.push(`<path d="M${num(sx(xv))} ${num(sy(yv - (s.err![0][i] ?? 0)))}V${num(sy(yv + (s.err![1][i] ?? 0)))}" stroke="${c}" fill="none"/>`); });
        } else if (s.kind === 'stairs') {
            let d = '', prev: [number, number] | null = null;
            for (const [v, yv] of pts) { if (!fin(v) || !fin(yv)) { prev = null; continue; } const a = sx(v), b = sy(yv); d += prev ? `H${num(a)}V${num(b)}` : `M${num(a)} ${num(b)}`; prev = [a, b]; }
            out.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${num(lw)}"${dash}/>`);
        } else if (s.kind === 'area') {
            const ok = pts.filter(([v, yv]) => fin(v) && fin(yv)) as [number, number][];
            if (ok.length) out.push(`<path d="M${num(sx(ok[0][0]))} ${num(sy(0))}${ok.map(([v, yv]) => `L${num(sx(v))} ${num(sy(yv))}`).join('')}L${num(sx(ok[ok.length - 1][0]))} ${num(sy(0))}Z" fill="${c}" fill-opacity="0.6" stroke="${c}"/>`);
        } else if (s.kind === 'stem') {
            for (const [v, yv] of pts) if (fin(v) && fin(yv)) { out.push(`<path d="M${num(sx(v))} ${num(sy(0))}V${num(sy(yv))}" stroke="${c}" fill="none" stroke-width="1.4"/>`); out.push(markerSvg('o', sx(v), sy(yv), s.ms || 6, c)); }
        } else if (s.kind === 'bar') {
            const k = barSeries.indexOf(s), n = barSeries.length || 1;
            const xs = s.x.filter(fin).slice().sort((a, b) => a - b);
            const gap = xs.length > 1 ? xs.slice(1).reduce((m, v, i) => Math.min(m, v - xs[i]), Infinity) : 1;
            const bw = (s.barWidth ?? 0.8 * gap) / n;
            for (const [v, yv] of pts) if (fin(v) && fin(yv)) {
                const left = v - ((s.barWidth ?? 0.8 * gap) / 2) + k * bw;
                const xa = sxt(left), xb = sxt(left + bw), ya = sy(0), yb = sy(yv);
                out.push(`<rect x="${num(Math.min(xa, xb))}" y="${num(Math.min(ya, yb))}" width="${num(Math.abs(xb - xa))}" height="${num(Math.abs(yb - ya))}" fill="${c}" stroke="#333" stroke-width="0.6"/>`);
            }
        } else if (s.kind === 'constline') {
            const v = s.horizontal ? s.y[0] : s.x[0];
            if (fin(v)) {
                out.push(s.horizontal ? `<path d="M${num(px)} ${num(sy(v))}H${num(px + pw)}" stroke="${c}" fill="none"${dash || ' stroke-dasharray="6 4"'}/>` : `<path d="M${num(sx(v))} ${num(py)}V${num(py + ph)}" stroke="${c}" fill="none"${dash || ' stroke-dasharray="6 4"'}/>`);
                if (s.label) out.push(`<text x="${num(s.horizontal ? px + pw - 4 : sx(v) + 4)}" y="${num(s.horizontal ? sy(v) - 4 : py + 12)}" text-anchor="${s.horizontal ? 'end' : 'start'}" font-size="11" fill="${c}">${esc(s.label)}</text>`);
            }
        } else if (s.kind === 'text') {
            if (fin(s.x[0]) && fin(s.y[0])) out.push(`<text x="${num(sx(s.x[0]))}" y="${num(sy(s.y[0]))}" font-size="11" fill="#222">${esc(s.label)}</text>`);
        }
        if (s.kind !== 'text' && s.kind !== 'constline') legend.push({ label: s.name ?? '', s, color });
    });
    out.push('</g>');
    if (unsupported) out.push(`<text x="${num(px + pw / 2)}" y="${num(py + ph / 2)}" text-anchor="middle" font-size="12" fill="#a33">this plot type is not drawn here</text>`);

    const names = ax.legend ?? (legend.some(l => l.label) ? legend.map(l => l.label) : null);
    if (names && names.length) {
        const rowH = 16, lw2 = 24 + Math.max(...names.map(n => n.length)) * 6.4 + 10;
        const lx = px + pw - lw2 - 6, ly = py + 6;
        out.push(`<rect x="${num(lx)}" y="${num(ly)}" width="${num(lw2)}" height="${num(names.length * rowH + 6)}" fill="#fff" fill-opacity="0.9" stroke="#bbb"/>`);
        names.forEach((n, i) => {
            const l = legend[i];
            const yy = ly + 12 + i * rowH;
            if (l) {
                const c = rgb(l.color);
                if (l.s.kind === 'bar' || l.s.kind === 'area') out.push(`<rect x="${num(lx + 6)}" y="${num(yy - 7)}" width="14" height="9" fill="${c}"/>`);
                else {
                    if (l.s.ls !== 'none' && l.s.kind !== 'scatter' && l.s.kind !== 'stem') out.push(`<path d="M${num(lx + 6)} ${num(yy - 3)}h14" stroke="${c}" stroke-width="2" fill="none"${DASH[l.s.ls] ? ` stroke-dasharray="${DASH[l.s.ls]}"` : ''}/>`);
                    const mk = l.s.marker || (l.s.kind === 'scatter' ? 'o' : '');
                    if (mk) out.push(markerSvg(mk, lx + 13, yy - 3, 6, c));
                }
            }
            out.push(`<text x="${num(lx + 26)}" y="${num(yy)}" font-size="11" fill="#222">${esc(n)}</text>`);
        });
    }
    if (ax.title) out.push(`<text x="${num(px + pw / 2)}" y="${num(py - 10)}" text-anchor="middle" font-size="13" font-weight="bold" fill="#222">${esc(ax.title)}</text>`);
    if (ax.xlabel) out.push(`<text x="${num(px + pw / 2)}" y="${num(py + ph + 36)}" text-anchor="middle" font-size="12" fill="#222">${esc(ax.xlabel)}</text>`);
    if (ax.ylabel) out.push(`<text transform="translate(${num(x0 + 14)} ${num(py + ph / 2)}) rotate(-90)" text-anchor="middle" font-size="12" fill="#222">${esc(ax.ylabel)}</text>`);
    return out.join('');
}

/** One figure as an inline SVG (a single line, no single quote). */
let counter = 0;
export function figureSvg(f: FigureJson): string {
    const n = ++counter;
    const [rows, cols] = f.grid[0] > 0 && f.grid[1] > 0 ? f.grid : [1, 1];
    const W = 640, H = Math.max(360, 300 * rows);
    const cw = W / cols, ch = H / rows;
    const body: string[] = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
    f.axes.forEach((ax, i) => {
        if (i >= rows * cols) return;
        body.push(axesSvg(ax, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch, `mlclip${n}_${i}`));
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:100%;height:auto" font-family="sans-serif" role="img" aria-label="${esc(f.name || `Figure ${f.id}`)}">${body.join('')}</svg>`;
}
