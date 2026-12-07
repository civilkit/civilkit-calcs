// MatLivre figures the SVG drawing of matlab-figure.ts does not cover (surfaces, 3-D lines and scatters, images, contours, quiver
// plots) become interactive Plotly charts, the same kind the Python blocks draw (python-plotly.ts): the reader can rotate, zoom and
// hover, and print and export carry a still picture of what was drawn.

import type { FigAxes, FigSeries, FigureJson } from './matlab-figure';

type Series3 = FigSeries & { z?: (number | null)[]; c?: (number | null)[]; grid?: [number, number]; channels?: number; direct?: boolean; faceMapped?: boolean; faceNone?: boolean; u?: number[]; v?: number[]; w?: number[]; sizes?: number[] };
type Axes3 = FigAxes & { zlabel?: string; zlim?: [number, number] | null; view?: [number, number] | null; colorbar?: boolean; clim?: [number, number] | null; yReverse?: boolean; colormap?: number[][] | null };
export type FigureFull = Omit<FigureJson, 'axes'> & { colormap?: number[][] | null; axes: Axes3[] };

const THREE_D = new Set(['surface']);
const PLOTLY_KINDS = new Set(['surface', 'image', 'contour', 'quiver']);
const PARULA: [number, string][] = [[0, '#352a87'], [0.125, '#0f5cdd'], [0.25, '#1481d6'], [0.375, '#06a4ca'], [0.5, '#2eb7a4'], [0.625, '#87bf77'], [0.75, '#d1bb59'], [0.875, '#fec832'], [1, '#f9fb0e']];
const PALETTE: [number, number, number][] = [[0, 114, 189], [217, 83, 25], [237, 177, 32], [126, 47, 142], [119, 172, 48], [77, 190, 238], [162, 20, 47]];
const rgb = (c: ArrayLike<number>, unit = false) => `rgb(${Math.round(unit ? c[0] * 255 : c[0])},${Math.round(unit ? c[1] * 255 : c[1])},${Math.round(unit ? c[2] * 255 : c[2])})`;
const nn = (a: (number | null)[] | undefined) => (a ?? []).map(v => (typeof v === 'number' && Number.isFinite(v) ? v : null));
const has3 = (s: Series3) => (s.z?.length ?? 0) > 0 || THREE_D.has(s.kind);

/** Does the figure need Plotly (a surface, image, contour, quiver or any 3-D series)? */
export function needsPlotly(f: FigureFull): boolean {
    return f.axes.some(a => a.series.some(s => s.visible !== false && (PLOTLY_KINDS.has(s.kind) || has3(s as Series3))));
}

function colorscale(map: number[][] | null | undefined): [number, string][] {
    if (!map || map.length < 2) return PARULA;
    const n = Math.min(24, map.length);
    return Array.from({ length: n }, (_, i) => [i / (n - 1), rgb(map[Math.round((i / (n - 1)) * (map.length - 1))], true)] as [number, string]);
}

function reshape(a: (number | null)[], rows: number, cols: number): (number | null)[][] {
    const out: (number | null)[][] = [];
    for (let r = 0; r < rows; r++) { const row: (number | null)[] = []; for (let c = 0; c < cols; c++) row.push(a[c * rows + r] ?? null); out.push(row); }
    return out;
}

function trace3(s: Series3, color: string, scene: string, ax: Axes3, scale: [number, number][]): Record<string, unknown>[] {
    const name = s.name ?? undefined;
    if (s.kind === 'surface') {
        const [rows, cols] = s.grid ?? [0, 0];
        const full = (a: (number | null)[], len: number, vecLen: number, pick: 'x' | 'y') => {
            if (a.length === rows * cols) return reshape(a, rows, cols);
            if (a.length === vecLen) return pick === 'x' ? Array.from({ length: rows }, () => a) : Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, () => a[r]));
            return reshape(a.concat(Array(Math.max(0, len - a.length)).fill(null)), rows, cols);
        };
        const z = reshape(nn(s.z), rows, cols);
        const t: Record<string, unknown> = { type: 'surface', x: full(nn(s.x), rows * cols, cols, 'x'), y: full(nn(s.y), rows * cols, rows, 'y'), z, scene, name, showscale: !!ax.colorbar, opacity: s.faceAlpha ?? 1 };
        if (s.faceMapped !== false && !s.faceNone) {
            const c = nn(s.c);
            t.surfacecolor = c.length === rows * cols ? reshape(c, rows, cols) : z;
            t.colorscale = scale;
            if (ax.clim) { t.cmin = ax.clim[0]; t.cmax = ax.clim[1]; }
        } else { t.colorscale = [[0, color], [1, color]]; t.showscale = false; }
        return [t];
    }
    if (s.kind === 'quiver') return [{ type: 'cone', x: nn(s.x), y: nn(s.y), z: nn(s.z).length ? nn(s.z) : nn(s.x).map(() => 0), u: s.u ?? [], v: s.v ?? [], w: (s.w?.length ? s.w : (s.u ?? []).map(() => 0)), scene, showscale: false, name, sizemode: 'scaled' }];
    const mode = s.kind === 'scatter' || s.ls === 'none' ? 'markers' : s.marker ? 'lines+markers' : 'lines';
    return [{ type: 'scatter3d', mode, x: nn(s.x), y: nn(s.y), z: nn(s.z), name, scene, line: { color, width: Math.max(2, (s.lw || 0.5) * 4) }, marker: { color, size: Math.max(2, (s.ms || 6) / 1.6) } }];
}

