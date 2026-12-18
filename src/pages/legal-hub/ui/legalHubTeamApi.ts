import { apiFetch } from '@shared/api';
import type { MineTask } from './LegalHubMyTasks';
import { mineTaskFromApi, readActivity, type ApiDetail, type LegalHubTaskActivity, type TaskActionId } from './legalHubTaskApi';

const BASE = '/api/v1/legal-hub';

export type TeamPerson = { id: number; name: string; email?: string; lead?: boolean };

export type TempGrant = {
    id: string;
    userId: number;
    name: string;
    email: string;
    expiresOn: string;
    grantedBy: string;
    active: boolean;
};

export type HubTeam = {
    id: string;
    name: string;
    partnerId: number;
    memberIds: number[];
    members: TeamPerson[];
    viaTemp: boolean;
    canManage: boolean;
    temps: TempGrant[];
};

export type HubTeams = { userId: number; mates: number[]; teams: HubTeam[] };

export type ProjectStage = 'todo' | 'progress' | 'wait' | 'review' | 'changes' | 'done';
export const PROJECT_STAGES: ProjectStage[] = ['todo', 'progress', 'wait', 'review', 'changes', 'done'];

export type ProjectMapRow = {
    id: string;
    name: string;
    total: number;
    done: number;
    progress: number;
    stage: ProjectStage;
    stages: Record<ProjectStage, number>;
    overdue: number;
    nextDue: string | null;
    people: number[];
    updatedAt: string;
};

export type TeamStats = {
    totals: { open: number; overdue: number; dueWeek: number; review: number; changes: number; done30: number; returned30: number };
    people: Array<{ userId: number; open: number; overdue: number; done30: number; review: number; byStage: Partial<Record<ProjectStage, number>> }>;
    projects: ProjectMapRow[];
};

async function failure(response: Response): Promise<string> {
    try {
        const body = await response.json() as { detail?: unknown };
        if (typeof body.detail === 'string' && body.detail)
            return body.detail;
    }
    catch {
    }
    return `HTTP ${response.status}`;
}

async function getJson<T>(path: string): Promise<T> {
    const response = await apiFetch(`${BASE}${path}`);
    if (!response.ok)
        throw new Error(await failure(response));
    return await response.json() as T;
}

async function sendJson<T>(path: string, method: string, payload?: unknown): Promise<T> {
    const response = await apiFetch(`${BASE}${path}`, {
        method,
        headers: payload == null ? undefined : { 'Content-Type': 'application/json' },
        body: payload == null ? undefined : JSON.stringify(payload),
    });
    if (!response.ok)
        throw new Error(await failure(response));
    return await response.json() as T;
}

let teamsCache: { at: number; value: Promise<HubTeams> } | null = null;

export function fetchHubTeams(force = false): Promise<HubTeams> {
    if (!force && teamsCache && Date.now() - teamsCache.at < 60_000)
        return teamsCache.value;
    const value = getJson<unknown>('/teams').then(normalizeHubTeams).catch((error: unknown) => {
        teamsCache = null;
        throw error;
    });
    teamsCache = { at: Date.now(), value };
    return value;
}

export function teammates(data: HubTeams): TeamPerson[] {
    const byId = new Map<number, TeamPerson>();
    for (const team of data.teams) {
        for (const person of team.members)
            byId.set(person.id, { ...byId.get(person.id), ...person, lead: person.lead || byId.get(person.id)?.lead });
        for (const grant of team.temps) {
            if (grant.active && !byId.has(grant.userId))
                byId.set(grant.userId, { id: grant.userId, name: grant.name || grant.email, email: grant.email });
        }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function grantTempAccess(teamId: string, input: { userId: number; userName: string; userEmail: string; expiresOn: string }) {
    teamsCache = null;
    return sendJson<TempGrant>(`/teams/${encodeURIComponent(teamId)}/temp-access`, 'POST', input);
}

export function revokeTempAccess(teamId: string, grantId: string) {
    teamsCache = null;
    return sendJson<{ ok: true }>(`/teams/${encodeURIComponent(teamId)}/temp-access/${encodeURIComponent(grantId)}`, 'DELETE');
}

export function fetchProjectMap() {
    return getJson<{ stages: ProjectStage[]; projects: ProjectMapRow[] }>('/projects/map');
}

export function normalizeHubTeams(raw: unknown): HubTeams {
    const body = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof HubTeams, unknown>>;
    const teams = (Array.isArray(body.teams) ? body.teams : [])
        .filter((team): team is HubTeam => team != null && typeof team === 'object')
        .map((team) => ({
            ...team,
            memberIds: Array.isArray(team.memberIds) ? team.memberIds : [],
            members: Array.isArray(team.members) ? team.members : [],
            temps: Array.isArray(team.temps) ? team.temps : [],
        }));
    return {
        userId: typeof body.userId === 'number' ? body.userId : 0,
        mates: Array.isArray(body.mates) ? body.mates.filter((id): id is number => typeof id === 'number') : [],
        teams,
    };
}

export async function fetchTeamStats(): Promise<TeamStats> {
    return normalizeTeamStats(await getJson<unknown>('/stats'));
}

export function normalizeTeamStats(raw: unknown): TeamStats {
    const body = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TeamStats, unknown>>;
    const totals = (body.totals && typeof body.totals === 'object' ? body.totals : {}) as Partial<TeamStats['totals']>;
    const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
    return {
        totals: {
            open: num(totals.open),
            overdue: num(totals.overdue),
            dueWeek: num(totals.dueWeek),
            review: num(totals.review),
            changes: num(totals.changes),
            done30: num(totals.done30),
            returned30: num(totals.returned30),
        },
        people: (Array.isArray(body.people) ? body.people : [])
            .filter((row): row is TeamStats['people'][number] => row != null && typeof row === 'object')
            .map((row) => ({ ...row, byStage: row.byStage && typeof row.byStage === 'object' ? row.byStage : {} })),
        projects: (Array.isArray(body.projects) ? body.projects : []) as ProjectMapRow[],
    };
}

export type ReminderTarget = 'reviewer' | 'assignee';

/** The bell: reminds whoever the task is waiting for (the server decides who that is). */
export async function remindTask(taskId: string): Promise<{ to: ReminderTarget; count: number; activity: LegalHubTaskActivity }> {
    const body = await sendJson<ApiDetail & { reminder?: { to?: unknown; count?: unknown } }>(`/tasks/${encodeURIComponent(taskId)}/remind`, 'POST');
    return {
        to: body.reminder?.to === 'reviewer' ? 'reviewer' : 'assignee',
        count: Number(body.reminder?.count) || 1,
        activity: readActivity(body),
    };
}

export async function runTaskAction(taskId: string, action: TaskActionId, options: { comment?: string; userId?: number } = {}): Promise<{
    task: MineTask | null;
    activity: LegalHubTaskActivity;
}> {
    const body = await sendJson<ApiDetail>(`/tasks/${encodeURIComponent(taskId)}/action`, 'POST', { action, ...options });
    return { task: mineTaskFromApi(body as Parameters<typeof mineTaskFromApi>[0]), activity: readActivity(body) };
}
