import { apiFetch } from '@shared/api';
import type { MineTask } from './LegalHubMyTasks';
import type { TaskAssignee, TaskCheck, TaskReviewer, TaskComment, TaskFile, TaskHistory, TaskHistoryKind, TaskPriorityId, TaskStatusId } from './legalHubTasks';

type ApiTask = {
    commentCount?: unknown;
    fileCount?: unknown;
    checkTotal?: unknown;
    checkDone?: unknown;
    id?: unknown;
    title?: unknown;
    status?: unknown;
    assigneeUserId?: unknown;
    reviewerUserId?: unknown;
    reviewers?: unknown;
    assigneeName?: unknown;
    assigneeCode?: unknown;
    assignees?: unknown;
    projectId?: unknown;
    projectLabel?: unknown;
    priority?: unknown;
    dueOn?: unknown;
    internalOn?: unknown;
    reviewOn?: unknown;
    instructions?: unknown;
    important?: unknown;
    approval?: unknown;
    boardColumn?: unknown;
    archived?: unknown;
};

type ApiStamp = { createdAt?: unknown };

const STATUSES = new Set(['partner', 'progress', 'wait', 'changes', 'associate', 'todo']);
const PRIORITIES = new Set(['high', 'normal', 'low']);
const HISTORY = new Set(['created', 'started', 'review', 'file', 'comment', 'taken', 'submitted', 'returned', 'approved', 'accepted', 'reminded', 'completed', 'reassigned', 'edited']);

