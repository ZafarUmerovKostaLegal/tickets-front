import { test, expect } from '../fixtures/test';

const RATE = 12076.8;

test.describe('@e2e Расходы: сумма в сумах', () => {
    test('введённая сумма в сумах не теряет пару сумов при переключении на доллары', async ({ page, loginAs }) => {
        test.setTimeout(120_000);
        await loginAs('officeManager');
        const sent: Array<{ amountUzs: number; exchangeRate: number }> = [];
        await page.route(/\/api\/v1\/expenses(\?|$)/, async (route) => {
            if (route.request().method() === 'POST') {
                sent.push(route.request().postDataJSON());
                return route.fulfill({ status: 500, json: { detail: 'stop' } });
            }
            return route.fulfill({ json: { items: [], total: 0, skip: 0, limit: 50, totalAmountUzs: 0, totalEquivalentAmount: 0 } });
        });
        await page.route(/\/api\/v1\/cbu-rates/, (route) => route.fulfill({ json: { rows: [
            { id: 1, Ccy: 'USD', Nominal: '1', Rate: String(RATE), Date: '24.12.2026' },
        ] } }));
        await page.goto('/expenses');
        await page.getByRole('button', { name: '+ Создать заявку' }).click();
        const panel = page.locator('.exp-panel');
        await expect(page.getByText(/Курс UZS\/USD подставлен/)).toBeVisible({ timeout: 30_000 });
        const amount = panel.locator('input[type="number"]').first();
        const pick = async (label: string, option: string) => {
            await panel.getByRole('button', { name: label }).last().click();
            await page.getByRole('option', { name: option, exact: true }).first().click();
        };

        await pick('Тип расхода', 'За клиента');
        await panel.locator('textarea').first().fill('Почта');
        await pick('Способ оплаты', 'Перечисление');
        await amount.fill('50000');
        await expect(panel.locator('.exp-form-input--calc')).toHaveValue('4.14');

        await pick('Валюта суммы', 'Доллары');
        await expect(amount).toHaveValue('4.14');
        await amount.fill('4.1');
        await amount.fill('4.14');
        await pick('Валюта суммы', 'Сум');
        await expect(amount).toHaveValue('50000');

        await pick('Валюта суммы', 'Доллары');
        await amount.fill('4.14');
        await panel.getByRole('button', { name: 'Сохранить черновик' }).click();
        await expect.poll(() => sent.length).toBe(1);
        expect(sent[0]).toMatchObject({ amountUzs: 50000, exchangeRate: RATE });

        await amount.fill('5');
        await pick('Валюта суммы', 'Сум');
        await expect(amount).toHaveValue('60384');
    });
});
