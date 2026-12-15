import { ChatHttpError } from '../http';
import {
    cipherEpoch,
    cryptoSupported,
    generateKeyPair,
    importIdentity,
    newRecoveryCode,
    openRoomKey,
    openWithCode,
    openWithCompany,
    randomBytes,
    readCompanyKeyFile,
    roomKeyFrom,
    sealForCompany,
    sealRoomKey,
    sealWithCode,
    type Identity,
    type RoomKey,
} from './crypto';
import * as device from './deviceStore';
import { e2eGet, e2ePost } from './http';

const ROOM_STATE_TTL_MS = 30_000;
const SHARE_BATCH = 500;
const MISSING_KEY_RETRY_MS = 5_000;

/**
 * off         - no company key yet, every chat works as before
 * unsupported - this browser has no WebCrypto or IndexedDB
 * setup       - the employee has no key pair yet; it is created by itself (see handleE2eUpdate)
 * locked      - the key pair exists, but this device has to get it from another one or with a code
 * ready       - the device can read and write encrypted chats
 */
export type E2ePhase = 'off' | 'unsupported' | 'setup' | 'locked' | 'ready';

export type E2eSession = {
    phase: E2ePhase;
    userId: number;
    canManage: boolean;
    companyKey: string | null;
    publicKey: string | null;
    backup: string | null;
};

export type E2eRoomState = {
    supported: boolean;
    epoch: number;
    stale: boolean;
    members: { userId: number; publicKey: string | null }[];
};

export type ActiveRoomKey = { epoch: number; key: CryptoKey; authorId: number };

type SealedRoomKey = { roomId: number; epoch: number; senderId: number; senderKey: string; wrapped: string };
type MissingShare = { roomId: number; epoch: number; userId: number; publicKey: string };

let sessionPromise: Promise<E2eSession> | null = null;
let identity: Identity | null = null;
let syncPromise: Promise<void> | null = null;
const sealedKeys = new Map<string, SealedRoomKey>();
const openKeys = new Map<string, Promise<RoomKey>>();
const missedAt = new Map<string, number>();
const roomStates = new Map<number, { at: number; state: Promise<E2eRoomState> }>();
const listeners = new Set<() => void>();

const keyId = (roomId: number, epoch: number) => `${roomId}:${epoch}`;

