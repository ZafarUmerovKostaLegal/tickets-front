/** Модель и фильтрация таблицы «Отчёт для партнёров». */

export const PARTNER_REPORT_GROUPS = ['rfpSent', 'doingServices', 'invoices', 'outstanding'] as const;
export type PartnerReportGroup = (typeof PARTNER_REPORT_GROUPS)[number];

export type PartnerReportRow = {
    id: string;
    /** Отчётный месяц, YYYY-MM: отчёт обновляется каждый месяц. */
    month: string;
    group: PartnerReportGroup;
    companyName: string;
    currency: string;
    amount: number | null;
    paymentType: string;
    briefDescription: string;
    responsible: string;
    /** YYYY-MM-DD или пусто. */
    submissionDate: string;
    comments: string;
};

export type PartnerReportFilters = {
    query: string;
    /** Пусто — все разделы. */
    group: PartnerReportGroup | '';
    currency: string;
    paymentType: string;
    responsible: string;
    dateFrom: string;
    dateTo: string;
    /** Строки из полей ввода: пусто — без ограничения. */
    amountMin: string;
    amountMax: string;
};

export const EMPTY_PARTNER_REPORT_FILTERS: PartnerReportFilters = {
    query: '',
    group: '',
    currency: '',
    paymentType: '',
    responsible: '',
    dateFrom: '',
    dateTo: '',
    amountMin: '',
    amountMax: '',
};

export type PartnerReportChoiceKey = 'currency' | 'paymentType' | 'responsible';

function parseAmountBound(raw: string): number | null {
    const s = raw.trim().replace(/\s+/g, '').replace(',', '.');
    if (!s)
        return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
}

function norm(s: string): string {
    return s.trim().toLocaleLowerCase();
}

export function isPartnerReportFiltered(f: PartnerReportFilters): boolean {
    return (Object.keys(EMPTY_PARTNER_REPORT_FILTERS) as (keyof PartnerReportFilters)[])
        .some((k) => String(f[k]).trim() !== '');
}

export function filterPartnerReportRows(rows: readonly PartnerReportRow[], f: PartnerReportFilters): PartnerReportRow[] {
    const words = norm(f.query).split(/\s+/).filter(Boolean);
    const min = parseAmountBound(f.amountMin);
    const max = parseAmountBound(f.amountMax);
    return rows.filter((r) => {
        if (f.group && r.group !== f.group)
            return false;
        if (f.currency && norm(r.currency) !== norm(f.currency))
            return false;
        if (f.paymentType && norm(r.paymentType) !== norm(f.paymentType))
            return false;
        if (f.responsible && norm(r.responsible) !== norm(f.responsible))
            return false;
        if (f.dateFrom && (!r.submissionDate || r.submissionDate < f.dateFrom))
            return false;
        if (f.dateTo && (!r.submissionDate || r.submissionDate > f.dateTo))
            return false;
        if (min != null && (r.amount == null || r.amount < min))
            return false;
        if (max != null && (r.amount == null || r.amount > max))
            return false;
        if (words.length) {
            const hay = norm([r.companyName, r.currency, r.paymentType, r.briefDescription, r.responsible, r.comments].join(' '));
            if (!words.every((w) => hay.includes(w)))
                return false;
        }
        return true;
    });
}

/** Уникальные непустые значения столбца, по алфавиту (для выпадающих фильтров). */
export function partnerReportChoices(rows: readonly PartnerReportRow[], key: PartnerReportChoiceKey, locale?: string): string[] {
    const byNorm = new Map<string, string>();
    for (const r of rows) {
        const v = r[key].trim();
        if (v && !byNorm.has(norm(v)))
            byNorm.set(norm(v), v);
    }
    const collator = new Intl.Collator(locale);
    return [...byNorm.values()].sort((a, b) => collator.compare(a, b));
}

export function groupPartnerReportRows(rows: readonly PartnerReportRow[]): Record<PartnerReportGroup, PartnerReportRow[]> {
    const out = Object.fromEntries(PARTNER_REPORT_GROUPS.map((g) => [g, [] as PartnerReportRow[]])) as Record<PartnerReportGroup, PartnerReportRow[]>;
    for (const r of rows)
        out[r.group].push(r);
    return out;
}

export type PartnerReportCurrencyTotal = { currency: string; amount: number };

/** Сумма по валютам (валюта в верхнем регистре; строки без суммы не учитываются), по алфавиту валют. */
export function partnerReportTotals(rows: readonly PartnerReportRow[]): PartnerReportCurrencyTotal[] {
    const sums = new Map<string, number>();
    for (const r of rows) {
        if (r.amount == null || !Number.isFinite(r.amount))
            continue;
        const cur = r.currency.trim().toUpperCase();
        sums.set(cur, (sums.get(cur) ?? 0) + r.amount);
    }
    return [...sums.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }));
}

/** YYYY-MM для даты (по местному времени). */
export function partnerReportMonthOf(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Сдвиг месяца YYYY-MM на delta месяцев. */
export function shiftPartnerReportMonth(ym: string, delta: number): string {
    const [y, m] = ym.split('-').map(Number);
    return partnerReportMonthOf(new Date(y, m - 1 + delta, 1));
}

/** «Декабрь 2026» / «December 2026». */
export function formatPartnerReportMonth(ym: string, locale?: string): string {
    const [y, m] = ym.split('-').map(Number);
    const s = new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
    return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
}

export function partnerReportRowsForMonth(rows: readonly PartnerReportRow[], ym: string): PartnerReportRow[] {
    return rows.filter((r) => r.month === ym);
}
