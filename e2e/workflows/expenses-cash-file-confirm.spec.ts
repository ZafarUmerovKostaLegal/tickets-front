import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('@e2e Касса: удаление файла спрашивает подтверждение', () => {
    test('без подтверждения файл не удаляется', async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await loginAs('partner');
        const deletes: string[] = [];
        const movement = {
            id: 5, kind: 'expense', amount: '120000', note: 'Канцелярия', balanceBefore: '500000', balanceAfter: '380000',
            createdByUserId: 1, createdAt: '2026-12-01T09:00:00Z', expenseId: null, text: 'Канцелярия',
            attachments: [{ id: 'a1', fileName: 'счёт-канцелярия.pdf', contentType: 'application/pdf', size: 1000 }],
        };
        await page.route(/\/api\/v1\/expenses\/cash(\?.*)?$/, (route) => json(route, { balance: '380000', balanceSet: true, history: [movement] }));
        await page.route('**/api/v1/expenses/cash/movements/5/attachments/a1', (route) => {
            deletes.push(route.request().method());
            return json(route, { ...movement, attachments: [] });
        });
        await page.goto('/expenses/cash');

        const remove = page.getByRole('button', { name: 'Убрать счёт-канцелярия.pdf' });
        await remove.click({ timeout: 90_000 });
        const dialog = page.locator('[role=dialog], [role=alertdialog]').filter({ hasText: 'Удалить файл?' });
        await expect(dialog).toContainText('«счёт-канцелярия.pdf» будет удалён из записи кассы');
        await dialog.getByRole('button', { name: 'Отмена' }).click();
        await expect(dialog).toHaveCount(0);
        expect(deletes).toEqual([]);

        await remove.click();
        await page.locator('[role=dialog], [role=alertdialog]').filter({ hasText: 'Удалить файл?' }).getByRole('button', { name: 'Удалить' }).click();
        await expect.poll(() => deletes).toEqual(['DELETE']);
    });
});
