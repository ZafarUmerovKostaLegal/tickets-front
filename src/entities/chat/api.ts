import { apiFetch } from '@shared/api';
import { createQueryCache } from '@shared/lib/queryCache';
import {
    openAttachmentBlob,
    openMessage,
    openMessages,
    openPins,
    sealChecklist,
    sealFile,
    sealMessageText,
    sealPoll,
    sealTask,
} from './e2e/messages';
import { withRoomKey } from './e2e/session';
import { CHAT_API as CHAT, parseHttpError, readJson } from './http';
import { mergeMessagesSorted } from './lib/kostaDailyUi';
import type {
    ChatAttachment,
    ChatChecklist,
    ChatPinnedMessage,
    ChatPins,
    ChatMessage,
    ChatPoll,
    ChatReaction,
    ChatReplyTo,
    ChatRoom,
    ChatRoomMember,
    CreateChecklistInput,
    CreatePollInput,
} from './types';

const MAX_TEXT_LENGTH = 4000;
const MAX_TASK_LENGTH = 200;
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const chatRoomsCache = createQueryCache<ChatRoom[]>({
    ttlMs: 15_000,
    staleWhileRevalidateMs: 45_000,
});
const chatRoomCache = createQueryCache<ChatRoom>({
    ttlMs: 60_000,
    staleWhileRevalidateMs: 4 * 60_000,
    maxEntries: 100,
});
const CHAT_ROOMS_CACHE_KEY = 'chat-rooms';

export function invalidateChatRoomsCache(): void {
    chatRoomsCache.invalidate(CHAT_ROOMS_CACHE_KEY);
    chatRoomCache.invalidate();
}

function parseAttachment(raw: Record<string, unknown>): ChatAttachment {
    return {
        id: numField(raw, 'id', 'id', 0),
        file_name: strField(raw, 'file_name', 'fileName') ?? 'file',
        content_type: strField(raw, 'content_type', 'contentType') ?? 'application/octet-stream',
        size_bytes: numField(raw, 'size_bytes', 'sizeBytes', 0),
    };
}

export function parseChatAttachments(value: unknown): ChatAttachment[] {
    if (!Array.isArray(value))
        return [];
    return value
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map(parseAttachment);
}

function strField(o: Record<string, unknown>, snake: string, camel: string): string | null {
    const v = o[snake] ?? o[camel];
    return typeof v === 'string' ? v : null;
}

function numField(o: Record<string, unknown>, snake: string, camel: string, fallback = 0): number {
    const v = o[snake] ?? o[camel];
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
}

function boolField(o: Record<string, unknown>, snake: string, camel: string): boolean {
    const v = o[snake] ?? o[camel];
    return Boolean(v);
}

function parseReaction(raw: unknown): ChatReaction | null {
    if (!raw || typeof raw !== 'object')
        return null;
    const o = raw as Record<string, unknown>;
    const emoji = strField(o, 'emoji', 'emoji');
    if (!emoji)
        return null;
    const rawIds = o.user_ids ?? o.userIds;
    const userIds = Array.isArray(rawIds)
        ? (rawIds as unknown[]).map(Number).filter(Number.isFinite)
        : [];
    return {
        emoji,
        count: numField(o, 'count', 'count', userIds.length),
        user_ids: userIds,
    };
}

export function parseChatReactions(value: unknown): ChatReaction[] {
    if (!Array.isArray(value))
        return [];
    return value
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map(parseReaction)
        .filter((r): r is ChatReaction => r !== null);
}

function parseReplyTo(raw: unknown): ChatReplyTo | null {
    if (!raw || typeof raw !== 'object')
        return null;
    const o = raw as Record<string, unknown>;
    const messageId = numField(o, 'message_id', 'messageId', 0);
    if (!messageId)
        return null;
    return {
        message_id: messageId,
        author_user_id: numField(o, 'author_user_id', 'authorUserId', 0),
        body: strField(o, 'body', 'body') ?? '',
        cipher: strField(o, 'cipher', 'cipher'),
        is_deleted: boolField(o, 'is_deleted', 'isDeleted'),
    };
}

