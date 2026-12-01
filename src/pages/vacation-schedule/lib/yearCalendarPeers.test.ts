import { describe, expect, it } from 'vitest';
import type { VacationAbsenceDayApi, VacationLeaveRequestApi, VacationScheduleEmployeeApi } from '@entities/vacation';
import { peerDaysByIso, summarizePeers, teammatesOf } from './yearCalendarPeers';

const employee = (id: number, authId: number, name: string) => ({ id, year: 2026, excel_row_no: null, full_name: name, planned_period_note: null, auth_user_id: authId }) as VacationScheduleEmployeeApi;
const day = (employeeId: number, on: string, kind = 'annual_vacation') => ({ employee_id: employeeId, full_name: '', absence_on: on, kind_code: 0, kind }) as VacationAbsenceDayApi;

describe('yearCalendarPeers', () => {
    it('берёт коллег только из команд сотрудника', () => {
        expect([...teammatesOf(50, [
            { partner_auth_user_id: 51, member_auth_user_ids: [50, 52] },
            { partner_auth_user_id: 60, member_auth_user_ids: [61] },
            { partner_auth_user_id: 70, member_auth_user_ids: [50], is_archived: true },
        ])].sort()).toEqual([51, 52]);
    });

    it('собирает дни коллег из графика и заявок, без удалёнки и без самого сотрудника', () => {
        const byIso = peerDaysByIso({
            authId: 50,
            year: 2026,
            peers: new Set([51, 52]),
            employees: [employee(1, 50, 'Self'), employee(2, 51, 'Nail'), employee(3, 52, 'Anna')],
            absenceDays: [day(1, '2026-10-21'), day(2, '2026-10-21'), day(3, '2026-10-22', 'remote_work')],
            requests: [{ status: 'approved', kind: 'annual_vacation', employee_user_id: 52, employee_full_name: 'Anna', employee_email: '', date_from: '2026-10-22', date_to: '2026-10-24' } as VacationLeaveRequestApi],
        });
        expect(Object.keys(byIso).sort()).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24']);
        expect(byIso['2026-10-21']!.map((p) => p.name)).toEqual(['Nail']);

        const all = summarizePeers(byIso, '2026-10-01', '2026-10-31');
        expect(all.map((p) => [p.name, p.days, p.ranges.length])).toEqual([['Nail', 1, 1], ['Anna', 3, 1]]);
        expect(summarizePeers(byIso, '2026-10-01', '2026-10-31', (iso) => iso === '2026-10-23').map((p) => p.name)).toEqual(['Anna']);
    });
});
