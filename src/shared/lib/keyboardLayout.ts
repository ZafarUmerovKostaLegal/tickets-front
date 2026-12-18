const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./~QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>?@#$^&";
const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю.ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,"№;:?';

const EN_TO_RU = new Map<string, string>();
const RU_TO_EN = new Map<string, string>();
for (let i = 0; i < EN.length; i += 1) {
    EN_TO_RU.set(EN[i]!, RU[i]!);
    RU_TO_EN.set(RU[i]!, EN[i]!);
}

export type LayoutDirection = 'en-ru' | 'ru-en';

export function layoutDirection(text: string): LayoutDirection {
    const latin = (text.match(/[a-z]/gi) ?? []).length;
    const cyrillic = (text.match(/[а-яё]/gi) ?? []).length;
    return cyrillic > latin ? 'ru-en' : 'en-ru';
}

export function swapKeyboardLayout(text: string, direction: LayoutDirection = layoutDirection(text)): string {
    const map = direction === 'en-ru' ? EN_TO_RU : RU_TO_EN;
    let out = '';
    for (const char of text)
        out += map.get(char) ?? char;
    return out;
}

export function swapFieldLayout(
    value: string,
    selectionStart: number | null,
    selectionEnd: number | null,
): { value: string; start: number; end: number } {
    const start = selectionStart ?? 0;
    const end = selectionEnd ?? 0;
    if (end > start) {
        const part = swapKeyboardLayout(value.slice(start, end));
        return { value: value.slice(0, start) + part + value.slice(end), start, end: start + part.length };
    }
    const next = swapKeyboardLayout(value);
    return { value: next, start: next.length, end: next.length };
}

function foldSearch(text: string): string {
    return text.toLowerCase().replace(/ё/g, 'е');
}


export function searchVariants(query: string): string[] {
    const typed = query.trim().toLowerCase();
    if (!typed)
        return [];
    return [...new Set([typed, swapKeyboardLayout(typed, 'en-ru'), swapKeyboardLayout(typed, 'ru-en')].map(foldSearch))];
}

export function matchesSearch(text: string, variants: readonly string[]): boolean {
    if (variants.length === 0)
        return true;
    const folded = foldSearch(text);
    return variants.some((variant) => folded.includes(variant));
}
