import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const EMPLOYEES = [
    { id: 1, year: 2026, excel_row_no: 1, full_name: 'Zafar Umerov', planned_period_note: null, auth_user_id: 50 },
    { id: 2, year: 2026, excel_row_no: 2, full_name: 'Nail Hassanov', planned_period_note: null, auth_user_id: 51 },
    { id: 3, year: 2026, excel_row_no: 3, full_name: 'Anna Karimova', planned_period_note: null, auth_user_id: 52 },
];

test.describe('@e2e Отпуска: снять выбор сотрудников', () => {
    test.setTimeout(150_000);
    for (const [width, theme] of [[1440, 'light'], [1024, 'dark'], [768, 'light'], [390, 'dark'], [320, 'light']] as const) {
        test(`галочка и сброс выбора (${width}px, ${theme})`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.addInitScript((t) => localStorage.setItem('appTheme', t), theme);
            await loginAs('partner');
            const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
            await page.route('**/api/v1/time-tracking/teams**', (route) => json(route, [
                { id: 'tm', name: 'Energy', partner_auth_user_id: 51, member_auth_user_ids: [50, 52], is_archived: false },
            ]));
            await page.route(/\/api\/v1\/vacations\/schedule\/employees\?/, (route) => json(route, EMPLOYEES));
            await page.route('**/api/v1/vacations/schedule/absence-days**', (route) => json(route, []));
            await page.route('**/api/v1/vacations/leave-requests**', (route) => json(route, { items: [] }));

            await page.goto('/vacation-schedule?tab=schedule');
            const staff = page.locator('aside.vac-staff');
            const sheetBtn = page.locator('.vac-mobile-staff__btn');
            if (width <= 768) {
                await sheetBtn.click({ timeout: 90_000 });
                await expect(page.locator('.vac-staff-slot.is-open')).toBeVisible();
            }
            const person = staff.locator('.vac-staff__person').filter({ hasText: 'Anna Karimova' });
            await person.click({ timeout: 90_000 });
            await expect(person).toHaveAttribute('aria-pressed', 'true');
            const clear = staff.getByRole('button', { name: 'Снять выбор: 1' });
            await expect(clear).toBeVisible();
            await clear.scrollIntoViewIfNeeded();
            await page.screenshot({ path: `${SHOTS}/vac-clear-${width}-${theme}.png` });
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await clear.click();
            await expect(person).toHaveAttribute('aria-pressed', 'false');
            await expect(clear).toHaveCount(0);
        });
    }
});
