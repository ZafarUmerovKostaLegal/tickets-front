import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/api', () => ({ apiFetch: vi.fn() }));

import { readArchiveListing } from './legalHubTaskApi';

describe('readArchiveListing', () => {
    it('lists files with their folders and keeps the server index', () => {
        const listing = readArchiveListing({
            supported: true,
            entries: [
                { index: 0, path: 'Папка', dir: true, size: 0 },
                { index: 1, path: 'Папка/10.pdf', dir: false, size: 5 },
                { index: 2, path: 'Папка/2.pdf', dir: false, size: 7, encrypted: true },
                { index: 3, path: 'я.txt', dir: false, size: 1 },
                { index: 4, path: '__MACOSX/._x', dir: false, size: 1 },
            ],
        });
        expect(listing.problem).toBe('');
        expect(listing.entries).toEqual([
            { index: 3, name: 'я.txt', folder: '', size: 1, locked: false },
            { index: 2, name: '2.pdf', folder: 'Папка', size: 7, locked: true },
            { index: 1, name: '10.pdf', folder: 'Папка', size: 5, locked: false },
        ]);
    });

    it('passes on why an archive cannot be opened', () => {
        expect(readArchiveListing({ supported: false, reason: 'Архив защищён паролем' })).toEqual({ entries: [], problem: 'Архив защищён паролем' });
    });
});
