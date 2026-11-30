import { describe, expect, it } from 'vitest';
import { isSnowfallSeason, isSnowfallUser } from './snowfall';

const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe('isSnowfallSeason', () => {
    it('runs from December 1 to the end of February', () => {
        expect(isSnowfallSeason(at('2026-11-30'))).toBe(false);
        expect(isSnowfallSeason(at('2026-12-01'))).toBe(true);
        expect(isSnowfallSeason(at('2027-01-15'))).toBe(true);
        expect(isSnowfallSeason(at('2028-02-29'))).toBe(true);
        expect(isSnowfallSeason(at('2027-03-01'))).toBe(false);
    });
});

describe('isSnowfallUser', () => {
    it('shows snow to every employee in season', () => {
        expect(isSnowfallUser({ email: 'aakhmadjonov@kostalegal.com' }, at('2026-12-01'))).toBe(true);
        expect(isSnowfallUser({ email: 'info@kostalegal.com' }, at('2027-02-28'))).toBe(true);
        expect(isSnowfallUser(null, at('2026-12-15'))).toBe(false);
        expect(isSnowfallUser({ email: '' }, at('2026-12-15'))).toBe(false);
    });

    it('outside the season keeps it only for zumerov', () => {
        expect(isSnowfallUser({ email: 'Zumerov@KostaLegal.com' }, at('2026-06-01'))).toBe(true);
        expect(isSnowfallUser({ email: 'aakhmadjonov@kostalegal.com' }, at('2026-11-30'))).toBe(false);
        expect(isSnowfallUser({ email: 'aakhmadjonov@kostalegal.com' }, at('2027-03-01'))).toBe(false);
    });
});
