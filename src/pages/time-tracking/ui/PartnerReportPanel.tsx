import { useMemo, useState } from 'react';
import { useI18n } from '@shared/i18n';
import { localeTag } from '@shared/i18n/ticketUi';
import { DatePicker } from '@shared/ui/DatePicker';
import { SearchableSelect } from '@shared/ui/SearchableSelect';
import {
  EMPTY_PARTNER_REPORT_FILTERS,
  PARTNER_REPORT_GROUPS,
  filterPartnerReportRows,
  formatPartnerReportMonth,
  groupPartnerReportRows,
  isPartnerReportFiltered,
  partnerReportChoices,
  partnerReportMonthOf,
  partnerReportRowsForMonth,
  partnerReportTotals,
  shiftPartnerReportMonth,
  type PartnerReportChoiceKey,
  type PartnerReportFilters,
  type PartnerReportRow,
} from '@entities/time-tracking/lib/partnerReportTable';

type PartnerReportColumn = {
  key: 'companyName' | 'currency' | 'amount' | 'paymentType' | 'briefDescription' | 'responsible' | 'submissionDate' | 'comments';
  numeric?: boolean;
};

const COLUMNS: readonly PartnerReportColumn[] = [
  { key: 'companyName' },
  { key: 'currency' },
  { key: 'amount', numeric: true },
  { key: 'paymentType' },
  { key: 'briefDescription' },
  { key: 'responsible' },
  { key: 'submissionDate' },
  { key: 'comments' },
];

const T = 'timeTrackingPage.reports.partnerReportTable';

const IcoChevLeft = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
  <path d="M15 18l-6-6 6-6" />
</svg>);
const IcoChevRight = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
  <path d="M9 18l6-6-6-6" />
</svg>);
type ChoiceItem = { value: string; label: string };

