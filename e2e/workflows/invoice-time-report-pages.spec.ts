import { test, expect } from '../fixtures/test';

const descs = ['Call with Liliya on land plot analysis approach.', 'land plot related docs',
    'Checking land-related information in public registers.', 'Sending updated checklists and public registry information to Liliya.',
    'Updated Checklist of the Documents required for the Land DD (for the newly selected land plot)', 'Updating checklists to reflect newly received documents.'];
const tasks = ['Emails', 'Document Review', 'Research', 'Telephone calls', 'Drafting'];

test('@e2e Time report: ставка берётся из счёта, а не из обновлённого справочника', async ({ page, loginAs }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginAs('partner');
    await page.route(/\/api\/v1\/time-tracking\/users\/7\/hourly-rates/, (route) => route.fulfill({ json: [{
        id: 'r1', auth_user_id: 7, rate_kind: 'billable', amount: '50', currency: 'UZS', valid_from: '2026-01-01', valid_to: null,
        created_at: '2026-01-01T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', applies_to_project_id: null,
    }] }));
    await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: {
        id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', currency: 'UZS', issueDate: '2026-12-10', totalAmount: 1.6, taxAmount: 0,
        lines: [{
            id: 'l1', kind: 'time', lineKind: 'time', sortOrder: 0, description: 'лалалалп', quantity: 0.08, unitAmount: 20, unitPrice: 20,
            lineTotal: 1.6, timeEntryWorkDate: '2026-12-09', timeEntryTaskName: 'Drafting Documents', timeAuthorAuthUserId: 7,
        }],
    } }));
    await page.addInitScript(() => sessionStorage.setItem('tt-invoice-preview-session-v1', JSON.stringify({ v: 1, mode: 'existing', invoiceId: 'inv-1', meta: {} })));
    await page.goto('/time-tracking/invoices/preview');
    const row = page.locator('.tt-inv-tr__tbody tr').first();
    await expect(row).toBeVisible({ timeout: 90_000 });
    await expect(row).toContainText('20.00');
    await expect(row).not.toContainText('50.00');
    await expect(row).toContainText('1.60');
    await expect(page.locator('.tt-inv-a4-page--timerpt').first()).not.toContainText('50.00');
});

test('@e2e PDF для письма: строка со ставкой, не дающей сумму, блокирует отправку', async ({ page, loginAs }) => {
    test.setTimeout(150_000);
    await loginAs('partner');
    const invoice = (unitAmount: number) => ({
        id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', currency: 'UZS', issueDate: '2026-12-10', dueDate: '2027-01-09',
        totalAmount: 1.6, subtotal: 1.6, taxAmount: 0, invoiceNumber: 'INV-2026-00360',
        lines: [{
            id: 'l1', kind: 'time', lineKind: 'time', sortOrder: 0, description: 'лалалалп', quantity: 0.08, unitAmount, unitPrice: unitAmount,
            lineTotal: 1.6, timeEntryWorkDate: '2026-12-09', timeEntryTaskName: 'Drafting Documents', timeAuthorAuthUserId: 7,
        }],
    });
    let unit = 50;
    await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: invoice(unit) }));
    await page.goto('/time-tracking');
    const build = () => page.evaluate(async () => {
        const mod = await import('/src/pages/time-tracking/lib/invoicePageShared.ts');
        try {
            const file = await mod.buildExistingInvoicePdfFile('inv-1', { verifyRates: true });
            return `ok ${file.blob.size}`;
        }
        catch (e) {
            return e instanceof Error ? e.message : String(e);
        }
    });
    const failed = await build();
    expect(failed).toContain('Счёт не отправлен');
    expect(failed).toContain('0.08 ч × 50.00 = 4.00, а в счёте 1.60');
    expect(failed).toContain('выставите счёт заново');
    unit = 20;
    expect(await build()).toMatch(/^ok \d+/);
});

for (const count of [14, 40]) {
    test(`@e2e Time report: ${count} строк с длинными описаниями не вылезают за лист A4`, async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await loginAs('partner');
        const lines = Array.from({ length: count }, (_, i) => ({
            id: `l${i}`, kind: 'time', lineKind: 'time', sortOrder: i, description: descs[i % descs.length],
            quantity: 0.3 + (i % 4) * 0.2, unitAmount: 120, unitPrice: 120, lineTotal: 36,
            timeEntryWorkDate: `2026-11-${String(10 + (i % 18)).padStart(2, '0')}`, timeEntryTaskName: tasks[i % tasks.length],
        }));
        await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: {
            id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', currency: 'USD', issueDate: '2026-12-03', totalAmount: 1468.9, taxAmount: 0,
            lines,
        } }));
        await page.addInitScript(() => sessionStorage.setItem('tt-invoice-preview-session-v1', JSON.stringify({ v: 1, mode: 'existing', invoiceId: 'inv-1', meta: {} })));
        await page.goto('/time-tracking/invoices/preview');
        const pages = page.locator('.tt-inv-a4-page--timerpt');
        await expect(pages.first()).toBeVisible({ timeout: 90_000 });
        await expect(page.locator('.tt-inv-tr__tbody tr').first()).toBeVisible();
        await expect.poll(async () => Math.max(...await pages.evaluateAll((els) =>
            els.map((el) => (el as HTMLElement).offsetHeight / (el as HTMLElement).offsetWidth))), { timeout: 15_000 })
            .toBeLessThanOrEqual(297 / 210 + 0.004);
    });
}