function text(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function stamp(value: unknown): { when: string; time: string } {
    const iso = text(value);
    const date = new Date(iso);
    if (Number.isNaN(date.getTime()))
        return { when: '', time: '' };
    const pad = (part: number) => String(part).padStart(2, '0');
    return {
        when: `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`,
        time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    };
}

function readAssignees(value: unknown): TaskAssignee[] | undefined {
    if (!Array.isArray(value))
        return undefined;
    return value.flatMap((item) => {
        const row = item as { userId?: unknown; name?: unknown; code?: unknown } | null;
        return typeof row?.userId === 'number' ? [{ id: row.userId, name: text(row.name).trim(), code: text(row.code).trim() }] : [];
    });
}

function readReviewers(value: unknown): TaskReviewer[] | undefined {
    if (!Array.isArray(value))
        return undefined;
    return value.flatMap((item) => {
        const row = item as { userId?: unknown; approved?: unknown } | null;
        return typeof row?.userId === 'number' ? [{ id: row.userId, approved: row.approved === true }] : [];
    });
}

/** The whole list, plus the first one for a server that knows only one reviewer. */
function reviewersBody(ids: number[]) {
    return ids.length > 0 ? { reviewers: ids, reviewerUserId: ids[0] } : { reviewers: ids, clearReviewer: true };
}

function assigneesBody(people: TaskAssignee[]) {
    return {
        assignees: people.map((person) => ({ userId: person.id, name: person.name, code: person.code })),
        assigneeUserId: people[0]?.id,
        assigneeName: people[0]?.name,
        assigneeCode: people[0]?.code,
    };
}

export function mineTaskFromApi(row: ApiTask): MineTask | null {
    const id = text(row.id);
    const title = text(row.title).trim();
    if (!id || !title)
        return null;
    const status = text(row.status);
    const priority = text(row.priority);
    const boardColumn = text(row.boardColumn);
    return {
        id,
        project: 'solar',
        projectId: text(row.projectId),
        projectName: text(row.projectLabel),
        title,
        workstream: '—',
        owner: 'ja1',
        assigneeId: typeof row.assigneeUserId === 'number' ? row.assigneeUserId : undefined,
        assigneeName: text(row.assigneeName),
        assigneeCode: text(row.assigneeCode),
        assignees: readAssignees(row.assignees),
        reviewer: row.approval === true ? 'partner' : null,
        reviewerId: typeof row.reviewerUserId === 'number' ? row.reviewerUserId : undefined,
        reviewers: readReviewers(row.reviewers),
        status: (STATUSES.has(status) ? status : 'todo') as TaskStatusId,
        priority: (PRIORITIES.has(priority) ? priority : 'normal') as TaskPriorityId,
        reviewOn: text(row.reviewOn) || null,
        clientOn: text(row.dueOn),
        minutes: 0,
        done: boardColumn === 'done' || boardColumn === 'completed',
        hours: 0,
        internalOn: text(row.internalOn),
        instructions: text(row.instructions),
        important: row.important === true,
        approval: row.approval === true,
        boardColumn: boardColumn || undefined,
        archived: row.archived === true,
        commentCount: Number(row.commentCount) || 0,
        fileCount: Number(row.fileCount) || 0,
        checkTotal: Number(row.checkTotal) || 0,
        checkDone: Number(row.checkDone) || 0,
    };
}

async function fetchTaskList(view: 'team' | 'mine'): Promise<MineTask[] | null> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks?view=${view}`, { skipGetDedupe: true });
        if (!response.ok)
            return null;
        const body = await response.json() as { items?: unknown };
        if (!Array.isArray(body.items))
            return null;
        return body.items.flatMap((item) => {
            const task = mineTaskFromApi(item as ApiTask);
            return task ? [task] : [];
        });
    }
    catch {
        return null;
    }
}

export async function listLegalHubTasks(): Promise<MineTask[] | null> {
    return (await fetchTaskList('team')) ?? fetchTaskList('mine');
}

export async function createLegalHubTask(input: {
    title: string;
    projectId: string;
    projectLabel: string;
    assignees: TaskAssignee[];
    reviewers?: number[];
    status: string;
    priority: string;
    dueOn: string;
    internalOn: string;
    instructions: string;
    approval: boolean;
    boardColumn: string;
}): Promise<{ task: MineTask | null; error: string }> {
    try {
        const response = await apiFetch('/api/v1/legal-hub/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: input.title,
                description: input.instructions,
                status: input.status,
                ...assigneesBody(input.assignees),
                ...(input.reviewers?.length ? reviewersBody(input.reviewers) : { reviewerUserId: null }),
                projectId: input.projectId,
                projectLabel: input.projectLabel,
                priority: input.priority,
                dueOn: input.dueOn || null,
                internalOn: input.internalOn || null,
                instructions: input.instructions,
                approval: input.approval,
                boardColumn: input.boardColumn,
            }),
        });
        if (!response.ok)
            return { task: null, error: await readErrorDetail(response) };
        return { task: mineTaskFromApi(await response.json() as ApiTask), error: '' };
    }
    catch {
        return { task: null, error: '' };
    }
}

async function readErrorDetail(response: Response): Promise<string> {
    try {
        const body = await response.json() as { detail?: unknown };
        return typeof body.detail === 'string' ? body.detail.trim() : '';
    }
    catch {
        return '';
    }
}

export type ApiDetail = {
    actions?: unknown;
    comments?: unknown;
    files?: unknown;
    history?: unknown;
    checks?: unknown;
    createdId?: unknown;
};

export type LegalHubTaskActivity = {
    comments: TaskComment[];
    files: TaskFile[];
    history: TaskHistory[];
    checks: TaskCheck[];
    actions: TaskActionId[];
};

export type TaskActionId = 'take' | 'submit' | 'return' | 'approve' | 'complete' | 'reassign';
const ACTIONS = new Set<string>(['take', 'submit', 'return', 'approve', 'complete', 'reassign']);

function readFile(item: unknown): TaskFile | null {
    const row = item as { id?: unknown; name?: unknown; kind?: unknown; size?: unknown; checkId?: unknown; commentId?: unknown } & ApiStamp;
    const id = text(row.id);
    const name = text(row.name);
    if (!id || !name)
        return null;
    const when = stamp(row.createdAt);
    return {
        id,
        name,
        kind: text(row.kind) === 'pdf' ? 'pdf' : 'docx',
        size: text(row.size),
        when: when.when,
        checkId: text(row.checkId) || undefined,
        commentId: text(row.commentId) || undefined,
    };
}

export function readActivity(body: ApiDetail): LegalHubTaskActivity {
    const comments = Array.isArray(body.comments) ? body.comments.flatMap((item): TaskComment[] => {
        const row = item as { id?: unknown; author?: unknown; authorUserId?: unknown; text?: unknown; files?: unknown } & ApiStamp;
        const id = text(row.id);
        const message = text(row.text);
        if (!id || !message)
            return [];
        const when = stamp(row.createdAt);
        const files = Array.isArray(row.files) ? row.files.flatMap((file) => {
            const stored = readFile(file);
            return stored ? [{ id: stored.id, name: stored.name }] : [];
        }) : [];
        return [{
            id,
            author: text(row.author),
            authorUserId: typeof row.authorUserId === 'number' ? row.authorUserId : undefined,
            text: message,
            when: when.when,
            time: when.time,
            files,
        }];
    }) : [];
    const files = Array.isArray(body.files) ? body.files.flatMap((item) => {
        const stored = readFile(item);
        return stored ? [stored] : [];
    }) : [];
    const history = Array.isArray(body.history) ? body.history.flatMap((item): TaskHistory[] => {
        const row = item as { id?: unknown; kind?: unknown; actor?: unknown; text?: unknown } & ApiStamp;
        const id = text(row.id);
        const kind = text(row.kind);
        if (!id || !HISTORY.has(kind))
            return [];
        const when = stamp(row.createdAt);
        return [{
            id,
            kind: kind as TaskHistoryKind,
            when: when.when,
            time: when.time,
            actor: text(row.actor),
            text: text(row.text),
        }];
    }) : [];
    const checks = Array.isArray(body.checks) ? body.checks.flatMap((item): TaskCheck[] => {
        const row = item as { id?: unknown; label?: unknown; done?: unknown; notes?: unknown; files?: unknown };
        const id = text(row.id);
        const label = text(row.label).trim();
        if (!id || !label)
            return [];
        const notes = Array.isArray(row.notes) ? row.notes.flatMap((note) => {
            const stored = note as { id?: unknown; text?: unknown };
            const noteId = text(stored.id);
            const noteText = text(stored.text).trim();
            return noteId && noteText ? [{ id: noteId, text: noteText }] : [];
        }) : [];
        const checkFiles = Array.isArray(row.files) ? row.files.flatMap((file) => {
            const stored = file as { id?: unknown; name?: unknown };
            const fileId = text(stored.id);
            const fileName = text(stored.name);
            return fileId && fileName ? [{ id: fileId, name: fileName }] : [];
        }) : [];
        return [{ id, label, done: row.done === true, notes, files: checkFiles }];
    }) : [];
    const actions = Array.isArray(body.actions)
        ? body.actions.filter((item): item is TaskActionId => typeof item === 'string' && ACTIONS.has(item))
        : [];
    return { comments, files, history, checks, actions };
}

export async function fetchLegalHubTaskActivity(taskId: string): Promise<LegalHubTaskActivity | null> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}`);
        if (!response.ok)
            return null;
        return readActivity(await response.json() as ApiDetail);
    }
    catch {
        return null;
    }
}

