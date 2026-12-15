import { describeUserAgent } from '@shared/lib/userAgent';
import { ChatHttpError } from '../http';
import {
    DecryptError,
    deviceCommitment,
    deviceNumber,
    generateKeyPair,
    importIdentity,
    openFromDevice,
    randomBytes,
    sealForDevice,
    toBase64,
} from './crypto';
import { e2eGet, e2ePost } from './http';
import { adoptIdentity, deviceIdentity, getE2eSession, type E2eSession } from './session';

/**
 * Handing the key over to a new device of the same employee.
 *
 * The server only passes messages between the two devices, so it must not be able to put its own key
 * in place of the new device's. The new device first commits to its key and a random value, then the
 * old one answers with a random value, and only then the new one reveals what it committed to. The
 * number made of all three is shown on the new device and typed on the old one: a swapped key gives
 * a different number, and it cannot be tried out in advance.
 */
const POLL_MS = 2_000;
const MAX_TRIES = 3;

export type DeviceRequest = { id: number; label: string };

/** The other side said no, or too many wrong numbers were typed. */
export class DeviceDeclinedError extends Error {}

function thisDeviceLabel(): string {
    const { browser, os } = describeUserAgent(navigator.userAgent);
    return [browser, os].filter(Boolean).join(', ').slice(0, 60);
}

async function waitFor<T>(id: number, signal: AbortSignal, pick: (state: Record<string, unknown>) => T | null): Promise<T> {
    for (;;) {
        if (signal.aborted)
            throw new Error('Отменено');
        let state: Record<string, unknown> = {};
        try {
            state = await e2eGet(`/devices/${id}`);
        }
        catch (error) {
            // 404 is an expired request; a lost connection is worth another try.
            if (error instanceof ChatHttpError && error.status < 500)
                throw error;
        }
        if (state.declined === true)
            throw new DeviceDeclinedError('На другом устройстве запрос отклонили');
        const found = pick(state);
        if (found != null)
            return found;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
}

async function declineQuietly(id: number): Promise<void> {
    await e2ePost(`/devices/${id}/decline`).catch(() => undefined);
}

const filled = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** New device: ask the employee's other devices for the key. `onNumber` gets the digits to show. */
export async function requestKeyFromDevice(onNumber: (digits: string) => void, signal: AbortSignal): Promise<E2eSession> {
    const { userId } = await getE2eSession();
    const { publicKey, secret } = await generateKeyPair();
    const { privateKey } = await importIdentity(secret);
    const nonce = toBase64(randomBytes(32));
    if (signal.aborted)
        throw new Error('Отменено');
    const id = Number((await e2ePost('/devices', {
        commitment: await deviceCommitment(publicKey, nonce),
        label: thisDeviceLabel(),
    })).id);
    try {
        const helperNonce = await waitFor(id, signal, (state) => filled(state.helperNonce));
        await e2ePost(`/devices/${id}/reveal`, { requestKey: publicKey, nonce });
        onNumber(await deviceNumber(publicKey, nonce, helperNonce));
        const sealed = await waitFor(id, signal, (state) => filled(state.sealed));
        return await adoptIdentity(await importIdentity(await openFromDevice(privateKey, sealed, userId, id)));
    }
    catch (error) {
        await declineQuietly(id);
        throw error instanceof DecryptError ? new Error('Ключ пришёл повреждённым. Начните заново') : error;
    }
}

/** Old device: a request nobody has answered yet. */
export async function fetchWaitingDevice(): Promise<DeviceRequest | null> {
    if ((await getE2eSession()).phase !== 'ready')
        return null;
    const request = (await e2eGet('/devices/waiting')).request as DeviceRequest | null | undefined;
    return request ? { id: Number(request.id), label: String(request.label ?? '') } : null;
}

export function declineDevice(id: number): Promise<void> {
    return declineQuietly(id);
}

/**
 * Old device, after "yes, that is me": resolves once the new device shows its number. The returned
 * function checks the typed number and hands the key over; false means the number is wrong.
 */
export async function acceptDevice(id: number, signal: AbortSignal): Promise<(typed: string) => Promise<boolean>> {
    const { userId } = await getE2eSession();
    const identity = deviceIdentity();
    // Read before answering: the new device must be bound to its key before it learns our value.
    const { commitment } = await e2eGet(`/devices/${id}`);
    const nonce = toBase64(randomBytes(32));
    await e2ePost(`/devices/${id}/accept`, { nonce });
    const { requestKey, requestNonce } = await waitFor(id, signal, (state) => {
        const key = filled(state.requestKey);
        const value = filled(state.requestNonce);
        return key && value ? { requestKey: key, requestNonce: value } : null;
    });
    if (await deviceCommitment(requestKey, requestNonce) !== commitment) {
        await declineQuietly(id);
        throw new Error('Ключ нового устройства подменён. Сообщите администратору');
    }
    const expected = await deviceNumber(requestKey, requestNonce, nonce);
    let tries = 0;
    return async (typed) => {
        if (typed.replace(/\D/g, '') === expected.replace(/\D/g, '')) {
            await e2ePost(`/devices/${id}/approve`, { sealed: await sealForDevice(identity.secret, requestKey, userId, id) });
            return true;
        }
        tries += 1;
        if (tries >= MAX_TRIES) {
            await declineQuietly(id);
            throw new DeviceDeclinedError('Число не совпало три раза. Начните заново на новом устройстве');
        }
        return false;
    };
}
