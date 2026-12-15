export const CHAT_API = '/api/v1/kosta-daily';

export class ChatHttpError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function localizeChatServiceError(detail: string, hint?: string): string {
    const d = detail.trim();
    if (/chat service unavailable|chat unreachable from gateway|CHAT_SERVICE_URL not configured/i.test(d)) {
        return hint?.trim()
            || 'Сервис чата временно недоступен. Попробуйте обновить список через минуту.';
    }
    return d;
}

export function parseHttpError(status: number, text: string): ChatHttpError {
    let msg = `Ошибка ${status}`;
    if (text) {
        try {
            const j = JSON.parse(text) as { detail?: string; hint?: string };
            if (typeof j.detail === 'string')
                msg = localizeChatServiceError(j.detail, typeof j.hint === 'string' ? j.hint : undefined);
        }
        catch {
            msg = text.slice(0, 500);
        }
    }
    return new ChatHttpError(status, msg);
}

export async function readJson(res: Response): Promise<Record<string, unknown>> {
    const text = await res.text();
    if (!res.ok)
        throw parseHttpError(res.status, text);
    return text.trim() ? (JSON.parse(text) as Record<string, unknown>) : {};
}