/** Called when messages that could not be read before may be readable now. */
export function subscribeE2e(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function notify(): void {
    for (const listener of [...listeners])
        listener();
}

export function resetE2eSession(): void {
    sessionPromise = null;
    identity = null;
    syncPromise = null;
    sealedKeys.clear();
    openKeys.clear();
    missedAt.clear();
    roomStates.clear();
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** A key differing from the one seen first means it was swapped: keys are never reissued. */
async function checkPin(userId: number, owner: string, publicKey: string): Promise<void> {
    const pinned = await device.loadPin(userId, owner);
    if (!pinned)
        await device.savePin(userId, owner, publicKey);
    else if (pinned !== publicKey)
        throw new Error(owner === 'company'
            ? 'Ключ компании на сервере подменён. Сообщите администратору'
            : 'Ключ шифрования собеседника подменён. Сообщите администратору');
}

async function fetchSession(): Promise<E2eSession> {
    let raw: Record<string, unknown>;
    try {
        raw = await e2eGet('/status');
    }
    catch (error) {
        // A server without encryption yet.
        if (error instanceof ChatHttpError && error.status === 404)
            raw = {};
        else
            throw error;
    }
    const session: E2eSession = {
        phase: 'off',
        userId: Number(raw.userId) || 0,
        canManage: raw.canManage === true,
        companyKey: text(raw.companyKey),
        publicKey: text(raw.publicKey),
        backup: text(raw.backup),
    };
    if (!session.userId || !session.companyKey)
        return session;
    if (!cryptoSupported())
        return { ...session, phase: 'unsupported' };
    await checkPin(session.userId, 'company', session.companyKey);
    if (!session.publicKey)
        return { ...session, phase: 'setup' };
    await checkPin(session.userId, String(session.userId), session.publicKey);
    const stored = await device.loadIdentity(session.userId);
    if (stored?.publicKey !== session.publicKey)
        return { ...session, phase: 'locked' };
    identity = stored;
    return { ...session, phase: 'ready' };
}

/** The key of this device; only while the phase is `ready`. */
export function deviceIdentity(): Identity {
    if (!identity)
        throw new Error('На этом устройстве нет ключа');
    return identity;
}

export function getE2eSession(): Promise<E2eSession> {
    sessionPromise ??= fetchSession().catch((error: unknown) => {
        sessionPromise = null;
        throw error;
    });
    return sessionPromise;
}

async function restartSession(): Promise<E2eSession> {
    resetE2eSession();
    const session = await getE2eSession();
    if (session.phase === 'ready')
        await syncRoomKeys();
    notify();
    return session;
}

async function openSealedRoomKey(sealed: SealedRoomKey, session: E2eSession): Promise<RoomKey> {
    await checkPin(session.userId, String(sealed.senderId), sealed.senderKey);
    return roomKeyFrom(await openRoomKey(identity!.privateKey, sealed.wrapped, sealed.senderKey, {
        roomId: sealed.roomId,
        epoch: sealed.epoch,
        senderId: sealed.senderId,
        recipientId: session.userId,
    }));
}

async function storedRoomKey(roomId: number, epoch: number, session: E2eSession): Promise<RoomKey | null> {
    const id = keyId(roomId, epoch);
    const sealed = sealedKeys.get(id);
    if (!openKeys.has(id) && sealed)
        openKeys.set(id, openSealedRoomKey(sealed, session));
    try {
        return await openKeys.get(id) ?? null;
    }
    catch {
        openKeys.delete(id);
        return null;
    }
}

/** Give fellow members the keys they are still waiting for, e.g. after they set up encryption. */
async function shareMissingKeys(missing: MissingShare[], session: E2eSession): Promise<number> {
    const items: { roomId: number; epoch: number; userId: number; wrapped: string }[] = [];
    for (const item of missing) {
        const roomKey = await storedRoomKey(item.roomId, item.epoch, session);
        if (!roomKey)
            continue;
        try {
            await checkPin(session.userId, String(item.userId), item.publicKey);
        }
        catch {
            continue;
        }
        items.push({
            roomId: item.roomId,
            epoch: item.epoch,
            userId: item.userId,
            wrapped: await sealRoomKey(roomKey.raw, identity!.privateKey, item.publicKey, {
                roomId: item.roomId,
                epoch: item.epoch,
                senderId: session.userId,
                recipientId: item.userId,
            }),
        });
    }
    if (items.length > 0)
        await e2ePost('/shares', { items });
    return items.length;
}

async function runSync(): Promise<void> {
    const session = await getE2eSession();
    if (session.phase !== 'ready')
        return;
    const raw = await e2eGet('/sync');
    let gained = false;
    for (const item of (Array.isArray(raw.keys) ? raw.keys : []) as SealedRoomKey[]) {
        const id = keyId(item.roomId, item.epoch);
        if (sealedKeys.has(id))
            continue;
        sealedKeys.set(id, item);
        gained = true;
    }
    if (gained)
        notify();
    const missing = (Array.isArray(raw.missing) ? raw.missing : []) as MissingShare[];
    const shared = await shareMissingKeys(missing, session);
    if (missing.length >= SHARE_BATCH && shared > 0)
        await runSync();
}

export function syncRoomKeys(): Promise<void> {
    syncPromise ??= runSync().finally(() => {
        syncPromise = null;
    });
    return syncPromise;
}

/** Someone got a key, a room key changed, the members did, or encryption was turned on for the company. */
export async function handleE2eUpdate(): Promise<void> {
    roomStates.clear();
    missedAt.clear();
    const known = sessionPromise !== null;
    let { phase } = await getE2eSession();
    if (known && (phase === 'off' || phase === 'locked'))
        ({ phase } = await restartSession());
    if (phase === 'setup')
        await createIdentity();
    else
        await syncRoomKeys();
}

async function findRoomKey(roomId: number, epoch: number, session: E2eSession): Promise<RoomKey | null> {
    const known = await storedRoomKey(roomId, epoch, session);
    if (known)
        return known;
    const id = keyId(roomId, epoch);
    // A page of messages asks for the same key at once: all of them wait for the request already running.
    if (!syncPromise && Date.now() - (missedAt.get(id) ?? 0) < MISSING_KEY_RETRY_MS)
        return null;
    missedAt.set(id, Date.now());
    await syncRoomKeys().catch(() => undefined);
    return storedRoomKey(roomId, epoch, session);
}

export type ReadKey = { key: CryptoKey } | { problem: 'locked' | 'missing' | 'unsupported' };

export async function keyForCipher(roomId: number, cipher: string): Promise<ReadKey> {
    const session = await getE2eSession();
    if (session.phase === 'unsupported')
        return { problem: 'unsupported' };
    if (session.phase !== 'ready')
        return { problem: 'locked' };
    const found = await findRoomKey(roomId, cipherEpoch(cipher), session);
    return found ? { key: found.key } : { problem: 'missing' };
}

export function fetchE2eRoomState(roomId: number, fresh = false): Promise<E2eRoomState> {
    const cached = roomStates.get(roomId);
    if (!fresh && cached && Date.now() - cached.at < ROOM_STATE_TTL_MS)
        return cached.state;
    const state = e2eGet(`/rooms/${roomId}`).then((raw): E2eRoomState => ({
        supported: raw.supported === true,
        epoch: Number(raw.epoch) || 0,
        stale: raw.stale === true,
        members: Array.isArray(raw.members) ? raw.members as E2eRoomState['members'] : [],
    }));
    roomStates.set(roomId, { at: Date.now(), state });
    state.catch(() => roomStates.delete(roomId));
    return state;
}

async function createEpoch(roomId: number, state: E2eRoomState, session: E2eSession): Promise<ActiveRoomKey> {
    const epoch = state.epoch + 1;
    const raw = randomBytes(32);
    const keys: { userId: number; wrapped: string }[] = [];
    for (const member of state.members) {
        if (!member.publicKey)
            continue;
        await checkPin(session.userId, String(member.userId), member.publicKey);
        keys.push({
            userId: member.userId,
            wrapped: await sealRoomKey(raw, identity!.privateKey, member.publicKey, {
                roomId,
                epoch,
                senderId: session.userId,
                recipientId: member.userId,
            }),
        });
    }
    await e2ePost(`/rooms/${roomId}/epochs`, { epoch, keys });
    await device.markRoomEncrypted(session.userId, roomId);
    const roomKey = await roomKeyFrom(raw);
    openKeys.set(keyId(roomId, epoch), Promise.resolve(roomKey));
    roomStates.delete(roomId);
    return { epoch, key: roomKey.key, authorId: session.userId };
}

const PHASE_ERRORS: Partial<Record<E2ePhase, string>> = {
    off: 'Сервер не подтвердил шифрование этого чата. Сообщение не отправлено',
    unsupported: 'Чат зашифрован, а это устройство не поддерживает шифрование. Откройте чат в браузере',
    setup: 'Чат зашифрован, а ваш ключ ещё создаётся. Попробуйте через минуту',
    locked: 'Чат зашифрован. Подтвердите это устройство, чтобы писать в него',
};

/** Key to write with, or null when the room is still a plain one. */
async function activeRoomKey(roomId: number, turnOn: boolean, fresh: boolean): Promise<ActiveRoomKey | null> {
    const session = await getE2eSession();
    const { phase, userId } = session;
    const marked = userId > 0 && cryptoSupported() && await device.isRoomMarkedEncrypted(userId, roomId);
    if (phase === 'off') {
        if (marked)
            throw new Error(PHASE_ERRORS.off);
        return null;
    }
    const state = await fetchE2eRoomState(roomId, fresh);
    if (state.epoch === 0) {
        if (marked)
            throw new Error(PHASE_ERRORS.off);
        const everyoneReady = state.members.every((member) => member.publicKey);
        if (!state.supported || phase !== 'ready' || (!everyoneReady && !turnOn))
            return null;
        return createEpoch(roomId, state, session);
    }
    if (phase !== 'ready')
        throw new Error(PHASE_ERRORS[phase]);
    if (!marked)
        await device.markRoomEncrypted(userId, roomId);
    const current = state.stale ? null : await findRoomKey(roomId, state.epoch, session);
    // Without the current key (a newcomer whose colleagues are offline) a new one is started.
    return current
        ? { epoch: state.epoch, key: current.key, authorId: userId }
        : createEpoch(roomId, state, session);
}

/** Run a write with the right key; a 409 means the key or the members changed meanwhile. */
export async function withRoomKey<T>(
    roomId: number,
    write: (active: ActiveRoomKey | null) => Promise<T>,
    turnOn = false,
): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
        try {
            return await write(await activeRoomKey(roomId, turnOn, attempt > 0));
        }
        catch (error) {
            if (attempt >= 2 || !(error instanceof ChatHttpError) || error.status !== 409)
                throw error;
        }
    }
}

