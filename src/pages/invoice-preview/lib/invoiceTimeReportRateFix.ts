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
    if (!(shown > 0))
        return d.rateNum;
    // Ставка из карточки — первой: на коротких записях сумму воспроизводят несколько ставок
    // (0,05 ч: 95,50 и 95,60 дают 4,78), правильная из них — карточная.
    const card = d.cardRate != null && d.cardRate > 0 ? round2(d.cardRate) : 0;
    if (reproducesAmount(card, shown, d.amtNum))
        return card;
    if (reproducesAmount(d.rateNum, shown, d.amtNum))
        return d.rateNum;
    const derivedFromRawHours = d.rateNum > 0 && Math.abs(d.rateNum - round2(d.amtNum / d.hoursNum)) <= 0.011;
    if (derivedFromRawHours) {
        const byShown = round2(d.amtNum / shown);
        if (reproducesAmount(byShown, shown, d.amtNum))
            return byShown;
    }
    return d.rateNum;
}

const isBlankCell = (s: string) => !String(s ?? '').trim() || String(s).trim() === '—';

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
    // Карточек в сохранённой копии нет. На коротких записях «кривую» ставку не отличить по сумме
    // (0,05 ч × 95,60 = 4,78 = 0,05 ч × 95,50). Берём основную ставку человека (по часам), если она
    // тоже даёт сумму этой строки.
    const mainRate = new Map<string, number>();
    {
        const hoursByRate = new Map<string, Map<number, number>>();
        for (const row of detailSlots) {
            const who = row.initials.trim().toUpperCase();
            const rate = round2(parseTimeReportAmountDisplay(row.hourlyRate));
            const hours = parseTimeReportHoursDisplay(row.hours);
            if (!who || isBlankCell(who) || !(rate > 0) || !(hours > 0))
                continue;
            const m = hoursByRate.get(who) ?? new Map<number, number>();
            m.set(rate, (m.get(rate) ?? 0) + hours);
            hoursByRate.set(who, m);
        }
        for (const [who, m] of hoursByRate)
            mainRate.set(who, [...m.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]);
    }
    const toMainRate = <R extends { initials: string; hours: string; hourlyRate: string }>(row: R, amountText: string): R => {
        const main = mainRate.get(row.initials.trim().toUpperCase());
        const rate = round2(parseTimeReportAmountDisplay(row.hourlyRate));
        const hours = parseTimeReportHoursDisplay(row.hours);
        const amount = parseTimeReportAmountDisplay(amountText);
        if (main == null || main === rate || !(hours > 0) || !(amount > 0)
            || !reproducesAmount(rate, hours, amount) || !reproducesAmount(main, hours, amount))
            return row;
        changed = true;
        return { ...row, hourlyRate: formatTimeReportAmount(main, currency) };
    };
    for (let i = 0; i < detailSlots.length; i++)
        detailSlots[i] = toMainRate(detailSlots[i]!, detailSlots[i]!.amount);
    const repairedSummary = (pack.summarySlots ?? []).map((row) => {
        const next = repairedRateText(row.hours, row.hourlyRate, row.totalPrice, currency);
        if (next == null)
            return toMainRate(row, row.totalPrice);
        changed = true;
        return toMainRate({ ...row, hourlyRate: next }, row.totalPrice);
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

export type ShownHoursRateMismatch = {
    where: 'detail' | 'summary';
    date: string;
    initials: string;
    hours: number;
    rate: number;
    amount: number;
    expected: number;
};

/**
 * Строгая проверка отчёта: показанные часы × ставка = сумма (до копейки в строках, до 1 единицы валюты
 * в Summary, где складываются уже округлённые суммы строк). Старая проверка перед отправкой допускает 0,5%
 * от ставки и пропускает ставки, посчитанные на неокруглённых часах.
 */
export function findShownHoursRateMismatches(pack: Pick<InvoiceTimeReportPack, 'detailSlots' | 'summarySlots'>): ShownHoursRateMismatch[] {
    const out: ShownHoursRateMismatch[] = [];
    const check = (where: ShownHoursRateMismatch['where'], date: string, initials: string, hoursText: string, rateText: string, amountText: string) => {
        const hours = parseTimeReportHoursDisplay(hoursText);
        const rate = parseTimeReportAmountDisplay(rateText);
        const amount = parseTimeReportAmountDisplay(amountText);
        if (!(hours > 0) || !(rate > 0) || !(amount > 0))
            return;
        const expected = round2(hours * rate);
        const tolerance = where === 'detail' ? 0.011 : 1;
        if (Math.abs(expected - round2(amount)) > tolerance)
            out.push({ where, date, initials, hours, rate, amount, expected });
    };
    for (const r of pack.detailSlots ?? [])
        check('detail', r.date, r.initials, r.hours, r.hourlyRate, r.amount);
    for (const r of pack.summarySlots ?? [])
        check('summary', '', r.initials, r.hours, r.hourlyRate, r.totalPrice);
    return out;
}
