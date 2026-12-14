import { describe, expect, it } from 'vitest';
import {
    formatTimeReportAmount,
    formatTimeReportHours,
    parseTimeReportAmountDisplay,
    parseTimeReportHoursDisplay,
    roundTimeReportHours2,
    type InvoiceTimeReportDetailRow,
    type InvoiceTimeReportPack,
    type InvoiceTimeReportSummaryRow,
} from './invoiceTimeReportModel';
import { findShownHoursRateMismatches, rateMatchingShownHours, repairSavedTimeReportRates } from './invoiceTimeReportRateFix';

/**
 * Инвариант отчёта к счёту: в каждой строке «показанные часы × ставка = сумма».
 * Перебираем все длительности от 1 минуты до 10 часов и типичные ставки (UZS, USD, с копейками).
 */
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Часы так, как они приходят с бэкенда: секунды / 3600, 6 знаков. */
const rawHours = (minutes: number) => Math.round((minutes / 60) * 1e6) / 1e6;
/** Сумма так, как её считает бэкенд: часы, округлённые до 0.01, × ставка. */
const priced = (minutes: number, rate: number) => round2(roundTimeReportHours2(rawHours(minutes)) * rate);
/** Ставка «с ошибкой»: сумма / неокруглённые часы. */
const badRate = (minutes: number, rate: number) => round2(priced(minutes, rate) / rawHours(minutes));

const MINUTES = Array.from({ length: 600 }, (_, i) => i + 1);
const RATES = [1_500_000, 3_500_000, 2_000_000, 120, 250, 95.5, 1_513_634.99];

describe('rateMatchingShownHours — все длительности и ставки', () => {
    it.each(RATES)('ставка %d: с карточкой ставка = карточка', (rate) => {
        for (const m of MINUTES) {
            const amount = priced(m, rate);
            const got = rateMatchingShownHours({ rowKind: 'time', hoursNum: rawHours(m), amtNum: amount, rateNum: badRate(m, rate), cardRate: rate });
            expect([m, got]).toEqual([m, rate]);
        }
    });

    it.each(RATES)('ставка %d: без карточки показанные часы × ставка = сумма', (rate) => {
        for (const m of MINUTES) {
            const amount = priced(m, rate);
            const got = rateMatchingShownHours({ rowKind: 'time', hoursNum: rawHours(m), amtNum: amount, rateNum: badRate(m, rate) });
            expect([m, round2(got * roundTimeReportHours2(rawHours(m)))]).toEqual([m, amount]);
        }
    });

    it.each(RATES)('ставка %d: верную ставку никогда не меняет', (rate) => {
        for (const m of MINUTES) {
            const got = rateMatchingShownHours({ rowKind: 'time', hoursNum: rawHours(m), amtNum: priced(m, rate), rateNum: rate, cardRate: rate * 2 });
            expect([m, got]).toEqual([m, rate]);
        }
    });
});

function detail(minutes: number, initials: string, rate: number, rateShown: number): InvoiceTimeReportDetailRow {
    return {
        date: `${String((minutes % 28) + 1).padStart(2, '0')}.11.2026`,
        initials,
        task: 'Drafting',
        description: 'x',
        hours: formatTimeReportHours(roundTimeReportHours2(rawHours(minutes))),
        hourlyRate: formatTimeReportAmount(rateShown, 'UZS'),
        amount: formatTimeReportAmount(priced(minutes, rate), 'UZS'),
    };
}

/** Пакет как его сохранял старый код: ставка в каждой строке «сумма / неокруглённые часы», Summary дробится по этим ставкам. */
function brokenPack(people: Array<{ initials: string; name: string; rate: number; minutes: number[] }>): InvoiceTimeReportPack {
    const detailSlots = people.flatMap((p) => p.minutes.map((m) => detail(m, p.initials, p.rate, badRate(m, p.rate))));
    const summarySlots: InvoiceTimeReportSummaryRow[] = people.flatMap((p) => p.minutes.map((m, i) => ({
        initials: p.initials,
        name: p.name,
        title: i === 0 ? 'Associate' : '',
        hours: formatTimeReportHours(roundTimeReportHours2(rawHours(m))),
        hourlyRate: formatTimeReportAmount(badRate(m, p.rate), 'UZS'),
        totalPrice: formatTimeReportAmount(priced(m, p.rate), 'UZS'),
    })));
    return {
        currency: 'UZS', detailSlots, expenseSlots: [], mehnatSlots: [], summarySlots,
        detailTotalHoursDisplay: '', detailTotalAmountDisplay: '', expenseTotalAmountDisplay: '',
        mehnatTotalHoursDisplay: '', mehnatTotalAmountDisplay: '',
        summaryGrandHoursDisplay: '', summaryGrandAmountDisplay: '',
    } as unknown as InvoiceTimeReportPack;
}