export async function turnOnRoomEncryption(roomId: number): Promise<void> {
    const active = await withRoomKey(roomId, (key) => Promise.resolve(key), true);
    if (!active)
        throw new Error('Не удалось включить шифрование');
}

// --- Setting up, unlocking, recovery ---

/** Only one tab at a time: two tabs opened together must not create two keys. */
function exclusively<T>(action: () => Promise<T>): Promise<T> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks as LockManager | undefined;
    return locks ? locks.request('kosta-daily-e2e-identity', action) as Promise<T> : action();
}

/** Create the employee's key pair on first use. Nothing is asked: the company key can always restore it. */
export function createIdentity(): Promise<E2eSession> {
    return exclusively(async () => {
        const session = await restartSession();
        if (session.phase !== 'setup' || !session.companyKey)
            return session;
        const { userId, companyKey } = session;
        // Saved before it is sent: if the answer gets lost, the key is not. A key left from such an attempt is reused.
        let own = await device.loadIdentity(userId);
        if (!own) {
            own = await importIdentity((await generateKeyPair()).secret);
            await device.saveIdentity(userId, own);
        }
        try {
            await e2ePost('/me', { publicKey: own.publicKey, escrow: await sealForCompany(own.secret, companyKey, userId) });
        }
        catch (error) {
            // Another device was first: this one becomes `locked` and asks that device.
            if (!(error instanceof ChatHttpError) || error.status !== 409)
                throw error;
        }
        return restartSession();
    });
}

