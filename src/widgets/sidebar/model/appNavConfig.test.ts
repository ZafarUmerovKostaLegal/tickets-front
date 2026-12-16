import { describe, expect, it, vi } from 'vitest';
import type { User } from '@entities/user';
import { getVisibleAppNavItems, APP_NAV_DEFINITIONS } from './appNavConfig';

vi.mock('@tauri-apps/api/core', () => ({
    isTauri: () => false,
}));

function user(partial: Partial<User> & Pick<User, 'role'>): User {
    return {
        id: 1,
        email: 't@test.com',
        display_name: 'Test',
        picture: null,
        position: null,
        is_blocked: false,
        is_archived: false,
        time_tracking_role: null,
        weekly_capacity_hours: 40,
        created_at: '',
        updated_at: null,
        desktop_background: null,
        ...partial,
    };
}

describe('getVisibleAppNavItems', () => {
    it('сотрудник видит ограниченный набор разделов', () => {
        const items = getVisibleAppNavItems(user({
            role: 'Сотрудник',
            time_tracking_role: 'user',
        }), false);
        const ids = items.map((i) => i.id);
        expect(ids).toContain('tickets');
        expect(ids).toContain('todo');
        expect(ids).toContain('legalHub');
        expect(ids).not.toContain('admin');
        expect(ids).not.toContain('hr');
        expect(ids).toContain('expenses');
        expect(ids).not.toContain('expensesPartners');
        expect(ids).not.toContain('inventory');
        expect(ids).not.toContain('attendance');
    });

    it('администратор видит inventory и attendance, но не партнёрские разделы', () => {
        const items = getVisibleAppNavItems(user({
            role: 'Администратор',
            time_tracking_role: 'manager',
        }), false);
        const ids = items.map((i) => i.id);
        expect(ids).not.toContain('admin');
        expect(ids).toContain('inventory');
        expect(ids).toContain('attendance');
        expect(ids).not.toContain('accounting');
        expect(ids).not.toContain('hr');
    });

    it('офис-менеджер видит посещаемость, отпуска и расходы, но не закрытые разделы', () => {
        const ids = getVisibleAppNavItems(user({ role: 'Офис менеджер' }), false).map((i) => i.id);
        expect(ids).toEqual(expect.arrayContaining(['attendance', 'vacationSchedule', 'expenses', 'expensesPartners', 'tickets']));
        for (const closed of ['admin', 'accounting', 'hr', 'contacts', 'legalHub'])
            expect(ids).not.toContain(closed);
    });

    it('партнёр видит admin и accounting, но не contacts', () => {
        const items = getVisibleAppNavItems(user({
            role: 'Партнёр',
            time_tracking_role: 'manager',
        }), false);
        const ids = items.map((i) => i.id);
        expect(ids).toContain('admin');
        expect(ids).toContain('legalHub');
        expect(ids).toContain('attendance');
        expect(ids).toContain('accounting');
        expect(ids).toContain('hr');
        expect(ids).not.toContain('contacts');
    });

    it('сотрудник с должностью партнёра видит партнёрские разделы', () => {
        const items = getVisibleAppNavItems(user({
            role: 'Сотрудник',
            position: 'Партнёр',
            time_tracking_role: 'user',
        }), false);
        const ids = items.map((i) => i.id);
        expect(ids).toContain('admin');
        expect(ids).toContain('accounting');
        expect(ids).toContain('hr');
        expect(ids).toContain('expensesPartners');
    });

    it('без учёта времени скрывает timeTracking', () => {
        const items = getVisibleAppNavItems(user({ role: 'Юрист', time_tracking_role: null }), false);
        expect(items.map((i) => i.id)).not.toContain('timeTracking');
    });

    it('meeting-room аккаунты видят только home и callSchedule', () => {
        for (const email of ['smallmeetingroom@kostalegal.com', 'largemeetingroom@kostalegal.com']) {
            const items = getVisibleAppNavItems(user({
                role: 'Сотрудник',
                email,
                time_tracking_role: 'user',
            }), false);
            expect(items.map((i) => i.id).sort()).toEqual(['callSchedule', 'home']);
        }
    });

    it('znurmatov видит учёт времени и файловый менеджер', () => {
        const items = getVisibleAppNavItems(user({
            role: 'Администратор',
            email: 'znurmatov@kostalegal.com',
            time_tracking_role: 'manager',
        }), false);
        expect(items.map((item) => item.id)).toEqual(['fileManager', 'timeTracking']);
    });

    it('IT-безопасность видна только aakhmadjonov и zumerov', () => {
        const allowed = getVisibleAppNavItems(user({
            role: 'Сотрудник',
            email: 'aakhmadjonov@kostalegal.com',
            time_tracking_role: 'user',
        }), false);
        expect(allowed.map((i) => i.id)).toContain('itSecurity');

        const partner = getVisibleAppNavItems(user({
            role: 'Партнёр',
            email: 'zumerov@kostalegal.com',
            time_tracking_role: 'manager',
        }), false);
        expect(partner.map((i) => i.id)).toContain('itSecurity');

        const other = getVisibleAppNavItems(user({
            role: 'Администратор',
            email: 'other@kostalegal.com',
            time_tracking_role: 'manager',
        }), false);
        expect(other.map((i) => i.id)).not.toContain('itSecurity');

        const loading = getVisibleAppNavItems(user({
            role: 'Администратор',
            email: 'aakhmadjonov@kostalegal.com',
        }), true);
        expect(loading.map((i) => i.id)).not.toContain('itSecurity');
    });

    it('APP_NAV_DEFINITIONS покрывает все ключевые модули', () => {
        expect(APP_NAV_DEFINITIONS.length).toBeGreaterThanOrEqual(15);
        const ids = new Set(APP_NAV_DEFINITIONS.map((d) => d.id));
        expect(ids.has('home')).toBe(true);
        expect(ids.has('kostaDaily')).toBe(true);
        expect(ids.has('contacts')).toBe(true);
        expect(ids.has('expenses')).toBe(true);
        expect(ids.has('expensesPartners')).toBe(true);
        expect(ids.has('internalCommunication')).toBe(true);
        expect(ids.has('legalHub')).toBe(true);
    });
});
