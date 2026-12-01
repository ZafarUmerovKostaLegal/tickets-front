import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';

const REQUEST = {
    id: 120, status: 'approved', kind_code: 6, kind: 'annual_vacation', employee_user_id: 50, employee_full_name: 'Zafar Umerov',
    employee_email: 'z@kostalegal.com', employee_position: 'Partner', partner_user_id: 4, partner_full_name: 'Пётр Партнёров', partner_email: 'p@kostalegal.com',
    date_from: '2026-10-20', date_to: '2026-10-23', days_count: 4, reason: null, decision_at: '2026-10-19T10:00:00Z', decision_reason: null,
    final_decision_at: '2026-10-19T11:00:00Z', final_decision_reason: null, managing_partner_full_name: null, managing_partner_email: null,
    pdf_url: '', created_at: '2026-10-18T10:00:00Z', updated_at: null,
};
const EMPLOYEES = [
    { id: 1, year: 2026, excel_row_no: 1, full_name: 'Zafar Umerov', planned_period_note: null, auth_user_id: 50 },
    { id: 2, year: 2026, excel_row_no: 2, full_name: 'Nail Hassanov', planned_period_note: null, auth_user_id: 51 },
    { id: 3, year: 2026, excel_row_no: 3, full_name: 'Anna Karimova', planned_period_note: null, auth_user_id: 52 },
    { id: 4, year: 2026, excel_row_no: 4, full_name: 'Other Team', planned_period_note: null, auth_user_id: 70 },
];
const day = (employeeId: number, name: string, on: string, kind = 'annual_vacation') => ({ employee_id: employeeId, full_name: name, absence_on: on, kind_code: 6, kind });
const ABSENCES = [
    day(1, 'Zafar Umerov', '2026-06-22'),
    day(2, 'Nail Hassanov', '2026-06-22'), day(2, 'Nail Hassanov', '2026-06-23'),
    day(3, 'Anna Karimova', '2026-10-21', 'sick_leave'), day(3, 'Anna Karimova', '2026-10-28'),
    day(4, 'Other Team', '2026-10-21'),
];

