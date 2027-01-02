import type { InvoiceRegistryYearId } from './types';

/** From this year on every year has a manual and a system sheet; the server adds the new ones by itself. */
export const FIRST_ACTIVE_REGISTRY_YEAR = 2026;

const SYSTEM_RE = /^(\d{4})-system$/;

function isActiveYear(raw: string | undefined): boolean {
    return /^\d{4}$/.test(raw ?? '') && Number(raw) >= FIRST_ACTIVE_REGISTRY_YEAR;
}

/** «2027-system»: filled from the invoices. */
export function isSystemRegistryYear(id: string): boolean {
    return isActiveYear(SYSTEM_RE.exec(id)?.[1]);
}

/** «2026», «2027»…: a manual sheet saved row by row (older years are saved as a whole). */
export function isManualRegistryYear(id: string): boolean {
    return isActiveYear(id);
}

/** Calendar year of a sheet: «2027» for both «2027» and «2027-system». */
export function registryCalendarYear(id: string): string {
    return SYSTEM_RE.exec(id)?.[1] ?? id;
}

export function isInvoiceRegistryYearId(id: string): id is InvoiceRegistryYearId {
    return id === 'checklist' || /^20\d{2}$/.test(id) || isSystemRegistryYear(id);
}

export function currentRegistryYear(now: Date = new Date()): InvoiceRegistryYearId {
    return `${Math.max(now.getFullYear(), FIRST_ACTIVE_REGISTRY_YEAR)}`;
}
