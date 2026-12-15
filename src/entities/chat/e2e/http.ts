import { apiFetch } from '@shared/api';
import { CHAT_API, readJson } from '../http';

const E2E = `${CHAT_API}/e2e`;

export async function e2eGet(path: string): Promise<Record<string, unknown>> {
    return readJson(await apiFetch(`${E2E}${path}`, { getReuseWindowMs: 0 }));
}

export async function e2ePost(path: string, body: unknown = {}): Promise<Record<string, unknown>> {
    return readJson(await apiFetch(`${E2E}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    }));
}
