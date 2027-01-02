import { apiFetch } from '@shared/api';
import { reportsThrowIfNotOk } from './httpShared';
import type { InvoiceRegistryRow, InvoiceRegistryYearId, RegistryUsdSaveItem } from '../../model/invoiceRegistry';

export type InvoiceRegistryYearMeta = {
    id: InvoiceRegistryYearId;
    sheetName: string;
    mode: 'active' | 'archive' | 'system';
    rowCount: number;
    seedRevision?: string;
};

export type InvoiceRegistrySheetDto = {
    year: InvoiceRegistryYearId;
    sheetName: string;
    mode: 'active' | 'archive' | 'system';
    columns: Array<{ key: string; label: string; editor?: 'text' | 'status' }>;
    rows: InvoiceRegistryRow[];
    statuses?: string[];
};

export type InvoiceRegistryStatisticsDto = {
    year: string;
    invoicedByCurrency: Array<{ currency: string; invoiced: number }>;
    partnerMatrix: {
        currencies: string[];
        partners: Array<{ partner: string; amounts: Record<string, number> }>;
    };
};

export async function getInvoiceRegistryYears(): Promise<{
    years: InvoiceRegistryYearMeta[];
    seedRevision2026: string | null;
}> {
    const res = await apiFetch('/api/v1/time-tracking/invoice-registry/years');
    await reportsThrowIfNotOk(res);
    const data = await res.json() as { years?: InvoiceRegistryYearMeta[]; seedRevision2026?: string | null };
    return {
        years: Array.isArray(data.years) ? data.years : [],
        seedRevision2026: typeof data.seedRevision2026 === 'string' || data.seedRevision2026 === null
            ? (data.seedRevision2026 ?? null)
            : null,
    };
}

export async function getInvoiceRegistrySheet(year: InvoiceRegistryYearId, q?: string): Promise<InvoiceRegistrySheetDto> {
    const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}${qs}`);
    await reportsThrowIfNotOk(res);
    return res.json() as Promise<InvoiceRegistrySheetDto>;
}

export async function createInvoiceRegistryRow(year: InvoiceRegistryYearId, body: Partial<InvoiceRegistryRow>): Promise<InvoiceRegistryRow> {
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}/rows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    await reportsThrowIfNotOk(res);
    return res.json() as Promise<InvoiceRegistryRow>;
}

export async function patchInvoiceRegistryRow(
    year: InvoiceRegistryYearId,
    rowId: string,
    patch: Partial<InvoiceRegistryRow>,
): Promise<InvoiceRegistryRow> {
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}/rows/${encodeURIComponent(rowId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
    });
    await reportsThrowIfNotOk(res);
    return res.json() as Promise<InvoiceRegistryRow>;
}

export const MANUAL_2026_SEED_REVISION = 'manual-excel-2026-v1';

export async function replaceInvoiceRegistryRows(
    year: InvoiceRegistryYearId,
    rows: InvoiceRegistryRow[],
    opts?: { force?: boolean; seedRevision?: string },
): Promise<void> {
    const params = new URLSearchParams();
    if (opts?.force)
        params.set('force', 'true');
    if (opts?.seedRevision)
        params.set('seedRevision', opts.seedRevision);
    const query = params.toString();
    const qs = query ? `?${query}` : '';
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}/rows${qs}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
    });
    await reportsThrowIfNotOk(res);
}

export async function replaceInvoiceRegistryArchiveSheet(
    year: InvoiceRegistryYearId,
    rows: InvoiceRegistryRow[],
    opts?: { force?: boolean },
): Promise<void> {
    const qs = opts?.force ? '?force=true' : '';
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/archive/${encodeURIComponent(year)}${qs}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
    });
    await reportsThrowIfNotOk(res);
}

/** Client name for the registry only; an empty one brings back the name from the invoice. */
export async function saveInvoiceRegistryClientName(
    year: InvoiceRegistryYearId,
    invoiceIds: string[],
    name: string,
): Promise<void> {
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}/client-name`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceIds, name }),
    });
    await reportsThrowIfNotOk(res);
}

export async function saveInvoiceRegistryUsd(year: InvoiceRegistryYearId, items: RegistryUsdSaveItem[]): Promise<void> {
    for (let offset = 0; offset < items.length; offset += 100) {
        const chunk = items.slice(offset, offset + 100);
        const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/${encodeURIComponent(year)}/usd`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: chunk }),
        });
        await reportsThrowIfNotOk(res);
    }
}

export async function getInvoiceRegistryStatistics(year: InvoiceRegistryYearId | 'all'): Promise<InvoiceRegistryStatisticsDto> {
    const res = await apiFetch(`/api/v1/time-tracking/invoice-registry/statistics?year=${encodeURIComponent(year)}`);
    await reportsThrowIfNotOk(res);
    return res.json() as Promise<InvoiceRegistryStatisticsDto>;
}
