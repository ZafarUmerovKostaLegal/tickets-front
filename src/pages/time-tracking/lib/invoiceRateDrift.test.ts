import { describe, expect, it } from 'vitest';
import type { HourlyRateRow, InvoiceLineDto } from '@entities/time-tracking';
import { collectInvoiceRateDrift } from './invoiceRateDrift';

const rate = (amount: number, currency = 'UZS', extra: Partial<HourlyRateRow> = {}): HourlyRateRow => ({
    id: `r${amount}`, auth_user_id: 7, rate_kind: 'billable', amount, currency, valid_from: '2026-01-01', valid_to: null,
    created_at: '2026-01-01T00:00:00Z', updated_at: null, applies_to_project_id: null, ...extra,
});

const line = (unitAmount: number, extra: Partial<InvoiceLineDto> = {}): InvoiceLineDto => ({
    id: 'l1', sortOrder: 0, lineKind: 'time', description: 'x', quantity: 0.08, unitAmount, lineTotal: 1.6,
    timeEntryId: 'te', expenseRequestId: null, timeEntryWorkDate: '2026-12-09', timeAuthorAuthUserId: 7, ...extra,
});

describe('collectInvoiceRateDrift', () => {
    it('reports a rate that changed after the invoice', () => {
        const drift = collectInvoiceRateDrift([line(20), line(20, { id: 'l2' })], new Map([[7, [rate(50)]]]), 'p', 'UZS', new Map([[7, 'Zafar Umerov']]));
        expect(drift).toEqual([{ authUserId: 7, name: 'Zafar Umerov', invoiceRate: 20, currentRate: 50, currency: 'UZS' }]);
    });

    it('stays quiet when rates match, currency differs or the line is not time', () => {
        expect(collectInvoiceRateDrift([line(50)], new Map([[7, [rate(50)]]]), 'p', 'UZS')).toEqual([]);
        expect(collectInvoiceRateDrift([line(20)], new Map([[7, [rate(50, 'USD')]]]), 'p', 'UZS')).toEqual([]);
        expect(collectInvoiceRateDrift([line(20, { lineKind: 'expense' })], new Map([[7, [rate(50)]]]), 'p', 'UZS')).toEqual([]);
        expect(collectInvoiceRateDrift([line(20, { timeAuthorAuthUserId: null })], new Map([[7, [rate(50)]]]), 'p', 'UZS')).toEqual([]);
    });

    it('prefers the project rate over the global one', () => {
        const rows = [rate(50), rate(20, 'UZS', { id: 'rp', applies_to_project_id: 'p' })];
        expect(collectInvoiceRateDrift([line(20)], new Map([[7, rows]]), 'p', 'UZS')).toEqual([]);
    });
});
