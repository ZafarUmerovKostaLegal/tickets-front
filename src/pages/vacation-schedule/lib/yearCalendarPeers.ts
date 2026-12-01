import type { VacationAbsenceDayApi, VacationLeaveRequestApi, VacationLeaveRequestKind, VacationScheduleEmployeeApi } from '@entities/vacation';
import { absenceKindToUi, type VacationAbsenceKind } from './vacationScheduleModel';

export type PeerTeam = { partner_auth_user_id: number; member_auth_user_ids: number[]; is_archived?: boolean };

export type PeerDay = { authId: number; name: string; kind: VacationAbsenceKind };

export type PeerRange = { from: string; to: string; kind: VacationAbsenceKind; days: number };

export type PeerSummary = { authId: number; name: string; ranges: PeerRange[]; days: number };

const BOOKED = new Set(['pending', 'pending_final', 'approved']);

const REQUEST_KIND: Record<VacationLeaveRequestKind, VacationAbsenceKind> = {
    annual_vacation: 'annual',
    sick_leave: 'sick',
    day_off: 'dayoff',
    remote_work: 'remote',
};

function addDays(iso: string, delta: number): string {
    const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + delta);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function teammatesOf(authId: number, teams: readonly PeerTeam[]): Set<number> {
    const out = new Set<number>();
    for (const team of teams) {
        if (team.is_archived)
            continue;
        const ids = [team.partner_auth_user_id, ...team.member_auth_user_ids].filter((id) => id > 0);
        if (!ids.includes(authId))
            continue;
        for (const id of ids) {
            if (id !== authId)
                out.add(id);
        }
    }
    return out;
}

/** Days when colleagues are away (remote work is not an absence). `peers` = null means everyone. */
export function peerDaysByIso(input: {
    authId: number;
    year: number;
    peers: Set<number> | null;
    employees: readonly VacationScheduleEmployeeApi[];
    absenceDays: readonly VacationAbsenceDayApi[];
    requests: readonly VacationLeaveRequestApi[];
}): Record<string, PeerDay[]> {
    const { authId, year, peers } = input;
    const counts = (id: number | null | undefined): id is number => id != null && id !== authId && (peers == null || peers.has(id));
    const byEmployee = new Map<number, { authId: number; name: string }>();
    for (const row of input.employees) {
        if (counts(row.auth_user_id))
            byEmployee.set(row.id, { authId: row.auth_user_id, name: row.full_name });
    }
    const out: Record<string, PeerDay[]> = {};
    const seen = new Set<string>();
    const add = (iso: string, day: PeerDay) => {
        if (Number(iso.slice(0, 4)) !== year || day.kind === 'remote')
            return;
        const key = `${iso}|${day.authId}`;
        if (seen.has(key))
            return;
        seen.add(key);
        (out[iso] ??= []).push(day);
    };
    for (const day of input.absenceDays) {
        const who = byEmployee.get(day.employee_id);
        const kind = absenceKindToUi(day.kind, day.kind_code);
        if (who && kind)
            add(day.absence_on.slice(0, 10), { authId: who.authId, name: who.name || day.full_name, kind });
    }
    for (const request of input.requests) {
        if (!BOOKED.has(request.status) || !counts(request.employee_user_id))
            continue;
        const kind = REQUEST_KIND[request.kind] ?? 'annual';
        const name = request.employee_full_name || request.employee_email || `#${request.employee_user_id}`;
        for (let iso = request.date_from.slice(0, 10), guard = 0; iso <= request.date_to.slice(0, 10) && guard < 400; iso = addDays(iso, 1), guard += 1)
            add(iso, { authId: request.employee_user_id, name, kind });
    }
    for (const list of Object.values(out))
        list.sort((a, b) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' }));
    return out;
}

/** Colleagues away within [from, to], optionally only on the given days (the employee's own absences). */
export function summarizePeers(byIso: Record<string, PeerDay[]>, from: string, to: string, onlyOn?: (iso: string) => boolean): PeerSummary[] {
    const people = new Map<number, { name: string; days: Map<string, VacationAbsenceKind> }>();
    for (const [iso, list] of Object.entries(byIso)) {
        if (iso < from || iso > to || (onlyOn && !onlyOn(iso)))
            continue;
        for (const day of list) {
            const person = people.get(day.authId) ?? { name: day.name, days: new Map() };
            person.days.set(iso, day.kind);
            people.set(day.authId, person);
        }
    }
    const out: PeerSummary[] = [];
    for (const [authId, person] of people) {
        const dates = [...person.days.keys()].sort();
        const ranges: PeerRange[] = [];
        for (const iso of dates) {
            const kind = person.days.get(iso)!;
            const last = ranges[ranges.length - 1];
            if (last && last.kind === kind && addDays(last.to, 1) === iso) {
                last.to = iso;
                last.days += 1;
            }
            else {
                ranges.push({ from: iso, to: iso, kind, days: 1 });
            }
        }
        out.push({ authId, name: person.name, ranges, days: dates.length });
    }
    return out.sort((a, b) => (a.ranges[0]?.from ?? '').localeCompare(b.ranges[0]?.from ?? '') || a.name.localeCompare(b.name, 'ru'));
}

/** The continuous stretch of one colleague's absence around a day (same kind, day by day). */
export function peerRunAround(byIso: Record<string, PeerDay[]>, authId: number, iso: string): { from: string; to: string } {
    const has = (day: string) => (byIso[day] ?? []).some((peer) => peer.authId === authId);
    let from = iso;
    let to = iso;
    for (let guard = 0; guard < 370 && has(addDays(from, -1)); guard += 1)
        from = addDays(from, -1);
    for (let guard = 0; guard < 370 && has(addDays(to, 1)); guard += 1)
        to = addDays(to, 1);
    return { from, to };
}
