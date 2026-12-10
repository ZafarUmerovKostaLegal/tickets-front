import { describe, expect, it } from 'vitest';
import {
    splitDetailRowsForPagedTimeReport,
    TIME_REPORT_PDF_ROWS_LAST_CHUNK,
    TIME_REPORT_PDF_ROWS_MID_CHUNK,
} from './invoiceTimeReportChunking';
import type { InvoiceTimeReportDetailRow } from './invoiceTimeReportModel';

function row(id: string): InvoiceTimeReportDetailRow {
    return {
        date: id,
        initials: 'EB',
        task: '',
        description: `Row ${id}`,
        hours: '1:00',
        hourlyRate: '100,00',
        amount: '100,00',
    };
}

function chunkSizes(n: number): number[] {
    return splitDetailRowsForPagedTimeReport(Array.from({ length: n }, (_, i) => row(String(i + 1)))).map((c) => c.length);
}

describe('splitDetailRowsForPagedTimeReport', () => {
    it('keeps short reports on one page', () => {
        expect(chunkSizes(5)).toEqual([5]);
        expect(chunkSizes(8)).toEqual([8]);
        expect(chunkSizes(TIME_REPORT_PDF_ROWS_LAST_CHUNK)).toEqual([TIME_REPORT_PDF_ROWS_LAST_CHUNK]);
    });

    it('does not create sparse balanced pairs like [4,4]', () => {
        for (let n = 1; n <= TIME_REPORT_PDF_ROWS_LAST_CHUNK; n += 1)
            expect(chunkSizes(n)).toEqual([n]);
        expect(chunkSizes(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 1).length).toBeGreaterThanOrEqual(1);
        const over = chunkSizes(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 8);
        expect(over.reduce((a, b) => a + b, 0)).toBe(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 8);
        expect(over[over.length - 1]).toBeLessThanOrEqual(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 5);
    });

    it('fills pages to capacity instead of leaving them half empty', () => {
        expect(chunkSizes(19)).toEqual([19]);
        expect(chunkSizes(24)).toEqual([23, 1]);
        expect(chunkSizes(25)).toEqual([24, 1]);
        expect(chunkSizes(40)).toEqual([24, 16]);
    });

    it('respects mid-page capacity on longer reports', () => {
        const sizes = chunkSizes(55);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(55);
        for (let i = 0; i < sizes.length - 1; i += 1)
            expect(sizes[i]).toBeLessThanOrEqual(TIME_REPORT_PDF_ROWS_MID_CHUNK);
        expect(sizes[sizes.length - 1]).toBeLessThanOrEqual(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 5);
    });

    it('splits wrapped descriptions before they run into the footer', () => {
        const long = Array.from({ length: 12 }, (_, i) => ({
            ...row(String(i + 1)),
            description: 'Review of the registration with tax authorities issue and related correspondence with the client accountant and the lessor office',
        }));
        const sizes = splitDetailRowsForPagedTimeReport(long).map((c) => c.length);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(12);
        expect(sizes.length).toBeGreaterThan(1);
        expect(Math.max(...sizes)).toBeLessThan(12);
    });

    it('folds tiny penultimate pages into the last page', () => {
        expect(chunkSizes(TIME_REPORT_PDF_ROWS_LAST_CHUNK + 3)).toEqual([TIME_REPORT_PDF_ROWS_LAST_CHUNK + 3]);
    });

    it('counts descriptions by the real width of the narrow description column', () => {
        const wrapped = Array.from({ length: 14 }, (_, i) => ({
            ...row(String(i + 1)),
            task: 'Document Review',
            description: 'Updated Checklist of the Documents required for the Land DD (for the newly selected land plot)',
        }));
        const chunks = splitDetailRowsForPagedTimeReport(wrapped);
        expect(chunks.length).toBeGreaterThan(1);
        expect(chunks.flat()).toHaveLength(14);
        for (const chunk of chunks)
            expect(chunk.length).toBeLessThanOrEqual(8);
    });

    it('packs fewer rows per page when the measured layout asks for it', () => {
        const rows = Array.from({ length: 30 }, (_, i) => row(String(i + 1)));
        const normal = splitDetailRowsForPagedTimeReport(rows);
        const denser = splitDetailRowsForPagedTimeReport(rows, { unitScale: 1.5 });
        expect(denser.length).toBeGreaterThan(normal.length);
        expect(denser.flat()).toHaveLength(30);
    });
});
