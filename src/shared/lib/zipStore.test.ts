import { describe, expect, it } from 'vitest';
import { buildZip, crc32, uniqueZipName } from './zipStore';

describe('zipStore', () => {
    it('computes the standard CRC-32', () => {
        expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    });

    it('keeps file names unique and safe', () => {
        const taken = new Set<string>();
        expect(uniqueZipName('Счёт 1/2.pdf', taken)).toBe('Счёт 1_2.pdf');
        expect(uniqueZipName('Счёт 1/2.pdf', taken)).toBe('Счёт 1_2 (2).pdf');
        expect(uniqueZipName('', taken)).toBe('file');
    });

    it('writes a stored zip with a central directory', async () => {
        const data = new TextEncoder().encode('%PDF-1.4');
        const blob = buildZip([{ name: 'а.pdf', data }, { name: 'b.pdf', data }]);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const view = new DataView(bytes.buffer);
        expect(view.getUint32(0, true)).toBe(0x04034b50);
        const end = bytes.length - 22;
        expect(view.getUint32(end, true)).toBe(0x06054b50);
        expect(view.getUint16(end + 10, true)).toBe(2);
        const centralOffset = view.getUint32(end + 16, true);
        expect(view.getUint32(centralOffset, true)).toBe(0x02014b50);
    });
});
