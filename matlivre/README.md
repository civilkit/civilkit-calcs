# MatLivre

The MATLAB-language engine behind `#matlab` blocks in CivilKit Calcs: a lexer, parser and interpreter (`crates/livre-lang`)
and a small wasm wrapper (`wasm/`) with one call, `run(source, inputsJson) -> json`.

The engine is the work of its author, **jean-knapp**, and is used here under the MIT licence (see `LICENSE`, which keeps the
copyright notice). This copy starts from upstream commit `e66a9f6` of <https://github.com/campuslivre/matlivre>. What CivilKit
Calcs changed:

* the wasm wrapper in `wasm/`;
* an in-memory file system in the browser build (`readmatrix`, `load` and `save`, `fopen` and friends), so a block can read the
  worksheet's attached files and the files earlier blocks wrote;
* the 3-D series data in the figure JSON, which the web app draws as interactive Plotly charts;
* the browser clock;
* `corpus/`: fourteen MATLAB programs and their results (`corpus/RESULTS.md`), run by `corpus/run_corpus.js` and, in the app, by
  `web/e2e/matlab-corpus-check.mjs`.

MatLivre is an independent implementation. It is not MATLAB and is not affiliated with or endorsed by The MathWorks.

## Build

`matlivre/` is its own Cargo workspace, apart from the root one. From the repository root, `tools/build_matlivre.sh` builds the
wasm module into `web/calcpad-web/public/wasm/`. A web build that includes it is made with `VITE_MATLAB=1` (see the main README).
