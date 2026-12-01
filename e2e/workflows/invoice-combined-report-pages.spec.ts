import { test, expect } from '../fixtures/test';

const descs = ['cover letter to Uzenergosotish re: PIF transfer.', 'with Uzenergosotish re: instruction letter for transfer of PIF to NEGU.',
    'Preparation of the documents and email to check on the status of the notification letter to ENDRA', 'Filling in NOLs annexes (NSS).',
    'Review of the registration with tax authorities issue and related correspondence with the client accountant and the lessor office regarding the lease'];
const lines = Array.from({ length: 60 }, (_, i) => ({ date: `2026-09-${String(1 + (i % 28)).padStart(2, '0')}`, user: 'Kamila Sh', initials: 'KSHD',
    task: i % 3 ? 'Drafting' : 'Document Submission', description: descs[i % 5]!, hours: 1.5, rate: 150, amount: 225 }));
const report = { feeTitle: 'Fees for legal services', currency: 'USD', projects: [{ name: 'Masdar', lines }],
    people: [{ name: 'Kamila Sh', initials: 'KSHD', title: 'Associate', hours: 90, rate: 150, amount: 13500 }],
    expenses: [], shares: [], totalHours: 90, totalFees: 13500, totalExpenses: 0 };

for (const layout of ['merged', 'perProject'] as const) {
    test(`@e2e Сводный отчёт в счёте (${layout}): страницы заполнены и не вылезают за поля`, async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await loginAs('partner');
        const projects = layout === 'merged' ? report.projects : [{ name: 'Masdar', lines: lines.slice(0, 35) }, { name: 'Orion', lines: lines.slice(35) }];
        await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: {
            id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', currency: 'USD', issueDate: '2026-10-01', totalAmount: 13500, taxAmount: 0,
            lines: [{ id: 'l1', kind: 'time', description: 'x', quantity: 90, unitPrice: 150, lineTotal: 13500 }],
            documentOverrides: { v: 1, reportLayout: 'combined', combinedReport: { ...report, layout, projects } },
        } }));
        await page.addInitScript(() => sessionStorage.setItem('tt-invoice-preview-session-v1', JSON.stringify({ v: 1, mode: 'existing', invoiceId: 'inv-1', meta: {} })));
        await page.goto('/time-tracking/invoices/preview');
        const pages = page.locator('.tt-inv-a4-page--creport');
        await expect(pages.first()).toBeVisible({ timeout: 90_000 });
        const bottoms = await pages.evaluateAll((els) => els.map((el) => {
            const top = el.getBoundingClientRect().top;
            return Math.max(...[...el.querySelectorAll('table')].map((t) => t.getBoundingClientRect().bottom - top));
        }));
        for (const bottom of bottoms)
            expect(bottom).toBeLessThan(1045);
        if (layout === 'merged') {
            for (const bottom of bottoms.slice(0, -1))
                expect(bottom).toBeGreaterThan(880);
        }
    });
}
