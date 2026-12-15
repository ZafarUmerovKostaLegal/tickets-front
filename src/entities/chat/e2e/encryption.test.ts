import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../types';
import { companyKeyFile, formatRecoveryCode, generateKeyPair, isRecoveryCode, newRecoveryCode } from './crypto';

const ROOM = 7;

type Json = Record<string, unknown>;
type Wrapped = { roomId: number; epoch: number; userId: number; senderId: number; wrapped: string };

/** Minimal stand-in for kosta_daily: the same rules, everything it stores is visible to the test. */
class FakeServer {
    members = new Set<number>();
    companyKey: string | null = null;
    users = new Map<number, { publicKey: string; backup?: string; escrow: string }>();
    epoch = 0;
    keys: Wrapped[] = [];
    messages: Json[] = [];
    files = new Map<number, Blob>();
    devices: Json[] = [];
    /** Set by a test to fail a request after the server has carried it out, or to change what it answers. */
    intercept: ((me: number, path: string, response: Response) => Response | Promise<Response>) | null = null;

    private state() {
        const holders = this.keys.filter((key) => key.epoch === this.epoch);
        return { epoch: this.epoch, stale: holders.some((key) => !this.members.has(key.userId)) };
    }

    private accepts(body: string): boolean {
        const epoch = /^e2e1\.(\d+)\./.exec(body)?.[1];
        const state = this.state();
        return state.epoch === 0 ? !epoch : !state.stale && Number(epoch) === state.epoch;
    }

    async handle(me: number, url: string, init: RequestInit = {}): Promise<Response> {
        const response = await this.answer(me, url, init);
        return this.intercept ? this.intercept(me, url.replace('/api/v1/kosta-daily', ''), response) : response;
    }

    private device(path: string, body: Json): Json | number {
        const [, id, action] = /^\/e2e\/devices\/(\d+)\/?(\w*)$/.exec(path) ?? [];
        const request = this.devices[Number(id) - 1];
        if (!request)
            return 404;
        const steps: Record<string, [string | null, Json]> = {
            accept: [null, { helperNonce: body.nonce }],
            reveal: ['helperNonce', { requestKey: body.requestKey, requestNonce: body.nonce }],
            approve: ['requestKey', { sealed: body.sealed }],
        };
        if (action === 'decline')
            request.declined ||= !request.sealed;
        else if (action) {
            const [after, values] = steps[action]!;
            if (request.declined || (after && !request[after]) || Object.keys(values).some((key) => request[key]))
                return 409;
            Object.assign(request, values);
        }
        return { ...request };
    }

