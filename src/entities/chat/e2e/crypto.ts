/**
 * Primitives of end-to-end encryption, on the browser's WebCrypto only.
 *
 * Each employee has one P-256 key pair. A room has a random AES-256 key per epoch, sealed to every
 * member separately. The private key is stored on the server only in sealed form: once with the
 * employee's recovery code, once for the company key.
 */
type Bytes = Uint8Array<ArrayBuffer>;

/** `secret` is the same private key in a form that can be handed to the employee's next device. */
export type Identity = {
    publicKey: string;
    privateKey: CryptoKey;
    secret: Bytes;
};

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const PUBLIC_KEY_BYTES = 65;
const IV_BYTES = 12;
const CIPHER_PREFIX = 'e2e1';

export class DecryptError extends Error {}

export function cryptoSupported(): boolean {
    return typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined' && typeof indexedDB !== 'undefined';
}

export function randomBytes(length: number): Bytes {
    return crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64(bytes: Uint8Array): string {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}

export function fromBase64(value: string): Bytes {
    const text = atob(value);
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++)
        out[i] = text.charCodeAt(i);
    return out;
}

function utf8(value: string): Bytes {
    return new Uint8Array(new TextEncoder().encode(value));
}

function concat(...parts: Uint8Array[]): Bytes {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}

function importPublic(publicKey: string): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', fromBase64(publicKey), CURVE, false, []);
}

function importAes(raw: Bytes): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function deriveAes(secret: Bytes, salt: Bytes, info: string): Promise<CryptoKey> {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt, info: utf8(info) },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
    );
}

async function agree(privateKey: CryptoKey, publicKey: string): Promise<Bytes> {
    const peer = await importPublic(publicKey);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256));
}

export async function encryptBytes(key: CryptoKey, data: Bytes, context: string): Promise<Bytes> {
    const iv = randomBytes(IV_BYTES);
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(context) }, key, data);
    return concat(iv, new Uint8Array(sealed));
}

export async function decryptBytes(key: CryptoKey, data: Bytes, context: string): Promise<Bytes> {
    try {
        const plain = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: data.slice(0, IV_BYTES), additionalData: utf8(context) },
            key,
            data.slice(IV_BYTES),
        );
        return new Uint8Array(plain);
    }
    catch {
        throw new DecryptError('Не удалось расшифровать данные');
    }
}

export async function generateKeyPair(): Promise<{ publicKey: string; secret: Bytes }> {
    const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
    const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
    const secret = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    return { publicKey: toBase64(new Uint8Array(raw)), secret: new Uint8Array(secret) };
}

export async function importIdentity(secret: Bytes): Promise<Identity> {
    try {
        const readable = await crypto.subtle.importKey('pkcs8', secret, CURVE, true, ['deriveBits']);
        const jwk = await crypto.subtle.exportKey('jwk', readable);
        const point = (value = '') => fromBase64(value.replace(/-/g, '+').replace(/_/g, '/'));
        const publicKey = toBase64(concat(new Uint8Array([4]), point(jwk.x), point(jwk.y)));
        const privateKey = await crypto.subtle.importKey('pkcs8', secret, CURVE, false, ['deriveBits']);
        return { publicKey, privateKey, secret };
    }
    catch {
        throw new DecryptError('Ключ повреждён');
    }
}

// Recovery code: 125 random bits, Crockford base32 (no I, L, O, U).
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 25;

export function newRecoveryCode(): string {
    const chars = [...randomBytes(CODE_LENGTH)].map((byte) => CODE_ALPHABET[byte & 31]);
    return formatRecoveryCode(chars.join(''));
}

export function formatRecoveryCode(value: string): string {
    return (normalizeRecoveryCode(value).match(/.{1,5}/g) ?? []).join('-');
}

export function normalizeRecoveryCode(value: string): string {
    return value.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}

export function isRecoveryCode(value: string): boolean {
    const code = normalizeRecoveryCode(value);
    return code.length === CODE_LENGTH && [...code].every((char) => CODE_ALPHABET.includes(char));
}

export async function sealWithCode(secret: Bytes, code: string, userId: number): Promise<string> {
    const salt = randomBytes(16);
    const info = `kosta-daily/backup/${userId}`;
    const key = await deriveAes(utf8(normalizeRecoveryCode(code)), salt, info);
    return toBase64(concat(salt, await encryptBytes(key, secret, info)));
}

export async function openWithCode(sealed: string, code: string, userId: number): Promise<Bytes> {
    const bytes = fromBase64(sealed);
    const info = `kosta-daily/backup/${userId}`;
    const key = await deriveAes(utf8(normalizeRecoveryCode(code)), bytes.slice(0, 16), info);
    return decryptBytes(key, bytes.slice(16), info);
}

/**
 * Seal to a public key with a one-time key pair. With `sender`, the sender's own key takes part too,
 * so nobody else (the server included) can produce a box that opens as coming from them.
 */
async function sealTo(recipient: string, data: Bytes, info: string, sender?: CryptoKey): Promise<string> {
    const oneTime = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
    const oneTimePublic = new Uint8Array(await crypto.subtle.exportKey('raw', oneTime.publicKey));
    const secret = concat(
        await agree(oneTime.privateKey, recipient),
        sender ? await agree(sender, recipient) : new Uint8Array(),
    );
    const key = await deriveAes(secret, oneTimePublic, info);
    return toBase64(concat(oneTimePublic, await encryptBytes(key, data, info)));
}

