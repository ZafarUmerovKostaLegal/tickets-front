import { describe, expect, it } from 'vitest';
import { getInvoiceRegistrySheet } from './columns';
import { hasInvoiceRegistrySeed, loadInvoiceRegistryRows } from './loadSeed';
import { currentRegistryYear, isInvoiceRegistryYearId, isManualRegistryYear, isSystemRegistryYear, registryCalendarYear } from './years';

describe('registry years', () => {
    it('tells manual, system and archive sheets apart', () => {
        expect(['2026', '2027', '2031'].every(isManualRegistryYear)).toBe(true);
        expect(['2025', '2027-system', 'checklist', ''].some(isManualRegistryYear)).toBe(false);
        expect(['2026-system', '2027-system'].every(isSystemRegistryYear)).toBe(true);
        expect(['2025-system', '2027', 'checklist'].some(isSystemRegistryYear)).toBe(false);
        expect(registryCalendarYear('2027-system')).toBe('2027');
        expect(isInvoiceRegistryYearId('2020')).toBe(true);
        expect(isInvoiceRegistryYearId('junk')).toBe(false);
    });

    it('opens the current year by default', () => {
        expect(currentRegistryYear(new Date(2027, 0, 2))).toBe('2027');
        expect(currentRegistryYear(new Date(2020, 0, 2))).toBe('2026');
    });

    it('gives a new year the same columns as 2026', () => {
        expect(getInvoiceRegistrySheet('2027')).toEqual({ ...getInvoiceRegistrySheet('2026'), year: '2027', sheetName: 'Инвойс 2027' });
        expect(getInvoiceRegistrySheet('2027-system').columns).toEqual(getInvoiceRegistrySheet('2026-system').columns);
        expect(getInvoiceRegistrySheet('2027-system').sheetName).toBe('2027 (система)');
    });

    it('has no Excel sheet to import for a new year', async () => {
        expect(hasInvoiceRegistrySeed('2026')).toBe(true);
        expect(hasInvoiceRegistrySeed('2027')).toBe(false);
        expect((await loadInvoiceRegistryRows('2027')).rows).toEqual([]);
    });
});
