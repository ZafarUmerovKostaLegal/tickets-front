import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? '';

const CLIENTS = [
    { id: 'c-ao', name: 'Allen Overy Shearman Sterling LLP', currency: 'USD', is_active: true },
    { id: 'c-boc', name: 'Bank of China Limited', currency: 'USD', is_active: true },
    { id: 'c-uz', name: 'Uzbek Industrial Bank', currency: 'USD', is_active: true },
];
const PROJECT = {
    id: 'p-boc', client_id: 'c-ao', name: 'Banking Regulatory Advice', code: 'KL-AO-26',
    billing_type: 'Время и материалы', is_active: true, is_billable: true, currency: 'USD',
};

test.describe('@e2e Сводный счёт: сумма одного отчёта на несколько компаний', () => {
    test.setTimeout(150_000);
    test('делит поровну, создаёт счёт на каждую компанию', async ({ page, loginAs }) => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await loginAs('partner');
        const created: Array<Record<string, unknown>> = [];
        const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        await page.route('**/api/v1/time-tracking/clients', (route) => json(route, CLIENTS));
        await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects(\?.*)?$/, (route) => json(route, route.request().url().includes('/c-ao/') ? [PROJECT] : []));
        await page.route('**/api/v1/time-tracking/projects?**', (route) => json(route, [PROJECT]));
        await page.route('**/api/v1/time-tracking/invoices/unbilled-time**', (route) => json(route, [
            { id: 't1', authUserId: 1, workDate: '2026-11-10', hours: 10, description: 'Advice', billableAmount: 5000, currency: 'USD' },
            { id: 't2', authUserId: 1, workDate: '2026-11-12', hours: 7.6, description: 'Memo', billableAmount: 3800, currency: 'USD' },
        ]));
        await page.route('**/api/v1/time-tracking/invoices/unbilled-expenses**', (route) => json(route, []));
        await page.route(/\/api\/v1\/time-tracking\/invoices$/, (route) => {
            if (route.request().method() !== 'POST')
                return json(route, { items: [], total: 0 });
            const body = route.request().postDataJSON() as Record<string, unknown>;
            created.push(body);
            return json(route, { id: `inv-${created.length}`, lineItems: [] }, 201);
        });
        await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-\d+$/, (route) => json(route, { id: 'inv', lineItems: [] }));

        await page.goto('/time-tracking/invoices/new');
        await page.getByRole('tab', { name: 'Сводный счёт' }).click({ timeout: 90_000 });
        const panel = page.locator('.tt-inv-combined');
        await panel.locator('#tt-inv-combined-payer-btn').click();
        await page.getByRole('option', { name: 'Allen Overy Shearman Sterling LLP' }).click();

        await panel.getByRole('button', { name: '+ Разделить сумму между компаниями' }).click();
        await panel.getByRole('button', { name: '+ Добавить компанию' }).click();
        const rows = panel.locator('.tt-inv-combined__split-list > li');
        await expect(rows).toHaveCount(3);
        await rows.nth(1).getByRole('button').first().click();
        await page.getByRole('option', { name: 'Bank of China Limited' }).click();
        await rows.nth(2).getByRole('button').first().click();
        await page.getByRole('option', { name: 'Uzbek Industrial Bank' }).click();

        await panel.locator('#tt-inv-combined-project-search').fill('Banking');
        await panel.getByRole('option', { name: /Banking Regulatory Advice/ }).click();
        await panel.getByRole('button', { name: 'Загрузить часы' }).click();

        await expect(rows.nth(0).locator('.tt-inv-combined__split-sum')).toHaveText('USD 2933.33');
        await expect(rows.nth(2).locator('.tt-inv-combined__split-sum')).toHaveText('USD 2933.34');
        await expect(rows.nth(0).locator('input')).toHaveValue('33.33');
        if (SHOTS)
            await panel.locator('.tt-inv-combined__split').screenshot({ path: `${SHOTS}/split-1440.png` });

        await rows.nth(0).locator('input').fill('50');
        await expect(panel.locator('.tt-inv-combined__split-error')).toContainText('116.67%');
        await expect(panel.getByRole('button', { name: 'Создать 3 черновика' })).toBeDisabled();
        await rows.nth(1).locator('input').fill('25');
        await rows.nth(2).locator('input').fill('25');
        await expect(panel.locator('.tt-inv-combined__split-error')).toHaveCount(0);
        await expect(rows.nth(0).locator('.tt-inv-combined__split-sum')).toHaveText('USD 4400.00');

        await panel.getByRole('button', { name: 'Создать 3 черновика' }).click();
        await expect.poll(() => created.length).toBe(3);
        expect(created.map((body) => body.clientId)).toEqual(['c-ao', 'c-boc', 'c-uz']);
        expect(created.map((body) => body.billedAmount)).toEqual([4400, 2200, 2200]);
        expect(created[0]!.timeEntryIds).toEqual(['t1', 't2']);
        expect(created[0]!.billedIncludesExpenses).toBe(true);
        expect(created[1]!.timeEntryIds).toBeUndefined();
        expect(String(created[1]!.clientNote)).toContain('Split invoice 2 of 3: 25.00% of the total USD 8800.00');
        await expect(page.getByRole('alertdialog')).toContainText('Создано черновиков: 3');
        await expect(page).toHaveURL(/\/time-tracking\?tab=invoices/);
    });

    test('поиск по подтверждённым проектам', async ({ page, loginAs }) => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await loginAs('partner');
        const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        const extra = [
            { ...PROJECT, id: 'p-nn', client_id: 'c-uz', name: 'НорНикель-Доберсек признание', code: '' },
            { ...PROJECT, id: 'p-adb', client_id: 'c-boc', name: 'ADB - RFQ/RFP', code: 'KL-DBRF-19/02' },
        ];
        await page.route('**/api/v1/time-tracking/clients', (route) => json(route, CLIENTS));
        await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects(\?.*)?$/, (route) => json(route, []));
        await page.route('**/api/v1/time-tracking/projects?**', (route) => json(route, [PROJECT, ...extra]));
        const confirmation = (projectId: string) => ({
            id: `r-${projectId}`, snapshotId: 's', projectId, dateFrom: '2026-11-01', dateTo: '2026-11-30', title: '', status: 'fully_confirmed',
            reviewPriority: 'green', submittedByAuthUserId: 1, requiredPartnerAuthUserIds: [], pendingPartnerAuthUserIds: [],
        });
        await page.route('**/api/v1/time-tracking/reports/partner-confirmations/confirmed**', (route) => json(route, ['p-boc', 'p-nn', 'p-adb'].map(confirmation)));
        await page.goto('/time-tracking/invoices/new');
        await page.getByRole('tab', { name: 'Сводный счёт' }).click({ timeout: 90_000 });
        const panel = page.locator('.tt-inv-combined');
        await panel.getByRole('tab', { name: 'Подтверждённые' }).click();
        const list = panel.locator('.tt-inv-combined__confirmed > li');
        await expect(list).toHaveCount(3);
        const search = panel.getByRole('searchbox', { name: 'Поиск по подтверждённым проектам' });
        await search.fill('dbrf');
        await expect(list).toHaveCount(1);
        await expect(list.first()).toContainText('ADB - RFQ/RFP');
        await search.fill('uzbek никель');
        await expect(list).toHaveCount(1);
        await expect(list.first()).toContainText('НорНикель');
        await panel.getByRole('button', { name: 'Выбрать найденные' }).click();
        await expect(panel.locator('.tt-inv-combined__confirmed-tools')).toContainText('1 из 3 · найдено 1');
        if (SHOTS)
            await panel.locator('.tt-inv-combined__pick').screenshot({ path: `${SHOTS}/confirmed-search.png` });
        await search.fill('zzz');
        await expect(list.first()).toHaveText('Ничего не найдено');
        await search.fill('');
        await expect(list).toHaveCount(3);
    });

    test('на телефоне строки компаний не вылезают за экран', async ({ page, loginAs }) => {
        await page.setViewportSize({ width: 390, height: 900 });
        await loginAs('partner');
        const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        await page.route('**/api/v1/time-tracking/clients', (route) => json(route, CLIENTS));
        await page.route(/\/api\/v1\/time-tracking\/clients\/[^/]+\/projects(\?.*)?$/, (route) => json(route, []));
        await page.goto('/time-tracking/invoices/new');
        await page.getByRole('tab', { name: 'Сводный счёт' }).click({ timeout: 90_000 });
        const panel = page.locator('.tt-inv-combined');
        await panel.locator('#tt-inv-combined-payer-btn').click();
        await page.getByRole('option', { name: 'Allen Overy Shearman Sterling LLP' }).click();
        await panel.getByRole('button', { name: '+ Разделить сумму между компаниями' }).click();
        await panel.getByRole('button', { name: '+ Добавить компанию' }).click();
        await expect(panel.locator('.tt-inv-combined__split-list > li')).toHaveCount(3);
        if (SHOTS)
            await panel.locator('.tt-inv-combined__split').screenshot({ path: `${SHOTS}/split-390.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
});
