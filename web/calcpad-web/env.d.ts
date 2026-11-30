/// <reference types="vite/client" />

declare module '*.vue' {
    import type { DefineComponent } from 'vue';
    const component: DefineComponent<object, object, unknown>;
    export default component;
}

interface ImportMetaEnv {
    readonly VITE_APP_VERSION: string;
    readonly VITE_PLATFORM: 'web';
    /** '1' in the desktop build (`vite build --mode desktop`, loaded by desktop/): see src/desktop/flag.ts. */
    readonly VITE_DESKTOP: '1' | '';
    readonly VITE_SERVER_URL?: string;
    /** '1' in a store build: the suite bar is left out. */
    readonly VITE_STORE_BUILD?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
