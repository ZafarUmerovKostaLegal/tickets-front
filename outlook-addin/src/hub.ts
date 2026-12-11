import { ApiError, hubRequest, hubSend, type ClientNode } from './api';
import { readAttachmentFile, readMessageFile, type AttachmentInfo, type ItemInfo } from './mailbox';

export type HubPriority = 'high' | 'normal' | 'low';

export type HubTask = {
  id: string;
  title: string;
  status: string;
  boardColumn: string;
  projectId: string;
  projectLabel: string;
  dueOn: string | null;
  internalOn: string | null;
  priority: HubPriority;
  important: boolean;
  approval: boolean;
  archived: boolean;
  assigneeUserId: number;
  assigneeName: string;
  reviewerUserId: number | null;
  createdByUserId: number;
  commentCount: number;
  fileCount: number;
  checkTotal: number;
  checkDone: number;
  sameMessage: boolean;
};

export type HubPerson = { id: number; name: string; code: string; lead: boolean };

export type HubProject = { id: string; name: string; client: string; code: string; label: string };

export type HubMailRef = {
  messageId: string;
  conversationId: string;
  subject: string;
  fromEmail: string;
  fromName: string;
};

export type HubTaskInput = {
  title: string;
  project: HubProject;
  assignee: HubPerson;
  reviewerId: number | null;
  priority: HubPriority;
  important: boolean;
  approval: boolean;
  internalOn: string;
  dueOn: string;
  instructions: string;
  checks: string[];
  mail: HubMailRef | null;
};

export const MAX_TASK_FILE_BYTES = 15 * 1024 * 1024;

