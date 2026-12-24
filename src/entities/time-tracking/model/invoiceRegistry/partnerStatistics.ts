import type { InvoiceRegistryRow, InvoiceRegistryYearId } from './types';
import { INVOICE_REGISTRY_SHEETS } from './columns';
import { loadInvoiceRegistryRows } from './loadSeed';
import { mapInvoiceRegistryCurrencyCode } from './currencyCodeMap';
import { mapInvoiceRegistryPartnerCode } from './partnerCodeMap';

export const INVOICE_REGISTRY_STATS_YEARS: InvoiceRegistryYearId[] = INVOICE_REGISTRY_SHEETS
    .map((s) => s.year)
    .filter((y): y is InvoiceRegistryYearId => y !== 'checklist' && y !== '2026-system');

export type RegistryStatsYearFilter = 'all' | InvoiceRegistryYearId;

export type PartnerCurrencyMap = Record<string, Record<string, number>>;

export type PartnerRegistryStats = {
    invoiced: PartnerCurrencyMap;
    remuneration: PartnerCurrencyMap;
    balance: PartnerCurrencyMap;
    invoiceCount: Record<string, number>;
    rowsProcessed: number;
    rowsWithPartner: number;
    rowsWithRemuneration: number;
};

export type PartnerStatsRow = {
    partner: string;
    currency: string;
    invoiced: number;
    remuneration: number;
    balance: number;
    count: number;
};

const PARTNER_SPLIT_RE = /^([A-Za-zА-Яа-яЁё]{2,5})\s*:\s*([\d\s.,]+)\s*$/;

export function parseRegistryAmount(raw: string): number | null {
    let s = raw.trim();
    if (!s)
        return null;
    s = s.replace(/\s/g, '').replace(/\u00a0/g, '');
    if (!s || /^[-—–]+$/.test(s))
        return null;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');

    if (lastComma >= 0 && lastDot >= 0) {
        if (lastComma > lastDot) {
            s = s.replace(/\./g, '').replace(',', '.');
        }
        else {
            s = s.replace(/,/g, '');
        }
    }
    else if (lastComma >= 0) {
        const frac = s.length - lastComma - 1;
        if (frac === 1 || frac === 2) {
            s = s.replace(',', '.');
        }
        else {
            s = s.replace(/,/g, '');
        }
    }
    else if (lastDot >= 0) {
        const dotCount = (s.match(/\./g) ?? []).length;
        if (dotCount > 1) {
            s = s.replace(/\./g, '');
        }
        else if (s.endsWith('.')) {
            s = s.slice(0, -1);
        }
    }

    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : null;
}

export function formatRegistryAmount(n: number): string {
    if (!Number.isFinite(n))
        return '';
    return n.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

export function formatRegistryAmountCell(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed)
        return '';
    const n = parseRegistryAmount(trimmed);
    if (n == null)
        return raw;
    return formatRegistryAmount(n);
}

export function isInvoiceRegistryMoneyColumnKey(key: string): boolean {
    return key === 'amount' || key === 'amountUsd' || key === 'balance';
}

export type AdvanceFeeDisplayLine =
    | { partner: string; amounts: string[] }
    | { text: string };

export function formatAdvanceFeeLines(raw: string): AdvanceFeeDisplayLine[] {
    const out: AdvanceFeeDisplayLine[] = [];
    for (const line of raw.split(/\n/)) {
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        const match = trimmed.match(/^([A-Za-zА-Яа-яЁё]{2,6})\s*:\s*(.+)$/);
        if (!match) {
            out.push({ text: trimmed });
            continue;
        }
        const partner = mapInvoiceRegistryPartnerCode(match[1] ?? '');
        const amounts = (match[2] ?? '')
            .split(';')
            .map((part) => {
                const piece = part.trim();
                const amount = parseRegistryAmount(piece);
                return amount != null ? formatRegistryAmount(amount) : piece;
            })
            .filter(Boolean);
        if (!partner || amounts.length === 0) {
            out.push({ text: trimmed });
            continue;
        }
        out.push({ partner, amounts });
    }
    return out;
}

