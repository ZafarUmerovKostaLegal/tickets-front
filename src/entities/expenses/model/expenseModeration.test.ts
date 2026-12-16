import { describe, expect, it } from 'vitest';
import {
    canAccessExpensesSection,
    canModerateExpenseRequests,
    canViewExpenseRequestsQueue,
    canViewExpensesRequestsAndReport,
    canViewSharedExpensePages,
    isViewOnlyExpenseManager,
} from './expenseModeration';

describe('expenseModeration', () => {
    it('canAccessExpensesSection — любая непустая роль', () => {
        expect(canAccessExpensesSection('Сотрудник')).toBe(true);
        expect(canAccessExpensesSection('')).toBe(false);
        expect(canAccessExpensesSection(null)).toBe(false);
    });

    it('canModerateExpenseRequests — только админы и партнёры', () => {
        expect(canModerateExpenseRequests('Администратор')).toBe(true);
        expect(canModerateExpenseRequests('Главный администратор')).toBe(true);
        expect(canModerateExpenseRequests('Партнер')).toBe(true);
        expect(canModerateExpenseRequests('Партнёр')).toBe(true);
        expect(canModerateExpenseRequests('Сотрудник')).toBe(false);
    });

    it('canViewExpensesRequestsAndReport совпадает с модерацией', () => {
        expect(canViewExpensesRequestsAndReport('Администратор')).toBe(true);
        expect(canViewExpensesRequestsAndReport('Сотрудник')).toBe(false);
    });

    it('корпоративная карта и расходы партнёров закрыты обычному сотруднику', () => {
        expect(canViewSharedExpensePages('Сотрудник')).toBe(false);
        expect(canViewSharedExpensePages(null)).toBe(false);
        expect(canViewSharedExpensePages('Сотрудник', 'Партнёр')).toBe(true);
        for (const role of ['Офис менеджер', 'Партнер', 'Администратор', 'IT отдел'])
            expect(canViewSharedExpensePages(role)).toBe(true);
    });

    it('офис-менеджер видит очередь заявок, но не отчёты и не согласует', () => {
        expect(canViewExpenseRequestsQueue('Офис-менеджер')).toBe(true);
        expect(canViewExpenseRequestsQueue('Сотрудник')).toBe(false);
        expect(canViewExpensesRequestsAndReport('Офис менеджер')).toBe(false);
        expect(canModerateExpenseRequests('Офис менеджер')).toBe(false);
        expect(isViewOnlyExpenseManager('Офис менеджер')).toBe(true);
        expect(isViewOnlyExpenseManager('Офис менеджер', 'Партнёр')).toBe(false);
        expect(isViewOnlyExpenseManager('Сотрудник')).toBe(false);
    });
});
