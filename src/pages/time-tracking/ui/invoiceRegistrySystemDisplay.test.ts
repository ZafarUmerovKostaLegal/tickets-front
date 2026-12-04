import { describe, expect, it } from 'vitest';
import { formatSystemRegistryDate, systemRegistryDisplayValue } from './InvoiceRegistryPanel';

describe('2026 system registry display', () => {
    it('shows ISO dates as day-month-year and leaves other text alone', () => {
        expect(formatSystemRegistryDate('2026-03-07')).toBe('07-03-2026');
        expect(formatSystemRegistryDate('')).toBe('');
        expect(formatSystemRegistryDate('по договорённости')).toBe('по договорённости');
        expect(systemRegistryDisplayValue('dueOrPayment', '2026-12-31')).toBe('31-12-2026');
        expect(systemRegistryDisplayValue('clientNumber', '2026-12-31')).toBe('2026-12-31');
    });

    it('puts every partner on its own line', () => {
        expect(systemRegistryDisplayValue('partner', 'AA, VG,ShYu')).toBe('AA\nVG\nShYu');
        expect(systemRegistryDisplayValue('partner', '')).toBe('');
    });
});