function parsePoll(raw: unknown): ChatPoll | null {
    if (!raw || typeof raw !== 'object')
        return null;
    const o = raw as Record<string, unknown>;
    const id = numField(o, 'id', 'id', 0);
    if (!id)
        return null;
    const kindRaw = strField(o, 'kind', 'kind') ?? 'poll';
    const kind = kindRaw === 'quiz' ? 'quiz' : 'poll';
    const optionsRaw = o.options;
    const options = Array.isArray(optionsRaw)
        ? optionsRaw.map((item, index) => {
            const row = item as Record<string, unknown>;
            const rawIds = row.voter_ids ?? row.voterIds;
            const voterIds = Array.isArray(rawIds)
                ? (rawIds as unknown[]).map(Number).filter(Number.isFinite)
                : [];
            return {
                index: numField(row, 'index', 'index', index),
                text: strField(row, 'text', 'text') ?? '',
                votes: numField(row, 'votes', 'votes', voterIds.length),
                voter_ids: voterIds,
            };
        })
        : [];
    const correctRaw = o.correct_option_index ?? o.correctOptionIndex;
    const correct = correctRaw == null ? null : Number(correctRaw);
    const myVotesRaw = o.my_votes ?? o.myVotes;
    const myVotes = Array.isArray(myVotesRaw)
        ? (myVotesRaw as unknown[]).map(Number).filter(Number.isFinite)
        : [];
    return {
        id,
        kind,
        question: strField(o, 'question', 'question') ?? '',
        options,
        allows_multiple: boolField(o, 'allows_multiple', 'allowsMultiple'),
        is_anonymous: boolField(o, 'is_anonymous', 'isAnonymous'),
        is_closed: boolField(o, 'is_closed', 'isClosed'),
        correct_option_index: Number.isFinite(correct) ? correct : null,
        explanation: strField(o, 'explanation', 'explanation'),
        total_voters: numField(o, 'total_voters', 'totalVoters', 0),
        my_votes: myVotes,
    };
}

/** As sent by the server: the text of an encrypted message is still a stub, see openMessage. */
export function parseChatMessageFromWsPayload(raw: Record<string, unknown>): ChatMessage | null {
    const id = raw.id;
    if (id == null)
        return null;
    return parseMessage(raw);
}

function parseMessage(raw: Record<string, unknown>): ChatMessage {
    return {
        id: numField(raw, 'id', 'id', 0),
        room_id: numField(raw, 'room_id', 'roomId', 0),
        author_user_id: numField(raw, 'author_user_id', 'authorUserId', 0),
        message_kind: strField(raw, 'message_kind', 'messageKind') ?? 'text',
        body: strField(raw, 'body', 'body') ?? '',
        cipher: strField(raw, 'cipher', 'cipher'),
        created_at: strField(raw, 'created_at', 'createdAt') ?? '',
        edited_at: strField(raw, 'edited_at', 'editedAt'),
        is_deleted: boolField(raw, 'is_deleted', 'isDeleted'),
        attachments: parseChatAttachments(raw.attachments),
        reply_to: parseReplyTo(raw.reply_to ?? raw.replyTo),
        reactions: parseChatReactions(raw.reactions),
        poll: parsePoll(raw.poll),
        checklist: parseChecklist(raw.checklist),
    };
}

function parseChecklist(raw: unknown): ChatChecklist | null {
    if (!raw || typeof raw !== 'object')
        return null;
    const o = raw as Record<string, unknown>;
    const id = numField(o, 'id', 'id', 0);
    if (!id)
        return null;
    const tasksRaw = o.tasks;
    const tasks = Array.isArray(tasksRaw)
        ? tasksRaw.map((item) => {
            const row = item as Record<string, unknown>;
            const by = row.completed_by_user_id ?? row.completedByUserId;
            const completedBy = by == null || by === '' ? null : Number(by);
            return {
                id: numField(row, 'id', 'id', 0),
                text: strField(row, 'text', 'text') ?? '',
                cipher: strField(row, 'cipher', 'cipher'),
                completed_by_user_id: Number.isFinite(completedBy) ? completedBy : null,
                completed_by_me: boolField(row, 'completed_by_me', 'completedByMe'),
            };
        }).filter((task) => task.id > 0)
        : [];
    return {
        id,
        title: strField(o, 'title', 'title') ?? '',
        others_can_complete: boolField(o, 'others_can_complete', 'othersCanComplete'),
        others_can_append: boolField(o, 'others_can_append', 'othersCanAppend'),
        can_toggle: boolField(o, 'can_toggle', 'canToggle'),
        can_append: boolField(o, 'can_append', 'canAppend'),
        can_remove: boolField(o, 'can_remove', 'canRemove'),
        done_count: numField(o, 'done_count', 'doneCount', 0),
        tasks,
    };
}