const COLUMN_LABEL: Record<string, string> = {
  todo: 'К выполнению',
  progress: 'В работе',
  waitClient: 'Ожидание клиента',
  waitGov: 'Ожидание госорганов',
  hold: 'На паузе',
  associate: 'Проверка ассоциата',
  partner: 'Согласование партнёра',
  changes: 'Нужны правки',
  done: 'Утверждено',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function readHubTask(raw: unknown): HubTask | null {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = text(row.id);
  const title = text(row.title).trim();
  if (!id || !title)
    return null;
  const priority = text(row.priority);
  return {
    id,
    title,
    status: text(row.status) || 'todo',
    boardColumn: text(row.boardColumn),
    projectId: text(row.projectId),
    projectLabel: text(row.projectLabel),
    dueOn: text(row.dueOn) || null,
    internalOn: text(row.internalOn) || null,
    priority: priority === 'high' || priority === 'low' ? priority : 'normal',
    important: row.important === true,
    approval: row.approval === true,
    archived: row.archived === true,
    assigneeUserId: num(row.assigneeUserId),
    assigneeName: text(row.assigneeName),
    reviewerUserId: typeof row.reviewerUserId === 'number' ? row.reviewerUserId : null,
    createdByUserId: num(row.createdByUserId),
    commentCount: num(row.commentCount),
    fileCount: num(row.fileCount),
    checkTotal: num(row.checkTotal),
    checkDone: num(row.checkDone),
    sameMessage: row.sameMessage === true,
  };
}

function readItems(body: unknown): HubTask[] {
  const items = (body as { items?: unknown })?.items;
  return Array.isArray(items) ? items.flatMap((item) => {
    const task = readHubTask(item);
    return task ? [task] : [];
  }) : [];
}

export function columnOf(task: Pick<HubTask, 'boardColumn' | 'status'>): string {
  if (task.boardColumn)
    return task.boardColumn;
  if (task.status === 'wait')
    return 'waitClient';
  return COLUMN_LABEL[task.status] ? task.status : 'todo';
}

export function columnLabel(task: Pick<HubTask, 'boardColumn' | 'status'>): string {
  const column = columnOf(task);
  return COLUMN_LABEL[column] ?? column;
}

export function isDone(task: Pick<HubTask, 'boardColumn' | 'status'>): boolean {
  return columnOf(task) === 'done';
}

export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function plusDays(days: number, from = new Date()): string {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return isoDay(date);
}

export function isOverdue(task: Pick<HubTask, 'dueOn' | 'boardColumn' | 'status'>, today = isoDay(new Date())): boolean {
  return Boolean(task.dueOn && task.dueOn < today && !isDone(task));
}

export function personCode(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (!parts.length)
    return '?';
  if (parts.length === 1)
    return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function readTeam(body: unknown, self: { id: number; name: string }): HubPerson[] {
  const teams = (body as { teams?: unknown })?.teams;
  const byId = new Map<number, HubPerson>();
  const add = (id: number, name: string, lead: boolean) => {
    if (!Number.isFinite(id) || id <= 0)
      return;
    const known = byId.get(id);
    const label = (known?.name || name || '').trim() || String(id);
    byId.set(id, { id, name: label, code: personCode(label), lead: Boolean(known?.lead || lead) });
  };
  if (Array.isArray(teams)) {
    for (const team of teams as Array<Record<string, unknown>>) {
      for (const member of Array.isArray(team.members) ? team.members as Array<Record<string, unknown>> : [])
        add(num(member.id), text(member.name) || text(member.email), member.lead === true);
      for (const grant of Array.isArray(team.temps) ? team.temps as Array<Record<string, unknown>> : []) {
        if (grant.active === true)
          add(num(grant.userId), text(grant.name) || text(grant.email), false);
      }
    }
  }
  if (self.id > 0) {
    const known = byId.get(self.id);
    byId.set(self.id, { id: self.id, name: self.name || known?.name || String(self.id), code: personCode(self.name || known?.name || ''), lead: Boolean(known?.lead) });
  }
  return [...byId.values()].sort((a, b) => (a.id === self.id ? -1 : b.id === self.id ? 1 : a.name.localeCompare(b.name, 'ru')));
}

export function hubProjects(clients: ClientNode[]): HubProject[] {
  const all: Array<HubProject & { mine: boolean }> = [];
  for (const client of clients) {
    if (client.archived)
      continue;
    for (const matter of client.matters) {
      if (matter.closed)
        continue;
      const name = matter.name.trim() || matter.code || matter.id;
      all.push({
        id: matter.id,
        name,
        client: client.name,
        code: matter.code,
        label: client.name ? `${name} · ${client.name}` : name,
        mine: matter.mine === true,
      });
    }
  }
  const mine = all.filter((project) => project.mine);
  const list = mine.length ? mine : all;
  return list.map(({ mine: _mine, ...project }) => project).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function filterProjects(projects: HubProject[], query: string): HubProject[] {
  const needle = query.trim().toLowerCase();
  if (!needle)
    return projects;
  return projects.filter((project) => `${project.name} ${project.client} ${project.code}`.toLowerCase().includes(needle));
}

export function mailRef(item: ItemInfo): HubMailRef {
  return {
    messageId: item.messageId,
    conversationId: item.conversationId,
    subject: item.subject,
    fromEmail: item.fromEmail,
    fromName: item.fromName,
  };
}

export function taskTitleFromSubject(subject: string): string {
  const clean = subject.replace(/^\s*((re|fw|fwd|ответ|пересл)\s*(\[\d+\])?\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim();
  return (clean && clean !== '(без темы)' ? clean : 'Задача из письма').slice(0, 500);
}

export function instructionsFromMail(item: Pick<ItemInfo, 'fromName' | 'fromEmail' | 'received' | 'subject'>, body: string, limit = 1500): string {
  const when = item.received ? new Date(item.received) : null;
  const date = when && !Number.isNaN(when.getTime()) ? when.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const from = item.fromName && item.fromName !== item.fromEmail ? `${item.fromName} <${item.fromEmail}>` : item.fromEmail;
  const head = [`Из письма: ${item.subject}`, from ? `От: ${from}` : '', date ? `Дата: ${date}` : ''].filter(Boolean).join('\n');
  const clean = body.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean)
    return head;
  const cut = clean.length > limit ? `${clean.slice(0, limit).trimEnd()}…` : clean;
  return `${head}\n\n${cut}`;
}

export function splitChecks(value: string): string[] {
  return value.split(/\n/).map((line) => line.replace(/^\s*([-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 50);
}

export function hubTaskUrl(origin: string, taskId: string): string {
  return `${origin.replace(/\/+$/, '')}/legal-hub?view=myTasks&task=${encodeURIComponent(taskId)}`;
}

export async function listHubTasks(view: 'mine' | 'review'): Promise<HubTask[]> {
  return readItems(await hubRequest<unknown>(`/tasks?view=${view}`));
}

export async function mailTasks(messageId: string, conversationId: string): Promise<HubTask[]> {
  if (!messageId && !conversationId)
    return [];
  const qs = new URLSearchParams();
  if (messageId)
    qs.set('messageId', messageId);
  if (conversationId)
    qs.set('conversationId', conversationId);
  return readItems(await hubRequest<unknown>(`/mail-tasks?${qs.toString()}`));
}

export async function hubTeam(self: { id: number; name: string }): Promise<HubPerson[]> {
  return readTeam(await hubRequest<unknown>('/teams'), self);
}

function json(method: string, payload: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
}

export async function createHubTask(input: HubTaskInput): Promise<HubTask> {
  const created = readHubTask(await hubRequest<unknown>('/tasks', json('POST', {
    title: input.title.trim(),
    description: input.instructions.trim(),
    instructions: input.instructions.trim(),
    status: 'todo',
    boardColumn: 'todo',
    projectId: input.project.id,
    projectLabel: input.project.label,
    assigneeUserId: input.assignee.id,
    assigneeName: input.assignee.name,
    assigneeCode: input.assignee.code,
    reviewerUserId: input.reviewerId,
    priority: input.priority,
    important: input.important,
    approval: input.approval,
    internalOn: input.internalOn || null,
    dueOn: input.dueOn || null,
    checks: input.checks,
    mail: input.mail,
  })));
  if (!created)
    throw new Error('Сервер не вернул задачу');
  return created;
}

export async function linkHubMail(taskId: string, mail: HubMailRef): Promise<void> {
  await hubRequest<unknown>(`/tasks/${encodeURIComponent(taskId)}/mails`, json('POST', mail));
}

export async function addHubComment(taskId: string, message: string): Promise<string> {
  const body = await hubRequest<{ createdId?: unknown }>(`/tasks/${encodeURIComponent(taskId)}/comments`, json('POST', { text: message }));
  return text(body.createdId);
}

export async function uploadHubFiles(taskId: string, files: File[], commentId = ''): Promise<void> {
  if (!files.length)
    return;
  const body = new FormData();
  for (const file of files)
    body.append('files', file);
  if (commentId)
    body.append('comment_id', commentId);
  body.append('unpack', 'true');
  const response = await hubSend(`/tasks/${encodeURIComponent(taskId)}/files`, { method: 'POST', body });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const data = await response.json() as { detail?: unknown };
      if (typeof data.detail === 'string' && data.detail)
        detail = data.detail;
    } catch {
    }
    throw new ApiError(detail, response.status);
  }
}

export type MailFiles = { files: File[]; skipped: string[] };

export async function collectMailFiles(item: ItemInfo, withMessage: boolean, attachments: AttachmentInfo[], progress: (text: string) => void): Promise<MailFiles> {
  const files: File[] = [];
  const skipped: string[] = [];
  if (withMessage) {
    progress('Читаем письмо…');
    try {
      const file = await readMessageFile(item.messageId);
      if (file.size > MAX_TASK_FILE_BYTES)
        skipped.push(`${file.name}: больше 15 МБ`);
      else
        files.push(file);
    } catch (error) {
      skipped.push(`Письмо: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const [index, attachment] of attachments.entries()) {
    progress(`Вложение ${index + 1}/${attachments.length}: ${attachment.name}`);
    if (attachment.size > MAX_TASK_FILE_BYTES) {
      skipped.push(`${attachment.name}: больше 15 МБ`);
      continue;
    }
    try {
      files.push(await readAttachmentFile(attachment));
    } catch (error) {
      skipped.push(`${attachment.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { files, skipped };
}
