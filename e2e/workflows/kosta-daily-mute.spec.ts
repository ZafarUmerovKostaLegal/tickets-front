import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const room = (id: number, title: string, roomType: string, unread: number, mutedUntil: string | null = null) => ({
    id, slug: id === 1 ? 'kosta-daily' : null, title, roomType, myRole: 'member', unreadCount: unread, mutedUntil,
    isCompanyChannel: id === 1, isChannel: id === 1, canPost: true,
    lastMessage: { id: id * 100, roomId: id, authorUserId: 2, messageKind: 'text', body: `Сообщение в ${title}`, createdAt: '2026-12-01T09:00:00Z', attachments: [], reactions: [] },
});

test.describe('@e2e Kosta Daily: уведомления чата можно выключить', () => {
    test.setTimeout(150_000);
    for (const width of [1440, 390]) {
        test(`выключить на час и включить обратно (${width}px)`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.clock.setFixedTime(new Date('2026-12-01T12:00:00'));
            await loginAs('partner');
            const mutes: Array<{ id: number; minutes: number | null }> = [];
            let teamMuted: string | null = null;
            await page.route(/\/api\/v1\/kosta-daily\/rooms(\?.*)?$/, (route) => json(route, { items: [
                room(1, 'Kosta Daily', 'company', 0),
                room(7, 'Команда Energy', 'group', 3, teamMuted),
                room(8, 'Проект Falcon', 'group', 2, '2100-01-01T00:00:00+00:00'),
            ] }));
            await page.route(/\/api\/v1\/kosta-daily\/rooms\/(\d+)\/mute$/, (route) => {
                const id = Number(/rooms\/(\d+)\/mute/.exec(route.request().url())![1]);
                const { minutes } = route.request().postDataJSON() as { minutes: number | null };
                mutes.push({ id, minutes });
                teamMuted = minutes == null ? null : minutes === 0 ? '2100-01-01T00:00:00+00:00' : new Date(Date.parse('2026-12-01T12:00:00') + minutes * 60_000).toISOString();
                return json(route, { mutedUntil: teamMuted });
            });
            const mobile = width < 700;
            await page.goto(mobile ? '/kosta-daily' : '/kosta-daily?room=7');

            const list = page.locator('.kd-tg__chat-item', { hasText: 'Проект Falcon' });
            await expect(list.locator('.kd-tg__chat-muted')).toBeVisible({ timeout: 60_000 });
            await expect(list.locator('.kd-tg__chat-unread--muted')).toHaveText('2');
            if (mobile) {
                await page.screenshot({ path: `${SHOTS}/kd-mute-list-${width}.png` });
                await page.locator('.kd-tg__chat-item', { hasText: 'Команда Energy' }).click();
            }

            const bell = page.getByRole('button', { name: 'Отключить уведомления чата' });
            await bell.click();
            const menu = page.getByRole('menu', { name: 'Уведомления чата' });
            await expect(menu.getByRole('menuitem')).toHaveCount(5);
            await page.screenshot({ path: `${SHOTS}/kd-mute-menu-${width}.png` });
            await menu.getByRole('menuitem', { name: 'На 1 час' }).click();
            await expect(menu).toHaveCount(0);
            await expect(page.locator('.kd-tg__chat-head-muted')).toContainText('без уведомлений до 13:00');
            if (!mobile)
                await expect(page.locator('.kd-tg__chat-item', { hasText: 'Команда Energy' }).locator('.kd-tg__chat-muted')).toBeVisible();

            await page.getByRole('button', { name: 'Включить или изменить уведомления чата' }).click();
            await page.getByRole('menuitem', { name: 'Включить уведомления' }).click();
            await expect(page.locator('.kd-tg__chat-head-muted')).toHaveCount(0);
            expect(mutes).toEqual([{ id: 7, minutes: 60 }, { id: 7, minutes: null }]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await page.screenshot({ path: `${SHOTS}/kd-mute-${width}.png` });
        });
    }
});
