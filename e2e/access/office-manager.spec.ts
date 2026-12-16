import { test, expect } from '../fixtures/test';

const expense = (id: string, status: string, authorId: number) => ({
    id, description: `Расход ${id}`, expenseDate: '2026-12-10', amountUzs: 120000, exchangeRate: 12000, equivalentAmount: 10,
    expenseType: 'services', isReimbursable: false, paymentMethod: 'transfer', status, createdByUserId: authorId, updatedByUserId: authorId,
    createdBy: { id: authorId, display_name: 'Автор', email: 'a@kostalegal.com' }, attachments: [], statusHistory: [], auditLogs: [],
    createdAt: '2026-12-10T10:00:00Z', updatedAt: '2026-12-10T10:00:00Z',
});

test.describe('Офис-менеджер @access', () => {
    for (const [title, authorId] of [['чужую', 1], ['свою', 8]] as const) {
        test(`смотрит ${title} заявку без действий и может создать новую`, async ({ page, loginAs }) => {
            await loginAs('officeManager');
            const row = expense('KL000001', 'pending_approval', authorId);
            await page.route(/\/api\/v1\/expenses(\?|$)/, (r) => r.fulfill({ json: { items: [row], total: 1, skip: 0, limit: 50, totalAmountUzs: 0, totalEquivalentAmount: 0 } }));
            await page.route(/\/api\/v1\/expenses\/KL000001(\?|$)/, (r) => r.fulfill({ json: row }));
            await page.goto('/expenses');
            await expect(page.getByRole('button', { name: '+ Создать заявку' })).toBeVisible();
            await expect(page.getByRole('link', { name: 'Корпоративная карта' })).toBeVisible();
            await expect(page.getByRole('link', { name: 'Аналитика' })).toHaveCount(0);
            await expect(page.getByRole('link', { name: 'Касса' })).toHaveCount(0);
            await page.goto('/expenses/KL000001');
            await expect(page.locator('.exp-panel').getByRole('button', { name: 'Закрыть', exact: true }).last()).toBeVisible();
            for (const name of ['Одобрить', 'На доработку', 'Отклонить', 'Отозвать заявку', 'Удалить заявку'])
                await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
        });
    }

    test('подаёт заявление за сотрудника с учётной записью', async ({ page, loginAs }) => {
        await loginAs('officeManager');
        await page.route('**/api/v1/time-tracking/users**', (r) => r.fulfill({ json: [
            { id: 11, email: 'anna@kostalegal.com', display_name: 'Anna Lawyer', position: 'Associate', is_blocked: false, is_archived: false },
        ] }));
        await page.goto('/vacation-schedule');
        await page.getByRole('button', { name: /^(Новая заявка на отсутствие|Запланировать отпуск)$/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Заявка на отсутствие' });
        await dialog.getByText('За сотрудника', { exact: true }).click();
        await dialog.getByRole('button', { name: 'Выберите сотрудника…' }).click();
        await expect(page.getByRole('option', { name: /Anna Lawyer/ })).toBeVisible();
    });

    test('в посещаемости нет загрузки данных камер', async ({ page, loginAs }) => {
        await loginAs('officeManager');
        await page.goto('/attendance');
        await expect(page.locator('.att-camera, main').first()).toBeVisible();
        await expect(page.locator('.att-camera__actions')).toHaveCount(0);
    });
});

test('сотрудник не видит ссылок на корпоративную карту и расходы партнёров @access', async ({ page, loginAs }) => {
    await loginAs('employee');
    await page.goto('/expenses');
    await expect(page.getByRole('button', { name: '+ Создать заявку' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Корпоративная карта' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Расходы партнёров' })).toHaveCount(0);
});
