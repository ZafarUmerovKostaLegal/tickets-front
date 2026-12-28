import { describe, expect, it } from 'vitest';
import { canCreateInventoryItem, canEditInventory, canManageCategories } from './constants';

describe('inventory access', () => {
    it('gives the main administrator full access', () => {
        expect(canEditInventory('Главный администратор')).toBe(true);
        expect(canCreateInventoryItem('Главный администратор')).toBe(true);
        expect(canManageCategories('Главный администратор')).toBe(true);
    });

    it('keeps the other roles unchanged', () => {
        expect(canEditInventory('Офис-менеджер')).toBe(true);
        expect(canManageCategories('Офис-менеджер')).toBe(false);
        expect(canEditInventory('Сотрудник')).toBe(false);
        expect(canCreateInventoryItem(undefined)).toBe(false);
    });
});