function parseRoom(raw: Record<string, unknown>): ChatRoom {
    const lastRaw = raw.last_message ?? raw.lastMessage;
    let last_message: ChatMessage | null = null;
    if (lastRaw && typeof lastRaw === 'object') {
        last_message = parseMessage(lastRaw as Record<string, unknown>);
    }
    return {
        id: numField(raw, 'id', 'id', 0),
        slug: strField(raw, 'slug', 'slug'),
        title: strField(raw, 'title', 'title') ?? '',
        room_type: strField(raw, 'room_type', 'roomType') ?? '',
        my_role: strField(raw, 'my_role', 'myRole') ?? '',
        last_message,
        unread_count: numField(raw, 'unread_count', 'unreadCount', 0),
        muted_until: strField(raw, 'muted_until', 'mutedUntil'),
        is_company_channel: boolField(raw, 'is_company_channel', 'isCompanyChannel'),
        is_channel: boolField(raw, 'is_channel', 'isChannel'),
        can_post: raw.can_post !== undefined || raw.canPost !== undefined
            ? boolField(raw, 'can_post', 'canPost')
            : true,
        encrypted: boolField(raw, 'encrypted', 'encrypted'),
    };
}

async function openRoom(room: ChatRoom): Promise<ChatRoom> {
    return room.last_message ? { ...room, last_message: await openMessage(room.last_message) } : room;
}

async function readMessage(res: Response): Promise<ChatMessage> {
    return openMessage(parseMessage(await readJson(res)));
}

async function readRoom(res: Response): Promise<ChatRoom> {
    return openRoom(parseRoom(await readJson(res)));
}

async function fetchChatRoomsFromApi(signal?: AbortSignal): Promise<ChatRoom[]> {
    const res = await apiFetch(`${CHAT}/rooms`, { signal, getReuseWindowMs: 10_000 });
    const raw = await readJson(res);
    const items = Array.isArray(raw.items) ? raw.items : [];
    return Promise.all(items.map((x) => openRoom(parseRoom(x as Record<string, unknown>))));
}

export async function fetchChatRooms(signal?: AbortSignal): Promise<ChatRoom[]> {
    return chatRoomsCache.fetch(CHAT_ROOMS_CACHE_KEY, fetchChatRoomsFromApi, { signal });
}

export async function fetchChatRoom(roomId: number, signal?: AbortSignal): Promise<ChatRoom> {
    const key = String(roomId);
    return chatRoomCache.fetch(key, async (sharedSignal) => {
        const res = await apiFetch(`${CHAT}/rooms/${roomId}`, {
            signal: sharedSignal,
            getReuseWindowMs: 5_000,
        });
        return readRoom(res);
    }, { signal });
}

export type FetchChatMessagesResult = {
    items: ChatMessage[];
    has_more: boolean;
};

export const CHAT_MESSAGES_MAX_LIMIT = 100;

