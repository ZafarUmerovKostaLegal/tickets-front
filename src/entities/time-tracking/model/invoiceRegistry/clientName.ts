import type { InvoiceRegistryRow } from './types';

/** Names are the same when they differ only in letter case or spaces around, as in the client filter. */
export function registryClientKey(name: unknown): string {
    return String(name ?? '').trim().toLocaleLowerCase('ru');
}

export function rowsOfSameClient(rows: readonly InvoiceRegistryRow[], row: InvoiceRegistryRow): InvoiceRegistryRow[] {
    const key = registryClientKey(row.billedTo);
    return rows.filter((item) => item.id === row.id || (key !== '' && registryClientKey(item.billedTo) === key));
}

/** The row as the server will return it: an empty name brings back the one from the invoice. */
export function withRegistryClientName(row: InvoiceRegistryRow, name: string): InvoiceRegistryRow {
    const { billedToOriginal, ...rest } = row;
    const original = billedToOriginal ?? row.billedTo ?? '';
    const next = name.trim().replace(/\s+/g, ' ');
    return next && next !== original
        ? { ...rest, billedTo: next, billedToOriginal: original } as InvoiceRegistryRow
        : { ...rest, billedTo: original } as InvoiceRegistryRow;
}

/** Keep renamed rows visible when the table is filtered by the old name. */
export function clientFilterAfterRename(
    filter: ReadonlySet<string>,
    oldName: string,
    rows: readonly InvoiceRegistryRow[],
    renamed: readonly InvoiceRegistryRow[],
): Set<string> {
    const oldKey = registryClientKey(oldName);
    if (![...filter].some((name) => registryClientKey(name) === oldKey))
        return new Set(filter);
    const stillUsed = rows.some((row) => registryClientKey(row.billedTo) === oldKey);
    const next = new Set([...filter].filter((name) => stillUsed || registryClientKey(name) !== oldKey));
    for (const row of renamed) {
        const name = String(row.billedTo ?? '').trim();
        if (name && ![...next].some((item) => registryClientKey(item) === registryClientKey(name)))
            next.add(name);
    }
    return next;
}
