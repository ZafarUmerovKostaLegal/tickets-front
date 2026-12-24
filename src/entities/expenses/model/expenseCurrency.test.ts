import { describe, expect, it } from 'vitest';
import {
    computeAmountUzsForApi,
    computeUsdEquivalent,
    formatExchangeRate,
    parseExpenseMoney,
    roundMoney2, amountFromUzs, keptUzsForTypedAmount } from './expenseCurrency';

describe('expenseCurrency money helpers', () => {
    it('parseExpenseMoney strips spaces and accepts comma decimal', () => {
        expect(parseExpenseMoney('300 000')).toBe(300000);
        expect(parseExpenseMoney('24,93')).toBe(24.93);
    });

    it('roundMoney2 uses half-up', () => {
        expect(roundMoney2(299998.8945)).toBe(299998.89);
        expect(roundMoney2(299998.895)).toBe(299998.9);
        expect(roundMoney2(300000)).toBe(300000);
    });

    it('UZS amount 300000 is stored exactly (no USD round-trip)', () => {
        const rate = '12033.65';
        const uzs = computeAmountUzsForApi('UZS', '300000', rate, '');
        expect(uzs).toBe(300000);
        const usd = computeUsdEquivalent('UZS', '300000', rate, '');
        expect(usd).not.toBeNull();
        expect(roundMoney2(usd!)).toBe(24.93);
        const badRebuild = Math.round(roundMoney2(usd!) * parseExpenseMoney(rate));
        expect(badRebuild).toBe(299999);
        expect(uzs).not.toBe(badRebuild);
    });

    it('USD → UZS uses half-up to 2 dp without integer Math.round', () => {
        const rate = '12033.65';
        const uzs = computeAmountUzsForApi('USD', '24.93', rate, '');
        expect(uzs).toBe(299998.89);
    });

    it('formatExchangeRate keeps more than 2 decimals when present', () => {
        expect(formatExchangeRate(12033.654321)).toBe('12033.654321');
        expect(formatExchangeRate(12033.65)).toBe('12033.65');
    });
});

describe('keptUzsForTypedAmount', () => {
    it('keeps the sum typed in UZS while the dollar amount is the same', () => {
        expect(keptUzsForTypedAmount('4.14', 50000, 'USD', '12076.8', '')).toBe(50000);
        expect(keptUzsForTypedAmount('4.140', 50000, 'USD', '12076.8', '')).toBe(50000);
    });

    it('treats another amount as a new one', () => {
        expect(keptUzsForTypedAmount('4.1', 50000, 'USD', '12076.8', '')).toBeNull();
        expect(keptUzsForTypedAmount('5', 50000, 'USD', '12076.8', '')).toBeNull();
        expect(keptUzsForTypedAmount('4.14', null, 'USD', '12076.8', '')).toBeNull();
        expect(keptUzsForTypedAmount('', 50000, 'USD', '12076.8', '')).toBeNull();
    });

    it('works for other currencies through their rate to the dollar', () => {
        const shown = amountFromUzs(1_000_000, 'EUR', '12076.8', '0.92');
        expect(shown).toBe(76.18);
        expect(keptUzsForTypedAmount('76.18', 1_000_000, 'EUR', '12076.8', '0.92')).toBe(1_000_000);
    });
});
