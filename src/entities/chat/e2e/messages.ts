import { inertBlob } from '@shared/lib/inertBlob';
import type { ChatAttachment, ChatMessage, ChatPins, CreateChecklistInput, CreatePollInput } from '../types';
import { bodyContext, cipherEpoch, decryptBytes, encryptBytes, openText, sealText, sha256 } from './crypto';
import { keyForCipher, type ActiveRoomKey } from './session';

/** What an encrypted message body holds; one body serves text, files, polls and checklists. */
type Content = {
    text?: string;
    file?: { name: string; type: string; size: number; hash: string };
    poll?: { question: string; options: string[]; explanation?: string };
    checklist?: string;
};

type SealedFile = { roomId: number; authorId: number; cipher: string; type: string; hash: string };

const PROBLEM_TEXT = {
    locked: 'Подтвердите это устройство, чтобы прочитать',
    missing: 'Ключ ещё не получен. Он придёт, когда кто-то из участников откроет чат',
    unsupported: 'Это устройство не поддерживает шифрование',
    damaged: 'Сообщение повреждено',
} as const;

/** The server cannot see the name of an encrypted file, so its block list is applied here. */
const BLOCKED_FILE = /\.(s?html?|xhtml|svgz?|xml|xsl|xsd|m?js|css|php|phtml|aspx?|jsp|cgi|hta|wsf|vbs|ps1|bat|cmd|sh|exe|dll|jar|war|scr)$/i;

const NEUTRAL_TEXT = 'Новое сообщение';

const sealedFiles = new Map<number, SealedFile>();

type Opened = { content: Content } | { problem: string };

async function openBody(roomId: number, authorId: number, cipher: string): Promise<Opened> {
    const epochOf = cipherEpoch(cipher);
    try {
        const found = await keyForCipher(roomId, cipher);
        if ('problem' in found)
            return { problem: PROBLEM_TEXT[found.problem] };
        const plain = await openText(found.key, cipher, bodyContext(roomId, epochOf, authorId, 'message'));
        return { content: JSON.parse(plain) as Content };
    }
    catch {
        return { problem: PROBLEM_TEXT.damaged };
    }
}

function contentPreview(content: Content): string {
    return content.text || content.poll?.question || content.checklist || content.file?.name || '';
}

async function openTask(roomId: number, cipher: string): Promise<string> {
    try {
        const found = await keyForCipher(roomId, cipher);
        if ('problem' in found)
            return PROBLEM_TEXT[found.problem];
        return await openText(found.key, cipher, bodyContext(roomId, cipherEpoch(cipher), 0, 'task'));
    }
    catch {
        return PROBLEM_TEXT.damaged;
    }
}

function openAttachment(message: ChatMessage, attachment: ChatAttachment, file: NonNullable<Content['file']>): ChatAttachment {
    sealedFiles.set(attachment.id, {
        roomId: message.room_id,
        authorId: message.author_user_id,
        cipher: message.cipher!,
        type: file.type,
        hash: file.hash,
    });
    return { ...attachment, file_name: file.name, content_type: file.type, size_bytes: file.size };
}

export async function openMessage(message: ChatMessage): Promise<ChatMessage> {
    const reply = message.reply_to;
    if (!message.cipher && !reply?.cipher)
        return message;
    const next = { ...message };
    if (reply?.cipher) {
        const opened = await openBody(message.room_id, reply.author_user_id, reply.cipher);
        next.reply_to = { ...reply, body: 'content' in opened ? contentPreview(opened.content) || 'Файл' : opened.problem };
    }
    if (!message.cipher)
        return next;
    const opened = await openBody(message.room_id, message.author_user_id, message.cipher);
    if ('problem' in opened) {
        next.body = opened.problem;
        next.attachments = [];
        if (next.poll)
            next.poll = { ...next.poll, question: opened.problem };
        if (next.checklist)
            next.checklist = { ...next.checklist, title: opened.problem };
        return next;
    }
    const { content } = opened;
    next.body = content.text ?? content.poll?.question ?? content.checklist ?? '';
    const file = content.file;
    next.attachments = file ? message.attachments.slice(0, 1).map((item) => openAttachment(message, item, file)) : [];
    if (message.poll && content.poll) {
        const { question, options, explanation } = content.poll;
        const answered = message.poll.correct_option_index != null && message.poll.my_votes.length > 0;
        next.poll = {
            ...message.poll,
            question,
            options: message.poll.options.map((option) => ({ ...option, text: options[option.index] ?? option.text })),
            explanation: answered ? explanation ?? null : null,
        };
    }
    if (message.checklist) {
        next.checklist = {
            ...message.checklist,
            title: content.checklist ?? message.checklist.title,
            tasks: await Promise.all(message.checklist.tasks.map(async (task) => (
                task.cipher ? { ...task, text: await openTask(message.room_id, task.cipher) } : task
            ))),
        };
    }
    return next;
}

