import { useCallback, useEffect, useState } from 'react';
import { getE2eSession, subscribeE2e, type E2eSession } from './session';

/** Encryption state of this device; null until the server has answered. */
export function useChatE2e(): { session: E2eSession | null; refresh: () => void } {
    const [session, setSession] = useState<E2eSession | null>(null);
    const refresh = useCallback(() => {
        getE2eSession().then(setSession).catch(() => undefined);
    }, []);
    useEffect(() => {
        refresh();
        return subscribeE2e(refresh);
    }, [refresh]);
    return { session, refresh };
}