    private async answer(me: number, url: string, init: RequestInit): Promise<Response> {
        const path = url.replace('/api/v1/kosta-daily', '');
        const body = typeof init.body === 'string' ? JSON.parse(init.body) as Json : {};
        const ok = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
        const conflict = () => new Response(JSON.stringify({ detail: 'конфликт' }), { status: 409 });
        const mine = this.users.get(me);
        if (path === '/e2e/status')
            return ok({ userId: me, canManage: me === 1, companyKey: this.companyKey, publicKey: mine?.publicKey, backup: mine?.backup });
        if (path === '/e2e/me') {
            if (mine)
                return conflict();
            this.users.set(me, body as never);
            return ok({});
        }
        if (path === '/e2e/me/backup') {
            mine!.backup = body.backup as string;
            return ok({});
        }
        if (path === '/e2e/devices') {
            this.devices.push({ id: this.devices.length + 1, label: body.label, commitment: body.commitment, declined: false });
            return ok({ id: this.devices.length });
        }
        if (path === '/e2e/devices/waiting') {
            return ok({ request: this.devices.findLast((item) => !item.helperNonce && !item.declined) ?? null });
        }
        if (path.startsWith('/e2e/devices/')) {
            const result = this.device(path, body);
            return typeof result === 'number' ? new Response('{}', { status: result }) : ok(result);
        }
        if (path === '/e2e/sync') {
            const keys = this.members.has(me) ? this.keys.filter((key) => key.userId === me) : [];
            const missing = keys.flatMap((key) => [...this.members]
                .filter((id) => this.users.has(id) && !this.keys.some((k) => k.epoch === key.epoch && k.userId === id))
                .map((id) => ({ roomId: ROOM, epoch: key.epoch, userId: id, publicKey: this.users.get(id)!.publicKey })));
            return ok({ keys: keys.map((key) => ({ ...key, senderKey: this.users.get(key.senderId)!.publicKey })), missing });
        }
        if (path === '/e2e/shares') {
            this.keys.push(...(body.items as Wrapped[]).map((item) => ({ ...item, senderId: me })));
            return ok({});
        }
        if (path === `/e2e/rooms/${ROOM}`)
            return ok({ supported: true, ...this.state(), members: [...this.members].map((id) => ({ userId: id, publicKey: this.users.get(id)?.publicKey ?? null })) });
        if (path === `/e2e/rooms/${ROOM}/epochs`) {
            if (body.epoch !== this.epoch + 1)
                return conflict();
            this.epoch += 1;
            this.keys.push(...(body.keys as Wrapped[]).map((item) => ({ ...item, roomId: ROOM, epoch: this.epoch, senderId: me })));
            return ok({});
        }
        const escrow = /^\/e2e\/users\/(\d+)\/(escrow|backup)$/.exec(path);
        if (escrow) {
            const user = this.users.get(Number(escrow[1]))!;
            if (escrow[2] === 'backup')
                user.backup = body.backup as string;
            return ok({ publicKey: user.publicKey, escrow: user.escrow });
        }
        const form = init.body instanceof FormData ? init.body : null;
        if (path.startsWith(`/rooms/${ROOM}/`) && init.method === 'POST') {
            const text = String(form ? form.get('body') ?? '' : body.cipher ?? body.body ?? '');
            if (!this.accepts(text))
                return conflict();
            const id = this.messages.length + 1;
            const cipher = text.startsWith('e2e1.') ? text : null;
            const message: Json = { id, roomId: ROOM, authorUserId: me, body: cipher ? 'stub' : text, cipher, createdAt: '2026-12-15T10:00:00Z' };
            if (form) {
                const file = form.get('file') as File;
                this.files.set(id, file);
                message.attachments = [{ id, fileName: file.name, contentType: file.type, sizeBytes: file.size }];
            }
            if (path.endsWith('/polls'))
                message.poll = { id, kind: body.kind, question: body.question, options: (body.options as string[]).map((t, index) => ({ index, text: t })) };
            if (path.endsWith('/checklists'))
                message.checklist = { id, title: body.title, tasks: (body.tasks as string[]).map((t, i) => ({ id: i + 1, text: 'stub', cipher: t })) };
            this.messages.push(message);
            return ok(message);
        }
        if (path.startsWith(`/rooms/${ROOM}/messages`))
            return ok({ items: this.messages });
        const file = /^\/attachments\/(\d+)\/file$/.exec(path);
        if (file)
            return new Response(await this.files.get(Number(file[1]))!.arrayBuffer());
        throw new Error(`unexpected ${path}`);
    }

    stored(): string {
        return JSON.stringify([this.messages, this.keys, [...this.users.values()], this.devices]);
    }
}

type Device = { pins: Map<string, unknown> };

