import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const SHOTS = process.env.FM_SHOTS_DIR ?? 'test-results';
const GB = 1024 ** 3;
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function stats(freeGb: number) {
    const total = 100 * GB;
    const used = total - freeGb * GB;
    const percent = Math.round((used / total) * 1000) / 10;
    return {
        documents: 73, storedBytes: 52.8 * 1024 ** 2, versions: 90, checkedOut: 1, inTrash: 6, trashBytes: 39.7 * 1024 ** 2,
        pendingRequests: 0, uploadsWeek: 35, downloadsDay: 0, deniedDay: 0,
        activeUsers: [], activeMatters: [], topDownloaders: [], recentDenied: [],
        uniqueBytes: 12 * GB,
        disk: {
            totalBytes: total, usedBytes: used, freeBytes: freeGb * GB, reserveBytes: 2 * GB, usedPercent: percent,
            level: freeGb <= 2 || percent >= 90 ? 'critical' : freeGb <= 4 || percent >= 80 ? 'warning' : 'ok',
            warnPercent: 80, criticalPercent: 90,
        },
        tree: { root: '/app/data/matters', matters: 14, files: 73, pending: 0, errors: 0, lastError: '', lastSyncAt: '2026-12-03T09:27:00Z', lastFullSyncAt: '2026-12-03T09:00:00Z' },
    };
}

test.describe('@e2e Файловый менеджер: место на диске и папки на сервере', () => {
    test.setTimeout(150_000);
    for (const [freeGb, width] of [[61, 1440], [1.5, 1440], [61, 390]] as const) {
        test(`диск: свободно ${freeGb} ГБ (${width}px)`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 900 });
            await loginAs('admin');
            let rebuilt = 0;
            await page.route('**/api/v1/files/**', (route) => {
                const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1\/files/, '');
                if (path === '/clients')
                    return json(route, { viewer: { userId: 1, name: 'Admin', canManage: true }, clients: [], requestable: [] });
                if (path === '/stats')
                    return json(route, stats(freeGb));
                if (path === '/stats/tree/rebuild') {
                    rebuilt += 1;
                    return json(route, { matters: 14, files: 73 });
                }
                if (path.startsWith('/trash'))
                    return json(route, { items: [] });
                return json(route, {});
            });
            await page.goto('/files?view=monitoring');
            const card = page.getByRole('region', { name: 'Диск сервера' });
            await expect(card).toBeVisible({ timeout: 90_000 });
            if (freeGb > 10) {
                await expect(card).toContainText('Места достаточно');
                await expect(page.locator('.fm-mon-alert')).toHaveCount(0);
            }
            else {
                await expect(card).toContainText('Критически мало места');
                await expect(page.locator('.fm-mon-alert.is-alert')).toContainText('заполнен на 98.5%');
            }
            await expect(card).toContainText('/app/data/matters');
            await card.getByRole('button', { name: 'Пересобрать папки' }).click();
            await expect.poll(() => rebuilt).toBe(1);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await card.screenshot({ path: `${SHOTS}/fm-disk-${freeGb}-${width}.png` });
        });
    }
});
