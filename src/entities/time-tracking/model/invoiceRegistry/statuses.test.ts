import { describe, expect, it } from 'vitest';
import year2026 from './seed/year-2026.json';
import { getInvoiceRegistrySheet } from './columns';
import { collectRegistryStatusOptions, normalizeRegistryStatusLabel, registryStatusToneClass } from './statuses';
import type { InvoiceRegistryRow } from './types';

const rows = year2026 as InvoiceRegistryRow[];
const CANONICAL_PARTNERS = new Set(['', 'AAA', 'VGB', 'NFH', 'MAD', 'SHMYU']);

describe('registry status tones', () => {
    it('colors the manual registry statuses', () => {
        expect(registryStatusToneClass('Черновик')).toBe('tt-inv-reg-status--draft');
        expect(registryStatusToneClass('На согласовании с Клиентом')).toBe('tt-inv-reg-status--review');
        expect(registryStatusToneClass('Выставлен')).toBe('tt-inv-reg-status--issued');
        expect(registryStatusToneClass('Оплачен')).toBe('tt-inv-reg-status--paid');
        expect(registryStatusToneClass('')).toBe('tt-inv-reg-status--empty');
    });

    it('colors every status a system invoice can show', () => {
        expect(registryStatusToneClass('Отправлен')).toBe('tt-inv-reg-status--sent');
        expect(registryStatusToneClass('Оплата в пути')).toBe('tt-inv-reg-status--transit');
        expect(registryStatusToneClass('Частично оплачен')).toBe('tt-inv-reg-status--partial');
        expect(registryStatusToneClass('Просрочен')).toBe('tt-inv-reg-status--overdue');
        expect(registryStatusToneClass('Отменён')).toBe('tt-inv-reg-status--canceled');
    });

    it('uses one capitalised spelling for the Olga note', () => {
        expect(normalizeRegistryStatusLabel('Ольге направила')).toBe('Ольге направить');
        expect(normalizeRegistryStatusLabel('жду подтверждения от клиента')).toBe('Жду подтверждения от клиента');
        expect(normalizeRegistryStatusLabel('Оплачен клиентом')).toBe('Оплачен');
        expect(registryStatusToneClass('Оплачен клиентом')).toBe('tt-inv-reg-status--paid');
    });

    it('gives the Olga note its own tone and free-text notes another', () => {
        expect(registryStatusToneClass('Ольге направила')).toBe('tt-inv-reg-status--olga');
        expect(registryStatusToneClass('Жду подтверждения от клиента')).toBe('tt-inv-reg-status--legacy');
    });

    it('offers the old Excel phrases next to the fixed statuses', () => {
        const options = collectRegistryStatusOptions([
            'Ольге направила',
            'жду подтверждения от клиента',
            'Выставили этот инвойс в феврале 2026 года',
        ]);
        expect(options.slice(0, 4)).toEqual([
            'Черновик',
            'На согласовании с Клиентом',
            'Выставлен',
            'Оплачен',
        ]);
        expect(options).not.toContain('Оплачен клиентом');
        expect(options).toContain('Ольге направить');
        expect(options).toContain('Жду подтверждения от клиента');
        expect(options).not.toContain('Ольге направила');
        expect(options).not.toContain('жду подтверждения от клиента');
        expect(options).not.toContain('Попросил выставить в октябре');
        expect(options).not.toContain('Просмотрен');
        expect(options).toContain('Аннулирован');
        expect(options.every((status) => status.charAt(0) === status.charAt(0).toLocaleUpperCase('ru'))).toBe(true);
        expect(options).toContain('Выставили этот инвойс в феврале 2026 года');
    });
});

describe('manual 2026 registry seed', () => {
    it('has no empty rows and numbers them from 1 without gaps', () => {
        expect(rows.length).toBeGreaterThan(0);
        rows.forEach((row, index) => {
            expect(row.seqNo).toBe(String(index + 1));
            expect(row.id).toBe(`2026-${String(index + 1).padStart(4, '0')}`);
            const filled = ['billedTo', 'currency', 'amount', 'details', 'partner', 'issueDate', 'clientNumber']
                .some((key) => String(row[key] ?? '').trim());
            expect(filled).toBe(true);
        });
    });

    it('stores partner initials only in the canonical codes', () => {
        const partners = new Set(rows.map((row) => row.partner));
        for (const code of partners)
            expect(CANONICAL_PARTNERS.has(code)).toBe(true);
        expect(partners.has('VG') || partners.has('AA') || partners.has('ShYu')).toBe(false);
    });
});

describe('2026 system sheet', () => {
    it('is a separate read-model tab with the same columns as the manual 2026 sheet', () => {
        const manual = getInvoiceRegistrySheet('2026');
        const system = getInvoiceRegistrySheet('2026-system');
        expect(system.sheetName).toBe('2026 (система)');
        expect(system.columns.map((column) => column.key)).toEqual([
            ...manual.columns.map((column) => column.key).filter((key) => key !== 'details').flatMap((key) => (
                key === 'amountUsd' ? [key, 'partnerNote'] : key === 'advanceFee' ? [key, 'bankCommission'] : [key]
            )),
            'invoicePdf',
            'details',
        ]);
        expect(system.columns.find((column) => column.key === 'partnerNote')?.label).toBe('Примечание для партнера');
        const amountAt = system.columns.findIndex((column) => column.key === 'amount');
        const noteAt = system.columns.findIndex((column) => column.key === 'partnerNote');
        const usdAt = system.columns.findIndex((column) => column.key === 'amountUsd');
        expect(usdAt).toBe(amountAt + 1);
        expect(noteAt).toBe(usdAt + 1);
        expect(system.columns.find((column) => column.key === 'details')?.label).toBe('Внутреннее примечание');
        expect(system.columns.find((column) => column.key === 'invoicePdf')?.editor).toBe('pdf');
        const label = (key: string) => system.columns.find((column) => column.key === key)?.label;
        expect([label('billedTo'), label('dueOrPayment'), label('clientNumber'), label('advanceFee'), label('bankCommission')])
            .toEqual(['Клиент', 'Срок оплаты', 'Номер инвойса', 'Фактическая оплата', 'Банк комиссия']);
        expect(system.columns.find((column) => column.key === 'advanceFee')?.editor).toBe('systemMoney');
        expect(label('dueOrPayment') === getInvoiceRegistrySheet('2026').columns.find((column) => column.key === 'dueOrPayment')?.label).toBe(false);
    });

    it('keeps a status column on the older manual years', () => {
        for (const year of ['2025', '2024', '2023', '2022', '2021', '2020'] as const) {
            const sheet = getInvoiceRegistrySheet(year);
            expect(sheet.columns.some((column) => column.key === 'statusNote' && column.editor === 'status')).toBe(true);
        }
    });
});