/** A separate copy of the client modules, as on a separate computer. */
async function openClient(server: FakeServer, userId: number, store: Device = { pins: new Map() }) {
    vi.resetModules();
    vi.doMock('@shared/api', () => ({ apiFetch: (url: string, init?: RequestInit) => server.handle(userId, url, init) }));
    const { pins } = store;
    vi.doMock('./deviceStore', () => ({
        loadIdentity: async () => pins.get('identity'),
        saveIdentity: async (_: number, value: unknown) => void pins.set('identity', value),
        deleteIdentity: async () => void pins.delete('identity'),
        loadPin: async (_: number, owner: string) => pins.get(owner),
        savePin: async (_: number, owner: string, key: string) => void pins.set(owner, key),
        isRoomMarkedEncrypted: async () => pins.has('room'),
        markRoomEncrypted: async () => void pins.set('room', true),
    }));
    const api = await import('../api');
    const session = await import('./session');
    const messages = await import('./messages');
    const devices = await import('./devices');
    const register = async () => {
        await session.handleE2eUpdate();
        const draft = await session.draftRecoveryCode();
        await draft.save();
        return draft.code;
    };
    const read = async (): Promise<ChatMessage[]> => (await api.fetchChatMessages(ROOM)).items;
    return { api, session, messages, devices, register, read, store };
}

