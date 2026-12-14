import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInvoiceCoverLetterModel } from './invoiceCoverLetterModel';
import { applyCoverDocumentOverrides } from './invoiceDocumentOverrides';

/**
 * Счёт, который сохранили в предпросмотре и отправили, должен один в один попадать в реестр и карточку счёта.
 * Случай 14.12.2026: в письмо дописали «...adjustment amount ... deducted from ... the invoice for November 2026»,
 * в абзаце два раза «November» — реестр без признака ручной правки выкидывал абзац и показывал базовый текст.
 */
const edited = 'Herewith, we are sending the report or/and with the invoice on legal services rendered in November 2026 '
    + 'for the total amount of UZS 1,040,000.00. Please note that the adjustment amount of UZS 3,950,000 in respect of '
    + 'invoices No. KL-VLT-OS-28/3 and No. KL-VLT-OS-28/2 has been deducted from the total amount payable under the invoice for November 2026.';

const model = () => buildInvoiceCoverLetterModel({
    issueDateIso: '2026-12-14',
    billingPeriodIso: '2026-11-30',
    clientName: '"VOLTALIA TACHKENT" FE LLC',
    clientAddress: null,
    contactName: 'Carole Pontais',
    totalAmount: 1_040_000,
    currency: 'UZS',
});

describe('сохранённое письмо', () => {
    it('ручная правка (manual) сохраняется, даже если месяц упомянут дважды', () => {
        const out = applyCoverDocumentOverrides(model(), { invoiceParagraphOverride: edited }, { trusted: true });
        expect(out.invoiceParagraphOverride).toBe(edited);
    });
    it('без признака ручной правки — абзац выкидывается (так и терялась правка в реестре)', () => {
        const out = applyCoverDocumentOverrides(model(), { invoiceParagraphOverride: edited });
        expect(out.invoiceParagraphOverride ?? null).toBeNull();
    });
});

describe('все места, где собирается документ счёта, применяют сохранённые правки одинаково', () => {
    const files = [
        'src/pages/invoice-preview/ui/InvoicePreviewPage.tsx',
        'src/pages/time-tracking/lib/invoicePageShared.ts',
        'src/pages/time-tracking/ui/InvoiceDetailPage.tsx',
    ];
    it.each(files)('%s: письмо — с признаком ручной правки', (file) => {
        const src = readFileSync(resolve(process.cwd(), file), 'utf-8');
        const calls = src.match(/applyCoverDocumentOverrides\([\s\S]*?\);/g) ?? [];
        expect(calls.length).toBeGreaterThan(0);
        for (const call of calls)
            expect(call).toMatch(/trusted:/);
    });
    it.each(files.slice(1))('%s: отчёт по времени — через починку ставок', (file) => {
        const src = readFileSync(resolve(process.cwd(), file), 'utf-8');
        expect(src).not.toMatch(/timeReportPack:\s*doc\?\.timeReport\s*\?\?/);
        expect(src).toMatch(/repairSavedTimeReportRates\(doc\.timeReport\)/);
    });
});
