import { describe, expect, it } from 'vitest';
import { wheelSegments } from './api';

describe('wheelSegments', () => {
    it('всегда кладёт подопечного на колесо и добивает колесо до 6 секторов', () => {
        const small = wheelSegments(['Anna', 'Nail'], 'Zafar', () => 0.5);
        expect(small.names).toHaveLength(6);
        expect(small.names[small.target]).toBe('Zafar');

        const known = wheelSegments(['Anna', 'Nail', 'Zafar', 'Iroda', 'Ivan', 'Olga', 'Petr'], 'Iroda');
        expect(known.target).toBe(3);
        expect(wheelSegments(['A', 'B', 'C', 'D', 'E', 'F'], null).target).toBe(-1);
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
