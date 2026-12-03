import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('@e2e Учёт времени: сотрудник без входа — архив и удаление', () => {
    test('вернуть из архива и удалить дубль', async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await loginAs('admin');
        const rows = [
            { id: 2000000039, email: 'manual.shoira@manual.kostalegal.local', display_name: 'Mirrahimova Shoira', position: null, is_blocked: false, is_archived: true, is_manual: true },
            { id: 2000000040, email: 'manual.shoira2@manual.kostalegal.local', display_name: 'Mirrahimova Shoira (2)', position: null, is_blocked: false, is_archived: true, is_manual: true },
            { id: 11, email: 'anna@kostalegal.com', display_name: 'Anna Lawyer', position: 'Associate', is_blocked: false, is_archived: false },
        ];
        const calls: string[] = [];
        await page.route(/\/api\/v1\/time-tracking\/users(\?.*)?$/, (route) => json(route, rows));
        await page.route(/\/api\/v1\/time-tracking\/users\/(\d+)\/lifecycle-flags$/, (route) => {
            const id = Number(/users\/(\d+)\//.exec(route.request().url())![1]);
            const body = route.request().postDataJSON() as { isArchived: boolean };
            calls.push(`archive ${id} ${body.isArchived}`);
            const row = rows.find((r) => r.id === id)!;
            row.is_archived = body.isArchived;
            return json(route, row);
        });
        await page.route(/\/api\/v1\/time-tracking\/users\/(\d+)$/, (route) => {
            if (route.request().method() !== 'DELETE')
                return route.fallback();
            const id = Number(/users\/(\d+)$/.exec(route.request().url())![1]);
            calls.push(`delete ${id}`);
            rows.splice(rows.findIndex((r) => r.id === id), 1);
            return route.fulfill({ status: 204 });
        });
        await page.goto('/time-tracking?tab=users');
        await page.getByText('Показать архивных').or(page.getByRole('checkbox', { name: /архив/i })).first().click({ timeout: 90_000 });

        const shoira = page.locator('.time-users__row', { hasText: 'Mirrahimova Shoira' }).first();
        await shoira.getByRole('button', { name: 'Действия' }).click();
        const menu = page.getByRole('menu');
        await expect(menu.getByRole('menuitem', { name: 'Закрепить' })).toHaveCount(0);
        await expect(menu.getByRole('menuitem', { name: 'В архив' })).toHaveCount(0);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${SHOTS}/time-users-archive-menu.png` });
        await menu.getByRole('menuitem', { name: 'Вернуть из архива' }).click();
        await expect.poll(() => calls).toEqual(['archive 2000000039 false']);
        await expect(page.getByText('«Mirrahimova Shoira» возвращён из архива')).toBeVisible();

        const duplicate = page.locator('.time-users__row', { hasText: 'Mirrahimova Shoira (2)' });
        await duplicate.getByRole('button', { name: 'Действия' }).click();
        await page.getByRole('menu').getByRole('menuitem', { name: 'Удалить' }).click();
        const confirm = page.locator('[role=dialog], [role=alertdialog]').filter({ hasText: 'Удалить сотрудника?' });
        await confirm.getByRole('button', { name: 'Удалить' }).click();
        await expect.poll(() => calls).toEqual(['archive 2000000039 false', 'delete 2000000040']);
        await expect(page.locator('.time-users__row', { hasText: 'Mirrahimova Shoira (2)' })).toHaveCount(0);

        const lawyer = page.locator('.time-users__row', { hasText: 'Anna Lawyer' });
        await lawyer.getByRole('button', { name: 'Действия' }).click();
        await expect(page.getByRole('menu').getByRole('menuitem', { name: 'Удалить' })).toHaveCount(0);
    });
});
