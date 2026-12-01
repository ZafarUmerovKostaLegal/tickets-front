import type { VacationLeaveRequestApi, VacationLeaveRequestKind } from '@entities/vacation';

export type LeaveRequestSort = 'submitted' | 'start';

export type LeaveRequestFilters = {
    query: string;
    kind: string;
    partner: string;
    month: string;
    sort: LeaveRequestSort;
};

export const EMPTY_LEAVE_FILTERS: LeaveRequestFilters = { query: '', kind: '', partner: '', month: '', sort: 'submitted' };

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

function norm(value: string | null | undefined): string {
    return (value ?? '').toLowerCase().replace(/ё/g, 'е').trim();
}

export function partnerKey(request: VacationLeaveRequestApi): string {
    return request.partner_user_id ? String(request.partner_user_id) : norm(request.partner_full_name || request.partner_email);
}

function monthsOf(request: VacationLeaveRequestApi): string[] {
    const from = request.date_from.slice(0, 7);
    const to = request.date_to.slice(0, 7);
    const out: string[] = [];
    let [y, m] = from.split('-').map(Number) as [number, number];
    for (let guard = 0; guard < 24; guard += 1) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        out.push(key);
        if (key >= to)
            break;
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return out;
}

export function monthLabel(key: string): string {
    const [y, m] = key.split('-').map(Number);
    return `${MONTHS[(m ?? 1) - 1] ?? key} ${y}`;
}

export function leaveFilterOptions(items: readonly VacationLeaveRequestApi[]) {
    const partners = new Map<string, string>();
    const months = new Set<string>();
    const kinds = new Set<VacationLeaveRequestKind>();
    for (const item of items) {
        const key = partnerKey(item);
        if (key)
            partners.set(key, item.partner_full_name || item.partner_email || `#${item.partner_user_id}`);
        monthsOf(item).forEach((month) => months.add(month));
        kinds.add(item.kind);
    }
    return {
        partners: [...partners.entries()].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'ru')),
        months: [...months].sort().reverse().map((id) => ({ id, label: monthLabel(id) })),
        kinds: [...kinds],
    };
}

export function filterLeaveRequests(items: readonly VacationLeaveRequestApi[], filters: LeaveRequestFilters): VacationLeaveRequestApi[] {
    const words = norm(filters.query).replace(/^#/, '').split(/\s+/).filter(Boolean);
    const out = items.filter((item) => {
        if (filters.kind && item.kind !== filters.kind)
            return false;
        if (filters.partner && partnerKey(item) !== filters.partner)
            return false;
        if (filters.month && !monthsOf(item).includes(filters.month))
            return false;
        if (words.length === 0)
            return true;
        const haystack = norm(`${item.employee_full_name} ${item.employee_email} ${item.employee_position ?? ''} ${item.id} ${item.partner_full_name}`);
        return words.every((word) => haystack.includes(word));
    });
    if (filters.sort === 'start')
        return [...out].sort((a, b) => a.date_from.localeCompare(b.date_from) || b.id - a.id);
    return out;
}

export function leaveFiltersActive(filters: LeaveRequestFilters): boolean {
    return Boolean(filters.query.trim() || filters.kind || filters.partner || filters.month || filters.sort !== 'submitted');
}
