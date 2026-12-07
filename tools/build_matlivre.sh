#!/bin/sh
# Builds the MatLivre wasm module (the MATLAB-language engine behind `#matlab` blocks) from matlivre/ into
# web/calcpad-web/public/wasm/matlivre_wasm.js and matlivre_wasm_bg.wasm. matlivre/ is its own Cargo workspace,
# so the root `cargo build` and `cargo test` do not build it. The web app loads the module only in a build made
# with VITE_MATLAB=1, and only when a worksheet first runs a `#matlab` block.
# Requires the wasm32-unknown-unknown target and the wasm-bindgen CLI (same version as the wasm-bindgen crate in
# matlivre/Cargo.lock); wasm-opt (binaryen) is used if present.
# Usage: tools/build_matlivre.sh
set -e
cd "$(dirname "$0")/../matlivre"
OUT=../web/calcpad-web/public/wasm
mkdir -p "$OUT" target/tmp && export TMPDIR="$PWD/target/tmp"
# Panic messages embed source paths; keep the builder's home folder out of the shipped module.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/build"
cargo build -p matlivre-wasm --target wasm32-unknown-unknown --profile wasm-size
wasm-bindgen "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/wasm-size/matlivre_wasm.wasm" --target web --no-typescript --out-dir "$OUT"
if command -v wasm-opt >/dev/null 2>&1; then
  wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
    "$OUT/matlivre_wasm_bg.wasm" -o "$OUT/matlivre_wasm_bg.wasm"
fi
raw=$(wc -c < "$OUT/matlivre_wasm_bg.wasm")
gz=$(gzip -9 -c "$OUT/matlivre_wasm_bg.wasm" | wc -c)
echo "matlivre_wasm_bg.wasm: $raw bytes raw, $gz bytes gzipped"
