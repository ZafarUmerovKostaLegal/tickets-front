import { loadCoverSignaturePng } from './invoiceCoverSignature';
import { apiFetch } from '@shared/api';

const URL_IN_CSS = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

const PRINT_CSS = `
@page { size: A4; margin: 0; }
html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tt-inv-export { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
.tt-inv-export .tt-inv-preview__pages { display: block !important; padding: 0 !important; gap: 0 !important; zoom: 1 !important; transform: none !important; }
.tt-inv-export .tt-inv-a4-page {
  width: 210mm !important;
  max-width: 210mm !important;
  min-height: 297mm !important;
  margin: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  break-after: page;
  page-break-after: always;
  break-inside: auto;
}
.tt-inv-export .tt-inv-a4-page:last-child { break-after: auto; page-break-after: auto; }
.tt-inv-export .tt-inv-a4-page--timerpt.tt-inv-a4-page--creport { height: 297mm !important; max-height: 297mm !important; }
`;

const dataUrlCache = new Map<string, Promise<string | null>>();

function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.readAsDataURL(blob);
    });
}

function toDataUrl(url: string): Promise<string | null> {
    if (url.startsWith('data:'))
        return Promise.resolve(url);
    let pending = dataUrlCache.get(url);
    if (!pending) {
        pending = fetch(url, { credentials: 'include' })
            .then((response) => (response.ok ? response.blob() : null))
            .then((blob) => (blob ? blobToDataUrl(blob) : null))
            .catch(() => null);
        if (!url.startsWith('blob:'))
            dataUrlCache.set(url, pending);
    }
    return pending;
}

function absolute(url: string, base: string): string {
    try {
        return new URL(url, base).href;
    }
    catch {
        return url;
    }
}

function keepsAssets(ruleText: string): boolean {
    if (ruleText.startsWith('@font-face'))
        return /carlito/i.test(ruleText);
    return ruleText.includes('tt-inv') || ruleText.includes('creport') || ruleText.includes('cr-');
}

async function inlineCssUrls(cssText: string, base: string): Promise<string> {
    const urls = [...new Set([...cssText.matchAll(URL_IN_CSS)].map((match) => match[2]!).filter((url) => !url.startsWith('data:') && !url.startsWith('#')))];
    if (!urls.length)
        return cssText;
    const resolved = new Map<string, string | null>();
    await Promise.all(urls.map(async (url) => {
        resolved.set(url, await toDataUrl(absolute(url, base)));
    }));
    return cssText.replace(URL_IN_CSS, (whole, _quote: string, url: string) => {
        if (url.startsWith('data:') || url.startsWith('#'))
            return whole;
        const data = resolved.get(url);
        return data ? `url("${data}")` : 'none';
    });
}

function ruleTexts(rules: CSSRuleList): string[] {
    const out: string[] = [];
    for (const rule of Array.from(rules))
        out.push(rule.cssText);
    return out;
}

async function collectCss(): Promise<string> {
    const parts: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
            rules = sheet.cssRules;
        }
        catch {
            continue;
        }
        const base = sheet.href ?? document.baseURI;
        for (const text of ruleTexts(rules)) {
            if (text.startsWith('@font-face') && !/carlito/i.test(text))
                continue;
            if (text.startsWith('@import'))
                continue;
            parts.push(keepsAssets(text) ? await inlineCssUrls(text, base) : text.replace(URL_IN_CSS, (whole, _q: string, url: string) => (url.startsWith('data:') ? whole : 'none')));
        }
    }
    return parts.join('\n');
}

async function inlineImages(root: HTMLElement): Promise<void> {
    const images = Array.from(root.querySelectorAll('img'));
    await Promise.all(images.map(async (img) => {
        img.removeAttribute('srcset');
        img.removeAttribute('loading');
        const signatureCode = img.getAttribute('data-cover-signature');
        if (signatureCode) {
            const signature = await loadCoverSignaturePng(signatureCode);
            if (signature?.png.length) {
                img.setAttribute('src', await blobToDataUrl(new Blob([signature.png as BlobPart], { type: 'image/png' })));
                return;
            }
        }
        const src = img.currentSrc || img.src;
        if (!src)
            return;
        const data = await toDataUrl(src);
        if (data)
            img.setAttribute('src', data);
        else
            img.remove();
    }));
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[style*="url("]'))) {
        const style = el.getAttribute('style') ?? '';
        el.setAttribute('style', await inlineCssUrls(style, document.baseURI));
    }
}

function freezeFormFields(source: HTMLElement, clone: HTMLElement): void {
    const from = Array.from(source.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select'));
    const to = Array.from(clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select'));
    from.forEach((field, index) => {
        const target = to[index];
        if (!target)
            return;
        if (target instanceof HTMLTextAreaElement)
            target.textContent = field.value;
        else if (target instanceof HTMLSelectElement)
            Array.from(target.options).forEach((option, i) => option.toggleAttribute('selected', i === (field as HTMLSelectElement).selectedIndex));
        else if (target.type === 'checkbox' || target.type === 'radio')
            target.toggleAttribute('checked', (field as HTMLInputElement).checked);
        else
            target.setAttribute('value', field.value);
    });
}

export async function buildInvoiceExportHtml(host: HTMLElement): Promise<string> {
    await document.fonts?.ready;
    const clone = host.cloneNode(true) as HTMLElement;
    freezeFormFields(host, clone);
    clone.classList.add('tt-inv-export');
    clone.removeAttribute('aria-hidden');
    clone.removeAttribute('style');
    clone.querySelectorAll('script, noscript, [data-export-skip]').forEach((el) => el.remove());
    await inlineImages(clone);
    const css = await collectCss();
    const lang = document.documentElement.lang || 'ru';
    return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>Invoice</title><style>${css}</style><style>${PRINT_CSS}</style></head><body data-theme="light">${clone.outerHTML}</body></html>`;
}

export async function renderInvoiceHtmlToPdf(html: string): Promise<Blob> {
    const response = await apiFetch('/api/v1/time-tracking/invoice-pdf/render', {
        method: 'POST',
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
        body: html,
    });
    if (!response.ok)
        throw new Error(`PDF: HTTP ${response.status}`);
    const blob = await response.blob();
    if (!blob.size)
        throw new Error('PDF: пустой ответ');
    return new Blob([blob], { type: 'application/pdf' });
}