export function parseAdvanceFeeSplits(text: string): { partner: string; amount: number }[] {
    const out: { partner: string; amount: number }[] = [];
    for (const line of text.split(/\n/)) {
        const m = line.trim().match(PARTNER_SPLIT_RE);
        if (!m)
            continue;
        const amount = parseRegistryAmount(m[2] ?? '');
        if (amount != null && amount > 0)
            out.push({ partner: mapInvoiceRegistryPartnerCode(m[1]!.trim()), amount });
    }
    return out;
}

function parseSingleAdvanceFeeAmount(text: string): number | null {
    const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length !== 1 || lines[0]!.includes(':'))
        return null;
    const amount = parseRegistryAmount(lines[0]!);
    return amount != null && amount > 0 ? amount : null;
}

function normalizeCurrency(raw: string): string {
    const c = mapInvoiceRegistryCurrencyCode(raw);
    return c || '—';
}

function normalizePartner(raw: string): string {
    const p = mapInvoiceRegistryPartnerCode(raw.trim());
    return p || '—';
}

function bump(map: PartnerCurrencyMap, partner: string, currency: string, delta: number): void {
    if (!Number.isFinite(delta) || delta === 0)
        return;
    const p = normalizePartner(partner);
    const c = normalizeCurrency(currency);
    if (!map[p])
        map[p] = {};
    map[p][c] = (map[p][c] ?? 0) + delta;
}

export function aggregatePartnerRegistryStats(rows: InvoiceRegistryRow[]): PartnerRegistryStats {
    const stats: PartnerRegistryStats = {
        invoiced: {},
        remuneration: {},
        balance: {},
        invoiceCount: {},
        rowsProcessed: 0,
        rowsWithPartner: 0,
        rowsWithRemuneration: 0,
    };

    for (const row of rows) {
        const amount = parseRegistryAmount(row.amount ?? '');
        const balance = parseRegistryAmount(row.balance ?? '');
        const currency = normalizeCurrency(row.currency ?? '');
        const partner = normalizePartner(row.partner ?? '');
        const advanceFee = (row.advanceFee ?? '').trim();

        stats.rowsProcessed += 1;

        if (partner !== '—')
            stats.rowsWithPartner += 1;

        if (amount != null && amount > 0 && partner !== '—') {
            bump(stats.invoiced, partner, currency, amount);
            stats.invoiceCount[partner] = (stats.invoiceCount[partner] ?? 0) + 1;
        }

        if (balance != null && balance > 0)
            bump(stats.balance, partner !== '—' ? partner : '—', currency, balance);

        const splits = advanceFee ? parseAdvanceFeeSplits(advanceFee) : [];
        if (splits.length > 0) {
            stats.rowsWithRemuneration += 1;
            for (const split of splits)
                bump(stats.remuneration, split.partner, currency, split.amount);
        }
        else if (advanceFee) {
            const single = parseSingleAdvanceFeeAmount(advanceFee);
            if (single != null && partner !== '—') {
                stats.rowsWithRemuneration += 1;
                bump(stats.remuneration, partner, currency, single);
            }
        }
    }

    return stats;
}

export function flattenPartnerStats(stats: PartnerRegistryStats): PartnerStatsRow[] {
    const keys = new Set<string>();
    const addKeys = (map: PartnerCurrencyMap) => {
        for (const [partner, byCur] of Object.entries(map)) {
            for (const currency of Object.keys(byCur))
                keys.add(`${partner}\0${currency}`);
        }
    };
    addKeys(stats.invoiced);
    addKeys(stats.remuneration);
    addKeys(stats.balance);

    const rows: PartnerStatsRow[] = [];
    for (const key of keys) {
        const [partner, currency] = key.split('\0') as [string, string];
        rows.push({
            partner,
            currency,
            invoiced: stats.invoiced[partner]?.[currency] ?? 0,
            remuneration: stats.remuneration[partner]?.[currency] ?? 0,
            balance: stats.balance[partner]?.[currency] ?? 0,
            count: stats.invoiceCount[partner] ?? 0,
        });
    }

    return rows.sort((a, b) => {
        const profitDiff = (b.remuneration || b.invoiced) - (a.remuneration || a.invoiced);
        if (profitDiff !== 0)
            return profitDiff;
        return a.partner.localeCompare(b.partner, 'ru');
    });
}

