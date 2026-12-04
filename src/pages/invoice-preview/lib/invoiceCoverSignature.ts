export type CoverSignatoryPartner = {
    initials: string;
    displayName: string;
    fileName: string;
};

export const COVER_SIGNATORY_PARTNERS: readonly CoverSignatoryPartner[] = [
    { initials: 'AAA', displayName: 'Azizbek Akhmadjonov', fileName: 'AAA.svg' },
    { initials: 'MAD', displayName: 'Maxim Dogonkin', fileName: 'MAD.png' },
    { initials: 'NFH', displayName: 'Nail Hassanov', fileName: 'NFH.svg' },
    { initials: 'VBG', displayName: 'Vazgen Grigoryan', fileName: 'VBG.svg' },
] as const;

const COVER_SIGNATURE_CODE_ALIASES: Record<string, string> = {
    AA: 'AAA',
    AAA: 'AAA',
    MD: 'MAD',
    MAD: 'MAD',
    NH: 'NFH',
    NF: 'NFH',
    NFH: 'NFH',
    VG: 'VBG',
    VGB: 'VBG',
    VBG: 'VBG',
};

export type CoverSignaturePng = {
    png: Uint8Array;
    widthPx: number;
    heightPx: number;
};

const EMBEDDED_PNG_RE = /(?:xlink:)?href="data:image\/png;base64,([^"]+)"/i;

function decodeBase64Png(b64: string): Uint8Array {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1)
        bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function normalizeNameKey(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^a-zа-я0-9]+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function normalizeCoverSignatureCode(raw: string | null | undefined): string | null {
    const t = (raw ?? '').trim().toUpperCase();
    if (!t)
        return null;
    const mapped = COVER_SIGNATURE_CODE_ALIASES[t] ?? COVER_SIGNATURE_CODE_ALIASES[t.replace(/\./g, '')];
    if (mapped)
        return mapped;
    return COVER_SIGNATORY_PARTNERS.some((p) => p.initials === t) ? t : null;
}

export function findCoverSignatoryPartnerByInitials(
    initials: string | null | undefined,
): CoverSignatoryPartner | null {
    const code = normalizeCoverSignatureCode(initials);
    if (!code)
        return null;
    return COVER_SIGNATORY_PARTNERS.find((p) => p.initials === code) ?? null;
}

export function findCoverSignatoryPartnerByName(
    name: string | null | undefined,
): CoverSignatoryPartner | null {
    const key = normalizeNameKey(name ?? '');
    if (!key)
        return null;
    const exact = COVER_SIGNATORY_PARTNERS.find((p) => normalizeNameKey(p.displayName) === key);
    if (exact)
        return exact;
    return COVER_SIGNATORY_PARTNERS.find((p) => {
        const parts = normalizeNameKey(p.displayName).split(' ').filter((x) => x.length > 1);
        return parts.length >= 2 && parts.every((part) => key.includes(part));
    }) ?? null;
}

export function resolveCoverSignatoryPartner(input: {
    initials?: string | null;
    name?: string | null;
}): CoverSignatoryPartner | null {
    return findCoverSignatoryPartnerByInitials(input.initials)
        ?? findCoverSignatoryPartnerByName(input.name);
}

export type CoverSignatoryDirectoryRow = {
    id: number;
    displayName: string;
};

export function mergeCoverSignatoryOptions(
    directory: readonly CoverSignatoryDirectoryRow[],
): CoverSignatoryPartner[] {
    const fromDirectory: CoverSignatoryPartner[] = [];
    const seen = new Set<string>();
    for (const row of directory) {
        const displayName = row.displayName.trim();
        if (!displayName)
            continue;
        const key = normalizeNameKey(displayName);
        if (!key || seen.has(key))
            continue;
        seen.add(key);
        const catalog = findCoverSignatoryPartnerByName(displayName);
        fromDirectory.push(catalog ?? {
            initials: `user:${row.id}`,
            displayName,
            fileName: '',
        });
    }
    const extras = COVER_SIGNATORY_PARTNERS.filter((partner) => !seen.has(normalizeNameKey(partner.displayName)));
    return [...fromDirectory, ...extras];
}

export function coverSignaturePublicUrl(initialsOrPartner: string | CoverSignatoryPartner | null | undefined): string | null {
    const partner = typeof initialsOrPartner === 'string' || initialsOrPartner == null
        ? findCoverSignatoryPartnerByInitials(initialsOrPartner)
            ?? findCoverSignatoryPartnerByName(typeof initialsOrPartner === 'string' ? initialsOrPartner : null)
        : initialsOrPartner;
    if (!partner)
        return null;
    return `/signatures/${partner.fileName}`;
}

