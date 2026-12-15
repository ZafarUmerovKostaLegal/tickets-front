import { subscribeChatWs } from '../wsClient';
import { handleE2eUpdate, resetE2eSession } from './session';

const MAX_DELAY_MS = 1500;

/**
 * Keeps room keys in step while the app is open on any page: picks up new keys and hands out the
 * ones colleagues are waiting for. The random delay spreads the work between online members.
 */
export function startE2eRealtime(): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
        timer ??= setTimeout(() => {
            timer = null;
            void handleE2eUpdate().catch(() => undefined);
        }, Math.random() * MAX_DELAY_MS);
    };
    const unsubscribe = subscribeChatWs((event) => {
        if (event.type === 'connected' || event.type === 'e2e_updated' || event.type === 'members_added' || event.type === 'members_removed')
            schedule();
    });
    return () => {
        unsubscribe();
        if (timer != null)
            clearTimeout(timer);
        resetE2eSession();
    };
}