function trace2(s: Series3, color: string, xa: string, ya: string, ax: Axes3, scale: [number, number][]): Record<string, unknown>[] {
    const name = s.name ?? undefined;
    const common = { xaxis: xa, yaxis: ya, name };
    const dash = s.ls === '--' ? 'dash' : s.ls === ':' ? 'dot' : s.ls === '-.' ? 'dashdot' : 'solid';
    switch (s.kind) {
        case 'line': case 'scatter': case 'errorbar': case 'stairs': case 'area': case 'stem': {
            const mode = s.kind === 'scatter' || s.ls === 'none' ? 'markers' : s.marker || s.kind === 'stem' ? 'lines+markers' : 'lines';
            const t: Record<string, unknown> = { type: 'scatter', mode, x: nn(s.x), y: nn(s.y), ...common, line: { color, width: Math.max(1.5, (s.lw || 0.5) * 3.2), dash, shape: s.kind === 'stairs' ? 'hv' : 'linear' }, marker: { color, size: s.ms || 6 } };
            if (s.kind === 'area') { t.fill = 'tozeroy'; t.fillcolor = color.replace('rgb', 'rgba').replace(')', ',0.5)'); }
            if (s.err) t.error_y = { type: 'data', symmetric: false, array: s.err[1], arrayminus: s.err[0], color };
            return [t];
        }
        case 'bar': return [{ type: 'bar', x: nn(s.x), y: nn(s.y), ...common, marker: { color } }];
        case 'image': {
            const [rows, cols] = s.grid ?? [0, 0];
            const c = nn(s.c);
            if ((s.channels ?? 1) === 3) {
                const z: number[][][] = [];
                for (let r = 0; r < rows; r++) { const row: number[][] = []; for (let k = 0; k < cols; k++) row.push([0, 1, 2].map(ch => Math.round(((c[(ch * cols + k) * rows + r] ?? 0) as number) * 255))); z.push(row); }
                return [{ type: 'image', z, ...common }];
            }
            return [{ type: 'heatmap', z: reshape(c, rows, cols), colorscale: scale, showscale: !!ax.colorbar, ...common }];
        }
        case 'contour': {
            // NaN-separated polylines with the level of each point in c: one line trace per level.
            const byLevel = new Map<number, { x: (number | null)[]; y: (number | null)[] }>();
            const x = nn(s.x), y = nn(s.y), c = nn(s.c);
            const levels = c.filter((v): v is number => v !== null);
            const lo = Math.min(...levels), hi = Math.max(...levels);
            let prevNull = true;
            for (let i = 0; i < x.length; i++) {
                if (x[i] === null || y[i] === null) { prevNull = true; continue; }
                const lv = c[i] ?? 0;
                const g = byLevel.get(lv) ?? { x: [], y: [] };
                if (prevNull && g.x.length) { g.x.push(null); g.y.push(null); }
                g.x.push(x[i]); g.y.push(y[i]); byLevel.set(lv, g); prevNull = false;
            }
            return [...byLevel.entries()].map(([lv, g]) => ({ type: 'scatter', mode: 'lines', x: g.x, y: g.y, ...common, name: `${lv}`, showlegend: false, line: { color: scale[Math.min(scale.length - 1, Math.round(((lv - lo) / (hi - lo || 1)) * (scale.length - 1)))][1], width: 1.6 } }));
        }
        case 'quiver': {
            const x: (number | null)[] = [], y: (number | null)[] = [];
            const sx = nn(s.x), sy = nn(s.y);
            sx.forEach((v, i) => { if (v === null || sy[i] === null) return; x.push(v, v + (s.u?.[i] ?? 0), null); y.push(sy[i], (sy[i] as number) + (s.v?.[i] ?? 0), null); });
            return [{ type: 'scatter', mode: 'lines', x, y, ...common, line: { color, width: 1.6 } }];
        }
        case 'constline': {
            return [];
        }
        default: return [];
    }
}

