use livre_lang::graphics::{Axes, Figure, LineStyle, Marker, Series, SeriesKind};
use livre_lang::value::{Matrix, Value};
use livre_lang::{Interpreter, OutputKind};
use serde_json::{json, Map, Value as J};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console)]
    fn error(s: &str);
}
#[wasm_bindgen(start)]
pub fn start() {
    std::panic::set_hook(Box::new(|i| error(&i.to_string())));
}

/// inputs: {"name": 3.5} or {"name": {"rows":2,"cols":2,"data":[..col-major..]}}
/// returns JSON: {"out":[..text..],"errors":[..],"vars":{name:{rows,cols,data}|number}}
#[wasm_bindgen]
pub fn run(src: &str, inputs: &str) -> String { run_files(src, inputs, "{}") }

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
fn b64_encode(d: &[u8]) -> String {
    let mut o = String::with_capacity(d.len() * 4 / 3 + 4);
    for c in d.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        o.push(B64[(n >> 18) as usize & 63] as char);
        o.push(B64[(n >> 12) as usize & 63] as char);
        o.push(if c.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        o.push(if c.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    o
}
fn b64_decode(s: &str) -> Vec<u8> {
    let mut o = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0);
    for ch in s.bytes() {
        let v = match B64.iter().position(|&x| x == ch) { Some(v) => v as u32, None => continue };
        acc = acc << 6 | v;
        bits += 6;
        if bits >= 8 { bits -= 8; o.push((acc >> bits) as u8); acc &= (1 << bits) - 1; }
    }
    o
}

/// Like `run`, with a file system: `files` is {"path": "<base64 bytes>"}. The script can read them (readmatrix, load, fopen, ...)
/// and write more; the result's `files` holds every file that is new or changed, as base64.
#[wasm_bindgen]
pub fn run_files(src: &str, inputs: &str, files: &str) -> String {
    livre_lang::vfs::clear_files();
    let mut before: std::collections::BTreeMap<String, Vec<u8>> = Default::default();
    if let Ok(J::Object(m)) = serde_json::from_str::<J>(files) {
        for (k, v) in m {
            let data = b64_decode(v.as_str().unwrap_or(""));
            livre_lang::vfs::put_file(&k, data.clone());
            before.insert(k.trim_start_matches("./").trim_start_matches('/').to_string(), data);
        }
    }
    let mut it = Interpreter::new();
    let outs = std::rc::Rc::new(std::cell::RefCell::new(Vec::<String>::new()));
    let errs = std::rc::Rc::new(std::cell::RefCell::new(Vec::<String>::new()));
    let (o2, e2) = (outs.clone(), errs.clone());
    // Figures: each is recorded as JSON in `figs`; the text carries a marker where the figure first appeared. A figure that is
    // drawn on again (hold on, more plot calls) replaces its earlier version: the last state is what the page shows.
    let figs = std::rc::Rc::new(std::cell::RefCell::new(Vec::<(u32, J)>::new()));
    let f2 = figs.clone();
    it.set_output_sink(move |v| {
        for o in v {
            match o.kind {
                OutputKind::Text(t) => o2.borrow_mut().push(t),
                OutputKind::Value { text, .. } => o2.borrow_mut().push(text),
                OutputKind::Warning(w) => o2.borrow_mut().push(format!("Warning: {w}")),
                OutputKind::Error(e) => e2.borrow_mut().push(format!("line {}: {e}", o.line)),
                OutputKind::Figure(f) => {
                    let mut fs = f2.borrow_mut();
                    let j = figure_json(&f);
                    match fs.iter().position(|(id, _)| *id == f.id) {
                        Some(i) => fs[i].1 = j,
                        None => { o2.borrow_mut().push(format!("\u{1}FIG{}\u{1}", fs.len())); fs.push((f.id, j)); }
                    }
                }
            }
        }
    });
    let inp: J = serde_json::from_str(inputs).unwrap_or(J::Null);
    if let Some(m) = inp.as_object() {
        for (k, v) in m {
            if let Some(x) = v.as_f64() {
                it.set_var(k, Value::num(x));
            } else if let (Some(r), Some(c), Some(d)) = (v["rows"].as_u64(), v["cols"].as_u64(), v["data"].as_array()) {
                let data: Vec<f64> = d.iter().map(|x| x.as_f64().unwrap_or(f64::NAN)).collect();
                it.set_var(k, Value::Num(Matrix::from_dims(vec![r as usize, c as usize], data)));
            }
        }
    }
    let ok = it.run_source(src);
    if let Err(e) = ok {
        errs.borrow_mut().push(format!("{e:?}"));
    }
    let mut vars = Map::new();
    for info in it.workspace() {
        if let Some(Value::Num(m)) = it.get_var(&info.name) {
            if m.im.is_none() && m.dims.len() == 2 {
                if m.data.len() == 1 {
                    vars.insert(info.name.clone(), json!(m.data[0]));
                } else {
                    vars.insert(info.name.clone(), json!({"rows": m.dims[0], "cols": m.dims[1], "data": m.data}));
                }
            }
        }
    }
    let figures: Vec<J> = figs.borrow().iter().map(|(_, j)| j.clone()).collect();
    let mut changed = Map::new();
    for (k, d) in livre_lang::vfs::take_files() {
        if before.get(&k) != Some(&d) { changed.insert(k, J::String(b64_encode(&d))); }
    }
    json!({"out": &*outs.borrow(), "errors": &*errs.borrow(), "vars": vars, "figures": figures, "files": changed}).to_string()
}

fn color(c: Option<[u8; 3]>) -> J { c.map(|c| json!(c)).unwrap_or(J::Null) }

fn series_json(s: &Series) -> J {
    let kind = match s.kind {
        SeriesKind::Line => "line", SeriesKind::Scatter => "scatter", SeriesKind::Bar => "bar", SeriesKind::Stairs => "stairs",
        SeriesKind::Area => "area", SeriesKind::Stem => "stem", SeriesKind::BarH => "barh", SeriesKind::ErrorBar => "errorbar",
        SeriesKind::Patch => "patch", SeriesKind::Text => "text", SeriesKind::ConstantLine => "constline", SeriesKind::Region => "region",
        SeriesKind::Surface => "surface", SeriesKind::Image => "image", SeriesKind::Contour => "contour", SeriesKind::Quiver => "quiver",
        _ => "other",
    };
    let ls = match s.line_style { LineStyle::Solid => "-", LineStyle::Dashed => "--", LineStyle::Dotted => ":", LineStyle::DashDot => "-.", LineStyle::None => "none" };
    let mk = match s.marker {
        None => "", Some(Marker::Circle) => "o", Some(Marker::Square) => "s", Some(Marker::Diamond) => "d", Some(Marker::Plus) => "+",
        Some(Marker::Cross) => "x", Some(Marker::Star) => "*", Some(Marker::Point) => ".", Some(Marker::TriangleUp) => "^", Some(Marker::TriangleDown) => "v",
    };
    json!({"kind": kind, "x": s.x, "y": s.y, "color": color(s.color), "ls": ls, "marker": mk, "lw": s.line_width, "ms": s.marker_size,
           "name": s.name, "label": s.label, "horizontal": s.horizontal, "barWidth": s.bar_width, "visible": s.visible,
           "err": s.err.as_ref().map(|(a, b)| json!([a, b])), "faceAlpha": s.face_alpha, "right": s.right,
           "z": s.z, "c": s.c, "grid": [s.grid.0, s.grid.1], "channels": s.channels, "direct": s.direct, "faceMapped": s.face_mapped,
           "faceNone": s.face_none, "edgeMapped": s.edge_mapped, "u": s.u, "v": s.v, "w": s.w, "sizes": s.sizes})
}

fn axes_json(a: &Axes) -> J {
    json!({"title": a.title, "xlabel": a.xlabel, "ylabel": a.ylabel, "grid": a.grid, "legend": a.legend,
           "xlim": a.xlim.map(|(l, h)| json!([l, h])), "ylim": a.ylim.map(|(l, h)| json!([l, h])),
           "xlog": a.xlog, "ylog": a.ylog, "polar": a.polar, "xticks": a.xticks.values, "yticks": a.yticks.values,
           "zlabel": a.zlabel, "zlim": a.zlim.map(|(l, h)| json!([l, h])), "view": a.view.map(|(l, h)| json!([l, h])), "colorbar": a.colorbar,
           "clim": a.clim.map(|(l, h)| json!([l, h])), "yReverse": a.y_reverse, "dataAspect": a.data_aspect, "colormap": a.colormap,
           "series": a.series.iter().map(series_json).collect::<Vec<_>>()})
}

fn figure_json(f: &Figure) -> J {
    json!({"id": f.id, "name": f.name, "grid": [f.grid.0, f.grid.1], "colormap": f.colormap,
           "axes": f.axes.iter().map(axes_json).collect::<Vec<_>>()})
}
