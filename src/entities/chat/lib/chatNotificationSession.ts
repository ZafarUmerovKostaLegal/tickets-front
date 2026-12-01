export type ChatNotificationContext = {
    onKostaDailyPage: boolean;
    activeRoomId: number | null;
};

let context: ChatNotificationContext = {
    onKostaDailyPage: false,
    activeRoomId: null,
};

export function setChatNotificationContext(patch: Partial<ChatNotificationContext>): void {
    context = { ...context, ...patch };
}

export function getChatNotificationContext(): ChatNotificationContext {
    return context;
}

const mutedRooms = new Map<number, string>();

/** Rooms the user muted: no in-app toasts or system notifications for them. */
export function rememberChatMutes(rooms: ReadonlyArray<{ id: number; muted_until?: string | null }>): void {
    mutedRooms.clear();
    for (const room of rooms) {
        if (room.muted_until)
            mutedRooms.set(room.id, room.muted_until);
    }
}

export function setChatRoomMute(roomId: number, mutedUntil: string | null): void {
    if (mutedUntil)
        mutedRooms.set(roomId, mutedUntil);
    else
        mutedRooms.delete(roomId);
}

export function chatRoomIsMuted(roomId: number, now = Date.now()): boolean {
    const until = mutedRooms.get(Number(roomId));
    if (!until)
        return false;
    const time = new Date(until).getTime();
    return Number.isFinite(time) && time > now;
}

let windowInFront = typeof document !== 'undefined'
    && document.visibilityState === 'visible'
    && document.hasFocus();

function syncWindowInFront(): void {
    windowInFront = document.visibilityState === 'visible' && document.hasFocus();
}

if (typeof window !== 'undefined') {
    window.addEventListener('blur', () => {
        windowInFront = false;
    });
    window.addEventListener('focus', syncWindowInFront);
    document.addEventListener('visibilitychange', syncWindowInFront);
}

export function chatWindowIsInFront(): boolean {
    return windowInFront;
}
