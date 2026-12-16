import type { Page, Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { loginAsUser } from '../fixtures/auth';
import { USERS } from '../fixtures/users';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const DRIVER = 2_000_000_015;
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function pickDay(page: Page, title: string, day: RegExp) {
    await page.locator(`button[title="${title}"]`).first().click();
    await page.getByRole('dialog', { name: 'Календарь' }).getByRole('gridcell', { name: day }).click();
}

test.describe('@e2e Отпуска: заявка за сотрудника без учётной записи', () => {
    test.setTimeout(150_000);
    for (const width of [1440, 390]) {
        test(`бухгалтер подаёт заявку за водителя (${width}px)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.clock.setFixedTime(new Date('2026-12-03T10:00:00'));
            await loginAsUser(page, { user: { ...USERS.admin, role: 'Сотрудник', position: 'Accountant', permissions: { v: 1, vacation_can_manage_schedule: true } } });
            const posted: Array<Record<string, unknown>> = [];
            await page.route('**/api/v1/vacations/partners**', (route) => json(route, [
                { user_id: 7, display_name: 'Partner P', email: 'p@kostalegal.com', picture: null, position: 'Partner' },
            ]));
            await page.route('**/api/v1/time-tracking/users**', (route) => json(route, [
                { id: DRIVER, email: 'driver@manual.local', display_name: 'Rustam Driver', position: 'Водитель', is_blocked: false, is_archived: false, is_manual: true },
                { id: 11, email: 'anna@kostalegal.com', display_name: 'Anna Lawyer', position: 'Associate', is_blocked: false, is_archived: false },
            ]));
            await page.route('**/api/v1/vacations/leave-requests', (route) => {
                if (route.request().method() !== 'POST')
                    return json(route, { items: [] });
                const body = route.request().postDataJSON() as Record<string, unknown>;
                posted.push(body);
                return json(route, {
                    id: 501, status: 'pending', kind_code: 2, kind: 'day_off', employee_user_id: DRIVER, employee_full_name: 'Rustam Driver',
                    employee_email: null, employee_position: null, partner_user_id: 7, partner_full_name: 'Partner P', partner_email: 'p@kostalegal.com',
                    date_from: '2026-12-10', date_to: '2026-12-11', days_count: 2, reason: null, decision_at: null, decision_reason: null,
                    final_decision_at: null, final_decision_reason: null, pdf_url: '', filed_by_user_id: 1, filed_by_name: 'Admin', created_at: '2026-12-03T10:00:00Z',
                }, 201);
            });
            await page.goto('/vacation-schedule');
            await page.getByRole('button', { name: /^(Новая заявка на отсутствие|Запланировать отпуск)$/ }).first().click({ timeout: 90_000 });
            const dialog = page.getByRole('dialog', { name: 'Заявка на отсутствие' });
            await dialog.getByText('За сотрудника без учётной записи').click();
            await expect(dialog.getByText('Ежегодный отпуск ·')).toHaveCount(0);  // the filer's own balance is hidden
            await dialog.getByRole('button', { name: 'Выберите сотрудника…' }).click();
            await expect(page.getByRole('option', { name: 'Rustam Driver (Водитель)' })).toBeVisible();
            await dialog.locator('.vac-req-modal__body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
            await expect(page.getByRole('option', { name: 'Rustam Driver (Водитель)' })).toHaveCount(0);  // the list does not float away from its field
            await dialog.locator('.vac-req-modal__body').evaluate((el) => { el.scrollTop = 0; });
            await dialog.getByRole('button', { name: 'Выберите сотрудника…' }).click();
            await expect(page.getByRole('option', { name: /Anna Lawyer/ })).toHaveCount(0);
            await page.getByRole('option', { name: 'Rustam Driver (Водитель)' }).click();

            await dialog.getByText('Неоплачиваемый отпуск').first().click();
            await pickDay(page, 'Дата начала', /10 декабря 2026/);
            await pickDay(page, 'Дата окончания', /11 декабря 2026/);
            await dialog.locator('.vac-req-modal__select-btn').last().click();
            await page.getByRole('option', { name: /Partner P/ }).click();
            if (width === 1440)
                await dialog.screenshot({ path: `${SHOTS}/vac-on-behalf-form.png` });
            await dialog.getByRole('button', { name: 'Отправить партнёру' }).click();

            await expect.poll(() => posted.length).toBe(1);
            expect(posted[0]).toMatchObject({ employee_user_id: DRIVER, employee_full_name: 'Rustam Driver', partner_user_id: 7, date_from: '2026-12-10', date_to: '2026-12-11' });
            await expect(page.getByText('Заявка #501 за сотрудника Rustam Driver')).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        });
    }
});

test.describe('@e2e Отпуска: администратор и партнёр подают заявку за любого сотрудника', () => {
    test.setTimeout(150_000);
    for (const [persona, width] of [['admin', 1440], ['partner', 390]] as const) {
        test(`${persona}: ежегодный отпуск на 3 дня за юриста с учётной записью (${width}px)`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.clock.setFixedTime(new Date('2026-12-03T10:00:00'));
            await loginAs(persona);
            const posted: Array<Record<string, unknown>> = [];
            const balanceFor: string[] = [];
            await page.route('**/api/v1/vacations/partners**', (route) => json(route, [
                { user_id: 7, display_name: 'Partner P', email: 'p@kostalegal.com', picture: null, position: 'Partner' },
            ]));
            await page.route('**/api/v1/time-tracking/users**', (route) => json(route, [
                { id: DRIVER, email: 'driver@manual.local', display_name: 'Rustam Driver', position: 'Водитель', is_blocked: false, is_archived: false, is_manual: true },
                { id: 11, email: 'anna@kostalegal.com', display_name: 'Anna Lawyer', position: 'Associate', is_blocked: false, is_archived: false },
                { id: 12, email: 'gone@kostalegal.com', display_name: 'Gone Lawyer', position: 'Associate', is_blocked: false, is_archived: true },
            ]));
            await page.route('**/api/v1/vacations/leave-balance**', (route) => {
                balanceFor.push(new URL(route.request().url()).searchParams.get('employeeUserId') ?? 'self');
                return json(route, {
                    year: 2026, employeeUserId: 11, entitledDays: 21, usedDays: 7, pendingDays: 0, remainingDays: 14,
                    continuous14Satisfied: false, minContinuousDays: 14, flexibleDaysMax: 7, flexibleDaysUsed: 7, flexibleDaysRemaining: 0,
                });
            });
            await page.route('**/api/v1/vacations/leave-requests', (route) => {
                if (route.request().method() !== 'POST')
                    return json(route, { items: [] });
                posted.push(route.request().postDataJSON() as Record<string, unknown>);
                return json(route, {
                    id: 502, status: 'pending', kind_code: 1, kind: 'annual_vacation', employee_user_id: 11, employee_full_name: 'Anna Lawyer',
                    employee_email: 'anna@kostalegal.com', employee_position: 'Associate', partner_user_id: 7, partner_full_name: 'Partner P', partner_email: 'p@kostalegal.com',
                    date_from: '2026-12-14', date_to: '2026-12-16', days_count: 3, reason: null, decision_at: null, decision_reason: null,
                    final_decision_at: null, final_decision_reason: null, pdf_url: '', filed_by_user_id: 1, filed_by_name: 'Admin', created_at: '2026-12-03T10:00:00Z',
                }, 201);
            });
            await page.goto('/vacation-schedule');
            await page.getByRole('button', { name: /^(Новая заявка на отсутствие|Запланировать отпуск)$/ }).first().click({ timeout: 90_000 });
            const dialog = page.getByRole('dialog', { name: 'Заявка на отсутствие' });
            await dialog.getByText('За сотрудника', { exact: true }).click();
            await dialog.getByRole('button', { name: 'Выберите сотрудника…' }).click();
            await expect(page.getByRole('option', { name: 'Rustam Driver (Водитель)' })).toBeVisible();
            await expect(page.getByRole('option', { name: /Gone Lawyer/ })).toHaveCount(0);
            await page.getByRole('option', { name: 'Anna Lawyer (Associate)' }).click();

            await expect(dialog.getByText('Ежегодный отпуск · Anna Lawyer · 2026')).toBeVisible();
            await expect(dialog.getByText(/любое число дней — в пределах остатка 14 из 21/)).toBeVisible();
            expect(balanceFor).toContain('11');

            await pickDay(page, 'Дата начала', /14 декабря 2026/);
            await pickDay(page, 'Дата окончания', /16 декабря 2026/);
            await dialog.locator('.vac-req-modal__select-btn').last().click();
            await page.getByRole('option', { name: /Partner P/ }).click();
            await dialog.screenshot({ path: `${SHOTS}/vac-on-behalf-any-${width}.png` });
            await dialog.getByRole('button', { name: 'Отправить партнёру' }).click();

            await expect.poll(() => posted.length).toBe(1);
            expect(posted[0]).toMatchObject({ kind: 'annual_vacation', employee_user_id: 11, partner_user_id: 7, date_from: '2026-12-14', date_to: '2026-12-16' });
            await expect(page.getByText('Заявка #502 за сотрудника Anna Lawyer')).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        });
    }
});
