import { describe, expect, it } from 'vitest';

describe('giftee helpers', () => {
    it('собирает инициалы, склоняет дни и придумывает имя-обманку', async () => {
        const { initialsOf, pluralDays, decoyName } = await import('./SecretSantaModal');
        expect(initialsOf('Алина Каримова')).toBe('АК');
        expect(initialsOf('  ')).toBe('?');
        const forms = 'день|дня|дней';
        expect([1, 2, 5, 11, 14, 21, 24].map((n) => pluralDays(n, forms))).toEqual(['день', 'дня', 'дней', 'дней', 'дней', 'день', 'дня']);
        expect(decoyName(() => 0)).toMatch(/^Кака Какака$/);
    });
});

describe('isSantaPilot', () => {
    it('пускает только zumerov', async () => {
        const { isSantaPilot } = await import('./api');
        expect(isSantaPilot('Zumerov@KostaLegal.com')).toBe(true);
        expect(isSantaPilot('anna@kostalegal.com')).toBe(false);
        expect(isSantaPilot(null)).toBe(false);
    });
});

describe('groupDigits', () => {
    it('разбивает сумму на разряды и не трогает текст', async () => {
        const { groupDigits } = await import('./SecretSantaModal');
        expect(groupDigits('300000')).toBe('300 000');
        expect(groupDigits('1 2345')).toBe('12 345');
        expect(groupDigits('')).toBe('');
        expect(groupDigits('300 000 сум')).toBe('300 000 сум');
    });
});
