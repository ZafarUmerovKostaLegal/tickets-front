import { describe, expect, it } from 'vitest';
import {
    formatAdvanceFeeLines,
    formatRegistryAmount,
    formatRegistryAmountCell,
    parseAdvanceFeeSplits,
    parseRegistryAmount,
    sumInvoicedByPartnerCurrency,
    isSystemRevenueRow,
    splitSystemRowMoney,
} from './partnerStatistics';

describe('parseRegistryAmount / formatRegistryAmount', () => {
    it('parses US and bare amounts', () => {
        expect(parseRegistryAmount('5,881.50')).toBe(5881.5);
        expect(parseRegistryAmount('5122.4')).toBe(5122.4);
        expect(parseRegistryAmount('37329500')).toBe(37329500);
        expect(parseRegistryAmount('9,202,000.00')).toBe(9202000);
        expect(parseRegistryAmount('18497')).toBe(18497);
        expect(parseRegistryAmount('1706.6')).toBe(1706.6);
    });

    it('keeps a single decimal point even with long fraction', () => {
        expect(parseRegistryAmount('4576.224357896251')).toBeCloseTo(4576.224357896251, 6);
        expect(parseRegistryAmount('4000.203')).toBeCloseTo(4000.203, 6);
    });

    it('treats multiple dots as thousand separators', () => {
        expect(parseRegistryAmount('5.881.500')).toBe(5881500);
    });

    it('parses EU decimal comma', () => {
        expect(parseRegistryAmount('5881,50')).toBe(5881.5);
        expect(parseRegistryAmount('5.881,50')).toBe(5881.5);
    });

    it('formats as 5,881.50', () => {
        expect(formatRegistryAmount(5881.5)).toBe('5,881.50');
        expect(formatRegistryAmount(5122.4)).toBe('5,122.40');
        expect(formatRegistryAmount(37329500)).toBe('37,329,500.00');
        expect(formatRegistryAmount(18497)).toBe('18,497.00');
        expect(formatRegistryAmountCell('1706.6')).toBe('1,706.60');
        expect(formatRegistryAmountCell('')).toBe('');
        expect(formatRegistryAmountCell('n/a')).toBe('n/a');
    });
});

describe('parseAdvanceFeeSplits partner codes', () => {
    it('normalizes legacy partner prefixes', () => {
        expect(parseAdvanceFeeSplits('NH: 3 375,00\nAA: 1 351,80')).toEqual([
            { partner: 'NFH', amount: 3375 },
            { partner: 'AAA', amount: 1351.8 },
        ]);
        expect(parseAdvanceFeeSplits('VG: 1000')).toEqual([{ partner: 'VGB', amount: 1000 }]);
    });
});

describe('sumInvoicedByPartnerCurrency', () => {
    it('builds partner × currency pivot and maps currency typos', () => {
        const matrix = sumInvoicedByPartnerCurrency([
            { id: '1', partner: 'NFH', currency: 'USD', amount: '1,000.00' },
            { id: '2', partner: 'NFH', currency: 'USZ', amount: '2,000.00' },
            { id: '3', partner: 'MAD', currency: 'USD', amount: '500.50' },
            { id: '4', partner: '', currency: 'USD', amount: '999.00' },
        ]);
        expect(matrix.currencies).toEqual(['UZS', 'USD']);
        expect(matrix.partners).toEqual([
            { partner: 'NFH', amounts: { USD: 1000, UZS: 2000 } },
            { partner: 'MAD', amounts: { USD: 500.5 } },
        ]);
    });

    it('counts each partner of a shared invoice separately, by the work of their teams', () => {
        const matrix = sumInvoicedByPartnerCurrency([
            { id: '1', partner: 'AAA, NFH, SHMYU', currency: 'USD', amount: '1,000.00', partnerShares: 'AAA=0.7;NFH=0.15;SHMYU=0.15' },
            { id: '2', partner: 'NFH', currency: 'USD', amount: '100.00' },
        ]);
        expect(matrix.currencies).toEqual(['USD']);
        expect(matrix.partners.map((row) => row.partner)).toEqual(['AAA', 'NFH', 'SHMYU']);
        const usd = Object.fromEntries(matrix.partners.map((row) => [row.partner, row.amounts.USD]));
        expect(usd.AAA).toBeCloseTo(700);
        expect(usd.NFH).toBeCloseTo(250);
        expect(usd.SHMYU).toBeCloseTo(150);
        expect(matrix.partners.some((row) => row.partner.includes(','))).toBe(false);
    });

    it('splits a shared invoice equally when the server gave no shares', () => {
        const matrix = sumInvoicedByPartnerCurrency([
            { id: '1', partner: 'AAA, MAD', currency: 'EUR', amount: '300.00' },
            { id: '2', partner: 'AAA, MAD', currency: 'EUR', amount: '100.00', partnerShares: 'AAA=1' },
        ]);
        expect(matrix.partners).toEqual([
            { partner: 'AAA', amounts: { EUR: 200 } },
            { partner: 'MAD', amounts: { EUR: 200 } },
        ]);
    });
});

