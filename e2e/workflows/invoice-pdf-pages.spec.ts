import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const words = ('Analysis of the shift compensation and overtime payments under Uzbekistan labour legislation Mohanad Chabas replied comments '
    + 'in additional agreement drafting reviewing correspondence with client regarding remuneration structure').split(' ');

/** Descriptions of 3–16 words, the same on every run. */
function descriptions(count: number): string[] {
    let seed = count * 7919;
    const next = (max: number) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor((seed / 2147483648) * max);
    };
    return Array.from({ length: count }, (_, i) => [`R${i + 1}z`, ...Array.from({ length: 3 + next(14) }, () => words[next(words.length)])].join(' '));
}

type Kind = 'time' | 'expense';

async function openPreview(page: Page, times: number, expenses = 0) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const notes = descriptions(times);
    const line = (kind: Kind, i: number) => ({
        id: `${kind}${i}`, kind, lineKind: kind, sortOrder: i,
        description: kind === 'time' ? notes[i] : `Expense ${i + 1}: payment of state fee`,
        quantity: kind === 'time' ? 0.5 : 1, unitAmount: 1500000, unitPrice: 1500000, lineTotal: kind === 'time' ? 750000 : 1500000,
        timeEntryWorkDate: `2026-10-${String(1 + (i % 28)).padStart(2, '0')}`, timeEntryTaskName: 'Drafting',
    });
    await page.route(/\/api\/v1\/time-tracking\/invoices\/inv-1(\?.*)?$/, (route) => route.fulfill({ json: {
        id: 'inv-1', clientId: 'c', projectId: 'p', status: 'draft', currency: 'UZS', issueDate: '2026-11-03',
        totalAmount: times * 750000 + expenses * 1500000, taxAmount: 0,
        lines: [
            ...Array.from({ length: times }, (_, i) => line('time', i)),
            ...Array.from({ length: expenses }, (_, i) => line('expense', i)),
        ],
    } }));
    await page.addInitScript(() => sessionStorage.setItem('tt-invoice-preview-session-v1', JSON.stringify({ v: 1, mode: 'existing', invoiceId: 'inv-1', meta: {} })));
    await page.goto('/time-tracking/invoices/preview');
    await expect(page.locator('.tt-inv-tr__tbody tr').first()).toContainText('R1z', { timeout: 90_000 });
}

/** Clicks «Скачать PDF» and prints the HTML the way the server does: Carlito is the only Calibri-like font there. */
async function printLikeServer(page: Page) {
    let html = '';
    await page.route('**/api/v1/time-tracking/invoice-pdf/render', (route) => {
        html = route.request().postData() ?? '';
        return route.fulfill({ status: 200, contentType: 'application/pdf', body: Buffer.from('%PDF-1.4') });
    });
    await page.getByRole('button', { name: 'Скачать PDF' }).click();
    await expect.poll(() => html.length, { timeout: 30_000 }).toBeGreaterThan(0);
    const printer = await page.context().newPage();
    await printer.setViewportSize({ width: 794, height: 1123 });
    await printer.emulateMedia({ media: 'screen' });
    await printer.setContent(html.replace(/(["']?)Calibri Light\1\s*,|\bCalibri\s*,/g, ''), { waitUntil: 'load' });
    await printer.evaluate(() => document.fonts.ready.then(() => true));
    const heights = await printer.locator('.tt-inv-a4-page--timerpt').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    const texts = await printer.locator('.tt-inv-a4-page--timerpt').allInnerTexts();
    const pdf = await printer.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, path: process.env.PDF_OUT ? `${process.env.PDF_OUT}/${test.info().title.replace(/\W+/g, '_')}.pdf` : undefined });
    const sheets = await printer.locator('.tt-inv-a4-page').count();
    await printer.close();
    return { heights, texts, sheets, pdfPages: (await PDFDocument.load(pdf)).getPageCount() };
}

for (const count of [4, 16, 20, 30, 36]) {
    test(`@e2e PDF счёта: ${count} строк, лист отчёта не разрезается на две страницы`, async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await loginAs('partner');
        await openPreview(page, count);
        const printed = await printLikeServer(page);
        for (const height of printed.heights)
            expect(height).toBeLessThanOrEqual(1123);
        expect(printed.pdfPages).toBe(printed.sheets);
        const all = printed.texts.join('\n');
        for (let i = 1; i <= count; i++)
            expect(all.match(new RegExp(`R${i}z`, 'g')), `строка ${i}`).toHaveLength(1);
    });
}

test('@e2e PDF счёта: длинный список расходов переносится целыми строками с шапкой таблицы', async ({ page, loginAs }) => {
    test.setTimeout(150_000);
    await loginAs('partner');
    await openPreview(page, 6, 60);
    const printed = await printLikeServer(page);
    const all = printed.texts.join('\n');
    for (let i = 1; i <= 60; i++)
        expect(all.match(new RegExp(`Expense ${i}:`, 'g')), `расход ${i}`).toHaveLength(1);
    expect(printed.pdfPages).toBeGreaterThan(printed.sheets);
});

test('@e2e Предпросмотр счёта: правка на второй странице отчёта меняет именно эту строку', async ({ page, loginAs }) => {
    test.setTimeout(150_000);
    await loginAs('partner');
    await openPreview(page, 30);
    const second = page.locator('.tt-inv-preview__pages .tt-inv-a4-page--timerpt').nth(1);
    await expect(second).toBeVisible();
    await page.waitForTimeout(1500);
    const before = await second.locator('.tt-inv-tr__tbody tr').first().innerText();
    const mark = /R\d+z/.exec(before)![0];
    await second.scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Редактировать' }).first().click();
    const field = page.locator('.tt-inv-preview__pages .tt-inv-a4-page--timerpt').nth(1).locator('.tt-inv-tr__tbody textarea').first();
    await expect(field).toHaveValue(new RegExp(mark));
    await field.fill(`${mark} исправлено`);
    await expect(field).toHaveValue(`${mark} исправлено`);
    await expect(page.locator('.tt-inv-preview__pages textarea').filter({ hasText: 'исправлено' })).toHaveCount(1);
});

test('@e2e Word: в файле все строки отчёта и страница счёта', async ({ page, loginAs }) => {
    test.setTimeout(150_000);
    await loginAs('partner');
    await openPreview(page, 30);
    await page.getByRole('button', { name: 'Другие форматы' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]);
    const path = test.info().outputPath('invoice.docx');
    await download.saveAs(path);
    const xml = await (await JSZip.loadAsync(await readFile(path))).file('word/document.xml')!.async('string');
    for (let i = 1; i <= 30; i++)
        expect(xml.match(new RegExp(`R${i}z`, 'g')), `строка ${i}`).toHaveLength(1);
    expect(xml).toContain('<w:tblHeader');
    if (process.env.PDF_OUT)
        await download.saveAs(`${process.env.PDF_OUT}/invoice.docx`);
});
