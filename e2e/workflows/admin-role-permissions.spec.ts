import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { loginAsUser } from '../fixtures/auth';
import { USERS } from '../fixtures/users';

const MAIN = 'Главный администратор';

async function mockUsers(page: Page, people: Array<{ id: number; role: string; display_name: string }>) {
    await page.route(/\/api\/v1\/users\?/, (route) => {
        const items = people.map((p) => ({ ...USERS.employee, ...p, email: `u${p.id}@kostalegal.com` }));
        const counts = new Map<string, number>();
        for (const p of people)
            counts.set(p.role, (counts.get(p.role) ?? 0) + 1);
        return route.fulfill({ json: {
            items, total: items.length, skip: 0, limit: 50,
            summary: { total: items.length, active: items.length, blocked: 0, archived: 0, roles: [...counts].map(([name, count]) => ({ name, count })) },
        } });
    });
}

async function openRoleMenu(page: Page, name: string) {
    const card = page.locator('.ap__user-card').filter({ hasText: name }).first();
    const trigger = card.locator('.ap__role-trigger--card').first();
    await expect(trigger).toBeEnabled({ timeout: 60_000 });
    await trigger.click();
    const menu = page.locator('.ap__role-menu');
    await expect(menu).toBeVisible();
    return menu;
}

test('@e2e Админка: партнёр меняет роли и может один раз назначить Главного администратора', async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsUser(page, { user: USERS.partner });
    await mockUsers(page, [{ id: 10, role: 'Партнер', display_name: 'Zafar Umerov' }, { id: 11, role: 'Сотрудник', display_name: 'Guzal Temirova' }]);
    await page.goto('/admin');
    const menu = await openRoleMenu(page, 'Guzal Temirova');
    await expect(menu.getByRole('option', { name: 'Администратор', exact: true })).toBeVisible();
    await expect(menu.getByRole('option', { name: MAIN })).toBeVisible();
    await menu.getByRole('option', { name: MAIN }).click();
    await expect(page.getByRole('dialog')).toContainText('назначается один раз');
});

test('@e2e Админка: когда Главный администратор есть, партнёр не может назначить второго', async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsUser(page, { user: USERS.partner });
    await mockUsers(page, [{ id: 10, role: MAIN, display_name: 'Zafar Umerov' }, { id: 11, role: 'Сотрудник', display_name: 'Guzal Temirova' }]);
    await page.goto('/admin');
    const menu = await openRoleMenu(page, 'Guzal Temirova');
    await expect(menu.getByRole('option', { name: 'Партнер' })).toBeVisible();
    await expect(menu.getByRole('option', { name: MAIN })).toHaveCount(0);
});

test('@e2e Админка: Главный администратор передаёт роль с предупреждением', async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsUser(page, { user: { ...USERS.admin, id: 10, role: MAIN } });
    await mockUsers(page, [{ id: 10, role: MAIN, display_name: 'Zafar Umerov' }, { id: 11, role: 'Партнер', display_name: 'Azizbek Akhmadjonov' }]);
    await page.goto('/admin');
    const menu = await openRoleMenu(page, 'Azizbek Akhmadjonov');
    await menu.getByRole('option', { name: MAIN }).click();
    await expect(page.getByRole('dialog')).toContainText('ваша роль станет «Партнер»');
});
