import {
    formatTimeReportAmount,
    formatTimeReportHours,
    orderTimeReportSummarySlots,
    parseTimeReportAmountDisplay,
    parseTimeReportHoursDisplay,
    roundTimeReportHours2,
    trimTrailingEmptySummarySlots,
    type InvoiceTimeReportPack,
    type InvoiceTimeReportSummaryRow,
} from './invoiceTimeReportModel';

export type RateFixDetail = {
    rowKind: string;
    hoursNum: number;
    amtNum: number;
    rateNum: number;
    cardRate?: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function reproducesAmount(rate: number, shownHours: number, amount: number): boolean {
    return rate > 0 && Math.abs(round2(rate * shownHours) - round2(amount)) <= 0.011;
}

export function rateMatchingShownHours(d: RateFixDetail): number {
    if (d.rowKind !== 'time' || !(d.hoursNum > 0) || !(d.amtNum > 0))
        return d.rateNum;
    const shown = roundTimeReportHours2(d.hoursNum);
    if (!(shown > 0) || reproducesAmount(d.rateNum, shown, d.amtNum))
        return d.rateNum;
    const card = d.cardRate != null && d.cardRate > 0 ? round2(d.cardRate) : 0;
    if (reproducesAmount(card, shown, d.amtNum))
        return card;
    const derivedFromRawHours = d.rateNum > 0 && Math.abs(d.rateNum - round2(d.amtNum / d.hoursNum)) <= 0.011;
    if (derivedFromRawHours) {
        const byShown = round2(d.amtNum / shown);
        if (reproducesAmount(byShown, shown, d.amtNum))
            return byShown;
    }
    return d.rateNum;
}

const isBlankCell = (s: string) => !String(s ?? '').trim() || String(s).trim() === '—';

/**
 * Для сохранённой копии отчёта (там только текст ячеек): ставка, у которой «часы × ставка ≠ сумма»,
 * но «сумма / ставка» округляется до показанных часов (то есть ставку делили на неокруглённые часы),
 * заменяется на «сумма / показанные часы». Возвращает null, если менять нечего.
 */
function repairedRateText(hours: string, rateText: string, amountText: string, currency: string): string | null {
    const shown = parseTimeReportHoursDisplay(hours);
    const rate = parseTimeReportAmountDisplay(rateText);
    const amount = parseTimeReportAmountDisplay(amountText);
    if (!(shown > 0) || !(rate > 0) || !(amount > 0) || reproducesAmount(rate, shown, amount))
        return null;
    if (roundTimeReportHours2(amount / rate) !== shown)
        return null;
    const fixed = round2(amount / shown);
    if (!reproducesAmount(fixed, shown, amount))
        return null;
    return formatTimeReportAmount(fixed, currency);
}

/** Чинит ставки в сохранённой копии отчёта; Summary of services собирает по одной строке на человека и ставку. Суммы и часы не меняются. */
export function repairSavedTimeReportRates(pack: InvoiceTimeReportPack): InvoiceTimeReportPack {
    const currency = pack.currency;
    let changed = false;
    const detailSlots = (pack.detailSlots ?? []).map((row) => {
        const next = repairedRateText(row.hours, row.hourlyRate, row.amount, currency);
        if (next == null)
            return row;
        changed = true;
        return { ...row, hourlyRate: next };
    });
    const repairedSummary = (pack.summarySlots ?? []).map((row) => {
        const next = repairedRateText(row.hours, row.hourlyRate, row.totalPrice, currency);
        if (next == null)
            return row;
        changed = true;
        return { ...row, hourlyRate: next };
    });
    if (!changed)
        return pack;

    const merged: InvoiceTimeReportSummaryRow[] = [];
    const byKey = new Map<string, { row: InvoiceTimeReportSummaryRow; hours: number; amount: number }>();
    for (const row of trimTrailingEmptySummarySlots(repairedSummary)) {
        const rate = parseTimeReportAmountDisplay(row.hourlyRate);
        const hours = parseTimeReportHoursDisplay(row.hours);
        const amount = parseTimeReportAmountDisplay(row.totalPrice);
        const mergeable = !isBlankCell(row.initials) && rate > 0 && hours > 0;
        const key = `${row.initials.trim().toUpperCase()}|${row.name.trim().toLowerCase()}|${round2(rate)}`;
        const prev = mergeable ? byKey.get(key) : undefined;
        if (!prev) {
            const entry = { row: { ...row }, hours, amount };
            merged.push(entry.row);
            if (mergeable)
                byKey.set(key, entry);
            continue;
        }
        prev.hours = roundTimeReportHours2(prev.hours + hours);
        prev.amount = round2(prev.amount + amount);
        prev.row.hours = formatTimeReportHours(prev.hours);
        prev.row.totalPrice = formatTimeReportAmount(prev.amount, currency);
        if (isBlankCell(prev.row.title) && !isBlankCell(row.title))
            prev.row.title = row.title;
    }
    return { ...pack, detailSlots, summarySlots: orderTimeReportSummarySlots(merged) };
}