/** The Plotly figure (data and layout) of a MatLivre figure. */
export function figurePlotly(f: FigureFull): { data: Record<string, unknown>[]; layout: Record<string, unknown> } {
    const [rows, cols] = f.grid[0] > 0 && f.grid[1] > 0 ? f.grid : [1, 1];
    const data: Record<string, unknown>[] = [];
    const layout: Record<string, unknown> = { autosize: true, height: Math.max(420, 340 * rows), margin: { l: 56, r: 24, t: 40, b: 48 }, showlegend: false, annotations: [] as unknown[], shapes: [] as unknown[] };
    let n2 = 0, n3 = 0;
    f.axes.forEach((ax, i) => {
        if (i >= rows * cols) return;
        const col = i % cols, row = Math.floor(i / cols);
        const pad = 0.04;
        const dx: [number, number] = [col / cols + pad * 0.6, (col + 1) / cols - pad * 0.6];
        const dy: [number, number] = [1 - (row + 1) / rows + pad, 1 - row / rows - pad * 1.4];
        const scale = colorscale(ax.colormap ?? f.colormap);
        const is3 = ax.series.some(s => s.visible !== false && has3(s as Series3));
        let ci = 0;
        const legendNames = ax.legend ?? [];
        let sceneName = '', xa = 'x', ya = 'y';
        if (is3) {
            n3++; sceneName = n3 === 1 ? 'scene' : `scene${n3}`;
            const v = ax.view ?? [-37.5, 30];
            const az = (v[0] * Math.PI) / 180, el = (v[1] * Math.PI) / 180;
            layout[sceneName] = {
                domain: { x: dx, y: dy }, xaxis: { title: ax.xlabel }, yaxis: { title: ax.ylabel }, zaxis: { title: ax.zlabel ?? '', ...(ax.zlim ? { range: ax.zlim } : {}) },
                camera: { eye: { x: 2.4 * Math.cos(el) * Math.sin(az), y: -2.4 * Math.cos(el) * Math.cos(az), z: 2.4 * Math.sin(el) } },
            };
        } else {
            n2++; xa = n2 === 1 ? 'x' : `x${n2}`; ya = n2 === 1 ? 'y' : `y${n2}`;
            layout[n2 === 1 ? 'xaxis' : `xaxis${n2}`] = { domain: dx, anchor: ya, title: ax.xlabel, showgrid: ax.grid, ...(ax.xlim ? { range: ax.xlim } : {}), ...(ax.xlog ? { type: 'log' } : {}) };
            layout[n2 === 1 ? 'yaxis' : `yaxis${n2}`] = { domain: dy, anchor: xa, title: ax.ylabel, showgrid: ax.grid, ...(ax.ylim ? { range: ax.ylim } : {}), ...(ax.ylog ? { type: 'log' } : {}), ...(ax.yReverse ? { autorange: 'reversed' } : {}) };
        }
        ax.series.filter(s => s.visible !== false).forEach((s0) => {
            const s = s0 as Series3;
            const color = s.color ? rgb(s.color) : rgb(PALETTE[ci % PALETTE.length]);
            if (s.kind !== 'text' && s.kind !== 'constline') ci++;
            const traces = is3 ? trace3(s, color, sceneName, ax, scale) : trace2(s, color, xa, ya, ax, scale);
            data.push(...traces);
            if (!is3 && s.kind === 'constline') {
                const v = s.horizontal ? s.y[0] : s.x[0];
                if (typeof v === 'number') (layout.shapes as unknown[]).push({ type: 'line', xref: s.horizontal ? `${xa} domain` : xa, yref: s.horizontal ? ya : `${ya} domain`, ...(s.horizontal ? { x0: 0, x1: 1, y0: v, y1: v } : { x0: v, x1: v, y0: 0, y1: 1 }), line: { color, dash: 'dash', width: 1.5 } });
            }
            if (s.kind === 'text' && typeof s.x[0] === 'number') (layout.annotations as unknown[]).push({ x: s.x[0], y: s.y[0], xref: xa, yref: ya, text: s.label, showarrow: false });
        });
        if (legendNames.length) {
            let k = 0;
            for (const t of data) { if ((t.xaxis === xa || t.scene === sceneName) && k < legendNames.length && t.type !== 'surface' && t.type !== 'heatmap' && t.type !== 'image' && t.type !== 'cone') { t.name = legendNames[k++]; t.showlegend = true; } }
            layout.showlegend = true;
        }
        if (ax.title) (layout.annotations as unknown[]).push({ text: `<b>${ax.title}</b>`, xref: 'paper', yref: 'paper', x: (dx[0] + dx[1]) / 2, y: Math.min(1, dy[1] + 0.045), xanchor: 'center', yanchor: 'bottom', showarrow: false, font: { size: 14 } });
    });
    return { data, layout };
}