export const COVER_SIGNATURE_PUBLIC_URL = coverSignaturePublicUrl('AAA') ?? '/signatures/AAA.svg';

const SIGNATURE_TARGET_WIDTH_PX = 1600;
const SIGNATURE_MAX_SCALE = 4;

function signatureAlphaCurve(): Uint8ClampedArray {
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i += 1) {
        const x = Math.min(1, Math.max(0, (i / 255 - 0.14) / 0.5));
        lut[i] = Math.round(255 * x * x * (3 - 2 * x));
    }
    return lut;
}

async function enhanceSignaturePng(source: CoverSignaturePng): Promise<CoverSignaturePng> {
    try {
        const bitmap = await createImageBitmap(new Blob([source.png as BlobPart], { type: 'image/png' }));
        const scale = Math.min(SIGNATURE_MAX_SCALE, Math.max(1, Math.ceil(SIGNATURE_TARGET_WIDTH_PX / Math.max(1, bitmap.width))));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width * scale;
        canvas.height = bitmap.height * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            bitmap.close();
            return source;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const lut = signatureAlphaCurve();
        const px = image.data;
        for (let i = 3; i < px.length; i += 4)
            px[i] = lut[px[i]];
        ctx.putImageData(image, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob)
            return source;
        return { ...source, png: new Uint8Array(await blob.arrayBuffer()) };
    }
    catch {
        return source;
    }
}

async function loadPngFromUrl(url: string): Promise<CoverSignaturePng | null> {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok)
        return null;
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('png') || url.toLowerCase().endsWith('.png')) {
        const buf = new Uint8Array(await res.arrayBuffer());
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            const objUrl = URL.createObjectURL(new Blob([buf], { type: 'image/png' }));
            const timer = window.setTimeout(() => {
                URL.revokeObjectURL(objUrl);
                reject(new Error('png load timeout'));
            }, 8000);
            el.onload = () => {
                window.clearTimeout(timer);
                URL.revokeObjectURL(objUrl);
                resolve(el);
            };
            el.onerror = () => {
                window.clearTimeout(timer);
                URL.revokeObjectURL(objUrl);
                reject(new Error('png load failed'));
            };
            el.src = objUrl;
        });
        return {
            png: buf,
            widthPx: Math.max(1, img.naturalWidth || 341),
            heightPx: Math.max(1, img.naturalHeight || 171),
        };
    }

    const svgText = await res.text();
    const match = svgText.match(EMBEDDED_PNG_RE);
    if (match?.[1]) {
        const png = decodeBase64Png(match[1]);
        const vb = svgText.match(/viewBox="0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)"/i);
        const widthPx = vb ? Number(vb[1]) : 341;
        const heightPx = vb ? Number(vb[2]) : 171;
        return {
            png,
            widthPx: Number.isFinite(widthPx) && widthPx > 0 ? widthPx : 341,
            heightPx: Number.isFinite(heightPx) && heightPx > 0 ? heightPx : 171,
        };
    }

    const blob = new Blob([svgText], { type: 'image/svg+xml' });
    const objUrl = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            const timer = window.setTimeout(() => reject(new Error('signature image timeout')), 8000);
            el.onload = () => {
                window.clearTimeout(timer);
                resolve(el);
            };
            el.onerror = () => {
                window.clearTimeout(timer);
                reject(new Error('signature image load failed'));
            };
            el.src = objUrl;
        });
        const widthPx = Math.max(1, img.naturalWidth || 341);
        const heightPx = Math.max(1, img.naturalHeight || 171);
        const canvas = document.createElement('canvas');
        canvas.width = widthPx;
        canvas.height = heightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return null;
        ctx.drawImage(img, 0, 0, widthPx, heightPx);
        const dataUrl = canvas.toDataURL('image/png');
        const b64 = dataUrl.split(',')[1];
        if (!b64)
            return null;
        return { png: decodeBase64Png(b64), widthPx, heightPx };
    }
    finally {
        URL.revokeObjectURL(objUrl);
    }
}

export async function loadCoverSignaturePng(
    initialsOrName?: string | null,
): Promise<CoverSignaturePng | null> {
    if (typeof window === 'undefined')
        return null;
    const partner = resolveCoverSignatoryPartner({
        initials: initialsOrName,
        name: initialsOrName,
    });
    const url = coverSignaturePublicUrl(partner);
    if (!url)
        return null;
    try {
        const raw = await loadPngFromUrl(url);
        return raw ? await enhanceSignaturePng(raw) : null;
    }
    catch {
        return null;
    }
}
