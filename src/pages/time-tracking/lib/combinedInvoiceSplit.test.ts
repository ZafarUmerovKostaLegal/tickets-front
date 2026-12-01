import { describe, expect, it } from 'vitest';
import { equalPayerPercents, formatPayerSplitNote, payerSplitProblem, splitAmountByPercents } from './combinedInvoice';

describe('разделение суммы между компаниями', () => {
    it('поровну: доли в сумме дают ровно 100%', () => {
        expect(equalPayerPercents(3)).toEqual([33.33, 33.33, 33.34]);
        expect(equalPayerPercents(4)).toEqual([25, 25, 25, 25]);
        expect(equalPayerPercents(3).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
    });

    it('сумма делится до цента без потерь', () => {
        const parts = splitAmountByPercents(8800, [1, 1, 1]);
        expect(parts).toEqual([2933.33, 2933.33, 2933.34]);
        expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(8800, 6);
        const odd = splitAmountByPercents(100.01, [50, 30, 20]);
        expect(Math.round(odd.reduce((a, b) => a + b, 0) * 100)).toBe(10001);
        expect(odd).toEqual([50, 30, 20.01]);
        expect(splitAmountByPercents(1000, [33.33, 33.33, 33.34])).toEqual([333.3, 333.3, 333.4]);
    });

    it('проверяет компании и доли', () => {
        expect(payerSplitProblem([{ clientId: 'a', percent: 50 }, { clientId: '', percent: 50 }])).toMatch(/компанию/);
        expect(payerSplitProblem([{ clientId: 'a', percent: 50 }, { clientId: 'a', percent: 50 }])).toMatch(/дважды/);
        expect(payerSplitProblem([{ clientId: 'a', percent: 60 }, { clientId: 'b', percent: 30 }])).toMatch(/90%/);
        expect(payerSplitProblem([{ clientId: 'a', percent: 0 }, { clientId: 'b', percent: 100 }])).toMatch(/больше 0/);
        expect(payerSplitProblem([{ clientId: 'a', percent: 33.33 }, { clientId: 'b', percent: 33.33 }, { clientId: 'c', percent: 33.34 }])).toBeNull();
    });

    it('примечание счёта показывает долю и всех плательщиков', () => {
        const note = formatPayerSplitNote({
            payers: [{ name: 'A', percent: 50, amount: 500 }, { name: 'B', percent: 50, amount: 500 }],
            index: 1, total: 1000, currency: 'USD',
        });
        expect(note.split('\n')).toEqual(['Split invoice 2 of 2: 50.00% of the total USD 1000.00', '1. A: 50.00% · USD 500.00', '2. B: 50.00% · USD 500.00']);
    });
});