describe('chat end-to-end encryption', () => {
    let server: FakeServer;
    let companyFile: string;

    beforeEach(async () => {
        vi.stubGlobal('indexedDB', {});
        server = new FakeServer();
        server.members = new Set([1, 2]);
        const company = await generateKeyPair();
        server.companyKey = company.publicKey;
        companyFile = companyKeyFile(company.secret);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.doUnmock('@shared/api');
        vi.doUnmock('./deviceStore');
    });

    async function pair() {
        const anna = await openClient(server, 1);
        const annaCode = await anna.register();
        const boris = await openClient(server, 2);
        const borisCode = await boris.register();
        anna.session.resetE2eSession();
        return { anna, boris, annaCode, borisCode };
    }

    it('keeps chats plain until every member has a key', async () => {
        const anna = await openClient(server, 1);
        await anna.register();
        await anna.api.postChatMessage(ROOM, 'ещё открыто');
        expect(server.messages[0]!.body).toBe('ещё открыто');
        expect(server.epoch).toBe(0);
    });

    it('delivers text to a colleague while the server sees only ciphertext', async () => {
        const { anna, boris } = await pair();
        const sent = await anna.api.postChatMessage(ROOM, 'Встреча в суде в 10:00 🔥');
        expect(sent.body).toBe('Встреча в суде в 10:00 🔥');
        expect((await boris.read())[0]!.body).toBe('Встреча в суде в 10:00 🔥');
        expect(server.stored()).not.toContain('Встреча');
    });

    it('encrypts polls, checklists, captions, file names and file bytes', async () => {
        const { anna, boris } = await pair();
        await anna.api.createChatPoll(ROOM, { kind: 'poll', question: 'Секретный вопрос', options: ['Секрет А', 'Секрет Б'] });
        await anna.api.createChatChecklist(ROOM, { title: 'Секретный список', tasks: ['Секрет В'], othersCanComplete: true, othersCanAppend: true });
        await anna.api.uploadChatFile(ROOM, new File(['секрет файла'], 'Секрет.pdf', { type: 'application/pdf' }), { body: 'Секретная подпись' });

        const [poll, checklist, file] = await boris.read();
        expect(poll!.poll!.question).toBe('Секретный вопрос');
        expect(poll!.poll!.options.map((option) => option.text)).toEqual(['Секрет А', 'Секрет Б']);
        expect(checklist!.checklist!.title).toBe('Секретный список');
        expect(checklist!.checklist!.tasks[0]!.text).toBe('Секрет В');
        expect(file!.body).toBe('Секретная подпись');
        expect(file!.attachments[0]).toMatchObject({ file_name: 'Секрет.pdf', content_type: 'application/pdf' });
        expect(await (await boris.api.fetchChatAttachmentBlob(3)).text()).toBe('секрет файла');

        expect(server.stored()).not.toMatch(/[Сс]екрет/);
        expect(await server.files.get(3)!.text()).not.toContain('секрет');
    });

    it('refuses a file replaced on the server and blocked file types', async () => {
        const { anna, boris } = await pair();
        await anna.api.uploadChatFile(ROOM, new File(['а'], 'a.txt'));
        await boris.read();
        server.files.set(1, new Blob(['подмена подмена подмена подмена']));
        await expect(boris.api.fetchChatAttachmentBlob(1)).rejects.toThrow('подменён');
        await expect(anna.api.uploadChatFile(ROOM, new File(['x'], 'run.EXE'))).rejects.toThrow('нельзя');
    });

    it('does not open a message moved to another author', async () => {
        const { anna, boris } = await pair();
        await anna.api.postChatMessage(ROOM, 'от Анны');
        server.messages[0]!.authorUserId = 2;
        expect((await boris.read())[0]!.body).toContain('повреждено');
    });

    it('opens history on a new device with the recovery code only', async () => {
        const { anna, annaCode } = await pair();
        await anna.api.postChatMessage(ROOM, 'история');
        const phone = await openClient(server, 1);
        expect((await phone.session.getE2eSession()).phase).toBe('locked');
        expect((await phone.read())[0]!.body).toContain('Подтвердите это устройство');
        await expect(phone.api.postChatMessage(ROOM, 'x')).rejects.toThrow('Подтвердите это устройство');
        await expect(phone.session.unlockWithCode(newRecoveryCode())).rejects.toThrow('Код не подходит');
        await phone.session.unlockWithCode(annaCode.toLowerCase().replace(/-/g, ' '));
        expect((await phone.read())[0]!.body).toBe('история');
    });

    it('reissues a lost code with the company key without losing history', async () => {
        const { anna, boris, borisCode } = await pair();
        await anna.api.postChatMessage(ROOM, 'важное');
        expect(boris.store.pins.has('identity')).toBe(true);
        const stranger = companyKeyFile((await generateKeyPair()).secret);
        await expect(anna.session.reissueRecoveryCode(2, stranger)).rejects.toThrow('не от текущего');
        const fresh = await anna.session.reissueRecoveryCode(2, companyFile);
        const laptop = await openClient(server, 2);
        await expect(laptop.session.unlockWithCode(borisCode)).rejects.toThrow();
        await laptop.session.unlockWithCode(fresh);
        expect((await laptop.read())[0]!.body).toBe('важное');
    });

    it('gives a late member the history as soon as a colleague is online', async () => {
        const { anna } = await pair();
        await anna.api.postChatMessage(ROOM, 'до прихода');
        server.members.add(3);
        const vera = await openClient(server, 3);
        await vera.register();
        expect((await vera.read())[0]!.body).toContain('Ключ ещё не получен');
        await vera.api.postChatMessage(ROOM, 'я уже пишу');
        expect(server.epoch).toBe(2);
        await anna.session.handleE2eUpdate();
        await vera.session.handleE2eUpdate();
        expect((await vera.read()).map((m) => m.body)).toEqual(['до прихода', 'я уже пишу']);
        expect((await anna.read()).map((m) => m.body)).toEqual(['до прихода', 'я уже пишу']);
    });

    it('changes the key when a member leaves, so they cannot open what follows', async () => {
        const { anna, boris } = await pair();
        await anna.api.postChatMessage(ROOM, 'вместе');
        await boris.read();
        server.members.delete(2);
        await anna.api.postChatMessage(ROOM, 'уже без Бориса');
        expect(server.epoch).toBe(2);
        expect(server.keys.filter((key) => key.epoch === 2).map((key) => key.userId)).toEqual([1]);
        expect((await boris.read()).map((m) => m.body)[1]).toContain('Ключ ещё не получен');
    });

    it('stops when the server swaps a colleague\'s key', async () => {
        const { anna } = await pair();
        await anna.api.postChatMessage(ROOM, 'первое');
        server.users.get(2)!.publicKey = (await generateKeyPair()).publicKey;
        server.members.add(9);
        server.keys.push({ roomId: ROOM, epoch: 1, userId: 9, senderId: 1, wrapped: 'x' });
        server.members.delete(9);
        await expect(anna.api.postChatMessage(ROOM, 'второе')).rejects.toThrow('подменён');
    });

    it('never falls back to plain text in a room that was encrypted', async () => {
        const { anna } = await pair();
        await anna.api.postChatMessage(ROOM, 'первое');
        for (const spoil of [() => { server.epoch = 0; server.keys = []; }, () => { server.companyKey = null; }]) {
            spoil();
            const again = await openClient(server, 1, anna.store);
            await expect(again.api.postChatMessage(ROOM, 'секрет')).rejects.toThrow('не отправлено');
        }
        expect(server.messages).toHaveLength(1);
    });

    it('rejects a room key the server made up', async () => {
        const { anna, boris } = await pair();
        await anna.api.postChatMessage(ROOM, 'первое');
        const { sealRoomKey, randomBytes, importIdentity } = await import('./crypto');
        const fake = await generateKeyPair();
        const wrapped = await sealRoomKey(
            randomBytes(32),
            (await importIdentity(fake.secret)).privateKey,
            server.users.get(2)!.publicKey,
            { roomId: ROOM, epoch: 1, senderId: 1, recipientId: 2 },
        );
        server.keys.find((key) => key.userId === 2)!.wrapped = wrapped;
        boris.session.resetE2eSession();
        expect((await boris.read())[0]!.body).toContain('Ключ ещё не получен');
    });

    it('hides encrypted text in notifications', async () => {
        const { anna } = await pair();
        const sent = await anna.api.postChatMessage(ROOM, 'секрет');
        expect(anna.messages.neutralForNotification(sent).body).toBe('Новое сообщение');
        const plain = { ...sent, cipher: null };
        expect(anna.messages.neutralForNotification(plain)).toBe(plain);
    });

    it('creates a key by itself, without a recovery code', async () => {
        const anna = await openClient(server, 1);
        await anna.session.handleE2eUpdate();
        expect((await anna.session.getE2eSession()).phase).toBe('ready');
        expect(server.users.get(1)!.backup).toBeUndefined();
    });

    it('starts when the company key appears while the app is open', async () => {
        const { companyKey } = server;
        server.companyKey = null;
        const anna = await openClient(server, 1);
        await anna.session.handleE2eUpdate();
        expect((await anna.session.getE2eSession()).phase).toBe('off');
        expect(server.users.size).toBe(0);
        server.companyKey = companyKey;
        await anna.session.handleE2eUpdate();
        expect((await anna.session.getE2eSession()).phase).toBe('ready');
    });

    it('keeps the key when the answer to its registration is lost', async () => {
        const anna = await openClient(server, 1);
        server.intercept = (_, path, response) => {
            if (path === '/e2e/me')
                throw new TypeError('Failed to fetch');
            return response;
        };
        await expect(anna.session.handleE2eUpdate()).rejects.toThrow('Failed to fetch');
        server.intercept = null;
        const reloaded = await openClient(server, 1, anna.store);
        expect((await reloaded.session.getE2eSession()).phase).toBe('ready');
    });

    it('asks for confirmation when another device has registered a key first', async () => {
        const phone = await openClient(server, 1);
        server.intercept = async (_, path, response) => {
            if (path !== '/e2e/status' || server.users.has(1))
                return response;
            server.intercept = null;
            const { publicKey } = await generateKeyPair();
            server.users.set(1, { publicKey, escrow: 'x' });
            return response;
        };
        await phone.session.createIdentity();
        expect((await phone.session.getE2eSession()).phase).toBe('locked');
    });

    describe('letting a new device in', () => {
        const realTimeout = setTimeout;
        beforeEach(() => {
            vi.stubGlobal('setTimeout', (action: () => void) => realTimeout(action, 0));
        });

        async function start() {
            const { anna, boris } = await pair();
            await boris.api.postChatMessage(ROOM, 'история');
            const phone = await openClient(server, 1);
            const cancel = new AbortController();
            let show: (digits: string) => void = () => undefined;
            const digits = new Promise<string>((resolve) => { show = resolve; });
            const done = phone.devices.requestKeyFromDevice(show, cancel.signal);
            done.catch(() => undefined);
            await vi.waitFor(() => expect(server.devices).toHaveLength(1));
            return { anna, phone, digits, done, cancel };
        }

        it('hands the key over after the number is typed', async () => {
            const { anna, phone, digits, done } = await start();
            const request = await anna.devices.fetchWaitingDevice();
            expect(await phone.devices.fetchWaitingDevice()).toBeNull();
            const check = await anna.devices.acceptDevice(request!.id, new AbortController().signal);
            const shown = await digits;
            expect(shown).toMatch(/^\d{3} \d{3}$/);
            expect(await check(shown === '000 000' ? '111111' : '000000')).toBe(false);
            expect(await check(shown.replace(' ', ''))).toBe(true);
            expect((await done).phase).toBe('ready');
            expect((await phone.read())[0]!.body).toBe('история');
            expect(await anna.devices.fetchWaitingDevice()).toBeNull();
        });

        it('gives nothing after three wrong numbers', async () => {
            const { anna, phone, digits, done } = await start();
            const check = await anna.devices.acceptDevice(1, new AbortController().signal);
            const wrong = (await digits) === '000 000' ? '111111' : '000000';
            expect(await check(wrong)).toBe(false);
            expect(await check(wrong)).toBe(false);
            await expect(check(wrong)).rejects.toThrow('три раза');
            await expect(done).rejects.toThrow('отклонили');
            expect(server.devices[0]!.sealed).toBeUndefined();
            expect(phone.store.pins.has('identity')).toBe(false);
        });

        it('stops when declined or cancelled', async () => {
            const first = await start();
            await first.anna.devices.declineDevice(1);
            await expect(first.done).rejects.toThrow('отклонили');
            const cancel = new AbortController();
            const again = first.phone.devices.requestKeyFromDevice(() => undefined, cancel.signal);
            again.catch(() => undefined);
            await vi.waitFor(() => expect(server.devices).toHaveLength(2));
            cancel.abort();
            await expect(again).rejects.toThrow();
            expect(server.devices[1]!.declined).toBe(true);
            expect(await first.anna.devices.fetchWaitingDevice()).toBeNull();
        });

        it('notices a key the server put in place of the new device\'s after the commitment', async () => {
            const { anna } = await start();
            const { deviceCommitment, randomBytes, toBase64 } = await import('./crypto');
            const nonce = toBase64(randomBytes(32));
            const { publicKey } = await generateKeyPair();
            const commitment = await deviceCommitment(publicKey, nonce);
            server.intercept = async (me, path, response) => {
                const state = await response.clone().json() as Json;
                return me === 1 && path === '/e2e/devices/1' && state.requestKey
                    ? new Response(JSON.stringify({ ...state, commitment, requestKey: publicKey, requestNonce: nonce }))
                    : response;
            };
            await expect(anna.devices.acceptDevice(1, new AbortController().signal)).rejects.toThrow('подменён');
        });

        it('shows different numbers when the server stands in the middle from the start', async () => {
            const { deviceNumber, randomBytes, toBase64 } = await import('./crypto');
            const random = () => toBase64(randomBytes(32));
            const [real, fake, helper] = [(await generateKeyPair()).publicKey, (await generateKeyPair()).publicKey, random()];
            expect(await deviceNumber(real, random(), helper)).not.toBe(await deviceNumber(fake, random(), helper));
        });
    });

    it('makes codes people can type back', () => {
        const codes = Array.from({ length: 200 }, newRecoveryCode);
        expect(new Set(codes).size).toBe(200);
        expect(codes.every((code) => /^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/.test(code))).toBe(true);
        expect(formatRecoveryCode('oil00-abcde')).toBe('01100-ABCDE');
        expect(isRecoveryCode('abc')).toBe(false);
    });
});