/** «Отчёт для партнёров»: раздел для главного администратора и партнёров. Отчёт помесячный; данных пока нет — строки придут из API. */
export function PartnerReportPanel({ rows = [] }: { rows?: readonly PartnerReportRow[] }) {
  const { t, locale } = useI18n();
  const tag = localeTag(locale);
  const currentMonth = partnerReportMonthOf(new Date());
  const [month, setMonth] = useState(currentMonth);
  const [filters, setFilters] = useState<PartnerReportFilters>(EMPTY_PARTNER_REPORT_FILTERS);
  const set = <K extends keyof PartnerReportFilters>(k: K, v: PartnerReportFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const monthRows = useMemo(() => partnerReportRowsForMonth(rows, month), [rows, month]);
  const filtered = useMemo(() => filterPartnerReportRows(monthRows, filters), [monthRows, filters]);
  const byGroup = useMemo(() => groupPartnerReportRows(filtered), [filtered]);
  const filteredActive = isPartnerReportFiltered(filters);
  const visibleGroups = filters.group ? [filters.group] : PARTNER_REPORT_GROUPS;

  const money = useMemo(() => new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [tag]);
  const fmtDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d).toLocaleDateString(tag) : iso;
  };

  const choiceItems = (key: PartnerReportChoiceKey): ChoiceItem[] => {
    const all = t(`${T}.filters.all`);
    return [{ value: '', label: all }, ...partnerReportChoices(monthRows, key, tag).map((v) => ({ value: v, label: v }))];
  };
  const choiceFilter = (key: PartnerReportChoiceKey) => (<div className="tt-partner-confirmed__filter-group tt-partner-report__filter-choice">
    <label className="tt-partner-confirmed__filter-label" htmlFor={`tt-partner-report-${key}`}>{t(`${T}.${key}`)}</label>
    <SearchableSelect<ChoiceItem> className="tsp-srch" buttonClassName="tsp-srch__btn" buttonId={`tt-partner-report-${key}`} portalDropdown portalZIndex={10050} portalMinWidth={200} placeholder={t(`${T}.filters.all`)} emptyListText={t(`${T}.filters.all`)} noMatchText={t('timeTrackingPage.common.notFound')} value={filters[key]} items={choiceItems(key)} getOptionValue={(o) => o.value} getOptionLabel={(o) => o.label} getSearchText={(o) => o.label} onSelect={(o) => set(key, o.value)} />
  </div>);

  return (<section className="tt-partner-report" aria-label={t('timeTrackingPage.reports.section.partnerReport')}>
    <div className="tt-reports__header tt-partner-report__month">
      <div className="tt-reports__header-left">
        <button type="button" className="tt-reports__nav-btn" onClick={() => setMonth((m) => shiftPartnerReportMonth(m, -1))} aria-label={t(`${T}.month.prev`)}>
          <IcoChevLeft />
        </button>
        <h2 className="tt-reports__period-title" aria-live="polite">{formatPartnerReportMonth(month, tag)}</h2>
        <button type="button" className="tt-reports__nav-btn" onClick={() => setMonth((m) => shiftPartnerReportMonth(m, 1))} aria-label={t(`${T}.month.next`)}>
          <IcoChevRight />
        </button>
      </div>
      {month !== currentMonth ? (<div className="tt-reports__header-right">
        <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={() => setMonth(currentMonth)}>
          {t(`${T}.month.current`)}
        </button>
      </div>) : null}
    </div>

    <div className="tt-reports__type-block tt-partner-report__groups-filter" role="group" aria-label={t(`${T}.filters.section`)}>
      <div className="tt-reports__type-nav">
        {(['', ...PARTNER_REPORT_GROUPS] as const).map((g) => (<button key={g || 'all'} type="button" className={`tt-reports__type-tab${filters.group === g ? ' tt-reports__type-tab--active' : ''}`} aria-pressed={filters.group === g} onClick={() => set('group', g)}>
          {g ? <span className={`tt-partner-report__dot tt-partner-report__dot--${g}`} aria-hidden /> : null}
          {g ? t(`${T}.groups.${g}`) : t(`${T}.filters.allSections`)}
        </button>))}
      </div>
    </div>

    <div className="tt-partner-confirmed__filters">
      {choiceFilter('currency')}
      {choiceFilter('paymentType')}
      {choiceFilter('responsible')}
      <div className="tt-partner-confirmed__filter-group">
        <span className="tt-partner-confirmed__filter-label">{t(`${T}.submissionDate`)}</span>
        <div className="tt-partner-confirmed__filter-dates-row">
          <DatePicker value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(v) => set('dateFrom', v)} emptyLabel={t(`${T}.filters.dateFrom`)} portal portalZIndex={10050} buttonClassName="tt-reports__date-picker-btn" title={t(`${T}.filters.dateFrom`)} showChevron />
          <span className="tt-partner-confirmed__filter-date-sep" aria-hidden>—</span>
          <DatePicker value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(v) => set('dateTo', v)} emptyLabel={t(`${T}.filters.dateTo`)} portal portalZIndex={10050} buttonClassName="tt-reports__date-picker-btn" title={t(`${T}.filters.dateTo`)} showChevron />
        </div>
      </div>
      <div className="tt-partner-confirmed__filter-group">
        <span className="tt-partner-confirmed__filter-label">{t(`${T}.amount`)}</span>
        <div className="tt-partner-confirmed__filter-dates-row">
          <input type="text" inputMode="decimal" className="tt-reports__table-search-input tt-partner-report__amount" value={filters.amountMin} onChange={(e) => set('amountMin', e.target.value)} placeholder={t(`${T}.filters.amountFrom`)} aria-label={t(`${T}.filters.amountFrom`)} />
          <span className="tt-partner-confirmed__filter-date-sep" aria-hidden>—</span>
          <input type="text" inputMode="decimal" className="tt-reports__table-search-input tt-partner-report__amount" value={filters.amountMax} onChange={(e) => set('amountMax', e.target.value)} placeholder={t(`${T}.filters.amountTo`)} aria-label={t(`${T}.filters.amountTo`)} />
        </div>
      </div>
    </div>

    <div className="tt-partner-confirmed__toolbar">
      <input type="search" className="tt-reports__table-search-input tt-partner-confirmed__search" value={filters.query} onChange={(e) => set('query', e.target.value)} placeholder={t(`${T}.filters.searchPlaceholder`)} aria-label={t(`${T}.filters.searchPlaceholder`)} spellCheck={false} autoComplete="off" />
      <span className="tt-partner-confirmed__count" role="status">
        {t(`${T}.filters.count`).replace('{shown}', String(filtered.length)).replace('{total}', String(monthRows.length))}
      </span>
      {filteredActive ? (<button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={() => setFilters(EMPTY_PARTNER_REPORT_FILTERS)}>
        {t(`${T}.filters.reset`)}
      </button>) : null}
    </div>

    <div className="tt-reports__table-wrap tt-reports__table-wrap--scroll-x">
      <table className="tt-reports__table rp-table tt-partner-report__table" aria-label={t(`${T}.tableAria`)}>
        <thead>
          <tr>
            {COLUMNS.map((c) => (<th key={c.key} scope="col" className={c.numeric ? 'rp-table__num' : undefined}>
              {t(`${T}.${c.key}`)}
            </th>))}
          </tr>
        </thead>
        {visibleGroups.map((g) => {
          const groupRows = byGroup[g];
          const totals = partnerReportTotals(groupRows);
          return (<tbody key={g} className={`tt-partner-report__group tt-partner-report__group--${g}`}>
            <tr className="tt-partner-report__group-row">
              <th scope="rowgroup">{t(`${T}.groups.${g}`)}</th>
              <td>{totals.map((x) => <div key={x.currency}>{x.currency || '—'}</div>)}</td>
              <td className="rp-table__num">{totals.map((x) => <div key={x.currency}>{money.format(x.amount)}</div>)}</td>
              <td colSpan={COLUMNS.length - 3} />
            </tr>
            {groupRows.length === 0 ? (<tr>
              <td colSpan={COLUMNS.length} className="tt-partner-report__empty">
                {t(filteredActive ? `${T}.emptyFiltered` : `${T}.empty`)}
              </td>
            </tr>) : groupRows.map((r) => (<tr key={r.id} className="tt-partner-report__row">
                <td className="rp-table__name-cell">{r.companyName}</td>
                <td>{r.currency}</td>
                <td className="rp-table__num">{r.amount == null ? '' : money.format(r.amount)}</td>
                <td>{r.paymentType}</td>
                <td className="tt-partner-report__wrap">{r.briefDescription}</td>
                <td>{r.responsible}</td>
                <td>{r.submissionDate ? fmtDate(r.submissionDate) : ''}</td>
                <td className="tt-partner-report__wrap">{r.comments}</td>
              </tr>))}
          </tbody>);
        })}
      </table>
    </div>
  </section>);
}
