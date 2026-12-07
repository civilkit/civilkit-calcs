/// <reference lib="webworker" />
// In builds with VITE_MATLAB=1: runs the MatLivre wasm module (the language engine behind `#matlab` blocks) off the
// main thread. The module is a separate 20 MB file (6 MB gzipped), fetched the first time a worksheet holds a block.
//   { id, base, src, files? (JSON {path: base64}) }  ->  { id, answer: string }  or  { id, error }
// The answer is the module's JSON: {"out": [text...], "errors": [text...], "vars": {name: number | {rows, cols, data}}}.

export {};

interface Matlivre {
    default: (input?: unknown) => Promise<unknown>;
    run: (src: string, inputs: string) => string;
    run_files?: (src: string, inputs: string, files: string) => string;
}

let loaded: Promise<Matlivre> | null = null;

function load(base: string): Promise<Matlivre> {
    if (!loaded) {
        loaded = (async () => {
            const mod = (await import(/* @vite-ignore */ `${base}wasm/matlivre_wasm.js`)) as Matlivre;
            await mod.default({ module_or_path: `${base}wasm/matlivre_wasm_bg.wasm` });
            return mod;
        })();
        loaded.catch(() => { loaded = null; });
    }
    return loaded;
}

self.onmessage = async (e: MessageEvent<{ id: number; base: string; src: string; files?: string }>) => {
    const { id, base, src, files } = e.data;
    try {
        const mod = await load(base);
        self.postMessage({ id, answer: mod.run_files && files ? mod.run_files(src, '{}', files) : mod.run(src, '{}') });
    } catch (err) {
        // A panic aborts the module (it is built with panic=abort) and leaves it unusable: the next block starts a fresh instance.
        if (typeof WebAssembly !== 'undefined' && err instanceof WebAssembly.RuntimeError) loaded = null;
        const text = err instanceof Error ? err.message : String(err);
        self.postMessage({ id, error: err instanceof WebAssembly.RuntimeError ? `the MATLAB engine stopped on this code (${text}); the next run starts it again` : text });
    }
};
