import { describe, expect, it } from 'vitest';
import { rateMatchingShownHours, type RateFixDetail } from './invoiceTimeReportRateFix';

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
