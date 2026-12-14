import { useI18n } from '@shared/i18n';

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

/** Разделы таблицы, в порядке как в исходном Excel. */
const GROUPS = ['rfpSent', 'doingServices', 'invoices', 'outstanding'] as const;

/** «Отчёт для партнёров»: раздел для главного администратора и партнёров. Пока только шапка и разделы таблицы. */
export function PartnerReportPanel() {
  const { t } = useI18n();
  return (<section className="tt-partner-report" aria-label={t('timeTrackingPage.reports.section.partnerReport')}>
    <div className="tt-reports__table-wrap tt-reports__table-wrap--scroll-x">
      <table className="tt-reports__table rp-table" aria-label={t('timeTrackingPage.reports.partnerReportTable.tableAria')}>
        <thead>
          <tr>
            {COLUMNS.map((c) => (<th key={c.key} scope="col" className={c.numeric ? 'rp-table__num' : undefined}>
              {t(`timeTrackingPage.reports.partnerReportTable.${c.key}`)}
            </th>))}
          </tr>
        </thead>
        {GROUPS.map((g) => (<tbody key={g} className="tt-partner-report__group">
          <tr className="tt-partner-report__group-row">
            <th colSpan={COLUMNS.length} scope="rowgroup">
              {t(`timeTrackingPage.reports.partnerReportTable.groups.${g}`)}
            </th>
          </tr>
          <tr>
            <td colSpan={COLUMNS.length} className="tt-partner-report__empty">
              {t('timeTrackingPage.reports.partnerReportTable.empty')}
            </td>
          </tr>
        </tbody>))}
      </table>
    </div>
  </section>);
}
