// The small floating toolbar for prose: Style, Bold, Italic, Code, Link and the two lists. It is only
// the buttons (shared by the source editor, prose-toolbar-monaco.ts, and the in-place Markdown editor);
// the owner positions it and does the edit. Every button's title says the Markdown it types, and a
// mousedown never takes focus from the editor.
import { t } from '../i18n';
import type { ProseAction, ProseState } from './prose-format';

const STYLES: ProseAction[] = ['normal', 'h1', 'h2', 'h3'];
const STYLE_NAMES: Record<string, () => string> = {
    normal: () => t('prose.style.normal'), h1: () => t('prose.style.h1'), h2: () => t('prose.style.h2'), h3: () => t('prose.style.h3'),
};
function tip(a: ProseAction): string {
    switch (a) {
        case 'normal': return t('prose.tip.normal');
        case 'h1': return t('prose.tip.h1');
        case 'h2': return t('prose.tip.h2');
        case 'h3': return t('prose.tip.h3');
        case 'bold': return t('prose.tip.bold');
        case 'italic': return t('prose.tip.italic');
        case 'code': return t('prose.tip.code');
        case 'link': return t('prose.tip.link');
        case 'bullet': return t('prose.tip.bullet');
        default: return t('prose.tip.number');
    }
}
const BUTTONS: { act: ProseAction; label: string; cls?: string }[] = [
    { act: 'bold', label: 'B', cls: 'pt-b' },
    { act: 'italic', label: 'I', cls: 'pt-i' },
    { act: 'code', label: '</>', cls: 'pt-c' },
    { act: 'link', label: 'Link' },
    { act: 'bullet', label: '•' },
    { act: 'number', label: '1.' },
];

/** True where a floating toolbar would fight the system selection menu (phones, tablets). */
export const isTouchDevice = (): boolean =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none), (pointer: coarse)').matches;

export class ProseToolbar {
    readonly el = document.createElement('div');
    private styleBtn = document.createElement('button');
    private menu = document.createElement('div');
    private btns = new Map<string, HTMLButtonElement>();

    constructor(private onAction: (a: ProseAction) => void) {
        const el = this.el;
        el.className = 'prose-toolbar';
        el.setAttribute('role', 'toolbar');
        el.setAttribute('aria-label', t('prose.toolbar'));
        el.hidden = true;
        // Never take focus or the selection from the editor.
        el.addEventListener('mousedown', e => e.preventDefault());
        el.addEventListener('pointerdown', e => e.stopPropagation());

        this.styleBtn.type = 'button';
        this.styleBtn.className = 'pt-style';
        this.styleBtn.title = t('prose.styleTip');
        this.styleBtn.setAttribute('aria-haspopup', 'menu');
        this.styleBtn.addEventListener('click', () => { this.menu.hidden = !this.menu.hidden; });
        el.appendChild(this.styleBtn);

        this.menu.className = 'pt-menu';
        this.menu.hidden = true;
        this.menu.setAttribute('role', 'menu');
        for (const a of STYLES) {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.act = a;
            b.title = tip(a);
            b.textContent = STYLE_NAMES[a]();
            b.setAttribute('role', 'menuitem');
            b.addEventListener('click', () => { this.menu.hidden = true; this.onAction(a); });
            this.menu.appendChild(b);
        }
        el.appendChild(this.menu);

        for (const { act, label, cls } of BUTTONS) {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.act = act;
            b.title = tip(act);
            b.setAttribute('aria-label', tip(act));
            if (cls) b.className = cls;
            b.textContent = act === 'link' ? t('prose.link') : label;
            b.addEventListener('click', () => this.onAction(act));
            el.appendChild(b);
            this.btns.set(act, b);
        }
        this.setState(null);
    }

    /** Pressed state of the buttons and the name on the Style button. */
    setState(s: ProseState | null): void {
        const h = s?.heading ?? 0;
        this.styleBtn.textContent = (h > 0 && h < 4 ? STYLE_NAMES['h' + h]() : h > 3 ? t('prose.style.hn', { level: h }) : t('prose.style.normal')) + ' ▾';
        for (const [k, b] of this.btns) {
            const on = !!s && (s as unknown as Record<string, boolean>)[k];
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', String(on));
        }
    }

    show(): void { this.el.hidden = false; }
    hide(): void { this.el.hidden = true; this.menu.hidden = true; }
    get shown(): boolean { return !this.el.hidden; }
}
