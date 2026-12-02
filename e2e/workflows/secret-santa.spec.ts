import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { loginAsUser } from '../fixtures/auth';
import { USERS } from '../fixtures/users';

const PILOT = 'zumerov@kostalegal.com';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const GAME = { title: 'Тайный Санта 2026', budget: '300 000 сум', exchangeOn: '2026-12-25', status: 'drawn' };
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('@e2e Тайный Санта по клику на ёлку', () => {
    test.setTimeout(150_000);
    test.beforeEach(async ({ page }) => {
        await page.clock.setFixedTime(new Date('2026-12-01T12:00:00'));
    });

    for (const width of [1440, 390]) {
        test(`рулетка крутится и показывает подопечного (${width}px)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await loginAsUser(page, { user: { ...USERS.employee, email: PILOT } });
            let reveals = 0;
            await page.route('**/api/v1/kosta-daily/secret-santa', (route) => json(route, {
                game: GAME, isAdmin: false, participant: true, revealed: false, receiver: null, participantCount: 6,
            }));
            await page.route('**/api/v1/kosta-daily/secret-santa/reveal', (route) => {
                reveals += 1;
                return json(route, { receiver: 'Алина Каримова' });
            });
            await page.goto('/home');
            await page.getByRole('button', { name: 'Тайный Санта' }).filter({ visible: true }).first().click({ timeout: 60_000 });
            const dialog = page.getByRole('dialog', { name: 'Тайный Санта 2026' });
            await expect(dialog).toContainText('Бюджет: 300 000 сум');
            await expect(dialog.locator('.santa__clock-cell')).toHaveCount(4);
            await expect(dialog.getByRole('region', { name: 'Комната' })).toContainText('6');
            await expect(dialog.locator('.santa__avatar')).toHaveText('?');
            if (width === 1440)
                await dialog.screenshot({ path: `${SHOTS}/santa-before.png` });

            await dialog.getByRole('button', { name: 'Узнать подопечного' }).click();
            await expect(dialog.getByRole('button', { name: 'Выбираем…' })).toBeDisabled();
            await expect(dialog.locator('.santa__person.is-veiled .santa__name')).not.toHaveText('Алина Каримова');
            if (width === 1440)
                await dialog.screenshot({ path: `${SHOTS}/santa-shuffle.png` });
            await expect(dialog.locator('.santa__name.is-final')).toHaveText('Алина Каримова', { timeout: 15_000 });
            await expect(dialog.locator('.santa__avatar')).toHaveText('АК');
            await expect(dialog.locator('.santa__person')).not.toHaveClass(/is-veiled/);
            await dialog.getByRole('switch', { name: 'Показывать имя' }).click();
            await expect(dialog.locator('.santa__person')).toHaveClass(/is-veiled/);
            await dialog.getByRole('switch', { name: 'Показывать имя' }).click();
            await expect(dialog).toContainText('Обмен подарками 25 декабря');
            expect(reveals).toBe(1);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await dialog.screenshot({ path: `${SHOTS}/santa-after-${width}.png` });
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
        });
    }

    for (const snow of [true, false]) {
        test(`игра открыта всем сотрудникам (снег ${snow ? 'включён' : 'выключен'})`, async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            if (!snow)
                await page.addInitScript(() => localStorage.setItem('kl.snowfall.disabled', '1'));
            await loginAsUser(page, { user: { ...USERS.employee, email: 'anna@kostalegal.com' } });
            await page.route('**/api/v1/kosta-daily/secret-santa', (route) => json(route, {
                game: GAME, isAdmin: false, participant: true, revealed: false, receiver: null, participantCount: 6,
            }));
            await page.goto('/home');
            if (snow) {
                const tree = page.locator('.hub-tree');
                await expect(tree).toHaveAttribute('aria-label', 'Тайный Санта', { timeout: 60_000 });
                await tree.click();
            }
            else {
                await expect(page.locator('.hub-tree')).toHaveCount(0);
                await page.getByRole('button', { name: 'Тайный Санта' }).click({ timeout: 60_000 });
            }
            const dialog = page.getByRole('dialog', { name: 'Тайный Санта 2026' });
            await expect(dialog.getByRole('button', { name: 'Узнать подопечного' })).toBeVisible();
            await expect(dialog.getByRole('tab', { name: 'Настройки' })).toHaveCount(0);
        });
    }

    test('админ собирает участников и проводит жеребьёвку', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await loginAsUser(page, { user: { ...USERS.admin, email: PILOT } });
        const saved: unknown[] = [];
        let status = 'draft';
        const admin = () => ({
            game: { ...GAME, status }, revealedCount: 0,
            participants: [{ userId: 11, name: 'Anna Karimova' }, { userId: 12, name: 'Nail Hassanov' }],
        });
        await page.route('**/api/v1/kosta-daily/secret-santa', (route) => json(route, {
            game: { ...GAME, status }, isAdmin: true, participant: false, revealed: false, receiver: null, participantCount: 0,
        }));
        await page.route('**/api/v1/kosta-daily/secret-santa/admin', (route) => {
            if (route.request().method() === 'PUT')
                saved.push(route.request().postDataJSON());
            return json(route, admin());
        });
        await page.route('**/api/v1/kosta-daily/secret-santa/admin/draw', (route) => {
            status = 'drawn';
            return json(route, admin());
        });
        await page.route('**/api/v1/time-tracking/users**', (route) => json(route, [
            { id: 11, email: 'anna@kostalegal.com', display_name: 'Anna Karimova', position: 'Associate', is_blocked: false, is_archived: false },
            { id: 12, email: 'nail@kostalegal.com', display_name: 'Nail Hassanov', position: 'Partner', is_blocked: false, is_archived: false },
            { id: 13, email: 'olga@kostalegal.com', display_name: 'Olga Petrova', position: 'Junior Associate', is_blocked: false, is_archived: false },
            { id: 14, email: 'old@kostalegal.com', display_name: 'Archived User', is_blocked: false, is_archived: true },
        ]));
        await page.route(/\/api\/v1\/users(\?|$)/, (route) => json(route, [
            { id: 13, email: 'olga@kostalegal.com', display_name: 'Olga Petrova', role: 'user', position: null, is_blocked: false, is_archived: false },
            { id: 15, email: 'dina@kostalegal.com', display_name: 'Dina Saidova', role: 'user', position: 'Office Manager', is_blocked: false, is_archived: false },
            { id: 16, email: 'info@kostalegal.com', display_name: 'Info', role: 'user', position: null, is_blocked: false, is_archived: false },
        ]));
        await page.route('**/api/v1/contacts/colleagues**', (route) => json(route, []));
        await page.goto('/home');
        await page.getByRole('button', { name: 'Тайный Санта' }).filter({ visible: true }).first().click({ timeout: 60_000 });
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('tab', { name: 'Настройки' }).click();
        await expect(dialog.locator('.santa__people-list li')).toHaveCount(4);
        await expect(dialog.locator('.santa__people-list')).toContainText('Dina Saidova');
        await expect(dialog.locator('.santa__people-list')).not.toContainText('Info');
        await expect(dialog).toContainText('Участники: 2');
        const budget = dialog.getByLabel('Бюджет подарка');
        await budget.fill('');
        await budget.click();
        await page.waitForTimeout(1100);
        await page.keyboard.type('450000', { delay: 250 });
        await expect(budget).toHaveValue('450 000');
        await expect(budget).toBeFocused();
        await dialog.getByLabel('Olga Petrova').check();
        await dialog.getByRole('button', { name: 'Провести жеребьёвку' }).click();
        await page.getByRole('alertdialog').getByRole('button').last().click();
        await expect(dialog).toContainText('Жеребьёвка проведена · узнали 0 из 2');
        expect(saved[0]).toMatchObject({ budget: '450 000', exchangeOn: '2026-12-25' });
        expect((saved[0] as { participants: unknown[] }).participants).toHaveLength(3);
        await dialog.screenshot({ path: `${SHOTS}/santa-admin.png` });
    });
});
