import { describe, expect, it } from 'vitest';
import type { VacationLeaveRequestApi } from '@entities/vacation';
import { filterLeaveRequests, leaveFilterOptions, EMPTY_LEAVE_FILTERS } from './leaveRequestFilters';

const req = (id: number, name: string, from: string, to: string, extra: Partial<VacationLeaveRequestApi> = {}) => ({
    id, employee_full_name: name, employee_email: `${id}@k.com`, employee_position: 'Associate', kind: 'annual_vacation',
    partner_user_id: 1, partner_full_name: 'Azizbek Akhmadjonov', partner_email: 'a@k.com', date_from: from, date_to: to, ...extra,
}) as VacationLeaveRequestApi;

const items = [
    req(174, 'Shahzodbek Mirzayev', '2027-12-24', '2027-12-30'),
    req(173, 'Kumushkhon Abdumutalimova', '2027-06-01', '2027-06-14', { partner_user_id: 2, partner_full_name: 'Nail Hassanov' }),
    req(170, 'Sayyora Rasuleva', '2027-06-21', '2027-07-04', { kind: 'remote_work' }),
];

describe('leaveRequestFilters', () => {
    it('ищет по имени и номеру, фильтрует по партнёру, типу и месяцу', () => {
        const f = EMPTY_LEAVE_FILTERS;
        expect(filterLeaveRequests(items, { ...f, query: 'mirz' }).map((r) => r.id)).toEqual([174]);
        expect(filterLeaveRequests(items, { ...f, query: '#173' }).map((r) => r.id)).toEqual([173]);
        expect(filterLeaveRequests(items, { ...f, partner: '2' }).map((r) => r.id)).toEqual([173]);
        expect(filterLeaveRequests(items, { ...f, kind: 'remote_work' }).map((r) => r.id)).toEqual([170]);
        expect(filterLeaveRequests(items, { ...f, month: '2027-07' }).map((r) => r.id)).toEqual([170]);
        expect(filterLeaveRequests(items, { ...f, month: '2027-06' }).map((r) => r.id)).toEqual([173, 170]);
        expect(filterLeaveRequests(items, { ...f, sort: 'start' }).map((r) => r.id)).toEqual([173, 170, 174]);
    });

    it('собирает варианты фильтров из заявок', () => {
        const options = leaveFilterOptions(items);
        expect(options.partners.map((p) => p.label)).toEqual(['Azizbek Akhmadjonov', 'Nail Hassanov']);
        expect(options.months.map((m) => m.label)).toEqual(['Декабрь 2027', 'Июль 2027', 'Июнь 2027']);
    });
});
