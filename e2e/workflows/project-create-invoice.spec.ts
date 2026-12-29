import type { Page, Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const CLIENT = { id: 'c-1', name: 'Bank of China Limited', currency: 'USD', is_active: true };
const PROJECT = {
    id: 'p-1', client_id: 'c-1', name: 'Regulatory Advice', code: 'KL-1',
    billing_type: 'Время и материалы', is_active: true, is_billable: true, currency: 'USD',
};
const DASHBOARD = { currency: 'USD', budget: { hasBudget: false }, totals: { total_hours: 0.1, billable_hours: 0.1, unbilled_amount: 12 }, invoices: [] };

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
const monthStart = `${month}-01`;
const monthEnd = `${month}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`;

async function mockApi(page: Page, opts: { project?: Record<string, unknown>; confirmed?: Array<{ from: string; to: string }> } = {}) {
    const project = { ...PROJECT, ...opts.project };
    const created: Array<Record<string, unknown>> = [];
    const timeQueries: string[] = [];
    const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route('**/api/v1/time-tracking/clients', (route) => json(route, [CLIENT]));
    await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects(\?.*)?$/, (route) => json(route, [project]));
    await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects\/[^/]+$/, (route) => json(route, project));
    await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects\/[^/]+\/dashboard/, (route) => json(route, DASHBOARD));
    await page.route('**/api/v1/time-tracking/projects?**', (route) => json(route, [project]));
    await page.route('**/api/v1/time-tracking/reports/partner-confirmations/confirmed**', (route) => json(route, (opts.confirmed ?? []).map((p, i) => ({
        id: `r-${i}`, snapshotId: 's', projectId: 'p-1', dateFrom: p.from, dateTo: p.to, title: '', status: 'fully_confirmed',
        reviewPriority: 'green', submittedByAuthUserId: 1, requiredPartnerAuthUserIds: [], pendingPartnerAuthUserIds: [],
    }))));
    await page.route('**/api/v1/time-tracking/invoices/unbilled-time**', (route) => {
        timeQueries.push(new URL(route.request().url()).search);
        return json(route, [{ id: 't1', authUserId: 1, workDate: monthStart, hours: 0.1, description: 'Advice', billableAmount: 12, currency: 'USD' }]);
    });
    await page.route('**/api/v1/time-tracking/invoices/unbilled-expenses**', (route) => json(route, []));
    await page.route(/\/api\/v1\/time-tracking\/invoices$/, (route) => {
        if (route.request().method() !== 'POST')
            return json(route, { items: [], total: 0 });
        created.push(route.request().postDataJSON() as Record<string, unknown>);
        return json(route, { id: 'inv-1', lineItems: [] }, 201);
    });
    await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1$/, (route) => json(route, { id: 'inv-1', lineItems: [] }));
    return { created, timeQueries };
}

async function openFromProject(page: Page) {
    await page.goto('/time-tracking/project/p-1?client=c-1');
    await page.getByRole('button', { name: 'Создать счёт' }).click({ timeout: 90_000 });
    await expect(page).toHaveURL(/\/time-tracking\/invoices\/new\?client=c-1&project=p-1&from=/);
}

test.describe('@e2e Создание счёта со страницы проекта', () => {
    test.setTimeout(150_000);

    test('подставляет проект, загружает и выбирает строки, создаёт счёт', async ({ page, loginAs }) => {
        await loginAs('partner');
        const { created } = await mockApi(page, { project: { skipPartnerInvoiceConfirmation: true } });
        await openFromProject(page);
        await expect(page.getByText('Regulatory Advice').first()).toBeVisible({ timeout: 60_000 });
        await expect(page.locator('#tt-inv-time-table tbody input[type=checkbox]')).toBeChecked();
        await page.getByRole('button', { name: /черновик/i }).first().click();
        await expect.poll(() => created.length).toBe(1);
        expect(created[0]).toMatchObject({
            clientId: 'c-1', projectId: 'p-1', timeEntryIds: ['t1'],
            partnerBillingPeriodFrom: monthStart, partnerBillingPeriodTo: monthEnd,
        });
        await expect(page).toHaveURL(/\/time-tracking\/invoices\/inv-1/);
    });

    test('берёт период подтверждённого отчёта', async ({ page, loginAs }) => {
        await loginAs('partner');
        const { timeQueries } = await mockApi(page, { confirmed: [{ from: '2026-10-01', to: '2026-10-31' }] });
        await openFromProject(page);
        await expect(page.locator('#tt-inv-time-table tbody input[type=checkbox]')).toBeChecked({ timeout: 60_000 });
        expect(timeQueries).toHaveLength(1);
        expect(timeQueries[0]).toContain('2026-10-01');
        expect(timeQueries[0]).toContain('2026-10-31');
    });

    test('без подтверждения показывает причину, «назад» ведёт в проект', async ({ page, loginAs }) => {
        await loginAs('partner');
        const { timeQueries } = await mockApi(page);
        await openFromProject(page);
        await expect(page.locator('.tt-inv-dialog__partner-gate')).toBeVisible({ timeout: 60_000 });
        expect(timeQueries).toHaveLength(0);
        await page.getByRole('button', { name: 'К проекту' }).click();
        await expect(page).toHaveURL(/\/time-tracking\/project\/p-1\?client=c-1/);
    });

    test('по архивному проекту объясняет, почему счёт не создать', async ({ page, loginAs }) => {
        await loginAs('partner');
        await mockApi(page, { project: { is_archived: true } });
        await openFromProject(page);
        await expect(page.getByRole('alertdialog')).toContainText('Проект не активен', { timeout: 60_000 });
    });
});
