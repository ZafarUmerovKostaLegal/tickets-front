import { describe, expect, it } from 'vitest';
import type { User } from '@entities/user';
import { canManageInvoices, getVisibleTimeTrackingTabs } from './timeTrackingAccess';

const person = (role: string, position = ''): User => ({ id: 1, email: 'x@kostalegal.com', role, position, time_tracking_role: 'manager' }) as unknown as User;

describe('canManageInvoices', () => {
    it('opens invoices to partners, admins and accounting', () => {
        expect(canManageInvoices(person('Партнёр'))).toBe(true);
        expect(canManageInvoices(person('Администратор'))).toBe(true);
        expect(canManageInvoices(person('Главный администратор'))).toBe(true);
        expect(canManageInvoices(person('Сотрудник', 'Accountant'))).toBe(true);
    });
    it('keeps IT and office managers out', () => {
        expect(canManageInvoices(person('IT отдел'))).toBe(false);
        expect(canManageInvoices(person('Офис-менеджер'))).toBe(false);
        expect(canManageInvoices(null)).toBe(false);
    });
    it('hides the invoices tab for a time-tracking manager without invoice rights', () => {
        expect(getVisibleTimeTrackingTabs(person('Офис менеджер'))).not.toContain('invoices');
        expect(getVisibleTimeTrackingTabs(person('Партнер'))).toContain('invoices');
    });
});
