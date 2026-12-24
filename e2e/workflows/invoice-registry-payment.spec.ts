import type { Page, Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

type State = { payments: unknown[]; commissions: unknown[]; paid: number };

async function mockRegistry(page: Page, state: State) {
    const json = (route: Route, body: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    await page.route('**/api/v1/time-tracking/invoice-registry/years', (route) => json(route, {
        years: [{ id: '2026-system', sheetName: '2026 (система)', mode: 'system', rowCount: 1 }],
        seedRevision2026: null,
    }));
    await page.route('**/api/v1/time-tracking/invoice-registry/2026-system**', (route) => json(route, {
        year: '2026-system',
        sheetName: '2026 (система)',
        mode: 'system',
        columns: [],
        rows: [{
            id: 'sys-inv-1', invoiceId: 'inv-1', seqNo: '1', billedTo: 'ООО Альфа', currency: 'USD', amount: '5,000.00',
            partner: 'AA, VG, ShYu', partnerShares: 'AA=0.7;VG=0.15;ShYu=0.15', partnerNote: '', details: '', issueDate: '2026-10-02', dueOrPayment: '2026-11-01',
            clientNumber: 'INV-2026-00173', statusNote: 'Отправлен', advanceFee: '1,000.00', bankCommission: '',
            balance: '4,000.00', pdfFileName: '', pdfUploadedAt: '',
        }],
        statuses: ['Отправлен', 'Частично оплачен', 'Оплачен'],
    }));
    await page.route('**/api/v1/time-tracking/invoices/inv-1/payments', async (route) => {
        const body = route.request().postDataJSON() as { amount: string };
        state.payments.push(body);
        state.paid += Number(body.amount);
        return json(route, { id: 'inv-1', status: 'partial_paid', amountPaid: state.paid, balanceDue: 5000 - state.paid, totalAmount: 5000, lines: [], payments: [] });
    });
    await page.route('**/api/v1/time-tracking/invoices/inv-1/bank-commission', async (route) => {
        const body = route.request().postDataJSON() as { amount: string };
        state.commissions.push(body);
        const fee = body.amount ? Number(body.amount) : 0;
        const balance = Math.max(0, 5000 - state.paid - fee);
        return json(route, { id: 'inv-1', status: balance <= 0 ? 'paid' : 'partial_paid', amountPaid: state.paid, totalAmount: 5000, bankCommission: body.amount ? fee : null, lines: [], payments: [] });
    });
}

async function openSheet(page: Page) {
    await page.goto('/time-tracking?tab=invoices&invTab=registry');
    await page.getByText('2026 (система)', { exact: true }).first().click();
    await expect(page.locator('td.tt-inv-reg__td--sys-money').nth(1)).toBeVisible({ timeout: 20_000 });
}

test.describe('@e2e Реестр инвойсов 2026 (система): оплата и комиссия', () => {
    test('подписи, даты ДД-ММ-ГГГГ, партнёры в столбик', async ({ page, loginAs }) => {
        await loginAs('admin');
        await mockRegistry(page, { payments: [], commissions: [], paid: 1000 });
        await openSheet(page);
        const headers = page.locator('th');
        for (const label of ['Клиент', 'Срок оплаты', 'Номер инвойса', 'Фактическая оплата', 'Банк комиссия'])
            await expect(headers.filter({ hasText: new RegExp(`^${label}$`) })).toHaveCount(1);
        await expect(headers.filter({ hasText: /Кому выставлено|Предполагаемая|для Клиента|Пред\.вознаграждение/ })).toHaveCount(0);
        await expect(page.getByRole('row').nth(1)).toContainText('02-10-2026');
        await expect(page.getByRole('row').nth(1)).toContainText('01-11-2026');
        const partner = page.locator('td').filter({ hasText: /^AA\s+VG\s+ShYu$/ });
        await expect(partner).toHaveCount(1);
        expect((await partner.boundingBox())!.height).toBeGreaterThan(40);
        await page.screenshot({ path: test.info().outputPath('registry-system.png') });
    });

    test('фактическая оплата разбита по партнёрам по работе их команд', async ({ page, loginAs }) => {
        await loginAs('admin');
        const state: State = { payments: [], commissions: [], paid: 1000 };
        await mockRegistry(page, state);
        await openSheet(page);
        const paid = page.locator('td.tt-inv-reg__td--sys-money').nth(1);
        const parts = paid.locator('.tt-inv-reg-fee__row:not(.tt-inv-reg-fee__total)');
        await expect(parts).toHaveText([/^AA\s*700\.00$/, /^VG\s*150\.00$/, /^SHYU\s*150\.00$/]);
        await expect(paid.locator('.tt-inv-reg-fee__total')).toHaveText('1,000.00');
        await paid.screenshot({ path: test.info().outputPath('registry-paid-split.png') });

        await paid.click();
        await page.locator('td.tt-inv-reg__td--editing input').fill('2 500');
        await page.keyboard.press('Enter');
        await page.getByRole('button', { name: 'Записать оплату' }).click();
        await expect(parts).toHaveText([/^AA\s*1,750\.00$/, /^VG\s*375\.00$/, /^SHYU\s*375\.00$/]);
        await expect(paid.locator('.tt-inv-reg-fee__total')).toHaveText('2,500.00');
    });

    test('ввод фактической оплаты записывает разницу как оплату, уменьшение запрещено', async ({ page, loginAs }) => {
        await loginAs('admin');
        const state: State = { payments: [], commissions: [], paid: 1000 };
        await mockRegistry(page, state);
        await openSheet(page);
        const url = page.url();
        const paid = page.locator('td.tt-inv-reg__td--sys-money').nth(1);
        await paid.click();
        await page.locator('td.tt-inv-reg__td--editing input').fill('2 500');
        await page.keyboard.press('Enter');
        await expect(page.getByText('Будет записана оплата на 1,500.00 USD', { exact: false })).toBeVisible();
        await page.getByRole('button', { name: 'Записать оплату' }).click();
        await expect.poll(() => state.payments).toEqual([{ amount: '1500.00', note: 'Внесено в реестре инвойсов' }]);
        await expect(paid).toContainText('2,500.00');
        await expect(page.getByRole('row').nth(1)).toContainText('2,500.00');
        expect(page.url()).toBe(url);

        await paid.click();
        await page.locator('td.tt-inv-reg__td--editing input').fill('100');
        await page.keyboard.press('Enter');
        await expect(page.getByText('Уменьшить оплату можно только в карточке счёта', { exact: false })).toBeVisible();
        expect(state.payments).toHaveLength(1);
        await expect(paid).toContainText('2,500.00');
    });

    test('банк комиссия вычитается из остатка и закрывает счёт, оплату не трогает', async ({ page, loginAs }) => {
        await loginAs('admin');
        const state: State = { payments: [], commissions: [], paid: 4980 };
        await mockRegistry(page, state);
        await openSheet(page);
        const fee = page.locator('td.tt-inv-reg__td--sys-money').nth(2);
        await fee.click();
        await page.locator('td.tt-inv-reg__td--editing input').fill('5');
        await page.keyboard.press('Enter');
        await expect(fee).toContainText('5.00');
        const row = page.getByRole('row').nth(1);
        await expect(row.getByRole('gridcell', { name: /^Остаток/ })).toHaveText(/^\s*15\.00\s*$/);
        await fee.click();
        await page.locator('td.tt-inv-reg__td--editing input').fill('20');
        await page.keyboard.press('Enter');
        await expect(fee).toContainText('20.00');
        await expect(row).toContainText('Оплачен');
        await expect(row.getByRole('gridcell', { name: /^Остаток/ })).toHaveText(/^\s*$/);
        expect(state.commissions).toEqual([{ amount: '5' }, { amount: '20' }]);
        expect(state.payments).toHaveLength(0);
    });
});
