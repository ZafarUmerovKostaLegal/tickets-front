import twemoji from 'twemoji';
import { sanitizeHtml } from './sanitizeHtml';

const TWEMOJI_BASE = `${import.meta.env.BASE_URL}twemoji/`;

const PARSE_OPTIONS = {
    folder: 'svg',
    ext: '.svg',
    base: TWEMOJI_BASE,
    attributes: () => ({
        loading: 'lazy' as const,
        decoding: 'async' as const,
        class: 'twemoji',
    }),
};

/** If an emoji image fails to load, show the native emoji instead of a broken image. */
function installTwemojiFallback(): void {
    if (typeof document === 'undefined')
        return;
    const flagged = window as Window & { __twemojiFallback?: boolean };
    if (flagged.__twemojiFallback)
        return;
    flagged.__twemojiFallback = true;
    document.addEventListener('error', (event) => {
        const img = event.target;
        if (img instanceof HTMLImageElement && img.alt && (img.getAttribute('src') ?? '').includes('/twemoji/'))
            img.replaceWith(document.createTextNode(img.alt));
    }, true);
}

installTwemojiFallback();

export function twemojiHtml(text: string): string {
    const raw = twemoji.parse(text, PARSE_OPTIONS) as string;
    return sanitizeHtml(raw, 'twemoji');
}

export function twemojiSingleHtml(emoji: string): string {
    return twemojiHtml(emoji);
}