export async function fetchChatMessages(
    roomId: number,
    params: { beforeId?: number; limit?: number } = {},
): Promise<FetchChatMessagesResult> {
    const q = new URLSearchParams();
    if (params.beforeId != null)
        q.set('beforeId', String(params.beforeId));
    if (params.limit != null) {
        const limit = Math.min(CHAT_MESSAGES_MAX_LIMIT, Math.max(1, Math.trunc(params.limit)));
        q.set('limit', String(limit));
    }
    const qs = q.toString();
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/messages${qs ? `?${qs}` : ''}`);
    const raw = await readJson(res);
    const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
    return {
        items: await openMessages(itemsRaw.map((x) => parseMessage(x as Record<string, unknown>))),
        has_more: boolField(raw, 'has_more', 'hasMore'),
    };
}

const CHAT_MESSAGES_FETCH_MAX_PAGES = 500;

export async function fetchAllChatMessages(roomId: number): Promise<ChatMessage[]> {
    const first = await fetchChatMessages(roomId, { limit: CHAT_MESSAGES_MAX_LIMIT });
    let merged = first.items;
    let hasMore = first.has_more;
    for (let page = 1; page < CHAT_MESSAGES_FETCH_MAX_PAGES && hasMore; page += 1) {
        const oldestId = merged[0]?.id;
        if (oldestId == null)
            break;
        try {
            const older = await fetchChatMessages(roomId, {
                beforeId: oldestId,
                limit: CHAT_MESSAGES_MAX_LIMIT,
            });
            if (older.items.length === 0)
                break;
            merged = mergeMessagesSorted(older.items, merged);
            hasMore = older.has_more;
        }
        catch {
            break;
        }
    }
    return merged;
}

export async function postChatMessage(
    roomId: number,
    body: string,
    replyToMessageId?: number,
): Promise<ChatMessage> {
    if (body.length > MAX_TEXT_LENGTH)
        throw new Error(`Сообщение длиннее ${MAX_TEXT_LENGTH} символов`);
    const message = await withRoomKey(roomId, async (active) => {
        const payload: Record<string, unknown> = { body: active ? await sealMessageText(active, roomId, body) : body };
        if (replyToMessageId != null)
            payload.replyToMessageId = replyToMessageId;
        return readMessage(await apiFetch(`${CHAT}/rooms/${roomId}/messages`, {
            method: 'POST',
            headers: JSON_HEADERS,
            body: JSON.stringify(payload),
        }));
    });
    invalidateChatRoomsCache();
    return message;
}

export async function uploadChatFile(
    roomId: number,
    file: File,
    options?: { body?: string; replyToMessageId?: number },
): Promise<ChatMessage> {
    const caption = options?.body?.trim() ?? '';
    if (caption.length > MAX_TEXT_LENGTH)
        throw new Error(`Сообщение длиннее ${MAX_TEXT_LENGTH} символов`);
    const message = await withRoomKey(roomId, async (active) => {
        const sealed = active ? await sealFile(active, roomId, file, caption) : { file, cipher: caption };
        const form = new FormData();
        form.append('file', sealed.file, sealed.file.name);
        if (sealed.cipher)
            form.append('body', sealed.cipher);
        if (options?.replyToMessageId != null)
            form.append('replyToMessageId', String(options.replyToMessageId));
        return readMessage(await apiFetch(`${CHAT}/rooms/${roomId}/messages/upload`, {
            method: 'POST',
            body: form,
        }));
    });
    invalidateChatRoomsCache();
    return message;
}

export async function fetchChatAttachmentBlob(attachmentId: number): Promise<Blob> {
    const res = await apiFetch(`${CHAT}/attachments/${attachmentId}/file`);
    if (!res.ok)
        throw parseHttpError(res.status, await res.text());
    return openAttachmentBlob(attachmentId, await res.blob());
}

/** minutes: null — turn notifications back on, 0 — mute forever. */
export async function muteChatRoom(roomId: number, minutes: number | null): Promise<string | null> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/mute`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes }),
    });
    const body = await readJson(res) as { mutedUntil?: string | null };
    invalidateChatRoomsCache();
    return body?.mutedUntil ?? null;
}

export async function markChatRoomRead(roomId: number, messageId?: number): Promise<void> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messageId != null ? { messageId } : {}),
    });
    await readJson(res);
    invalidateChatRoomsCache();
}

export async function createChatGroupRoom(title: string, memberUserIds: number[]): Promise<ChatRoom> {
    const res = await apiFetch(`${CHAT}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, memberUserIds }),
    });
    const room = await readRoom(res);
    invalidateChatRoomsCache();
    return room;
}

export async function createChatChannelRoom(title: string, memberUserIds: number[]): Promise<ChatRoom> {
    const res = await apiFetch(`${CHAT}/rooms/channel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, memberUserIds }),
    });
    const room = await readRoom(res);
    invalidateChatRoomsCache();
    return room;
}

