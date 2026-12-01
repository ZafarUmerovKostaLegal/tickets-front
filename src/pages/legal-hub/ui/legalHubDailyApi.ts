import { apiFetch } from '@shared/api';

export type DailyEntry = {
    id: string;
    hours: number;
    projectName: string;
    clientName: string;
    taskName: string;
    description: string;
};

export type DailyEvent = {
    id: string;
    kind: string;
    text: string;
    at: string;
    taskId: string;
    taskTitle: string;
    projectLabel: string;
};

export type DailyPerson = { userId: number; name: string; entries: DailyEntry[]; events: DailyEvent[] };

function str(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function entryOf(raw: Record<string, unknown>): DailyEntry {
    return {
        id: str(raw.id),
        hours: Number(raw.hours) || 0,
        projectName: str(raw.projectName),
        clientName: str(raw.clientName),
        taskName: str(raw.taskName),
        description: str(raw.description).trim(),
    };
}

function eventOf(raw: Record<string, unknown>): DailyEvent {
    return {
        id: str(raw.id),
        kind: str(raw.kind),
        text: str(raw.text),
        at: str(raw.at),
        taskId: str(raw.taskId),
        taskTitle: str(raw.taskTitle),
        projectLabel: str(raw.projectLabel),
    };
}

async function getJson(url: string): Promise<{ people?: unknown } | null> {
    try {
        const response = await apiFetch(url, { skipGetDedupe: true });
        return response.ok ? await response.json() as { people?: unknown } : null;
    }
    catch {
        return null;
    }
}

function rows(body: { people?: unknown } | null): Record<string, unknown>[] {
    return Array.isArray(body?.people) ? body.people.filter((row): row is Record<string, unknown> => row != null && typeof row === 'object') : [];
}

export function mergeDaily(hub: Record<string, unknown>[], time: Record<string, unknown>[]): DailyPerson[] {
    const people = new Map<number, DailyPerson>();
    const person = (id: number) => {
        let found = people.get(id);
        if (!found) {
            found = { userId: id, name: '', entries: [], events: [] };
            people.set(id, found);
        }
        return found;
    };
    for (const row of hub) {
        const id = Number(row.userId);
        if (!Number.isFinite(id) || id <= 0)
            continue;
        const target = person(id);
        target.name = str(row.name).trim() || target.name;
        target.events = Array.isArray(row.events) ? row.events.map((event) => eventOf(event as Record<string, unknown>)) : [];
    }
    for (const row of time) {
        const id = Number(row.authUserId);
        if (!Number.isFinite(id) || id <= 0)
            continue;
        person(id).entries = Array.isArray(row.entries) ? row.entries.map((entry) => entryOf(entry as Record<string, unknown>)) : [];
    }
    return [...people.values()];
}

export async function fetchDailyActivity(day: string): Promise<{ people: DailyPerson[]; timeDenied: boolean } | null> {
    const tz = -new Date(`${day}T12:00:00`).getTimezoneOffset();
    const [hub, time] = await Promise.all([
        getJson(`/api/v1/legal-hub/daily?date=${encodeURIComponent(day)}&tz=${tz}`),
        getJson(`/api/v1/time-tracking/teams/mine/daily?date=${encodeURIComponent(day)}`),
    ]);
    if (hub == null && time == null)
        return null;
    return { people: mergeDaily(rows(hub), rows(time)), timeDenied: time == null };
}