export function listCurrenciesFromStats(stats: PartnerRegistryStats): string[] {
    const set = new Set<string>();
    const scan = (map: PartnerCurrencyMap) => {
        for (const byCur of Object.values(map)) {
            for (const [currency, value] of Object.entries(byCur)) {
                if (value > 0)
                    set.add(currency);
            }
        }
    };
    scan(stats.invoiced);
    scan(stats.remuneration);
    scan(stats.balance);
    return [...set].sort((a, b) => a.localeCompare(b));
}

export function partnerTotalsForCurrency(
    stats: PartnerRegistryStats,
    currency: string,
    metric: 'remuneration' | 'invoiced' | 'balance',
): { partner: string; value: number }[] {
    const map = stats[metric];
    const out: { partner: string; value: number }[] = [];
    for (const [partner, byCur] of Object.entries(map)) {
        const value = byCur[currency] ?? 0;
        if (value > 0)
            out.push({ partner, value });
    }
    return out.sort((a, b) => b.value - a.value);
}

export type CurrencyTotals = {
    currency: string;
    invoiced: number;
    remuneration: number;
    balance: number;
};

function sumMetricForCurrency(map: PartnerCurrencyMap, currency: string): number {
    let total = 0;
    for (const byCur of Object.values(map))
        total += byCur[currency] ?? 0;
    return total;
}

export function totalsForCurrency(stats: PartnerRegistryStats, currency: string): CurrencyTotals {
    return {
        currency,
        invoiced: sumMetricForCurrency(stats.invoiced, currency),
        remuneration: sumMetricForCurrency(stats.remuneration, currency),
        balance: sumMetricForCurrency(stats.balance, currency),
    };
}

export function listCurrencyTotals(stats: PartnerRegistryStats): CurrencyTotals[] {
    return listCurrenciesFromStats(stats).map((currency) => totalsForCurrency(stats, currency));
}

export type CurrencyInvoicedTotal = {
    currency: string;
    invoiced: number;
};

export function sumInvoicedByCurrency(rows: InvoiceRegistryRow[]): CurrencyInvoicedTotal[] {
    const totals: Record<string, number> = {};
    for (const row of rows) {
        const amount = parseRegistryAmount(row.amount ?? '');
        if (amount == null || amount <= 0)
            continue;
        const currency = normalizeCurrency(row.currency ?? '');
        if (currency === '—')
            continue;
        totals[currency] = (totals[currency] ?? 0) + amount;
    }
    return Object.entries(totals)
        .map(([currency, invoiced]) => ({ currency, invoiced }))
        .sort((a, b) => b.invoiced - a.invoiced || a.currency.localeCompare(b.currency));
}

export type PartnerInvoicedMatrixRow = {
    partner: string;
    amounts: Record<string, number>;
};

export type PartnerInvoicedMatrix = {
    currencies: string[];
    partners: PartnerInvoicedMatrixRow[];
};

/** Statuses of system invoices that are not revenue: canceled ones and unsent drafts. */
const SYSTEM_NOT_REVENUE_STATUSES = new Set(['отменён', 'отменен', 'черновик']);

export function isSystemRevenueRow(row: Record<string, string | undefined>): boolean {
    return !SYSTEM_NOT_REVENUE_STATUSES.has((row.statusNote ?? '').trim().toLowerCase());
}

/** Partner code of the system sheet as the system gives it: the legacy typo map of the old sheets is not applied. */
function systemPartnerCode(raw: string): string {
    return raw.trim().toUpperCase();
}

/**
 * Partners of a system registry row with their part of the invoice. The server sends
 * `partnerShares` ("AAA=0.7;NFH=0.15;VBG=0.15") by the work of each partner's team;
 * without it the invoice is split equally between the partners of the `partner` cell.
 */
