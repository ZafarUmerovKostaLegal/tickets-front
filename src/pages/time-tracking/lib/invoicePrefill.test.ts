import { describe, expect, it } from 'vitest';
import { narrowPeriodToLineMonths, readInvoiceCreatePrefill } from './invoicePrefill';

describe('readInvoiceCreatePrefill', () => {
  it('читает клиента, проект и период', () => {
    expect(readInvoiceCreatePrefill(new URLSearchParams('client=c1&project=p1&from=2026-12-01&to=2026-12-31')))
      .toEqual({ clientId: 'c1', projectId: 'p1', dateFrom: '2026-12-01', dateTo: '2026-12-31' });
  });

  it('без клиента или проекта ничего не подставляет', () => {
    expect(readInvoiceCreatePrefill(new URLSearchParams('project=p1'))).toBeNull();
    expect(readInvoiceCreatePrefill(new URLSearchParams('resume=1'))).toBeNull();
  });

  it('отбрасывает неверный период', () => {
    expect(readInvoiceCreatePrefill(new URLSearchParams('client=c&project=p&from=2026-12-31&to=2026-12-01')))
      .toMatchObject({ dateFrom: null, dateTo: null });
    expect(readInvoiceCreatePrefill(new URLSearchParams('client=c&project=p&from=x&to=2026-12-01')))
      .toMatchObject({ dateFrom: null, dateTo: null });
  });
});

describe('narrowPeriodToLineMonths', () => {
  it('сужает «всё время» до месяцев со строками', () => {
    expect(narrowPeriodToLineMonths('2000-01-01', '2030-12-31', ['2026-12-10', '2026-02-05']))
      .toEqual({ from: '2026-02-01', to: '2026-12-31' });
    expect(narrowPeriodToLineMonths('2000-01-01', '2030-12-31', ['2028-02-05']).to).toBe('2028-02-29');
  });

  it('не выходит за выбранный период и не меняет его без строк', () => {
    expect(narrowPeriodToLineMonths('2026-12-05', '2026-12-20', ['2026-12-10'])).toEqual({ from: '2026-12-05', to: '2026-12-20' });
    expect(narrowPeriodToLineMonths('2026-12-01', '2026-12-31', [])).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});