export async function patchLegalHubTask(taskId: string, patch: {
    title?: string;
    priority?: string;
    instructions?: string;
    important?: boolean;
    projectId?: string;
    projectLabel?: string;
    assignees?: TaskAssignee[];
    reviewers?: number[];
    status?: string;
    boardColumn?: string;
    reviewerUserId?: number | null;
    dueOn?: string | null;
    internalOn?: string | null;
    reviewOn?: string | null;
    clearDueOn?: boolean;
    clearInternalOn?: boolean;
    clearReviewOn?: boolean;
    notifyDates?: boolean;
    notifyReview?: boolean;
    approval?: boolean;
    archived?: boolean;
}): Promise<boolean> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...patch,
                ...(patch.assignees ? assigneesBody(patch.assignees) : {}),
                ...(patch.reviewers ? reviewersBody(patch.reviewers) : {}),
            }),
        });
        const people = patch.assignees?.map((person) => person.id) ?? [];
        const checkers = patch.reviewers ?? [];
        if (!response.ok || (people.length < 2 && checkers.length < 2))
            return response.ok;
        // A server without support for several people answers 200 and silently keeps only the first one.
        const body = await response.json() as ApiTask;
        const savedPeople = new Set(readAssignees(body.assignees)?.map((person) => person.id));
        const savedCheckers = new Set(readReviewers(body.reviewers)?.map((person) => person.id));
        return (people.length < 2 || people.every((id) => savedPeople.has(id)))
            && (checkers.length < 2 || checkers.every((id) => savedCheckers.has(id)));
    }
    catch {
        return false;
    }
}