const sumAmounts = (texts: string[]) => round2(texts.reduce((s, t) => s + parseTimeReportAmountDisplay(t), 0));
const sumHours = (texts: string[]) => round2(texts.reduce((s, t) => s + parseTimeReportHoursDisplay(t), 0));

describe('repairSavedTimeReportRates — сохранённые счета', () => {
    // разные длительности, в том числе те, где минуты не делятся ровно на 0.01 ч
    const people = [
        { initials: 'ADA', name: 'Alina Abdullaeva', rate: 1_500_000, minutes: [89, 37, 19, 22, 7, 13, 41, 59, 1, 600] },
        { initials: 'ALAA', name: 'Aliye Ablyalimova', rate: 3_500_000, minutes: [6, 8, 31, 44, 77] },
        // 3 мин = 0,05 ч: сумму 4,78 дают и 95,50, и «кривая» 95,60 — должна остаться 95,50
        { initials: 'JD', name: 'John Doe', rate: 95.5, minutes: [3, 5, 17, 23, 53, 120, 240] },
    ];
    const broken = brokenPack(people);

    it('старый пакет строгая проверка ловит', () => {
        expect(findShownHoursRateMismatches(broken).length).toBeGreaterThan(0);
    });

    it('после починки ни одной строки, где часы × ставка ≠ сумма', () => {
        expect(findShownHoursRateMismatches(repairSavedTimeReportRates(broken))).toEqual([]);
    });

    it('ставки в строках — ставки из карточек', () => {
        const fixed = repairSavedTimeReportRates(broken);
        const rateOf = new Map(people.map((p) => [p.initials, p.rate]));
        for (const r of fixed.detailSlots)
            expect([r.initials, parseTimeReportAmountDisplay(r.hourlyRate)]).toEqual([r.initials, rateOf.get(r.initials)]);
    });

    it('часы, суммы и итоги не меняются', () => {
        const fixed = repairSavedTimeReportRates(broken);
        expect(fixed.detailSlots.map((r) => [r.date, r.initials, r.hours, r.amount])).toEqual(broken.detailSlots.map((r) => [r.date, r.initials, r.hours, r.amount]));
        const summary = fixed.summarySlots.filter((r) => r.initials.trim());
        expect(sumAmounts(summary.map((r) => r.totalPrice))).toBe(sumAmounts(broken.summarySlots.map((r) => r.totalPrice)));
        expect(sumHours(summary.map((r) => r.hours))).toBe(sumHours(broken.summarySlots.map((r) => r.hours)));
    });

    it('Summary: ровно одна строка на человека, с должностью', () => {
        const summary = repairSavedTimeReportRates(broken).summarySlots.filter((r) => r.initials.trim());
        expect(summary.map((r) => r.initials).sort()).toEqual(['ADA', 'ALAA', 'JD']);
        for (const r of summary)
            expect(r.title).toBe('Associate');
    });

    it('починка идемпотентна', () => {
        const once = repairSavedTimeReportRates(broken);
        expect(repairSavedTimeReportRates(once)).toBe(once);
    });
});

describe('repairSavedTimeReportRates — перебор длительностей для одного человека', () => {
    it.each(RATES)('ставка %d: любые записи 1–600 мин → одна ставка и одна строка Summary', (rate) => {
        const minutes = MINUTES.filter((m) => m % 7 === 0 || m < 15);
        const fixed = repairSavedTimeReportRates(brokenPack([{ initials: 'X', name: 'X Y', rate, minutes }]));
        expect(findShownHoursRateMismatches(fixed)).toEqual([]);
        expect(new Set(fixed.detailSlots.map((r) => parseTimeReportAmountDisplay(r.hourlyRate)))).toEqual(new Set([rate]));
        expect(fixed.summarySlots.filter((r) => r.initials.trim())).toHaveLength(1);
    });
});

describe('findShownHoursRateMismatches', () => {
    it('правильный отчёт — без замечаний', () => {
        const ok = brokenPack([]);
        ok.detailSlots = [detail(37, 'ADA', 1_500_000, 1_500_000), detail(8, 'ALAA', 3_500_000, 3_500_000)];
        expect(findShownHoursRateMismatches(ok)).toEqual([]);
    });

    it('ловит ставку со скриншота, которую пропускала старая проверка (допуск 0,5%)', () => {
        const bad = brokenPack([]);
        bad.detailSlots = [detail(37, 'ADA', 1_500_000, 1_508_107.29)];
        expect(findShownHoursRateMismatches(bad)).toEqual([
            { where: 'detail', date: bad.detailSlots[0]!.date, initials: 'ADA', hours: 0.62, rate: 1_508_107.29, amount: 930_000, expected: 935_026.52 },
        ]);
    });

    it('строки без часов, ставки или суммы не проверяет', () => {
        const pack = brokenPack([]);
        pack.detailSlots = [{ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' }];
        expect(findShownHoursRateMismatches(pack)).toEqual([]);
    });
});
