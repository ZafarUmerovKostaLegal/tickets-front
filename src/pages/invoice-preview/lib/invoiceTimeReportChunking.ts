import { emptyDetailRow, type InvoiceTimeReportDetailRow, trimTrailingEmptyDetailSlots } from './invoiceTimeReportModel';

export const TIME_REPORT_PDF_ROWS_MID_CHUNK = 24;

export const TIME_REPORT_PDF_ROWS_LAST_CHUNK = 16;

const LAST_SLACK = 3;

function textLines(text: string, charsPerLine: number): number {
    const parts = String(text ?? '').split(/\r?\n/);
    let count = 0;
    for (const part of parts) {
        const len = part.trim().length;
        count += len === 0 ? 1 : Math.ceil(len / charsPerLine);
    }
    return Math.max(1, count);
}

const DESCRIPTION_CHARS_PER_LINE = 17;
const TASK_CHARS_PER_LINE = 11;
const EXTRA_LINE_UNITS = 0.6;

function rowUnits(row: InvoiceTimeReportDetailRow, scale: number): number {
    const lines = Math.max(
        textLines(row.description, DESCRIPTION_CHARS_PER_LINE),
        textLines(row.task, TASK_CHARS_PER_LINE),
        1,
    );
    return (1 + (lines - 1) * EXTRA_LINE_UNITS) * scale;
}

function summaryReserveUnits(summaryRows: number): number {
    if (summaryRows <= 0)
        return 0;
    return 5 + summaryRows * 1.6;
}

function unitSum(units: readonly number[], from: number, count: number): number {
    let sum = 0;
    const end = Math.min(units.length, from + count);
    for (let i = from; i < end; i += 1)
        sum += units[i] ?? 0;
    return sum;
}

export function splitDetailRowsForPagedTimeReport(
    rows: readonly InvoiceTimeReportDetailRow[],
    options?: { summaryRows?: number; unitScale?: number },
): InvoiceTimeReportDetailRow[][] {
    const trimmed = trimTrailingEmptyDetailSlots(rows);
    if (trimmed.length === 0)
        return [[emptyDetailRow()]];

    const MID = TIME_REPORT_PDF_ROWS_MID_CHUNK;
    const LAST = TIME_REPORT_PDF_ROWS_LAST_CHUNK;
    const lastBudget = Math.max(4, LAST + LAST_SLACK - summaryReserveUnits(options?.summaryRows ?? 0));
    const n = trimmed.length;
    const scale = Math.max(1, options?.unitScale ?? 1);
    const units = trimmed.map((row) => rowUnits(row, scale));
    const totalUnits = unitSum(units, 0, n);

    if (n * scale <= LAST && totalUnits <= lastBudget)
        return [trimmed];

    const chunks: InvoiceTimeReportDetailRow[][] = [];
    let i = 0;

    while (i < n) {
        const remaining = n - i;
        const remainingUnits = unitSum(units, i, remaining);
        if (remaining <= lastBudget && remainingUnits <= lastBudget) {
            chunks.push(trimmed.slice(i));
            break;
        }

        let take = 0;
        while (take < remaining - 1 && unitSum(units, i, take + 1) <= MID)
            take += 1;
        take = Math.max(1, take);

        chunks.push(trimmed.slice(i, i + take));
        i += take;
    }

    return chunks;
}

/** Heights of the report as it will be printed, in CSS pixels. */
export type TimeReportMeasure = {
    rowHeights: readonly number[];
    /** Room for detail rows on the first and on every following page. */
    firstRoom: number;
    nextRoom: number;
    /** Extra height the totals, summary and expenses take on the last page. */
    tail: number;
};

/** Fills each page with as many measured rows as fit; null when the measure belongs to other rows. */
export function splitDetailRowsByMeasure(
    rows: readonly InvoiceTimeReportDetailRow[],
    measure: TimeReportMeasure | null,
): InvoiceTimeReportDetailRow[][] | null {
    const trimmed = trimTrailingEmptyDetailSlots(rows);
    if (!measure || trimmed.length === 0 || measure.rowHeights.length !== trimmed.length)
        return null;
    const chunks: InvoiceTimeReportDetailRow[][] = [];
    let i = 0;
    while (i < trimmed.length) {
        const room = chunks.length === 0 ? measure.firstRoom : measure.nextRoom;
        const remaining = trimmed.length - i;
        if (remaining === 1 || unitSum(measure.rowHeights, i, remaining) + measure.tail <= room) {
            chunks.push(trimmed.slice(i));
            break;
        }
        let take = 1;
        while (take < remaining - 1 && unitSum(measure.rowHeights, i, take + 1) <= room)
            take += 1;
        chunks.push(trimmed.slice(i, i + take));
        i += take;
    }
    return chunks;
}

/** Same pages as in the preview when their sizes are known, otherwise the estimated ones. */
export function timeReportChunksForExport(
    rows: readonly InvoiceTimeReportDetailRow[],
    sizes: readonly number[] | undefined,
): InvoiceTimeReportDetailRow[][] {
    const trimmed = trimTrailingEmptyDetailSlots(rows);
    if (!sizes?.length || trimmed.length === 0 || unitSum(sizes, 0, sizes.length) !== trimmed.length)
        return splitDetailRowsForPagedTimeReport(rows);
    let from = 0;
    return sizes.map((size) => trimmed.slice(from, from += size));
}

export function timeReportPagedChunkCount(rows: readonly InvoiceTimeReportDetailRow[]): number {
    return splitDetailRowsForPagedTimeReport(rows).length;
}