export async function addLegalHubComment(taskId: string, message: string, attachments: File[] = []): Promise<LegalHubTaskActivity | null> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: message }),
        });
        if (!response.ok)
            return null;
        const body = await response.json() as ApiDetail;
        const createdId = text(body.createdId);
        if (attachments.length > 0 && createdId) {
            const uploaded = await uploadLegalHubFiles(taskId, attachments, { commentId: createdId });
            return uploaded ?? readActivity(body);
        }
        return readActivity(body);
    }
    catch {
        return null;
    }
}

export type LegalHubArchiveResult = { name: string; unpacked: number; keptWhole: string; skipped: string[] };

export type LegalHubUpload = { activity: LegalHubTaskActivity | null; error: string; archives: LegalHubArchiveResult[] };

function readArchives(raw: unknown): LegalHubArchiveResult[] {
    return Array.isArray(raw) ? raw.flatMap((item) => {
        const row = item as { name?: unknown; unpacked?: unknown; keptWhole?: unknown; skipped?: unknown };
        const name = text(row.name);
        if (!name)
            return [];
        return [{
            name,
            unpacked: Number(row.unpacked) || 0,
            keptWhole: text(row.keptWhole),
            skipped: Array.isArray(row.skipped) ? row.skipped.filter((line): line is string => typeof line === 'string') : [],
        }];
    }) : [];
}

export async function uploadLegalHubFilesDetailed(taskId: string, files: File[], link?: { checkId?: string; commentId?: string }): Promise<LegalHubUpload> {
    const body = new FormData();
    for (const file of files)
        body.append('files', file);
    if (link?.checkId)
        body.append('check_id', link.checkId);
    if (link?.commentId)
        body.append('comment_id', link.commentId);
    body.append('unpack', 'true');
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}/files`, {
            method: 'POST',
            body,
        });
        if (!response.ok)
            return { activity: null, error: await readErrorDetail(response), archives: [] };
        const data = await response.json() as ApiDetail & { archives?: unknown };
        return { activity: readActivity(data), error: '', archives: readArchives(data.archives) };
    }
    catch {
        return { activity: null, error: '', archives: [] };
    }
}

export async function uploadLegalHubFiles(taskId: string, files: File[], link?: { checkId?: string; commentId?: string }): Promise<LegalHubTaskActivity | null> {
    return (await uploadLegalHubFilesDetailed(taskId, files, link)).activity;
}

async function writeTask(taskId: string, path: string, method: string, payload?: unknown): Promise<LegalHubTaskActivity | null> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}${path}`, {
            method,
            headers: payload == null ? undefined : { 'Content-Type': 'application/json' },
            body: payload == null ? undefined : JSON.stringify(payload),
        });
        if (!response.ok)
            return null;
        return readActivity(await response.json() as ApiDetail);
    }
    catch {
        return null;
    }
}

