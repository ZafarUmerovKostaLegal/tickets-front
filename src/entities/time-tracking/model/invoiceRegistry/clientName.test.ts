import { describe, expect, it } from 'vitest';
import { clientFilterAfterRename, rowsOfSameClient, withRegistryClientName } from './clientName';
import type { InvoiceRegistryRow } from './types';

const row = (id: string, billedTo: string) => ({ id, billedTo }) as InvoiceRegistryRow;
const rows = [row('1', 'PHILIP MORRIS'), row('2', 'XCMG'), row('3', ' Philip Morris '), row('4', ''), row('5', '')];

describe('registry client names', () => {
    it('finds every row of the same client but never groups empty names', () => {
        expect(rowsOfSameClient(rows, rows[0]!).map((item) => item.id)).toEqual(['1', '3']);
        expect(rowsOfSameClient(rows, rows[3]!).map((item) => item.id)).toEqual(['4']);
    });

    it('remembers the original name through several renames and restores it', () => {
        const once = withRegistryClientName(rows[1]!, ' XCMG   Group ');
        expect(once).toEqual({ id: '2', billedTo: 'XCMG Group', billedToOriginal: 'XCMG' });
        const twice = withRegistryClientName(once, 'Third');
        expect(twice.billedToOriginal).toBe('XCMG');
        expect(withRegistryClientName(twice, '')).toEqual(rows[1]);
        expect(withRegistryClientName(twice, 'XCMG')).toEqual(rows[1]);
    });

    it('moves the client filter to the new name', () => {
        const renamed = [row('2', 'New')];
        expect([...clientFilterAfterRename(new Set(['XCMG', 'A']), 'XCMG', renamed, renamed)]).toEqual(['A', 'New']);
        expect([...clientFilterAfterRename(new Set(['XCMG']), 'XCMG', [...renamed, row('9', 'xcmg')], renamed)]).toEqual(['XCMG', 'New']);
        expect([...clientFilterAfterRename(new Set(), 'XCMG', renamed, renamed)]).toEqual([]);
    });
});
