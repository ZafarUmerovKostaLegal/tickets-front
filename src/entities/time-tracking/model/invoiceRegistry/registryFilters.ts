import { normalizeRegistryStatusLabel } from './statuses';
import type { InvoiceRegistryRow } from './types';

export type RegistryDay = { year: number; month: number; day: number };

export function parseRegistryDay(raw: string): RegistryDay | null {
    const head = String(raw ?? '').split(/[\n/]/)[0]?.trim() ?? '';
    if (!head)
        return null;
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(head);
    if (iso)
        return dayOrNull(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    const dmy = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(head);
    if (dmy)
        return dayOrNull(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
    return null;
}

function dayOrNull(year: number, month: number, day: number): RegistryDay | null {
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100)
        return null;
    return { year, month, day };
}

function dayStamp(day: RegistryDay): number {
    return day.year * 10000 + day.month * 100 + day.day;
}

/** Partners of a registry cell: "AAA, NFH" is two partners, each listed once. */
export function registryRowPartnerCodes(raw: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const piece of String(raw ?? '').split(/[,;/\n]+/)) {
        const code = piece.trim();
        const key = code.toUpperCase();
        if (!code || seen.has(key))
            continue;
        seen.add(key);
        out.push(code);
    }
    return out;
}

export type InvoiceRegistryFilter = {
    search?: string;
    searchKeys?: readonly string[];
    partners?: ReadonlySet<string>;
    clients?: ReadonlySet<string>;
    currencies?: ReadonlySet<string>;
    statuses?: ReadonlySet<string>;
    numberQuery?: string;
    dateFrom?: string;
    dateTo?: string;
    months?: ReadonlySet<number>;
};

export function filterInvoiceRegistryRows(
    rows: readonly InvoiceRegistryRow[],
    filter: InvoiceRegistryFilter,
): InvoiceRegistryRow[] {
    const search = (filter.search ?? '').trim().toLowerCase();
    const searchKeys = filter.searchKeys ?? [];
    const partners = filter.partners ?? new Set<string>();
    const clients = filter.clients ?? new Set<string>();
    const currencies = filter.currencies ?? new Set<string>();
    const statuses = filter.statuses ?? new Set<string>();
    const numberQuery = (filter.numberQuery ?? '').trim().toLowerCase();
    const from = parseRegistryDay(filter.dateFrom ?? '');
    const to = parseRegistryDay(filter.dateTo ?? '');
    const months = filter.months ?? new Set<number>();
    const partnerNeedles = new Set([...partners].flatMap((code) => registryRowPartnerCodes(code)).map((code) => code.toUpperCase()));
    const clientNeedles = new Set([...clients].map((name) => name.trim().toLocaleLowerCase('ru')).filter(Boolean));
    const currencyNeedles = new Set([...currencies].map((code) => code.trim().toUpperCase()).filter(Boolean));
    const statusNeedles = new Set(
        [...statuses].map((label) => normalizeRegistryStatusLabel(label)).filter(Boolean),
    );

    return rows.filter((row) => {
        if (search && !searchKeys.some((key) => String(row[key] ?? '').toLowerCase().includes(search)))
            return false;
        if (partnerNeedles.size > 0) {
            const codes = registryRowPartnerCodes(String(row.partner ?? ''));
            if (!codes.some((code) => partnerNeedles.has(code.toUpperCase())))
                return false;
        }
        if (clientNeedles.size > 0) {
            const name = String(row.billedTo ?? '').trim().toLocaleLowerCase('ru');
            if (!clientNeedles.has(name))
                return false;
        }
        if (currencyNeedles.size > 0) {
            const code = String(row.currency ?? '').trim().toUpperCase();
            if (!currencyNeedles.has(code))
                return false;
        }
        if (statusNeedles.size > 0) {
            const label = normalizeRegistryStatusLabel(String(row.statusNote ?? ''));
            if (!label || !statusNeedles.has(label))
                return false;
        }
        if (numberQuery) {
            const seq = String(row.seqNo ?? '').toLowerCase();
            const clientNo = String(row.clientNumber ?? '').toLowerCase();
            if (!seq.includes(numberQuery) && !clientNo.includes(numberQuery))
                return false;
        }
        const issued = parseRegistryDay(String(row.issueDate ?? ''));
        if (from || to || months.size > 0) {
            if (!issued)
                return false;
            const stamp = dayStamp(issued);
            if (from && stamp < dayStamp(from))
                return false;
            if (to && stamp > dayStamp(to))
                return false;
            if (months.size > 0 && !months.has(issued.month))
                return false;
        }
        return true;
    });
}
