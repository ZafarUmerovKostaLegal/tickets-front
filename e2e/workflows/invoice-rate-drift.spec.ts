import { test, expect } from '../fixtures/test';

const invoice = (unitAmount: number) => ({
    id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', storedStatus: 'draft', currency: 'UZS', issueDate: '2026-12-10',
    dueDate: '2027-01-09', totalAmount: 1.6, subtotal: 1.6, taxAmount: 0, paidAmount: 0, balanceDue: 1.6, invoiceNumber: 'INV-2026-00360',
    createdAt: '2026-12-10T09:36:00Z', updatedAt: '2026-12-10T09:36:00Z', payments: [],
    lines: [{
        id: 'l1', kind: 'time', lineKind: 'time', sortOrder: 0, description: 'лалалалп', quantity: 0.08, unitAmount, unitPrice: unitAmount,
        lineTotal: 1.6, timeEntryId: 'te1', expenseRequestId: null, timeEntryWorkDate: '2026-12-09', timeAuthorAuthUserId: 7,
    }],
});

async function setup(page: import('@playwright/test').Page, unitAmount: number) {
    await page.route(/\/api\/v1\/time-tracking\/users\/7\/hourly-rates/, (route) => route.fulfill({ json: [{
        id: 'r1', auth_user_id: 7, rate_kind: 'billable', amount: '50', currency: 'UZS', valid_from: '2026-01-01', valid_to: null,
        created_at: '2026-01-01T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', applies_to_project_id: null,
    }] }));
    await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: invoice(unitAmount) }));
}

test('@e2e Счёт: предупреждение, что ставка в счёте отличается от текущей', async ({ page, loginAs }) => {
    test.setTimeout(120_000);
    await loginAs('partner');
    await setup(page, 20);
    await page.goto('/time-tracking/invoices/inv-1');
    const banner = page.getByTestId('invoice-rate-drift');
    await expect(banner).toBeVisible({ timeout: 60_000 });
    await expect(banner).toContainText('в счёте UZS 20.00, сейчас UZS 50.00');
    await expect(banner).toContainText('выставьте счёт заново');
    const send = page.getByTestId('invoice-send-client');
    await expect(send).toBeDisabled();
    await expect(send).toHaveText(/\(\d+\)/);
    await expect(banner).toContainText('отправка станет доступна через');
    await page.waitForTimeout(4000);
    await expect(send).toBeDisabled();
    await expect(send).toBeEnabled({ timeout: 9000 });
    await expect(send).not.toHaveText(/\(\d+\)/);
    await expect(banner).not.toContainText('отправка станет доступна через');
});

test('@e2e Счёт: без предупреждения, когда ставка совпадает', async ({ page, loginAs }) => {
    test.setTimeout(120_000);
    await loginAs('partner');
    await setup(page, 50);
    await page.goto('/time-tracking/invoices/inv-1');
    await expect(page.getByText('INV-2026-00360').first()).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('invoice-rate-drift')).toHaveCount(0);
    await expect(page.getByTestId('invoice-send-client')).toBeEnabled();
});
