import { describe, expect, it } from 'vitest';
import type { ReportSnapshot } from '../api';
import { loadExcelJS } from '@shared/lib/exceljsLoader';
import {
    buildPartnerConfirmedSnapshotExcel,
    type PartnerConfirmedExcelFallbackRow,
} from './exportPartnerConfirmedSnapshotExcel';

function fallbackRow(partial: Partial<PartnerConfirmedExcelFallbackRow> & Pick<PartnerConfirmedExcelFallbackRow, 'employeeName' | 'authUserId'>): PartnerConfirmedExcelFallbackRow {
    return {
        rowKind: 'entry',
        workDate: '2026-03-12',
        employeeInitials: '',
        employeePosition: 'Partner',
        taskName: 'Advice',
        note: '',
        hours: 7.08,
        billableHours: 7.08,
        billableRate: 350,
        amountToPay: 2327.48,
        isVoided: false,
        timeEntryId: `e-${partial.authUserId}`,
        ...partial,
    };
}

function previewSnapshot(): ReportSnapshot {
    return {
        id: 'preview-export',
        name: 'AMEA Power - AMEA BESS',
        reportType: 'time',
        groupBy: 'projects',
        filters: {},
        version: 1,
        createdByUserId: 0,
        createdAt: '2026-09-14T00:00:00.000Z',
        updatedAt: null,
        rowCount: 0,
    };
}

async function loadSheet(blob: Blob) {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const ws = wb.getWorksheet('Report');
    expect(ws).toBeTruthy();
    return ws!;
}

function rowWhere(ws: import('exceljs').Worksheet, col: number, value: unknown): number {
    let found = 0;
    ws.eachRow((row, rowNumber) => {
        if (!found && row.getCell(col).value === value)
            found = rowNumber;
    });
    return found;
}

describe('buildPartnerConfirmedSnapshotExcel summary rates', () => {
    it('writes the rates used in the report lines, not the position rate card', async () => {
        const { blob } = await buildPartnerConfirmedSnapshotExcel(previewSnapshot(), {
            preferPageRows: true,
            fallbackTimeRows: [
                fallbackRow({ employeeName: 'Azizbek Akhmadjonov', authUserId: 1, employeeInitials: 'AAA', billableRate: 350, amountToPay: 2327.48 }),
                fallbackRow({
                    employeeName: 'Kamila Djabbarova', authUserId: 3, employeeInitials: 'KSHD', employeePosition: 'Junior Associate',
                    hours: 29.15, billableHours: 29.15, billableRate: 118, amountToPay: 3439.70, timeEntryId: 'e-3',
                }),
            ],
            positionRateRows: [
                { position: 'Partner', rate: 1_200_000 },
                { position: 'Junior Associate', rate: 160 },
            ],
        });
        const ws = await loadSheet(blob);
        const header = rowWhere(ws, 5, 'Rate (USD)');
        expect(header).toBeGreaterThan(0);
        const azizbek = ws.getRow(header + 1);
        expect(azizbek.getCell(1).value).toBe('AAA');
        expect(azizbek.getCell(5).value).toBe(350);
        expect(azizbek.getCell(6).value).toBe(2327.48);
        const kamila = ws.getRow(header + 2);
        expect(kamila.getCell(1).value).toBe('KSHD');
        expect(kamila.getCell(5).value).toBe(118);
        expect(kamila.getCell(6).value).toEqual({ formula: `D${header + 2}*E${header + 2}` });

        const positions = rowWhere(ws, 1, 'Position');
        expect(ws.getRow(positions + 1).getCell(1).value).toBe('Partner');
        expect(ws.getRow(positions + 1).getCell(2).value).toBe(350);
        expect(ws.getRow(positions + 2).getCell(1).value).toBe('Junior Associate');
        expect(ws.getRow(positions + 2).getCell(2).value).toBe(118);
        expect(ws.getRow(positions + 3).getCell(1).value).not.toBe('Associate');
    });

    it('splits billable and non-billable hours and uses the report currency', async () => {
        const row = (id: string, hours: number, billable: number, rate: number, amount: number) => fallbackRow({
            employeeName: 'Zafar Umerov', authUserId: 7, employeeInitials: 'TEST', timeEntryId: id,
            hours, billableHours: billable, billableRate: rate, amountToPay: amount, workDate: '2026-12-09',
        });
        const { blob } = await buildPartnerConfirmedSnapshotExcel(previewSnapshot(), {
            preferPageRows: true,
            currency: 'UZS',
            fallbackTimeRows: [
                row('a', 0.13, 0, 0, 0),
                row('b', 0.15, 0, 0, 0),
                row('c', 0.08, 0.08, 10_000, 800),
                row('d', 0.05, 0, 0, 0),
                row('e', 0.03, 0, 0, 0),
                row('f', 0.02, 0, 0, 0),
            ],
            positionRateRows: [
                { position: 'Partner', rate: 1_200_000 },
                { position: 'Associate', rate: 1212 },
            ],
        });
        const ws = await loadSheet(blob);
        const header = rowWhere(ws, 5, 'Rate (UZS)');
        expect(header).toBeGreaterThan(0);
        const billed = ws.getRow(header + 1);
        expect(billed.getCell(4).value).toBe(0.08);
        expect(billed.getCell(5).value).toBe(10_000);
        expect(billed.getCell(6).value).toEqual({ formula: `D${header + 1}*E${header + 1}` });
        const unbilled = ws.getRow(header + 2);
        expect(unbilled.getCell(4).value).toBe(0.38);
        expect(unbilled.getCell(5).value).toBe(0);
        const total = ws.getRow(header + 3);
        expect(total.getCell(4).value).toEqual({ formula: `SUM(D${header + 1}:D${header + 2})` });

        const positions = rowWhere(ws, 1, 'Position');
        expect(ws.getRow(positions).getCell(2).value).toBe('Rate Per Hour (UZS)');
        expect(ws.getRow(positions + 1).getCell(1).value).toBe('Partner');
        expect(ws.getRow(positions + 1).getCell(2).value).toBe(10_000);
        expect(ws.getRow(positions + 2).getCell(1).value).not.toBe('Associate');
    });
});