describe('system statistics', () => {
    it('leaves canceled invoices and drafts out of revenue', () => {
        expect(isSystemRevenueRow({ statusNote: 'Отменён' })).toBe(false);
        expect(isSystemRevenueRow({ statusNote: ' Черновик ' })).toBe(false);
        expect(isSystemRevenueRow({ statusNote: 'Оплачен' })).toBe(true);
        expect(isSystemRevenueRow({ statusNote: 'Выставлен' })).toBe(true);
        expect(isSystemRevenueRow({})).toBe(true);
    });

    it('keeps partner codes as the system gives them', () => {
        const matrix = sumInvoicedByPartnerCurrency([
            { id: '1', partner: 'VBG', currency: 'USD', amount: '100.00' },
            { id: '2', partner: 'VGB', currency: 'USD', amount: '50.00' },
            { id: '3', partner: 'VBG, MAD', currency: 'USD', amount: '100.00', partnerShares: 'VBG=0.25;MAD=0.75' },
        ]);
        expect(matrix.partners).toEqual([
            { partner: 'VBG', amounts: { USD: 125 } },
            { partner: 'MAD', amounts: { USD: 75 } },
            { partner: 'VGB', amounts: { USD: 50 } },
        ]);
    });
});

describe('splitSystemRowMoney', () => {
    it('splits the actual payment between partners by their team shares', () => {
        const row = { partner: 'AAA, NFH, SHMYU', partnerShares: 'AAA=0.7;NFH=0.15;SHMYU=0.15' };
        expect(splitSystemRowMoney(row, '8,001,900.00')).toEqual([
            { partner: 'AAA', amount: 5601330 },
            { partner: 'NFH', amount: 1200285 },
            { partner: 'SHMYU', amount: 1200285 },
        ]);
    });

    it('keeps the parts adding up to the cell', () => {
        const parts = splitSystemRowMoney({ partner: 'AAA, NFH, MAD' }, '100.00');
        expect(parts.map((part) => part.amount)).toEqual([33.34, 33.33, 33.33]);
    });

    it('leaves a single partner and empty cells alone', () => {
        expect(splitSystemRowMoney({ partner: 'NFH' }, '440.00')).toEqual([]);
        expect(splitSystemRowMoney({ partner: 'AAA, NFH' }, '')).toEqual([]);
    });
});

describe('formatAdvanceFeeLines', () => {
    it('aligns partner splits and a second amount after a semicolon', () => {
        expect(formatAdvanceFeeLines('MAD: 12 036 000\nVGB:8 952 000\nAAA: 8 070 000')).toEqual([
            { partner: 'MAD', amounts: ['12,036,000.00'] },
            { partner: 'VGB', amounts: ['8,952,000.00'] },
            { partner: 'AAA', amounts: ['8,070,000.00'] },
        ]);
        expect(formatAdvanceFeeLines('SHMYU: 5 305,10; 3 550.')).toEqual([
            { partner: 'SHMYU', amounts: ['5,305.10', '3,550.00'] },
        ]);
    });
});
