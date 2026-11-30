import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { splitTextLines } from './buildInvoicePreviewPdf';

describe('splitTextLines', () => {
    it('переносит длинный код без пробелов, не выходя за ширину колонки', async () => {
        const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
        const text = 'cross-border advice: Uzbekistan [AO-UKEU_AOSHEARMAN.0094733.0000018.FID500651210]';
        const lines = splitTextLines(text, 180, 9, font);
        expect(lines.length).toBeGreaterThan(2);
        for (const line of lines)
            expect(font.widthOfTextAtSize(line, 9)).toBeLessThanOrEqual(180);
        expect(lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
        expect(lines.slice(1, -1).some((line) => /[._]$/.test(line))).toBe(true);
    });

    it('обычный текст переносится по словам', async () => {
        const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
        expect(splitTextLines('Banking Regulatory Advice', 1000, 9, font)).toEqual(['Banking Regulatory Advice']);
    });
});
