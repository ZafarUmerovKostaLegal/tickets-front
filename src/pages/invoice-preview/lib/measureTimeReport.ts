import type { TimeReportMeasure } from './invoiceTimeReportChunking';

const A4_HEIGHT_PX = (297 * 96) / 25.4;
const SAFETY_PX = 2;

async function loadPrintFonts(text: string): Promise<void> {
    try {
        await Promise.all([400, 700, 800].map((weight) => document.fonts.load(`${weight} 11px Carlito`, text || 'A')));
    }
    catch {
        // The text is then measured with the fallback font.
    }
}

/**
 * Measures the report rendered twice in ``host``: the first page holds every row and the last-page
 * sections, the second is a continuation page (its heading may be taller).
 */
export async function measureTimeReport(host: HTMLElement): Promise<TimeReportMeasure | null> {
    await loadPrintFonts(host.textContent ?? '');
    const [full, next] = Array.from(host.querySelectorAll<HTMLElement>('.tt-inv-a4-page--timerpt'));
    const report = full?.querySelector<HTMLElement>('.tt-inv-tr');
    const table = report?.querySelector<HTMLTableElement>('.tt-inv-tr__table-wrap > table');
    const footer = report?.querySelector<HTMLElement>(':scope > footer');
    const lastSection = footer?.previousElementSibling;
    const rows = Array.from(table?.tBodies[0]?.rows ?? []);
    const nextRow = next?.querySelector<HTMLTableElement>('.tt-inv-tr__table-wrap > table')?.tBodies[0]?.rows[0];
    if (!full || !next || !report || !table?.parentElement || !lastSection || !nextRow || rows.length === 0)
        return null;

    const tops = rows.map((row) => row.getBoundingClientRect().top);
    const rowsBottom = rows[rows.length - 1]!.getBoundingClientRect().bottom;
    const paddingBottom = Number.parseFloat(getComputedStyle(report).paddingBottom) || 0;
    const gapBelowTable = Number.parseFloat(getComputedStyle(table.parentElement).marginBottom) || 0;
    const room = (page: HTMLElement, firstRow: HTMLElement) =>
        A4_HEIGHT_PX - SAFETY_PX - paddingBottom - gapBelowTable
        - (firstRow.getBoundingClientRect().top - page.getBoundingClientRect().top);

    return {
        rowHeights: tops.map((top, i) => (tops[i + 1] ?? rowsBottom) - top),
        firstRoom: room(full, rows[0]!),
        nextRoom: room(next, nextRow),
        // Both the detail table and the last section keep the same gap below, so it cancels out.
        tail: lastSection.getBoundingClientRect().bottom - rowsBottom,
    };
}