export function openMessages(messages: ChatMessage[]): Promise<ChatMessage[]> {
    return Promise.all(messages.map(openMessage));
}

export async function openPins(roomId: number, pins: ChatPins): Promise<ChatPins> {
    const items = await Promise.all(pins.items.map(async (pin) => {
        if (!pin.cipher)
            return pin;
        const opened = await openBody(roomId, pin.author_user_id, pin.cipher);
        const preview = 'content' in opened ? contentPreview(opened.content).replace(/\s+/g, ' ').slice(0, 140) : opened.problem;
        return { ...pin, preview };
    }));
    return { ...pins, items };
}

/** Notifications may appear on a locked screen, so they never show the text of an encrypted chat. */
export function neutralForNotification(message: ChatMessage): ChatMessage {
    if (!message.cipher)
        return message;
    return { ...message, body: NEUTRAL_TEXT, message_kind: 'text', attachments: [], poll: null, checklist: null };
}

function sealContent(active: ActiveRoomKey, roomId: number, content: Content): Promise<string> {
    const context = bodyContext(roomId, active.epoch, active.authorId, 'message');
    return sealText(active.key, active.epoch, JSON.stringify(content), context);
}

export function sealMessageText(active: ActiveRoomKey, roomId: number, text: string): Promise<string> {
    return sealContent(active, roomId, { text });
}

export function sealPoll(active: ActiveRoomKey, roomId: number, input: CreatePollInput): Promise<string> {
    const { question, options, explanation } = input;
    return sealContent(active, roomId, { poll: { question, options, explanation: explanation || undefined } });
}

export function sealTask(active: ActiveRoomKey, roomId: number, text: string): Promise<string> {
    return sealText(active.key, active.epoch, text, bodyContext(roomId, active.epoch, 0, 'task'));
}

export async function sealChecklist(
    active: ActiveRoomKey,
    roomId: number,
    input: CreateChecklistInput,
): Promise<{ cipher: string; tasks: string[] }> {
    return {
        cipher: await sealContent(active, roomId, { checklist: input.title }),
        tasks: await Promise.all(input.tasks.map((task) => sealTask(active, roomId, task))),
    };
}

export async function sealFile(
    active: ActiveRoomKey,
    roomId: number,
    file: File,
    caption: string,
): Promise<{ cipher: string; file: File }> {
    if (BLOCKED_FILE.test(file.name))
        throw new Error('Файлы этого типа отправлять нельзя');
    const context = bodyContext(roomId, active.epoch, active.authorId, 'file');
    const bytes = await encryptBytes(active.key, new Uint8Array(await file.arrayBuffer()), context);
    const cipher = await sealContent(active, roomId, {
        text: caption || undefined,
        file: {
            name: file.name,
            type: file.type || 'application/octet-stream',
            size: file.size,
            hash: await sha256(bytes),
        },
    });
    return { cipher, file: new File([bytes], 'encrypted.bin', { type: 'application/octet-stream' }) };
}

/** Decrypts a downloaded attachment if it belongs to an encrypted message, otherwise returns it as is. */
export async function openAttachmentBlob(attachmentId: number, blob: Blob): Promise<Blob> {
    const sealed = sealedFiles.get(attachmentId);
    if (!sealed)
        return blob;
    const found = await keyForCipher(sealed.roomId, sealed.cipher);
    if ('problem' in found)
        throw new Error(PROBLEM_TEXT[found.problem]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (await sha256(bytes) !== sealed.hash)
        throw new Error('Файл на сервере подменён или повреждён');
    const epoch = cipherEpoch(sealed.cipher);
    const plain = await decryptBytes(found.key, bytes, bodyContext(sealed.roomId, epoch, sealed.authorId, 'file'));
    return inertBlob(new Blob([plain], { type: sealed.type }));
}

