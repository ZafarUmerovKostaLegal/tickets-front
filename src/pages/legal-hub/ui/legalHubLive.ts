import { useEffect, useRef } from 'react';
import { subscribeLiveEvents, type LiveEvent } from '@entities/notification/wsClient';

export type LegalHubTaskEvent = {
    topic: 'legal_hub';
    kind: 'task';
    change: 'created' | 'updated' | 'comment' | 'activity' | 'removed';
    taskId: string;
    actorId: number;
    item?: unknown;
};

export type LegalHubLiveEvent = LegalHubTaskEvent | { topic: 'resync' };

function isHubEvent(event: LiveEvent): event is LegalHubLiveEvent {
    if (event.topic === 'resync')
        return true;
    return event.topic === 'legal_hub' && 'kind' in event && event.kind === 'task' && typeof event.taskId === 'string';
}

export function useLegalHubLive(handler: (event: LegalHubLiveEvent) => void): void {
    const ref = useRef(handler);
    useEffect(() => {
        ref.current = handler;
    });
    useEffect(() => subscribeLiveEvents((event) => {
        if (isHubEvent(event))
            ref.current(event);
    }), []);
}

export function useLegalHubLiveRefresh(refresh: () => void, delayMs = 400, filter?: (event: LegalHubLiveEvent) => boolean): void {
    const ref = useRef(refresh);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
        ref.current = refresh;
    });
    useEffect(() => () => {
        if (timer.current != null)
            clearTimeout(timer.current);
    }, []);
    useLegalHubLive((event) => {
        if (filter && !filter(event))
            return;
        if (timer.current != null)
            clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            timer.current = null;
            if (typeof document === 'undefined' || document.visibilityState !== 'hidden')
                ref.current();
        }, delayMs);
    });
}
