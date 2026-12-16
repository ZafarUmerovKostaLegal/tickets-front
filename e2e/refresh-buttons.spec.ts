import { test, expect } from './fixtures/test';

for (const { path, persona, api } of [
    { path: '/inventory', persona: 'admin', api: /\/api\/v1\/inventory\/items/ },
    { path: '/admin', persona: 'partner', api: /\/api\/v1\/users/ },
] as const) {
    test(`кнопка «Обновить» на ${path} загружает данные заново`, async ({ page, loginAs }) => {
        await loginAs(persona);
        await page.goto(path);
        const button = page.locator('.inv__icon-btn, .ap__refresh-btn').first();
        await expect(button).toBeEnabled();
        await page.waitForTimeout(400);  // an identical GET is reused for 250 ms
        const request = page.waitForRequest(api);
        await button.click();
        await request;
        await expect(button).toBeEnabled();
        await expect(page.getByText(/addEventListener/)).toHaveCount(0);
    });
}