export function systemRowPartnerShares(row: Record<string, string | undefined>): { partner: string; share: number }[] {
    const partners: string[] = [];
    for (const piece of (row.partner ?? '').split(/[,;/\n]+/)) {
        const code = systemPartnerCode(piece);
        if (code && !partners.includes(code))
            partners.push(code);
    }
    if (partners.length === 0)
        return [];
    const given: Record<string, number> = {};
    for (const piece of (row.partnerShares ?? '').split(';')) {
        const [rawCode, rawShare] = piece.split('=');
        const code = systemPartnerCode(rawCode ?? '');
        const share = Number(rawShare);
        if (code && partners.includes(code) && Number.isFinite(share) && share >= 0)
            given[code] = (given[code] ?? 0) + share;
    }
    const total = Object.values(given).reduce((sum, value) => sum + value, 0);
    if (Object.keys(given).length === partners.length && total > 0)
        return partners.map((partner) => ({ partner, share: given[partner]! / total }));
    return partners.map((partner) => ({ partner, share: 1 / partners.length }));
}

export function sumInvoicedByPartnerCurrency(rows: InvoiceRegistryRow[]): PartnerInvoicedMatrix {
    const byPartner: Record<string, Record<string, number>> = {};
    const currencyTotals: Record<string, number> = {};

    for (const row of rows) {
        const amount = parseRegistryAmount(row.amount ?? '');
        if (amount == null || amount <= 0)
            continue;
        const shares = systemRowPartnerShares(row);
        if (shares.length === 0)
            continue;
        const currency = normalizeCurrency(row.currency ?? '');
        if (currency === '—')
            continue;
        for (const { partner, share } of shares) {
            if (share <= 0)
                continue;
            if (!byPartner[partner])
                byPartner[partner] = {};
            byPartner[partner]![currency] = (byPartner[partner]![currency] ?? 0) + amount * share;
        }
        currencyTotals[currency] = (currencyTotals[currency] ?? 0) + amount;
    }

    const currencies = Object.entries(currencyTotals)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([currency]) => currency);

    const partners = Object.entries(byPartner)
        .map(([partner, amounts]) => ({ partner, amounts }))
        .sort((a, b) => {
            const aMax = Math.max(0, ...Object.values(a.amounts));
            const bMax = Math.max(0, ...Object.values(b.amounts));
            if (bMax !== aMax)
                return bMax - aMax;
            return a.partner.localeCompare(b.partner, 'ru');
        });

    return { currencies, partners };
}

export async function loadInvoiceRegistryStatsRows(
    filter: RegistryStatsYearFilter,
): Promise<{ rows: InvoiceRegistryRow[]; years: InvoiceRegistryYearId[] }> {
    const years = filter === 'all'
        ? INVOICE_REGISTRY_STATS_YEARS
        : [filter];
    const chunks = await Promise.all(years.map((y) => loadInvoiceRegistryRows(y)));
    const rows = chunks.flatMap((c) => c.rows);
    return { rows, years };
}

/**
 * A money cell of a system registry row split between its partners by `systemRowPartnerShares`,
 * in cents so the parts add up to the cell. Empty for a single partner or an empty cell.
 */
export function splitSystemRowMoney(
    row: Record<string, string | undefined>,
    raw: string,
): { partner: string; amount: number }[] {
    const total = parseRegistryAmount(raw ?? '');
    const shares = systemRowPartnerShares(row);
    if (total == null || total <= 0 || shares.length < 2)
        return [];
    const cents = Math.round(total * 100);
    const parts = shares.map(({ partner, share }) => ({ partner, cents: Math.floor(cents * share + 1e-9) }));
    let rest = cents - parts.reduce((sum, part) => sum + part.cents, 0);
    const order = shares
        .map((item, index) => ({ index, frac: cents * item.share - Math.floor(cents * item.share + 1e-9) }))
        .sort((a, b) => b.frac - a.frac || a.index - b.index);
    for (let i = 0; rest > 0 && order.length > 0; i = (i + 1) % order.length, rest -= 1)
        parts[order[i]!.index]!.cents += 1;
    return parts.map(({ partner, cents: value }) => ({ partner, amount: value / 100 }));
}
