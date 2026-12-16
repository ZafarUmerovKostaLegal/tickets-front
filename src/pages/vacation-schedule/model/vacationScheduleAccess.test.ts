import { describe, expect, it } from 'vitest';
import type { User } from '@entities/user';
import { canDecideVacationLeaveRequests, canFileVacationForAnyEmployee, canFileVacationOfAnyLength } from './vacationScheduleAccess';

const withRole = (role: string) => ({ role, position: null, email: 't@test.com' }) as User;

describe('подача заявления за другого сотрудника', () => {
    it('офис-менеджер подаёт за любого, но по общим правилам и без права решать', () => {
        const user = withRole('Офис менеджер');
        expect(canFileVacationForAnyEmployee(user)).toBe(true);
        expect(canFileVacationOfAnyLength(user)).toBe(false);
        expect(canDecideVacationLeaveRequests(user)).toBe(false);
    });

    it('администратор — на любое число дней, сотрудник — только за себя', () => {
        expect(canFileVacationOfAnyLength(withRole('Администратор'))).toBe(true);
        expect(canFileVacationForAnyEmployee(withRole('Сотрудник'))).toBe(false);
    });
});
