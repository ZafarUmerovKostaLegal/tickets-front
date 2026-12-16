import { describe, expect, it } from 'vitest';
import {
    hasPartnerAccess,
    isMainAdminRole,
    canAccessAdminOnlyModules,
    canAccessAdminPanel,
    canAccessAttendance,
    hasFullTicketAccessRole,
    isPartnerOrgRole,
    normalizeOrgRoleKey,
} from './orgRoles';

describe('normalizeOrgRoleKey', () => {
    it('нормализует регистр и ё', () => {
        expect(normalizeOrgRoleKey('  Администратор  ')).toBe('администратор');
        expect(normalizeOrgRoleKey('Партнёр')).toBe('партнер');
    });
});

describe('isPartnerOrgRole', () => {
    it('распознаёт партнёра по роли и должности', () => {
        expect(isPartnerOrgRole('Партнёр', null)).toBe(true);
        expect(isPartnerOrgRole('Юрист', 'Партнёр')).toBe(true);
        expect(isPartnerOrgRole('Сотрудник', 'Юрист')).toBe(false);
    });
});

describe('canAccessAdminPanel', () => {
    it('даёт доступ админам и партнёрам', () => {
        expect(canAccessAdminPanel('Администратор', null)).toBe(true);
        expect(canAccessAdminPanel('Главный администратор', null)).toBe(true);
        expect(canAccessAdminPanel('Партнёр', null)).toBe(true);
        expect(canAccessAdminPanel('Сотрудник', null)).toBe(false);
    });
});

describe('canAccessAdminOnlyModules', () => {
    it('только для администраторов, не для партнёров', () => {
        expect(canAccessAdminOnlyModules('Администратор')).toBe(true);
        expect(canAccessAdminOnlyModules('Партнёр')).toBe(false);
    });
});

describe('canAccessAttendance', () => {
    it('доступен админам и партнёрам', () => {
        expect(canAccessAttendance('Администратор', null)).toBe(true);
        expect(canAccessAttendance('Сотрудник', 'Партнёр')).toBe(true);
        expect(canAccessAttendance('Сотрудник', null)).toBe(false);
        expect(canAccessAttendance('Офис-менеджер', null)).toBe(true);
    });
});

describe('hasFullTicketAccessRole', () => {
    it('расширенный доступ для IT, админов и партнёров', () => {
        expect(hasFullTicketAccessRole('IT')).toBe(true);
        expect(hasFullTicketAccessRole('Администратор')).toBe(true);
        expect(hasFullTicketAccessRole('Партнёр')).toBe(true);
        expect(hasFullTicketAccessRole('Сотрудник')).toBe(false);
        expect(hasFullTicketAccessRole('Офис менеджер')).toBe(false);
    });
});

describe('главный администратор и IT specialist', () => {
    it('распознаёт главного администратора', () => {
        expect(isMainAdminRole('Главный администратор')).toBe(true);
        expect(isMainAdminRole(' главный  администратор ')).toBe(true);
        expect(isMainAdminRole('Администратор')).toBe(false);
    });
    it('IT specialist равноправен партнёру', () => {
        expect(isPartnerOrgRole('Сотрудник', 'IT specialist')).toBe(true);
        expect(isPartnerOrgRole('Сотрудник', 'IT-specialist')).toBe(true);
        expect(isPartnerOrgRole('Сотрудник', 'IT')).toBe(false);
        expect(canAccessAdminPanel('Сотрудник', 'IT specialist')).toBe(true);
        expect(canAccessAttendance('Сотрудник', 'IT specialist')).toBe(true);
        expect(hasFullTicketAccessRole('Сотрудник', 'IT specialist')).toBe(true);
    });
    it('главный администратор проходит партнёрские проверки, но не считается партнёром в списках', () => {
        expect(hasPartnerAccess('Главный администратор', null)).toBe(true);
        expect(isPartnerOrgRole('Главный администратор', null)).toBe(false);
        expect(hasPartnerAccess('Администратор', null)).toBe(false);
        expect(canAccessAdminOnlyModules('Главный администратор')).toBe(true);
        expect(hasFullTicketAccessRole('Главный администратор')).toBe(true);
    });
});
