import { listHourlyRates, listTimeTrackingUsers, type HourlyRateRow, type InvoiceDto, type InvoiceLineDto } from '@entities/time-tracking';
import { parseHourlyRateAmount, pickEffectiveBillableRateForProject } from '@entities/time-tracking/lib/pickEffectiveBillableRate';

export type InvoiceRateDrift = {
    authUserId: number;
    name: string;
    invoiceRate: number;
    currentRate: number;
    currency: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function collectInvoiceRateDrift(
    lines: readonly InvoiceLineDto[],
    ratesByUser: ReadonlyMap<number, HourlyRateRow[]>,
    projectId: string,
    currency: string,
    nameByUser: ReadonlyMap<number, string> = new Map(),
): InvoiceRateDrift[] {
    const ccy = (currency || 'USD').trim().toUpperCase();
    const out = new Map<string, InvoiceRateDrift>();
    for (const ln of lines) {
        if ((ln.lineKind ?? '').toLowerCase() !== 'time')
            continue;
        const uid = ln.timeAuthorAuthUserId;
        const day = String(ln.timeEntryWorkDate ?? '').slice(0, 10);
        const unit = round2(Number(ln.unitAmount));
        if (uid == null || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(unit > 0) || !(Number(ln.quantity) > 0))
            continue;
        const pick = pickEffectiveBillableRateForProject(ratesByUser.get(uid) ?? [], projectId, ccy, new Date(`${day}T12:00:00Z`));
        if (!pick || (pick.row.currency || '').trim().toUpperCase() !== ccy)
            continue;
        const current = round2(parseHourlyRateAmount(pick.row));
        if (!(current > 0) || current === unit)
            continue;
        const key = `${uid}:${unit}:${current}`;
        if (!out.has(key))
            out.set(key, { authUserId: uid, name: nameByUser.get(uid) || `#${uid}`, invoiceRate: unit, currentRate: current, currency: ccy });
    }
    return [...out.values()];
}

export async function loadInvoiceRateDrift(inv: InvoiceDto): Promise<InvoiceRateDrift[]> {
    const lines = inv.lines ?? [];
    const ids = [...new Set(lines
        .filter((ln) => (ln.lineKind ?? '').toLowerCase() === 'time' && ln.timeAuthorAuthUserId != null)
        .map((ln) => ln.timeAuthorAuthUserId as number))];
    if (!ids.length)
        return [];
    const ratesByUser = new Map<number, HourlyRateRow[]>();
    const [users] = await Promise.all([
        listTimeTrackingUsers().catch(() => []),
        ...ids.map(async (id) => {
            ratesByUser.set(id, await listHourlyRates(id, 'billable').catch(() => []));
        }),
    ]);
    const nameByUser = new Map<number, string>();
    for (const u of users)
        nameByUser.set(u.id, (u.display_name ?? '').trim() || u.email);
    return collectInvoiceRateDrift(lines, ratesByUser, inv.projectId ?? '', inv.currency, nameByUser);
}
