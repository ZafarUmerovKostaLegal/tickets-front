import { useI18n } from '@shared/i18n';

/** «Отчёт для партнёров»: раздел для главного администратора и партнёров. Пока пустой. */
export function PartnerReportPanel() {
  const { t } = useI18n();
  return <section className="tt-partner-report" aria-label={t('timeTrackingPage.reports.section.partnerReport')} />;
}