export async function createChatPoll(roomId: number, input: CreatePollInput): Promise<ChatMessage> {
    const payload: Record<string, unknown> = {
        kind: input.kind,
        question: input.question,
        options: input.options,
        allowsMultiple: input.allowsMultiple ?? false,
        isAnonymous: input.isAnonymous ?? false,
    };
    if (input.correctOptionIndex != null)
        payload.correctOptionIndex = input.correctOptionIndex;
    if (input.explanation)
        payload.explanation = input.explanation;
    if (input.replyToMessageId != null)
        payload.replyToMessageId = input.replyToMessageId;
    return withRoomKey(roomId, async (active) => {
        const body = active
            ? { ...payload, question: '-', explanation: undefined, options: input.options.map((_, i) => String(i + 1)), cipher: await sealPoll(active, roomId, input) }
            : payload;
        return readMessage(await apiFetch(`${CHAT}/rooms/${roomId}/polls`, {
            method: 'POST',
            headers: JSON_HEADERS,
            body: JSON.stringify(body),
        }));
    });
}

function parsePinnedMessage(raw: unknown): ChatPinnedMessage | null {
    if (!raw || typeof raw !== 'object')
        return null;
    const row = raw as Record<string, unknown>;
    const id = numField(row, 'message_id', 'messageId', 0);
    if (!id)
        return null;
    return {
        message_id: id,
        preview: strField(row, 'preview', 'preview') ?? '',
        cipher: strField(row, 'cipher', 'cipher'),
        message_kind: strField(row, 'message_kind', 'messageKind') ?? 'text',
        author_user_id: numField(row, 'author_user_id', 'authorUserId', 0),
        pinned_at: strField(row, 'pinned_at', 'pinnedAt') ?? '',
    };
}

export function parseChatPins(raw: unknown): ChatPins {
    const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const itemsRaw = Array.isArray(o.items) ? o.items : Array.isArray(raw) ? raw : [];
    return {
        items: itemsRaw.map(parsePinnedMessage).filter((item): item is ChatPinnedMessage => item != null),
        can_pin: boolField(o, 'can_pin', 'canPin'),
    };
}

export function readChatPins(roomId: number, raw: unknown): Promise<ChatPins> {
    return openPins(roomId, parseChatPins(raw));
}

export async function fetchChatPins(roomId: number): Promise<ChatPins> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/pins`);
    return readChatPins(roomId, await readJson(res));
}

export async function pinChatMessage(roomId: number, messageId: number): Promise<ChatPins> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/pins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId }),
    });
    return readChatPins(roomId, await readJson(res));
}

export async function unpinChatMessage(roomId: number, messageId: number): Promise<ChatPins> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/pins/${messageId}`, { method: 'DELETE' });
    return readChatPins(roomId, await readJson(res));
}

export async function createChatChecklist(roomId: number, input: CreateChecklistInput): Promise<ChatMessage> {
    return withRoomKey(roomId, async (active) => {
        const content = active
            ? { title: '-', ...await sealChecklist(active, roomId, input) }
            : { title: input.title, tasks: input.tasks };
        return readMessage(await apiFetch(`${CHAT}/rooms/${roomId}/checklists`, {
            method: 'POST',
            headers: JSON_HEADERS,
            body: JSON.stringify({
                ...content,
                othersCanComplete: input.othersCanComplete,
                othersCanAppend: input.othersCanAppend,
            }),
        }));
    });
}

export async function toggleChatChecklistItem(checklistId: number, itemId: number): Promise<ChatMessage> {
    const res = await apiFetch(`${CHAT}/checklists/${checklistId}/items/${itemId}/toggle`, { method: 'POST' });
    return readMessage(res);
}

export async function appendChatChecklistTask(roomId: number, checklistId: number, text: string): Promise<ChatMessage> {
    if (text.length > MAX_TASK_LENGTH)
        throw new Error(`Задача длиннее ${MAX_TASK_LENGTH} символов`);
    return withRoomKey(roomId, async (active) => readMessage(await apiFetch(`${CHAT}/checklists/${checklistId}/tasks`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ text: active ? await sealTask(active, roomId, text) : text }),
    })));
}

