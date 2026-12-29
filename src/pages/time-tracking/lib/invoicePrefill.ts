const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type InvoiceCreatePrefill = {
  clientId: string;
  projectId: string;
  dateFrom: string | null;
  dateTo: string | null;
};

export function readInvoiceCreatePrefill(params: URLSearchParams): InvoiceCreatePrefill | null {
  const clientId = (params.get('client') ?? '').trim();
  const projectId = (params.get('project') ?? '').trim();
  if (!clientId || !projectId)
    return null;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const validPeriod = ISO_DATE.test(from) && ISO_DATE.test(to) && from <= to;
  return {
    clientId,
    projectId,
    dateFrom: validPeriod ? from : null,
    dateTo: validPeriod ? to : null,
  };
}

/** Shrinks a period to the months that contain lines, so "all time" does not become the billing period of an invoice. */
export function narrowPeriodToLineMonths(from: string, to: string, lineDates: string[]): { from: string; to: string } {
  const days = lineDates.map((d) => String(d ?? '').slice(0, 10)).filter((d) => ISO_DATE.test(d)).sort();
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last)
    return { from, to };
  const monthStart = `${first.slice(0, 7)}-01`;
  const lastDay = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0)).getUTCDate();
  const monthEnd = `${last.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
  return {
    from: monthStart > from ? monthStart : from,
    to: monthEnd < to ? monthEnd : to,
  };
}
