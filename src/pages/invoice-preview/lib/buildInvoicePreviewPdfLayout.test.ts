import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InvoiceCoverLetterModel } from './invoiceCoverLetterModel';
import { emptyDetailRow, emptyInvoiceTimeReportPack, type InvoiceTimeReportPack } from './invoiceTimeReportModel';
import { layoutTimeReportPagesForTests } from './buildInvoicePreviewPdf';

const require = createRequire(import.meta.url);
const fontPath = (name: string) => require.resolve(`dejavu-fonts-ttf/ttf/${name}`);

const model = {
    coverLanguage: 'en',
    servicesMonthYear: 'November 2026',
    totalFormatted: 'UZS 14,712,000.00',
} as unknown as InvoiceCoverLetterModel;

function pack(details: number, expenses: number): InvoiceTimeReportPack {
    const base = emptyInvoiceTimeReportPack('UZS');
    return {
        ...base,
        detailSlots: Array.from({ length: details }, (_, i) => ({
            ...emptyDetailRow(),
            date: '24.11.2026',
            initials: 'ADA',
            task: 'Visa',
            description: `Detail ${i + 1}: prepared and filed the documents for the work permit of the General Director`,
            hours: '0,50',
            hourlyRate: 'UZS 1,400,000.00',
            amount: `UZS 700,${String(i).padStart(3, '0')}.00`,
        })),
        expenseSlots: Array.from({ length: expenses }, (_, i) => ({
            ...emptyDetailRow(),
            date: '24.11.2026',
            description: `Expense ${i + 1}: payment of state fee for a visa to the Ministry of Foreign Affairs for the General Director of EDF-ICA LLC`,
            amount: `UZS 60,${String(i).padStart(3, '0')}.65`,
        })),
        summarySlots: [
            { initials: 'ALAA', name: 'Aliye Ablyalimova', title: 'Senior Associate', hours: '0,46', hourlyRate: 'UZS 3,100,000.00', totalPrice: 'UZS 1,426,000.00' },
            { initials: 'ADA', name: 'Alina Abdullaeva', title: 'Junior Associate', hours: '9,49', hourlyRate: 'UZS 1,400,000.00', totalPrice: 'UZS 13,286,000.00' },
        ],
        detailTotalHoursDisplay: '9,95',
        detailTotalAmountDisplay: 'UZS 14,712,000.00',
        expenseTotalAmountDisplay: 'UZS 1,200,293.00',
        summaryGrandHoursDisplay: '9,95',
        summaryGrandAmountDisplay: 'UZS 14,712,000.00',
    };
}

async function layout(details: number, expenses: number) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(readFileSync(fontPath('DejaVuSans.ttf')), { subset: true });
    const fontBold = await doc.embedFont(readFileSync(fontPath('DejaVuSans-Bold.ttf')), { subset: true });
    const drawn: { page: number; text: string; x: number; y: number; size: number; width: number }[] = [];
    const original = PDFPage.prototype.drawText;
    let current = -1;
    vi.spyOn(PDFPage.prototype, 'drawText').mockImplementation(function (this: PDFPage, text, options) {
        const f = options?.font ?? font;
        const size = options?.size ?? 9;
        drawn.push({ page: current, text, x: options?.x ?? 0, y: options?.y ?? 0, size, width: f.widthOfTextAtSize(text, size) });
        return original.call(this, text, options);
    });
    const addPage = doc.addPage.bind(doc);
    vi.spyOn(doc, 'addPage').mockImplementation((...args: Parameters<PDFDocument['addPage']>) => {
        current += 1;
        return addPage(...args);
    });
    const result = layoutTimeReportPagesForTests(doc, model, pack(details, expenses), font, fontBold);
    return { ...result, drawn };
}

afterEach(() => vi.restoreAllMocks());

describe('time report PDF layout', () => {
    it.each([
        [3, 2],
        [12, 2],
        [3, 25],
        [30, 40],
        [0, 6],
    ])('%i detail rows and %i expenses: every row once, nothing under the footer', async (details, expenses) => {
        const { plans, drawn, bodyBottomLimit } = await layout(details, expenses);
        const texts = drawn.map((d) => d.text);

        for (let i = 0; i < details; i++)
            expect(texts.filter((t) => t.endsWith(`700,${String(i).padStart(3, '0')}.00`)), `detail ${i + 1}`).toHaveLength(1);
        for (let i = 0; i < expenses; i++)
            expect(texts.filter((t) => t.endsWith(`60,${String(i).padStart(3, '0')}.65`)), `expense ${i + 1}`).toHaveLength(1);

        const ranges = plans.filter((p) => p.expenseTo !== undefined).map((p) => [p.expenseFrom!, p.expenseTo!]);
        expect(ranges.flatMap(([a, b]) => Array.from({ length: b - a }, (_, k) => a + k))).toEqual(Array.from({ length: expenses }, (_, k) => k));
        expect(plans.filter((p) => p.showExpenseTotal)).toHaveLength(expenses > 0 ? 1 : 0);

        const pageTags = new Set(plans.map((_, i) => String(2 + i)));
        const underFooter = drawn.filter((d) => d.y < bodyBottomLimit && !pageTags.has(d.text));
        expect(underFooter).toEqual([]);
    });

    it('money in the summary is never cut or split inside a number', async () => {
        const { drawn } = await layout(3, 2);
        for (const value of ['UZS 13,286,000.00', 'UZS 1,426,000.00', 'UZS 3,100,000.00', 'UZS 14,712,000.00'])
            expect(drawn.some((d) => d.text === value), value).toBe(true);
        expect(drawn.some((d) => d.text.includes('…'))).toBe(false);
        for (const title of ['Initials', 'Name', 'Title', 'Hours', 'Hourly rate', 'Total price (UZS)'])
            expect(drawn.find((d) => d.text === title)?.size, title).toBe(9);
    });
});