export async function removeChatChecklistTask(checklistId: number, itemId: number): Promise<ChatMessage> {
    const res = await apiFetch(`${CHAT}/checklists/${checklistId}/items/${itemId}`, { method: 'DELETE' });
    return readMessage(res);
}

export async function voteChatPoll(pollId: number, optionIndex: number): Promise<ChatMessage> {
    const res = await apiFetch(`${CHAT}/polls/${pollId}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionIndex }),
    });
    return readMessage(res);
}

export async function closeChatPoll(pollId: number): Promise<ChatMessage> {
    const res = await apiFetch(`${CHAT}/polls/${pollId}/close`, { method: 'POST' });
    return readMessage(res);
}

export async function createOrGetChatDmRoom(otherUserId: number): Promise<ChatRoom> {
    const res = await apiFetch(`${CHAT}/rooms/dm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otherUserId }),
    });
    const room = await readRoom(res);
    invalidateChatRoomsCache();
    return room;
}

function parseRoomMembers(raw: unknown): ChatRoomMember[] {
    const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const items = Array.isArray(body.items) ? body.items : [];
    return items.map((x) => {
        const row = x as Record<string, unknown>;
        return {
            user_id: numField(row, 'user_id', 'userId', 0),
            role: strField(row, 'role', 'role') ?? '',
            joined_at: strField(row, 'joined_at', 'joinedAt') ?? '',
        };
    });
}

export async function fetchChatRoomMembers(roomId: number): Promise<ChatRoomMember[]> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/members`);
    return parseRoomMembers(await readJson(res));
}

export async function patchChatGroupRoom(roomId: number, title: string): Promise<ChatRoom> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
    });
    const room = await readRoom(res);
    invalidateChatRoomsCache();
    return room;
}

export async function deleteChatGroupRoom(roomId: number): Promise<void> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}`, { method: 'DELETE' });
    await readJson(res);
    invalidateChatRoomsCache();
}

export async function removeChatRoomMember(roomId: number, userId: number): Promise<ChatRoomMember[]> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/members/${userId}`, { method: 'DELETE' });
    const members = parseRoomMembers(await readJson(res));
    invalidateChatRoomsCache();
    return members;
}

export async function addChatRoomMembers(roomId: number, userIds: number[]): Promise<ChatRoomMember[]> {
    const res = await apiFetch(`${CHAT}/rooms/${roomId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds }),
    });
    const members = parseRoomMembers(await readJson(res));
    invalidateChatRoomsCache();
    return members;
}

export async function deleteChatMessage(messageId: number): Promise<ChatMessage> {
    const res = await apiFetch(`${CHAT}/messages/${messageId}`, { method: 'DELETE' });
    return readMessage(res);
}

export async function toggleChatReaction(
    messageId: number,
    emoji: string,
): Promise<ChatReaction[]> {
    const res = await apiFetch(`${CHAT}/messages/${messageId}/reactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji }),
    });
    const raw = await readJson(res);
    const items = Array.isArray(raw) ? raw : (Array.isArray((raw as Record<string, unknown>).items) ? (raw as Record<string, unknown>).items : [raw]);
    return parseChatReactions(Array.isArray(raw) ? raw : items);
}

export async function fetchChatPushConfig(): Promise<{ enabled: boolean; publicKey: string }> {
    const res = await apiFetch(`${CHAT}/push/vapid-public-key`);
    const raw = await readJson(res);
    return {
        enabled: raw.enabled === true,
        publicKey: typeof raw.publicKey === 'string' ? raw.publicKey : '',
    };
}

export async function saveChatPushSubscription(subscription: PushSubscriptionJSON): Promise<void> {
    const res = await apiFetch(`${CHAT}/push/subscription`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription),
    });
    await readJson(res);
}

export async function deleteChatPushSubscription(endpoint: string): Promise<void> {
    const res = await apiFetch(`${CHAT}/push/subscription`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
    });
    await readJson(res);
}
