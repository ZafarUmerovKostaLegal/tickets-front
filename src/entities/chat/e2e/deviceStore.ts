import type { Identity } from './crypto';

/** Keys of this device in IndexedDB; every record belongs to one signed-in employee. */
const DB_NAME = 'kosta-daily-e2e';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
    dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB недоступна'));
    }).catch((error: unknown) => {
        dbPromise = null;
        throw error;
    });
    return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await openDb();
    return new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error ?? new Error('Не удалось сохранить ключ на устройстве'));
        tx.onabort = () => reject(tx.error ?? new Error('Не удалось сохранить ключ на устройстве'));
    });
}

export function loadIdentity(userId: number): Promise<Identity | undefined> {
    return run<Identity | undefined>('readonly', (store) => store.get(`identity:${userId}`));
}

export async function saveIdentity(userId: number, identity: Identity): Promise<void> {
    // Ask the browser not to clear the key when the disk runs low; it may refuse.
    void navigator.storage?.persist?.().catch(() => undefined);
    await run('readwrite', (store) => store.put(identity, `identity:${userId}`));
}

export async function deleteIdentity(userId: number): Promise<void> {
    await run('readwrite', (store) => store.delete(`identity:${userId}`));
}

/** Public key first seen for an owner ("12" for an employee, "company"); keys never change legitimately. */
export function loadPin(userId: number, owner: string): Promise<string | undefined> {
    return run<string | undefined>('readonly', (store) => store.get(`pin:${userId}:${owner}`));
}

export async function savePin(userId: number, owner: string, publicKey: string): Promise<void> {
    await run('readwrite', (store) => store.put(publicKey, `pin:${userId}:${owner}`));
}

/** Rooms once seen encrypted: this device never writes plain text there again. */
export async function isRoomMarkedEncrypted(userId: number, roomId: number): Promise<boolean> {
    return Boolean(await run<unknown>('readonly', (store) => store.get(`room:${userId}:${roomId}`)));
}

export async function markRoomEncrypted(userId: number, roomId: number): Promise<void> {
    await run('readwrite', (store) => store.put(true, `room:${userId}:${roomId}`));
}
