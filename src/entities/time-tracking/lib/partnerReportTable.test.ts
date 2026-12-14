import { describe, expect, it } from 'vitest';
import {
    EMPTY_PARTNER_REPORT_FILTERS as EMPTY,
    filterPartnerReportRows,
    groupPartnerReportRows,
    isPartnerReportFiltered,
    formatPartnerReportMonth,
    partnerReportChoices,
    partnerReportMonthOf,
    partnerReportRowsForMonth,
    partnerReportTotals,
    shiftPartnerReportMonth,
    type PartnerReportRow,
} from './partnerReportTable';

function row(p: Partial<PartnerReportRow> & { id: string }): PartnerReportRow {
    return {
        month: '2026-11', group: 'rfpSent', companyName: '', currency: '', amount: null, paymentType: '',
        briefDescription: '', responsible: '', submissionDate: '', comments: '', ...p,
    };
}

const rows: PartnerReportRow[] = [
    row({ id: 'a', group: 'rfpSent', companyName: 'AIIB', currency: 'USD', amount: 1000, paymentType: 'Fixed', responsible: 'Ivanov', submissionDate: '2026-11-01', comments: 'consolidated invoice' }),
    row({ id: 'b', group: 'invoices', companyName: 'Beta LLC', currency: 'EUR', amount: 250.5, paymentType: 'Hourly', responsible: 'Petrov', submissionDate: '2026-11-20' }),
    row({ id: 'c', group: 'invoices', companyName: 'Gamma', currency: 'usd', amount: null, paymentType: 'fixed', responsible: 'ivanov' }),
];
const ids = (f: Partial<typeof EMPTY>) => filterPartnerReportRows(rows, { ...EMPTY, ...f }).map((r) => r.id);

describe('filterPartnerReportRows', () => {
    it('без фильтров возвращает всё', () => {
        expect(ids({})).toEqual(['a', 'b', 'c']);
        expect(isPartnerReportFiltered(EMPTY)).toBe(false);
    });
    it('раздел', () => expect(ids({ group: 'invoices' })).toEqual(['b', 'c']));
    it('выбор без учёта регистра', () => {
        expect(ids({ currency: 'USD' })).toEqual(['a', 'c']);
        expect(ids({ paymentType: 'Fixed', responsible: 'Ivanov' })).toEqual(['a', 'c']);
    });
    it('поиск по словам во всех текстовых столбцах', () => {
        expect(ids({ query: 'invoice aiib' })).toEqual(['a']);
        expect(ids({ query: '  petrov ' })).toEqual(['b']);
    });
    it('даты: строки без даты отсекаются', () => {
        expect(ids({ dateFrom: '2026-11-10' })).toEqual(['b']);
        expect(ids({ dateTo: '2026-11-01' })).toEqual(['a']);
    });
    it('сумма: запятая, пробелы, пустая сумма отсекается', () => {
        expect(ids({ amountMin: '250,5' })).toEqual(['a', 'b']);
        expect(ids({ amountMax: '1 000' })).toEqual(['a', 'b']);
        expect(ids({ amountMin: 'abc' })).toEqual(['a', 'b', 'c']);
        expect(isPartnerReportFiltered({ ...EMPTY, amountMin: '1' })).toBe(true);
    });
});

describe('partnerReportChoices / groupPartnerReportRows', () => {
    it('уникальные значения без учёта регистра, по алфавиту', () => {
        expect(partnerReportChoices(rows, 'currency', 'en')).toEqual(['EUR', 'USD']);
        expect(partnerReportChoices(rows, 'responsible', 'en')).toEqual(['Ivanov', 'Petrov']);
    });
    it('раскладывает по разделам', () => {
        const g = groupPartnerReportRows(rows);
        expect(g.rfpSent.map((r) => r.id)).toEqual(['a']);
        expect(g.invoices.map((r) => r.id)).toEqual(['b', 'c']);
        expect(g.doingServices).toEqual([]);
        expect(g.outstanding).toEqual([]);
    });
});

describe('partnerReportTotals', () => {
    it('суммирует по валютам без учёта регистра и пропускает пустые суммы', () => {
        const extra = row({ id: 'd', currency: 'usd ', amount: 0.1 });
        const extra2 = row({ id: 'e', currency: 'USD', amount: 0.2 });
        expect(partnerReportTotals([...rows, extra, extra2])).toEqual([
            { currency: 'EUR', amount: 250.5 },
            { currency: 'USD', amount: 1000.3 },
        ]);
        expect(partnerReportTotals([])).toEqual([]);
    });
});

describe('месяцы', () => {
    it('ключ месяца и сдвиг через границу года', () => {
        expect(partnerReportMonthOf(new Date(2026, 0, 31))).toBe('2026-01');
        expect(shiftPartnerReportMonth('2026-01', -1)).toBe('2025-12');
        expect(shiftPartnerReportMonth('2026-12', 1)).toBe('2027-01');
        expect(shiftPartnerReportMonth('2026-11', 0)).toBe('2026-11');
    });
    it('название месяца с заглавной буквы, без «г.»', () => {
        expect(formatPartnerReportMonth('2026-12', 'ru-RU')).toBe('Декабрь 2026');
        expect(formatPartnerReportMonth('2026-12', 'en-US')).toBe('December 2026');
    });
    it('строки только выбранного месяца', () => {
        const all = [...rows, row({ id: 'z', month: '2026-12' })];
        expect(partnerReportRowsForMonth(all, '2026-12').map((r) => r.id)).toEqual(['z']);
        expect(partnerReportRowsForMonth(all, '2026-11')).toHaveLength(3);
    });
});
