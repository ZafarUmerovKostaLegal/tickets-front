import { useCallback, useSyncExternalStore } from 'react';

const SNOWFALL_LOGINS: ReadonlySet<string> = new Set([
    'zumerov',
]);

const STORAGE_KEY = 'kl.snowfall.disabled';
const CHANGE_EVENT = 'kl:snowfall-pref';

function emailLocalPart(email: string | null | undefined): string {
    const normalized = (email ?? '').trim().toLowerCase();
    if (!normalized)
        return '';
    const at = normalized.indexOf('@');
    return at === -1 ? normalized : normalized.slice(0, at);
}

export function isSnowfallSeason(now: Date = new Date()): boolean {
    const month = now.getMonth();
    return month === 11 || month === 0 || month === 1;
}

export function isSnowfallUser(user: { email?: string | null } | null | undefined, now: Date = new Date()): boolean {
    const login = emailLocalPart(user?.email);
    if (!login)
        return false;
    return SNOWFALL_LOGINS.has(login) || isSnowfallSeason(now);
}

function readEnabled(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) !== '1';
    }
    catch {
        return true;
    }
}

function subscribe(onChange: () => void): () => void {
    const onStorage = (e: StorageEvent) => {
        if (e.key === STORAGE_KEY)
            onChange();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(CHANGE_EVENT, onChange);
    };
}

export function setSnowfallEnabled(enabled: boolean): void {
    try {
        if (enabled)
            localStorage.removeItem(STORAGE_KEY);
        else
            localStorage.setItem(STORAGE_KEY, '1');
    }
    catch {
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useSnowfallPreference(): [enabled: boolean, setEnabled: (enabled: boolean) => void] {
    const enabled = useSyncExternalStore(subscribe, readEnabled, () => true);
    const setEnabled = useCallback((next: boolean) => setSnowfallEnabled(next), []);
    return [enabled, setEnabled];
}