export function addLegalHubCheck(taskId: string, label: string) {
    return writeTask(taskId, '/checks', 'POST', { label });
}

export function patchLegalHubCheck(taskId: string, checkId: string, done: boolean) {
    return writeTask(taskId, `/checks/${encodeURIComponent(checkId)}`, 'PATCH', { done });
}

export function renameLegalHubCheck(taskId: string, checkId: string, label: string) {
    return writeTask(taskId, `/checks/${encodeURIComponent(checkId)}`, 'PATCH', { label });
}

export function deleteLegalHubCheck(taskId: string, checkId: string) {
    return writeTask(taskId, `/checks/${encodeURIComponent(checkId)}`, 'DELETE');
}

export function addLegalHubCheckNote(taskId: string, checkId: string, message: string) {
    return writeTask(taskId, `/checks/${encodeURIComponent(checkId)}/notes`, 'POST', { text: message });
}

export function deleteLegalHubCheckNote(taskId: string, checkId: string, noteId: string) {
    return writeTask(taskId, `/checks/${encodeURIComponent(checkId)}/notes/${encodeURIComponent(noteId)}`, 'DELETE');
}

export async function deleteLegalHubFile(taskId: string, fileId: string): Promise<boolean> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`, {
            method: 'DELETE',
        });
        return response.ok;
    }
    catch {
        return false;
    }
}

async function fetchBlob(path: string): Promise<Blob | null> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${path}`);
        if (!response.ok)
            return null;
        return await response.blob();
    }
    catch {
        return null;
    }
}

export function fetchLegalHubFileBlob(taskId: string, fileId: string): Promise<Blob | null> {
    return fetchBlob(`${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`);
}

export type LegalHubArchiveEntry = { index: number; name: string; folder: string; size: number; locked: boolean };

export type LegalHubArchiveListing = { entries: LegalHubArchiveEntry[]; problem: string };

export function readArchiveListing(raw: unknown): LegalHubArchiveListing {
    const data = raw as { supported?: unknown; reason?: unknown; entries?: unknown };
    if (data.supported !== true)
        return { entries: [], problem: text(data.reason) || ARCHIVE_FAILED };
    const entries = (Array.isArray(data.entries) ? data.entries : []).flatMap((item) => {
        const row = item as { index?: unknown; path?: unknown; dir?: unknown; size?: unknown; encrypted?: unknown };
        const path = text(row.path);
        if (row.dir === true || !path || path.startsWith('__MACOSX/'))
            return [];
        const cut = path.lastIndexOf('/');
        return [{
            index: Number(row.index),
            name: path.slice(cut + 1),
            folder: cut > 0 ? path.slice(0, cut) : '',
            size: Number(row.size) || 0,
            locked: row.encrypted === true,
        }];
    });
    const byPath = (entry: LegalHubArchiveEntry) => `${entry.folder}/${entry.name}`;
    return { entries: entries.sort((a, b) => byPath(a).localeCompare(byPath(b), 'ru', { numeric: true })), problem: '' };
}

const ARCHIVE_FAILED = 'Не удалось открыть архив. Скачайте его.';

export async function fetchLegalHubArchive(taskId: string, fileId: string): Promise<LegalHubArchiveListing> {
    try {
        const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}/archive`);
        return response.ok ? readArchiveListing(await response.json()) : { entries: [], problem: ARCHIVE_FAILED };
    }
    catch {
        return { entries: [], problem: ARCHIVE_FAILED };
    }
}

export async function fetchLegalHubArchiveFile(taskId: string, fileId: string, index: number): Promise<Blob | null> {
    return fetchBlob(`${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}/archive/${index}`);
}

export async function downloadLegalHubFile(taskId: string, fileId: string, name: string): Promise<void> {
    const response = await apiFetch(`/api/v1/legal-hub/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(fileId)}`);
    if (!response.ok)
        return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
}
