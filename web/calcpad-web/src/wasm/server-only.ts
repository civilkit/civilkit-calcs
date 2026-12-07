// calcpad-rs: exports that need Calcpad.Server. The browser build has no server, so these
// buttons explain that instead of failing silently.

import { t } from '../i18n';

const SERVER_ONLY: Record<string, () => string> = {
    saveCompiled: () => t('serverOnly.compiled'),
    savePortable: () => t('serverOnly.portable'),
};

/** The message to show for a bridge message that needs the server, or null. */
export function serverOnlyMessage(type: unknown): string | null {
    const what = typeof type === 'string' ? SERVER_ONLY[type]?.() : undefined;
    if (!what) return null;
    return t('serverOnly.message', { what });
}