test.describe('@e2e Отпуска: календарь года показывает пересечения с коллегами', () => {
    test.setTimeout(150_000);
    for (const width of [1440, 390]) {
        test(`пересечения за год и за месяц (${width}px)`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 960 });
            await loginAs('partner');
            const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
            await page.route('**/api/v1/time-tracking/teams**', (route) => json(route, [
                { id: 'tm', name: 'Energy', partner_auth_user_id: 51, member_auth_user_ids: [50, 52], is_archived: false },
            ]));
            await page.route('**/api/v1/vacations/leave-requests**', (route) => json(route, { items: [REQUEST] }));
            await page.route(/\/api\/v1\/vacations\/schedule\/employees\?/, (route) => json(route, EMPLOYEES));
            await page.route(/\/api\/v1\/vacations\/schedule\/employees\/1(\?.*)?$/, (route) => json(route, {
                ...EMPLOYEES[0], absence_days: [{ absence_on: '2026-06-22', kind_code: 6, kind: 'annual_vacation' }], leave_documents: [],
            }));
            await page.route('**/api/v1/vacations/schedule/absence-days**', (route) => json(route, ABSENCES));

            await page.goto('/vacation-schedule?tab=mine');
            await page.getByText('Календарь года →').first().click({ timeout: 90_000 });
            const dialog = page.getByRole('dialog', { name: 'Zafar Umerov' });
            await expect(dialog.getByRole('switch', { name: 'Отсутствия коллег' })).toHaveAttribute('aria-checked', 'true');
            await expect(dialog.locator('.vac-yr-cal__clash-key')).toHaveText('Пересечения: 2 дн.');
            await expect(dialog.locator('.vac-yr-cal__cell--peers:not(.vac-yr-cal__cell--clash) .vac-yr-cal__peer-dot')).toHaveCount(0);
            await expect(dialog.locator('.vac-yr-cal__cell.vac-yr-cal__load-1').first()).toBeVisible();
            const year = dialog.getByRole('region', { name: 'Пересечения за год' });
            await expect(year.locator('li')).toHaveCount(3);
            await expect(year).toContainText('Other Team');
            if (width === 1440)
                await page.screenshot({ path: `${SHOTS}/vac-year-all.png` });

            await dialog.getByRole('group', { name: 'Чьи отсутствия показывать' }).getByRole('button', { name: 'Моя команда' }).click();
            await expect(dialog.locator('.vac-yr-cal__clash-key')).toHaveText('Пересечения: 2 дн.');
            await expect(year.locator('li')).toHaveCount(2);
            await expect(year).toContainText('Nail Hassanov');
            await expect(year).toContainText('Anna Karimova');
            await expect(year).not.toContainText('Other Team');

            const month = dialog.getByRole('region', { name: 'Коллеги в выбранном месяце' });
            await expect(month).toContainText('Октябрь · коллеги');
            await expect(month.locator('li')).toHaveCount(1);
            await expect(month.locator('li.is-clash')).toHaveCount(1);

            await dialog.locator('.vac-yr-cal__month--request .vac-yr-cal__cell--clash').first().click();
            await expect(dialog.locator('.vac-yr-cal__peers')).toContainText('Anna Karimova');
            const seal = await dialog.locator('.vac-yr-cal__side-seal').evaluate((el) => getComputedStyle(el).display);
            expect(seal).not.toBe('block');

            if (width === 1440) {
                const clashCell = dialog.locator('.vac-yr-cal__month--request .vac-yr-cal__cell--clash').first();
                await clashCell.hover();
                const tip = page.getByRole('tooltip');
                await expect(tip).toContainText('21.10.2026');
                await expect(tip).toContainText('Пересечение: ещё 1 коллега не на месте');
                await expect(tip).toContainText('Anna Karimova');
                await expect(tip).toContainText('Отсутствие по болезни');
                await page.screenshot({ path: `${SHOTS}/vac-year-tip.png` });
                await page.mouse.move(5, 5);
                await expect(tip).toHaveCount(0);
            }

            await month.getByRole('button', { name: 'Предыдущий месяц' }).click();
            await expect(month).toContainText('Сентябрь · коллеги');
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await page.screenshot({ path: `${SHOTS}/vac-year-${width}.png` });
            await dialog.locator('.vac-yr-cal__side').screenshot({ path: `${SHOTS}/vac-year-side-${width}.png` });
        });
    }

    test('фильтры во «Все заявки»', async ({ page, loginAs }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await loginAs('partner');
        const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        const make = (id: number, name: string, from: string, to: string, extra: Record<string, unknown> = {}) => ({
            ...REQUEST, id, employee_user_id: id, employee_full_name: name, date_from: from, date_to: to, ...extra,
        });
        await page.route('**/api/v1/vacations/leave-requests**', (route) => json(route, { items: [
            make(174, 'Shahzodbek Mirzayev', '2027-12-24', '2027-12-30'),
            make(173, 'Kumushkhon Abdumutalimova', '2027-06-01', '2027-06-14', { status: 'pending', partner_user_id: 9, partner_full_name: 'Nail Hassanov' }),
            make(172, 'Sevara Abdusaidova', '2027-10-04', '2027-10-10'),
        ] }));
        await page.goto('/vacation-schedule?tab=all');
        const cards = page.locator('.vac-lr-panel__list > li');
        await expect(cards).toHaveCount(3, { timeout: 90_000 });
        await page.getByRole('searchbox', { name: 'Поиск по сотруднику' }).fill('sevara');
        await expect(cards).toHaveCount(1);
        await expect(page.locator('.vac-lr-panel__more-meta')).toContainText('Показано 1 из 3');
        await page.getByRole('button', { name: 'Сбросить' }).click();
        await expect(cards).toHaveCount(3);
        await page.locator('.vac-lr-panel__pick', { hasText: 'Курирующий' }).getByRole('button').first().click();
        await page.getByRole('option', { name: 'Nail Hassanov' }).click();
        await expect(cards).toHaveCount(1);
        await expect(cards.first()).toContainText('Kumushkhon');
        await expect(page.locator('.vac-lr-panel__chip', { hasText: 'Утверждённые' })).toContainText('0');
        await page.screenshot({ path: `${SHOTS}/vac-filters.png` });
    });
});