async function openSealed(privateKey: CryptoKey, sealed: string, info: string, sender?: string): Promise<Bytes> {
    const bytes = fromBase64(sealed);
    const oneTimePublic = bytes.slice(0, PUBLIC_KEY_BYTES);
    let secret: Bytes;
    try {
        secret = concat(
            await agree(privateKey, toBase64(oneTimePublic)),
            sender ? await agree(privateKey, sender) : new Uint8Array(),
        );
    }
    catch {
        throw new DecryptError('Ключ повреждён');
    }
    return decryptBytes(await deriveAes(secret, oneTimePublic, info), bytes.slice(PUBLIC_KEY_BYTES), info);
}

export function sealForCompany(secret: Bytes, companyKey: string, userId: number): Promise<string> {
    return sealTo(companyKey, secret, `kosta-daily/escrow/${userId}`);
}

export function openWithCompany(companyPrivate: CryptoKey, escrow: string, userId: number): Promise<Bytes> {
    return openSealed(companyPrivate, escrow, `kosta-daily/escrow/${userId}`);
}

export function sealForDevice(secret: Bytes, deviceKey: string, userId: number, requestId: number): Promise<string> {
    return sealTo(deviceKey, secret, `kosta-daily/device/${userId}/${requestId}`);
}

export function openFromDevice(devicePrivate: CryptoKey, sealed: string, userId: number, requestId: number): Promise<Bytes> {
    return openSealed(devicePrivate, sealed, `kosta-daily/device/${userId}/${requestId}`);
}

export function deviceCommitment(deviceKey: string, nonce: string): Promise<string> {
    return sha256(concat(utf8('kosta-daily/device-commitment/'), fromBase64(deviceKey), fromBase64(nonce)));
}

/** Six digits both devices compute; they match only if nobody replaced the new device's key. */
export async function deviceNumber(deviceKey: string, deviceNonce: string, helperNonce: string): Promise<string> {
    const parts = concat(utf8('kosta-daily/device-number/'), fromBase64(deviceKey), fromBase64(deviceNonce), fromBase64(helperNonce));
    const hash = new DataView(await crypto.subtle.digest('SHA-256', parts));
    const digits = String(hash.getUint32(0) % 1_000_000).padStart(6, '0');
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export type RoomKeyContext = { roomId: number; epoch: number; senderId: number; recipientId: number };

function roomKeyInfo({ roomId, epoch, senderId, recipientId }: RoomKeyContext): string {
    return `kosta-daily/room-key/${roomId}/${epoch}/${senderId}/${recipientId}`;
}

export function sealRoomKey(raw: Bytes, sender: CryptoKey, recipient: string, context: RoomKeyContext): Promise<string> {
    return sealTo(recipient, raw, roomKeyInfo(context), sender);
}

export function openRoomKey(me: CryptoKey, sealed: string, sender: string, context: RoomKeyContext): Promise<Bytes> {
    return openSealed(me, sealed, roomKeyInfo(context), sender);
}

export type RoomKey = { raw: Bytes; key: CryptoKey };

export async function roomKeyFrom(raw: Bytes): Promise<RoomKey> {
    return { raw, key: await importAes(raw) };
}

export function bodyContext(roomId: number, epoch: number, authorId: number, kind: 'message' | 'file' | 'task'): string {
    return `kosta-daily/${kind}/${roomId}/${epoch}/${authorId}`;
}

export async function sealText(key: CryptoKey, epoch: number, text: string, context: string): Promise<string> {
    return `${CIPHER_PREFIX}.${epoch}.${toBase64(await encryptBytes(key, utf8(text), context))}`;
}

export async function openText(key: CryptoKey, cipher: string, context: string): Promise<string> {
    const plain = await decryptBytes(key, fromBase64(cipher.split('.')[2] ?? ''), context);
    return new TextDecoder().decode(plain);
}

export function cipherEpoch(cipher: string): number {
    const [prefix, epoch] = cipher.split('.');
    return prefix === CIPHER_PREFIX ? Number(epoch) || 0 : 0;
}

export async function sha256(data: Bytes): Promise<string> {
    return toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
}

/** Short digits two people can read to each other to make sure the server did not swap a key. */
export async function keyFingerprint(publicKey: string): Promise<string> {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', fromBase64(publicKey)));
    const digits: string[] = [];
    for (let i = 0; i < 12; i += 2)
        digits.push(String(((hash[i]! << 8) | hash[i + 1]!) % 100_000).padStart(5, '0'));
    return digits.join(' ');
}

const COMPANY_FILE_TITLE = 'Kosta Daily: ключ компании';

export function companyKeyFile(secret: Bytes): string {
    return [
        COMPANY_FILE_TITLE,
        '',
        'Этим ключом можно открыть любой зашифрованный чат и выдать сотруднику новый код восстановления.',
        'Храните файл вне сервера, минимум в двух местах. Восстановить его нельзя.',
        '',
        `KEY:${toBase64(secret)}`,
        '',
    ].join('\r\n');
}

export async function readCompanyKeyFile(text: string): Promise<Identity> {
    const found = /KEY:([A-Za-z0-9+/]+={0,2})/.exec(text);
    if (!found)
        throw new DecryptError('Это не файл ключа компании');
    return importIdentity(fromBase64(found[1]!));
}
