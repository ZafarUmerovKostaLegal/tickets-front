import { apiFetch } from '@shared/api';

const BASE = '/api/v1/kosta-daily/secret-santa';

export type SantaGame = { title: string; budget: string; exchangeOn: string | null; status: 'draft' | 'drawn' };

export type SantaMine = {
    game: SantaGame | null;
    isAdmin: boolean;
    participant: boolean;
    revealed: boolean;
    receiver: string | null;
    wheel: string[];
};

export type SantaParticipant = { userId: number; name: string };

export type SantaAdmin = { game: SantaGame | null; participants: SantaParticipant[]; revealedCount: number };

async function readError(response: Response): Promise<Error> {
    try {
        const body = await response.json() as { detail?: unknown };
        if (typeof body.detail === 'string')
            return new Error(body.detail);
    }
    catch {
    }
    return new Error(`HTTP ${response.status}`);
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await apiFetch(`${BASE}${path}`, {
        ...init,
        headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
        skipGetDedupe: true,
    } as RequestInit);
    if (!response.ok)
        throw await readError(response);
    return await response.json() as T;
}

export function fetchMySanta(): Promise<SantaMine> {
    return call<SantaMine>('');
}

export function revealSanta(): Promise<{ receiver: string }> {
    return call('/reveal', { method: 'POST' });
}

export function fetchSantaAdmin(): Promise<SantaAdmin> {
    return call('/admin');
}

export function saveSantaGame(body: { title: string; budget: string; exchangeOn: string; participants: SantaParticipant[] }): Promise<SantaAdmin> {
    return call('/admin', { method: 'PUT', body: JSON.stringify(body) });
}

export function drawSanta(): Promise<SantaAdmin> {
    return call('/admin/draw', { method: 'POST' });
}

export function resetSanta(): Promise<SantaAdmin> {
    return call('/admin/reset', { method: 'POST' });
}

/** Wheel segments: the receiver always lands on the wheel, at a random place. */
export function wheelSegments(names: readonly string[], receiver: string | null, random: () => number = Math.random): { names: string[]; target: number } {
    const base = names.filter((name) => name.trim()).slice(0, 12);
    const filler = ['?', '★', '?', '❄', '?', '★'];
    while (base.length < 6)
        base.push(filler[base.length % filler.length]!);
    if (!receiver)
        return { names: base, target: -1 };
    const existing = base.indexOf(receiver);
    if (existing >= 0)
        return { names: base, target: existing };
    const target = Math.floor(random() * base.length);
    base[target] = receiver;
    return { names: base, target };
}

const PILOT_LOGINS: ReadonlySet<string> = new Set(['zumerov']);

/** Pilot: the game is visible only to these logins for now (the server checks the same list). */
export function isSantaPilot(email: string | null | undefined): boolean {
    const login = (email ?? '').trim().toLowerCase().split('@')[0] ?? '';
    return PILOT_LOGINS.has(login);
}
