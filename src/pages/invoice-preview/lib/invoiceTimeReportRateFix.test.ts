import { describe, expect, it } from 'vitest';
import type { InvoiceTimeReportPack } from './invoiceTimeReportModel';
import { rateMatchingShownHours, repairSavedTimeReportRates, type RateFixDetail } from './invoiceTimeReportRateFix';

/** Часы так, как они приходят с бэкенда: 6 знаков (37 мин = 0.616667). */
const min = (m: number) => Math.round((m / 60) * 1e6) / 1e6;
const d = (p: Partial<RateFixDetail>): RateFixDetail => ({ rowKind: 'time', hoursNum: 1, amtNum: 0, rateNum: 0, ...p });

describe('rateMatchingShownHours', () => {
    // Строки из счёта со скриншота: ADA 1 500 000, ALAA 3 500 000 UZS.
    const cases: Array<[number, number, number, number]> = [
        // минуты, сумма, «кривая» ставка, карточка
        [89, 2_220_000, 1_496_629.55, 1_500_000],
        [37, 930_000, 1_508_107.29, 1_500_000],
        [19, 480_000, 1_515_787.88, 1_500_000],
        [22, 555_000, 1_513_634.99, 1_500_000],
        [8, 455_000, 3_412_508.53, 3_500_000],
    ];
    it.each(cases)('%i мин: ставка из карточки, если она сходится с суммой', (m, amt, bad, card) => {
        expect(rateMatchingShownHours(d({ hoursNum: min(m), amtNum: amt, rateNum: bad, cardRate: card }))).toBe(card);
    });

    it('без карточки: ставка «сумма / точные часы» пересчитывается по показанным часам', () => {
        expect(rateMatchingShownHours(d({ hoursNum: min(37), amtNum: 930_000, rateNum: 1_508_107.29 }))).toBe(1_500_000);
    });

    it('правильную ставку не трогает', () => {
        expect(rateMatchingShownHours(d({ hoursNum: min(37), amtNum: 930_000, rateNum: 1_500_000, cardRate: 2_000_000 }))).toBe(1_500_000);
    });

    it('карточка, не сходящаяся с суммой, не подставляется; ручную ставку не трогает', () => {
        // сумма правилась вручную: ни ставка, ни карточка не дают её — оставляем как было
        expect(rateMatchingShownHours(d({ hoursNum: 0.5, amtNum: 1_000, rateNum: 1_500, cardRate: 1_800 }))).toBe(1_500);
    });

    it('расходы, нулевые часы и нулевые суммы — без изменений', () => {
        expect(rateMatchingShownHours(d({ rowKind: 'expense', hoursNum: 1, amtNum: 10, rateNum: 3, cardRate: 10 }))).toBe(3);
        expect(rateMatchingShownHours(d({ hoursNum: 0, amtNum: 10, rateNum: 3, cardRate: 10 }))).toBe(3);
        expect(rateMatchingShownHours(d({ hoursNum: 1, amtNum: 0, rateNum: 3, cardRate: 10 }))).toBe(3);
    });
});

describe('repairSavedTimeReportRates (сохранённая копия отчёта, счёт со скриншота)', () => {
    const det = (date: string, initials: string, hours: string, rate: string, amount: string) => (
        { date, initials, task: 'Drafting', description: 'x', hours, hourlyRate: rate, amount });
    const sum = (initials: string, name: string, title: string, hours: string, rate: string, total: string) => (
        { initials, name, title, hours, hourlyRate: rate, totalPrice: total });
    const pack = {
        currency: 'UZS',
        detailSlots: [
            det('10.11.2026', 'ADA', '1,48', 'UZS 1,496,629.55', 'UZS 2,220,000.00'),
            det('17.11.2026', 'ALAA', '0,10', 'UZS 3,500,000.00', 'UZS 350,000.00'),
            det('17.11.2026', 'ADA', '0,62', 'UZS 1,508,107.29', 'UZS 930,000.00'),
            det('18.11.2026', 'ADA', '0,32', 'UZS 1,515,787.88', 'UZS 480,000.00'),
            det('20.11.2026', 'ALAA', '0,13', 'UZS 3,412,508.53', 'UZS 455,000.00'),
            det('20.11.2026', 'ADA', '0,37', 'UZS 1,513,634.99', 'UZS 555,000.00'),
            det('21.11.2026', 'ADA', '0,62', 'UZS 1,600,000.00', 'UZS 930,000.00'),
        ],
        expenseSlots: [], mehnatSlots: [],
        summarySlots: [
            sum('ALAA', 'Aliye Ablyalimova', 'Senior Associate', '0,10', 'UZS 3,500,000.00', 'UZS 350,000.00'),
            sum('ALAA', 'Aliye Ablyalimova', '', '0,13', 'UZS 3,412,508.53', 'UZS 455,000.00'),
            sum('ADA', 'Alina Abdullaeva', 'Junior Associate', '0,32', 'UZS 1,515,787.88', 'UZS 480,000.00'),
            sum('ADA', 'Alina Abdullaeva', '', '0,37', 'UZS 1,513,634.99', 'UZS 555,000.00'),
            sum('ADA', 'Alina Abdullaeva', '', '0,62', 'UZS 1,508,107.29', 'UZS 930,000.00'),
            sum('ADA', 'Alina Abdullaeva', '', '1,48', 'UZS 1,496,629.55', 'UZS 2,220,000.00'),
        ],
        detailTotalHoursDisplay: '3,02', detailTotalAmountDisplay: 'UZS 4,990,000.00',
        expenseTotalAmountDisplay: '', mehnatTotalHoursDisplay: '', mehnatTotalAmountDisplay: '',
        summaryGrandHoursDisplay: '3,02', summaryGrandAmountDisplay: 'UZS 4,990,000.00',
    } as unknown as InvoiceTimeReportPack;

    it('ставки в строках — 1 500 000 и 3 500 000; суммы и часы не меняются; ручная 1 600 000 не трогается', () => {
        const out = repairSavedTimeReportRates(pack);
        expect(out.detailSlots.map((r) => r.hourlyRate)).toEqual([
            'UZS 1,500,000.00', 'UZS 3,500,000.00', 'UZS 1,500,000.00', 'UZS 1,500,000.00',
            'UZS 3,500,000.00', 'UZS 1,500,000.00', 'UZS 1,600,000.00',
        ]);
        expect(out.detailSlots.map((r) => [r.hours, r.amount])).toEqual(pack.detailSlots.map((r) => [r.hours, r.amount]));
        expect(out.detailTotalAmountDisplay).toBe(pack.detailTotalAmountDisplay);
        expect(out.summaryGrandAmountDisplay).toBe(pack.summaryGrandAmountDisplay);
    });

    it('Summary of services: одна строка на человека, итоги сходятся', () => {
        const rows = repairSavedTimeReportRates(pack).summarySlots.filter((r) => r.initials.trim()).map((r) => [r.initials, r.title, r.hours, r.hourlyRate, r.totalPrice]);
        expect(rows).toHaveLength(2);
        expect(rows).toContainEqual(['ALAA', 'Senior Associate', '0,23', 'UZS 3,500,000.00', 'UZS 805,000.00']);
        expect(rows).toContainEqual(['ADA', 'Junior Associate', '2,79', 'UZS 1,500,000.00', 'UZS 4,185,000.00']);
    });

    it('если чинить нечего — возвращает тот же объект', () => {
        const ok = { ...pack, detailSlots: [pack.detailSlots[1]!], summarySlots: [pack.summarySlots[0]!] };
        expect(repairSavedTimeReportRates(ok)).toBe(ok);
    });
});