/** Keep a key received from another device or opened with a code. */
export async function adoptIdentity(received: Identity): Promise<E2eSession> {
    const session = await getE2eSession();
    if (received.publicKey !== session.publicKey)
        throw new Error('Получен другой ключ. Сообщите администратору');
    await device.saveIdentity(session.userId, received);
    return restartSession();
}

export type RecoveryCodeDraft = { code: string; save: () => Promise<E2eSession> };

/** An optional code for the case when no other device is left; an earlier code stops working. */
export async function draftRecoveryCode(): Promise<RecoveryCodeDraft> {
    const { userId } = await getE2eSession();
    const code = newRecoveryCode();
    const backup = await sealWithCode(deviceIdentity().secret, code, userId);
    return {
        code,
        save: async () => {
            await e2ePost('/me/backup', { backup });
            return restartSession();
        },
    };
}

export async function unlockWithCode(code: string): Promise<E2eSession> {
    // The administrator may have issued a code while this page was open.
    const { backup, userId } = await restartSession();
    if (!backup)
        throw new Error('Для вас ещё нет кода. Попросите администратора выдать его');
    let opened: Identity;
    try {
        opened = await importIdentity(await openWithCode(backup, code, userId));
    }
    catch {
        throw new Error('Код не подходит. Проверьте его и попробуйте ещё раз');
    }
    return adoptIdentity(opened);
}

export async function forgetThisDevice(): Promise<E2eSession> {
    const session = await getE2eSession();
    await device.deleteIdentity(session.userId);
    return restartSession();
}

export async function draftCompanyKey(): Promise<{ publicKey: string; secret: Uint8Array<ArrayBuffer> }> {
    if (!cryptoSupported())
        throw new Error('Этот браузер не поддерживает шифрование');
    return generateKeyPair();
}

export async function registerCompanyKey(publicKey: string): Promise<E2eSession> {
    await e2ePost('/company-key', { publicKey });
    return restartSession();
}

export async function fetchUsersWithKeys(): Promise<number[]> {
    const raw = await e2eGet('/users');
    return Array.isArray(raw.userIds) ? raw.userIds.map(Number) : [];
}

/** Open an employee's key with the company key and seal it with a fresh recovery code. */
export async function reissueRecoveryCode(userId: number, companyFile: string): Promise<string> {
    const session = await getE2eSession();
    const company = await readCompanyKeyFile(companyFile);
    if (company.publicKey !== session.companyKey)
        throw new Error('Этот файл не от текущего ключа компании');
    const raw = await e2eGet(`/users/${userId}/escrow`);
    const secret = await openWithCompany(company.privateKey, String(raw.escrow ?? ''), userId);
    if ((await importIdentity(secret)).publicKey !== raw.publicKey)
        throw new Error('Ключ сотрудника не совпадает с сохранённой копией');
    const code = newRecoveryCode();
    await e2ePost(`/users/${userId}/backup`, { backup: await sealWithCode(secret, code, userId) });
    return code;
}
