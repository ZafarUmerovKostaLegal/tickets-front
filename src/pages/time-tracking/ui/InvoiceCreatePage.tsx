import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { getInvoiceDetailUrl, getInvoicesListUrl, getProjectDetailUrl, routes } from '@shared/config';
import { SearchableSelect } from '@shared/ui/SearchableSelect';
import { DatePicker } from '@shared/ui/DatePicker';
import { InvoiceDueDayCalculator } from './InvoiceDueDayCalculator';
import { AppBackButton, AppHomeLogo, AppPageSettings, useAppDialog, useAppToast } from '@shared/ui';
import { useI18n, ttReportPeriodLabel } from '@shared/i18n';
import { useCurrentUser } from '@shared/hooks';
import { canAccessTimeTracking } from '@entities/time-tracking/model/timeTrackingAccess';
import { periodToDates } from '@entities/time-tracking/lib/reportsPeriodRange';
import { PERIOD_OPTIONS, type PeriodGranularity } from '@entities/time-tracking/model/reportsPanelConfig';
import {
  createInvoice,
  ensureInvoiceFxRatesForBilling,
  fetchUnbilledTimeEntries,
  fetchUnbilledExpenses,
  getReportSnapshot,
  listPartnerReportConfirmationsConfirmed,
  listAllTimeManagerClientsMerged,
  listAllClientProjectsMerged,
  listAllClientProjectsForClientMerged,
  isForbiddenError,
  patchClientProject,
  projectSkipsPartnerInvoiceConfirmation,
  writeInvoicePreviewSession,
  readInvoicePreviewSession,
  isInvoicePreviewSessionCreate,
  TIME_TRACKING_PROJECT_CURRENCIES,
  type TimeManagerClientRow,
  type TimeManagerClientProjectRow,
  type TimeManagerProjectCurrency,
  type UnbilledTimeEntryDto,
  type UnbilledExpenseEntryDto,
  type PartnerReportConfirmationRequest,
} from '@entities/time-tracking';
import { fetchCbuParsedForDate, foreignUnitsPerUsd } from '@entities/expenses/model/cbuRates';
import { collectClientIdsFromProjects, isActiveTimeManagerClientRow, isActiveTimeManagerProjectRow } from '@entities/time-tracking/lib/projectTimeEntry';
import { narrowPeriodToLineMonths, readInvoiceCreatePrefill } from '../lib/invoicePrefill';
import { parseInvoiceFixedFeeInput, readProjectExtraFixedFee } from '../lib/invoiceFixedFee';
import { loadSnapshotRowsForPartnerExcel } from '@entities/time-tracking/lib/exportPartnerConfirmedSnapshotExcel';
import { formatHM } from '@shared/lib/formatTrackingHours';
import {
  addDaysIso,
  firstOfMonthIso,
  fmtMoney,
  lastDayOfPreviousMonthIso,
  lastOfMonthIso,
  notifyReportsInvalidated,
  todayIso,
} from '../lib/invoicePageShared';

type CustomBilledLineDraft = {
  key: string;
  amount: string;
  description: string;
};

function newBilledLineKey(): string {
  return `bl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseBilledMoney(raw: string): number {
  const n = Number(String(raw).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function formatBilledAmountDisplay(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
import { invoiceDescriptionWithTask } from '../lib/invoiceClientDescription';
import {
  collectConfirmedSnapshotTimeEntryIds,
  intersectPreviewTimeEntryIdsWithSnapshot,
} from '../lib/confirmedSnapshotInvoiceLines';
import {
  assertNoApprovedUnpaidProjectExpenses,
  formatUnpaidExpenseListLines,
  isProjectUnpaidExpensesError,
} from '../lib/projectUnpaidExpenses';
import { formatCoverServicesPeriod } from '../../invoice-preview/lib/invoiceCoverLetterI18n';
import { getLegalInvoiceLabels } from '../../invoice-preview/lib/invoiceLegalPageI18n';
import type { InvoiceCoverLanguage } from '../../invoice-preview/lib/invoiceCoverLetterModel';
import { CombinedInvoicePanel } from './CombinedInvoicePanel';
import './TimeTrackingPage.css';
import './TimesheetPanel.css';
import './InvoicePage.css';

const IcoRefresh = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M23 4v6h-6" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
  </svg>
);
const IcoChevDown = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export function InvoiceCreatePage() {
  const { t, locale } = useI18n();
  const { user, loading: userLoading } = useCurrentUser();
  const { showAlert } = useAppDialog();
  const { pushToast } = useAppToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resumeLoadProjectIdRef = useRef<string | null>(null);
  const resumeAppliedRef = useRef(false);
  const [prefill] = useState(() => (searchParams.get('resume') === '1' ? null : readInvoiceCreatePrefill(searchParams)));
  const prefillLoadPendingRef = useRef(prefill != null);
  const prefillCheckedRef = useRef(false);

  const [clients, setClients] = useState<TimeManagerClientRow[]>([]);
  const [activeProjectsAll, setActiveProjectsAll] = useState<TimeManagerClientProjectRow[]>([]);
  const [clientIdsWithActiveProjects, setClientIdsWithActiveProjects] = useState<Set<string>>(() => new Set());
  const [confirmedReportsForCreate, setConfirmedReportsForCreate] = useState<PartnerReportConfirmationRequest[]>([]);
  const [confirmedProjectIdsForCreate, setConfirmedProjectIdsForCreate] = useState<Set<string>>(() => new Set());
  const [clientsErr, setClientsErr] = useState<string | null>(null);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [projectsLoadedFor, setProjectsLoadedFor] = useState('');
  const [confirmedLoaded, setConfirmedLoaded] = useState(false);
  const [invoiceKind, setInvoiceKind] = useState<'single' | 'combined'>('single');
  const [createClientId, setCreateClientId] = useState(prefill?.clientId ?? '');
  const [createProjectId, setCreateProjectId] = useState(prefill?.projectId ?? '');
  const [projects, setProjects] = useState<TimeManagerClientProjectRow[]>([]);
  const [unbilledFrom, setUnbilledFrom] = useState(prefill?.dateFrom ?? firstOfMonthIso());
  const [unbilledTo, setUnbilledTo] = useState(prefill?.dateTo ?? lastOfMonthIso());
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(30));
  const [createInvoiceNumber, setCreateInvoiceNumber] = useState('');
  const [unbilledTime, setUnbilledTime] = useState<UnbilledTimeEntryDto[]>([]);
  const [timeTableOpen, setTimeTableOpen] = useState(true);
  const [unbilledExp, setUnbilledExp] = useState<UnbilledExpenseEntryDto[]>([]);
  const [selTime, setSelTime] = useState<Set<string>>(() => new Set());
  const [selExp, setSelExp] = useState<Set<string>>(() => new Set());
  const timeSelectAllRef = useRef<HTMLInputElement>(null);
  const expSelectAllRef = useRef<HTMLInputElement>(null);
  const [unbilledPartnerBlockReason, setUnbilledPartnerBlockReason] = useState<string | null>(null);
  const [unpaidExpensesBlockReason, setUnpaidExpensesBlockReason] = useState<string | null>(null);
  const [unbilledLoading, setUnbilledLoading] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [skipPartnerSaving, setSkipPartnerSaving] = useState(false);
  const [oneOffSkipPartner, setOneOffSkipPartner] = useState(false);
  const [includeExtraFee, setIncludeExtraFee] = useState(false);
  const [extraFeeAmount, setExtraFeeAmount] = useState('');
  const [extraFeeDesc, setExtraFeeDesc] = useState('');
  const [unbilledPeriodGranularity, setUnbilledPeriodGranularity] = useState<PeriodGranularity>('month');
  const [unbilledPeriodDropdown, setUnbilledPeriodDropdown] = useState(false);
  const unbilledPeriodDropdownRef = useRef<HTMLDivElement>(null);
  const [customBilledEnabled, setCustomBilledEnabled] = useState(false);
  const [customBilledLines, setCustomBilledLines] = useState<CustomBilledLineDraft[]>([
    { key: newBilledLineKey(), amount: '', description: '' },
  ]);
  const [customBilledCurrency, setCustomBilledCurrency] = useState<TimeManagerProjectCurrency>('USD');
  const [customBilledFxLoading, setCustomBilledFxLoading] = useState(false);
  const [customBilledFxError, setCustomBilledFxError] = useState<string | null>(null);
  const [customBilledFxHint, setCustomBilledFxHint] = useState<string | null>(null);
  const [customExpLoading, setCustomExpLoading] = useState(false);

  const clientsForCreate = useMemo(
    () => clients.filter((c) => clientIdsWithActiveProjects.has(c.id)),
    [clients, clientIdsWithActiveProjects],
  );
  const selectedProject = useMemo(() => {
    const pid = createProjectId.trim();
    if (!pid)
      return null;
    return projects.find((p) => p.id === pid)
      ?? activeProjectsAll.find((p) => p.id === pid)
      ?? null;
  }, [createProjectId, projects, activeProjectsAll]);
  const selectedProjectSkipsPartner = useMemo(
    () => projectSkipsPartnerInvoiceConfirmation(selectedProject),
    [selectedProject],
  );
  const skipPartnerGate = selectedProjectSkipsPartner || oneOffSkipPartner;

  useEffect(() => {
    setOneOffSkipPartner(false);
  }, [createProjectId]);
  const projectExtraFee = useMemo(
    () => readProjectExtraFixedFee(selectedProject),
    [selectedProject],
  );
  useEffect(() => {
    if (projectExtraFee.amount > 0) {
      setIncludeExtraFee(true);
      setExtraFeeAmount(String(projectExtraFee.amount));
      setExtraFeeDesc(projectExtraFee.description);
      return;
    }
    setIncludeExtraFee(false);
    setExtraFeeAmount('');
    setExtraFeeDesc('');
  }, [createProjectId, projectExtraFee.amount, projectExtraFee.description]);
  const invoiceCurrency = useMemo(() => {
    const projectCur = String(selectedProject?.currency ?? '').trim().toUpperCase();
    if (projectCur)
      return projectCur;
    const row = clients.find((c) => c.id === createClientId);
    return String(row?.currency ?? 'USD').trim().toUpperCase() || 'USD';
  }, [clients, createClientId, selectedProject]);
  const effectiveInvoiceCurrency = customBilledEnabled ? customBilledCurrency : invoiceCurrency;
  const customBilledFxRateDate = useMemo(
    () => lastDayOfPreviousMonthIso(issueDate),
    [issueDate],
  );
  const workedTimeTotal = useMemo(() => {
    return unbilledTime
      .filter((x) => selTime.has(x.id))
      .reduce((s, x) => s + (Number(x.billableAmount) || 0), 0);
  }, [unbilledTime, selTime]);
  const workedTimeCurrency = useMemo(() => {
    const row = unbilledTime.find((x) => selTime.has(x.id));
    return String(row?.currency ?? invoiceCurrency).trim().toUpperCase() || invoiceCurrency;
  }, [unbilledTime, selTime, invoiceCurrency]);
  const workedExpUsdTotal = useMemo(() => {
    return unbilledExp
      .filter((x) => selExp.has(x.id))
      .reduce((s, x) => s + (Number(x.equivalentAmount) || 0), 0);
  }, [unbilledExp, selExp]);
  const [customExpensesInCcy, setCustomExpensesInCcy] = useState<number>(0);
  useEffect(() => {
    const picked = unbilledExp.filter((x) => selExp.has(x.id));
    if (!customBilledEnabled || picked.length === 0) {
      setCustomExpensesInCcy(0);
      return;
    }
    const ccy = customBilledCurrency;
    let cancelled = false;
    setCustomExpensesInCcy(NaN);
    void (async () => {
      const days = [...new Set(picked.map((x) => String(x.expenseDate ?? '').slice(0, 10)).filter(Boolean))];
      const rates = new Map(await Promise.all(days.map(async (day) => [day, await fetchCbuParsedForDate(day).catch(() => null)] as const)));
      let total = 0;
      for (const x of picked) {
        const uzs = Number(x.amountUzs) || 0;
        const usd = Number(x.equivalentAmount) || 0;
        const parsed = rates.get(String(x.expenseDate ?? '').slice(0, 10)) ?? null;
        let value = NaN;
        if (ccy === 'USD' && usd > 0 && usd < 1_000_000)
          value = usd;
        else if (uzs > 0 && ccy === 'UZS')
          value = uzs;
        else if (uzs > 0 && parsed) {
          const perUnit = parsed.uzsPerUnit.get(ccy) ?? (ccy === 'USD' ? parsed.uzsPerUsd : undefined);
          value = perUnit && perUnit > 0 ? uzs / perUnit : NaN;
        }
        else if (uzs <= 0 && ccy === 'USD')
          value = usd;
        else if (uzs <= 0 && parsed) {
          const perUsd = foreignUnitsPerUsd(parsed, ccy);
          value = perUsd && perUsd > 0 ? usd * perUsd : NaN;
        }
        if (!Number.isFinite(value)) {
          total = NaN;
          break;
        }
        total += Math.round(value * 100) / 100;
      }
      if (!cancelled)
        setCustomExpensesInCcy(Number.isFinite(total) ? Math.round(total * 100) / 100 : NaN);
    })();
    return () => {
      cancelled = true;
    };
  }, [customBilledEnabled, customBilledCurrency, unbilledExp, selExp]);
  const defaultServiceDescription = useCallback(() => {
    const coverLang: InvoiceCoverLanguage = locale === 'ru' ? 'RU' : 'ENG';
    const periodIso = (unbilledTo || issueDate || todayIso()).slice(0, 10);
    const period = formatCoverServicesPeriod(periodIso, coverLang);
    return getLegalInvoiceLabels(coverLang).serviceDescription(period);
  }, [locale, unbilledTo, issueDate]);
  const customBilledTotal = useMemo(() => {
    if (!customBilledEnabled || customBilledLines.length === 0)
      return NaN;
    let sum = 0;
    for (const ln of customBilledLines) {
      const n = parseBilledMoney(ln.amount);
      if (!Number.isFinite(n) || n <= 0)
        return NaN;
      sum += n;
    }
    return Math.round(sum * 100) / 100;
  }, [customBilledEnabled, customBilledLines]);

  const enableCustomBilled = useCallback((on: boolean) => {
    setCustomBilledEnabled(on);
    if (!on) {
      setCustomBilledFxHint(null);
      setCustomBilledFxError(null);
      return;
    }
    const baseCur = TIME_TRACKING_PROJECT_CURRENCIES.includes(invoiceCurrency as TimeManagerProjectCurrency)
      ? (invoiceCurrency as TimeManagerProjectCurrency)
      : 'USD';
    setCustomBilledCurrency(baseCur);
    setCustomBilledLines((prev) => {
      const first = prev[0];
      const hasContent = prev.some((ln) => ln.amount.trim() || ln.description.trim());
      if (hasContent && first)
        return prev;
      const prefill = workedTimeTotal > 0 ? String(Math.round(workedTimeTotal * 100) / 100) : '';
      return [{
        key: first?.key ?? newBilledLineKey(),
        amount: prefill,
        description: defaultServiceDescription(),
      }];
    });
  }, [
    workedTimeTotal,
    invoiceCurrency,
    defaultServiceDescription,
  ]);

  useEffect(() => {
    if (!customBilledEnabled) {
      setCustomBilledFxHint(null);
      setCustomBilledFxError(null);
      setCustomBilledFxLoading(false);
      return;
    }
    const rateDate = customBilledFxRateDate;
    const ccy = customBilledCurrency;
    if (!rateDate) {
      setCustomBilledFxHint(null);
      setCustomBilledFxError(t('timeTrackingPage.invoices.createDialog.customBilledFxDateInvalid'));
      return;
    }
    let cancelled = false;
    setCustomBilledFxLoading(true);
    setCustomBilledFxError(null);
    void fetchCbuParsedForDate(rateDate)
      .then((parsed) => {
        if (cancelled)
          return;
        if (ccy === 'USD') {
          const uzs = parsed.uzsPerUsd;
          setCustomBilledFxHint(
            t('timeTrackingPage.invoices.createDialog.customBilledFxHintUsd')
              .replace('{rate}', uzs.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 4 }))
              .replace('{date}', rateDate.split('-').reverse().join('.')),
          );
          return;
        }
        if (ccy === 'UZS') {
          setCustomBilledFxHint(
            t('timeTrackingPage.invoices.createDialog.customBilledFxHintUzs')
              .replace('{date}', rateDate.split('-').reverse().join('.')),
          );
          return;
        }
        const units = foreignUnitsPerUsd(parsed, ccy);
        const uzsPer = parsed.uzsPerUnit.get(ccy);
        if (units == null || !(units > 0) || uzsPer == null || !(uzsPer > 0)) {
          setCustomBilledFxHint(null);
          setCustomBilledFxError(
            t('timeTrackingPage.invoices.createDialog.customBilledFxMissing')
              .replace('{currency}', ccy)
              .replace('{date}', rateDate.split('-').reverse().join('.')),
          );
          return;
        }
        setCustomBilledFxHint(
          t('timeTrackingPage.invoices.createDialog.customBilledFxHint')
            .replace('{currency}', ccy)
            .replace('{uzs}', uzsPer.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 4 }))
            .replace('{perUsd}', units.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 6 }))
            .replace('{date}', rateDate.split('-').reverse().join('.')),
        );
      })
      .catch((e) => {
        if (cancelled)
          return;
        setCustomBilledFxHint(null);
        setCustomBilledFxError(e instanceof Error ? e.message : t('timeTrackingPage.invoices.createDialog.customBilledFxFailed'));
      })
      .finally(() => {
        if (!cancelled)
          setCustomBilledFxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customBilledEnabled, customBilledCurrency, customBilledFxRateDate, locale, t]);
  const selectedProjectHasConfirmed = useMemo(() => {
    const pid = createProjectId.trim();
    return pid !== '' && confirmedProjectIdsForCreate.has(pid);
  }, [createProjectId, confirmedProjectIdsForCreate]);
  const showSkipPartnerToggle = Boolean(createProjectId && createClientId);
  const unbilledPeriodEditable = skipPartnerGate;

  const applyUnbilledPeriodPreset = useCallback((granularity: PeriodGranularity) => {
    const range = periodToDates(new Date(), granularity);
    setUnbilledPeriodGranularity(granularity);
    setUnbilledFrom(range.dateFrom);
    setUnbilledTo(range.dateTo);
    setUnbilledPeriodDropdown(false);
  }, []);

  useEffect(() => {
    if (!unbilledPeriodDropdown)
      return;
    const onDoc = (e: MouseEvent) => {
      if (unbilledPeriodDropdownRef.current && !unbilledPeriodDropdownRef.current.contains(e.target as Node))
        setUnbilledPeriodDropdown(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [unbilledPeriodDropdown]);

  useEffect(() => {
    const ti = timeSelectAllRef.current;
    if (ti) {
      const n = unbilledTime.length;
      if (n === 0)
        ti.indeterminate = false;
      else {
        const c = unbilledTime.filter((x) => selTime.has(x.id)).length;
        ti.indeterminate = c > 0 && c < n;
      }
    }
    const ei = expSelectAllRef.current;
    if (ei) {
      const n = unbilledExp.length;
      if (n === 0)
        ei.indeterminate = false;
      else {
        const c = unbilledExp.filter((x) => selExp.has(x.id)).length;
        ei.indeterminate = c > 0 && c < n;
      }
    }
  }, [unbilledTime, unbilledExp, selTime, selExp, timeTableOpen]);

  useEffect(() => {
    Promise.all([
      listAllTimeManagerClientsMerged(false),
      listAllClientProjectsMerged(false),
    ])
      .then(([clientRows, projectRows]) => {
        const activeProjects = projectRows.filter((p) => isActiveTimeManagerProjectRow(p));
        setClients(clientRows.filter(isActiveTimeManagerClientRow));
        setActiveProjectsAll(activeProjects);
        setClientIdsWithActiveProjects(collectClientIdsFromProjects(activeProjects));
        setClientsErr(null);
        setClientsLoaded(true);
      })
      .catch((e: unknown) => {
        setClients([]);
        setActiveProjectsAll([]);
        setClientIdsWithActiveProjects(new Set());
        setClientsLoaded(true);
        setClientsErr(isForbiddenError(e) ? t('timeTrackingPage.invoices.errors.noClientAccess') : (e instanceof Error ? e.message : t('timeTrackingPage.invoices.errors.generic')));
      });
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    void listPartnerReportConfirmationsConfirmed()
      .then((rows) => {
        if (cancelled)
          return;
        const confirmed = rows.filter((r) => String(r.status ?? '').trim().toLowerCase() === 'fully_confirmed');
        setConfirmedReportsForCreate(confirmed);
        const projectIds = new Set(confirmed.map((r) => String(r.projectId ?? '').trim()).filter(Boolean));
        setConfirmedProjectIdsForCreate(projectIds);
        setConfirmedLoaded(true);
      })
      .catch(() => {
        if (cancelled)
          return;
        setConfirmedReportsForCreate([]);
        setConfirmedProjectIdsForCreate(new Set());
        setConfirmedLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnbilledPartnerBlockReason(null);
  }, [unbilledFrom, unbilledTo, createProjectId]);

  useEffect(() => {
    if (clientsErr)
      pushToast({ message: clientsErr, variant: 'warning' });
  }, [clientsErr, pushToast]);

  useEffect(() => {
    if (!createClientId) {
      setProjects([]);
      setProjectsLoadedFor('');
      return;
    }
    let cancelled = false;
    listAllClientProjectsForClientMerged(createClientId)
      .then((rows) => rows.filter((p) => isActiveTimeManagerProjectRow(p)))
      .catch((): TimeManagerClientProjectRow[] => [])
      .then((rows) => {
        if (cancelled)
          return;
        setProjects(rows);
        setProjectsLoadedFor(createClientId);
      });
    return () => {
      cancelled = true;
    };
  }, [createClientId]);

  const applyUpdatedProjectLocally = useCallback((updated: TimeManagerClientProjectRow) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setActiveProjectsAll((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);

  const onToggleSkipPartnerInvoice = useCallback(async (next: boolean) => {
    const clientId = createClientId.trim();
    const projectId = createProjectId.trim();
    if (!clientId || !projectId || skipPartnerSaving || !selectedProject)
      return;
    if (selectedProjectSkipsPartner === next)
      return;
    const previous = selectedProject;
    const optimistic: TimeManagerClientProjectRow = {
      ...previous,
      skipPartnerInvoiceConfirmation: next,
      skip_partner_invoice_confirmation: next,
    };
    setSkipPartnerSaving(true);
    applyUpdatedProjectLocally(optimistic);
    if (next)
      setUnbilledPartnerBlockReason(null);
    try {
      const updated = await patchClientProject(clientId, projectId, {
        skipPartnerInvoiceConfirmation: next,
      });
      applyUpdatedProjectLocally(updated);
    }
    catch (e: unknown) {
      applyUpdatedProjectLocally(previous);
      const msg = isForbiddenError(e)
        ? t('timeTrackingPage.invoices.errors.noClientAccess')
        : (e instanceof Error ? e.message : t('timeTrackingPage.invoices.errors.generic'));
      await showAlert({ message: msg });
    }
    finally {
      setSkipPartnerSaving(false);
    }
  }, [
    applyUpdatedProjectLocally,
    createClientId,
    createProjectId,
    selectedProject,
    selectedProjectSkipsPartner,
    showAlert,
    skipPartnerSaving,
    t,
  ]);

  useEffect(() => {
    if (clientsLoaded && createClientId && !clientsForCreate.some((c) => c.id === createClientId))
      setCreateClientId('');
    if (projectsLoadedFor === createClientId && createProjectId && !projects.some((p) => p.id === createProjectId))
      setCreateProjectId('');
  }, [createClientId, createProjectId, clientsForCreate, projects, clientsLoaded, projectsLoadedFor]);

  useEffect(() => {
    if (!prefill || !clientsLoaded || clientsErr || prefillCheckedRef.current)
      return;
    prefillCheckedRef.current = true;
    if (!activeProjectsAll.some((p) => p.id === prefill.projectId))
      void showAlert({ message: t('timeTrackingPage.invoices.errors.projectNotActive') });
  }, [prefill, clientsLoaded, clientsErr, activeProjectsAll, showAlert, t]);

  const confirmedPeriod = useMemo(() => {
    const pid = createProjectId.trim();
    if (!pid || skipPartnerGate)
      return null;
    const candidates = confirmedReportsForCreate.filter((r) => String(r.projectId ?? '').trim() === pid);
    if (candidates.length === 0)
      return null;
    const latest = candidates.reduce((best, r) => {
      const bestTo = String(best.dateTo ?? '').slice(0, 10);
      const curTo = String(r.dateTo ?? '').slice(0, 10);
      return curTo > bestTo ? r : best;
    }, candidates[0]!);
    const nextFrom = String(latest.dateFrom ?? '').slice(0, 10);
    const nextTo = String(latest.dateTo ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(nextTo))
      return null;
    return { from: nextFrom, to: nextTo };
  }, [createProjectId, confirmedReportsForCreate, skipPartnerGate]);

  useEffect(() => {
    if (!confirmedPeriod)
      return;
    setUnbilledFrom(confirmedPeriod.from);
    setUnbilledTo(confirmedPeriod.to);
  }, [confirmedPeriod, unbilledFrom, unbilledTo]);

  const requireFullyConfirmedPeriod = useCallback(async (projectIdRaw: string, fromRaw: string, toRaw: string): Promise<boolean> => {
    const projectId = projectIdRaw.trim();
    const from = fromRaw.trim().slice(0, 10);
    const to = toRaw.trim().slice(0, 10);
    if (!projectId || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
      return false;
    const rows = await listPartnerReportConfirmationsConfirmed();
    return rows.some((r) =>
      String(r.projectId ?? '').trim() === projectId
      && String(r.dateFrom ?? '').slice(0, 10) === from
      && String(r.dateTo ?? '').slice(0, 10) === to
      && String(r.status ?? '').trim().toLowerCase() === 'fully_confirmed');
  }, []);

  const unpaidExpensesAlertMessage = useCallback((expenses: Parameters<typeof formatUnpaidExpenseListLines>[0]) => {
    return t('timeTrackingPage.invoices.errors.unpaidExpensesBlock')
      .replace('{count}', String(expenses.length))
      .replace('{list}', formatUnpaidExpenseListLines(expenses));
  }, [t]);

  const loadUnbilled = useCallback(async (opts?: { preserveSelections?: boolean; selectAll?: boolean }) => {
    if (!createProjectId) {
      await showAlert({ message: t('timeTrackingPage.invoices.errors.selectProjectUnbilled') });
      return;
    }
    setUnbilledLoading(true);
    try {
      setUnbilledPartnerBlockReason(null);
      setUnpaidExpensesBlockReason(null);
      try {
        await assertNoApprovedUnpaidProjectExpenses(createProjectId);
      }
      catch (e) {
        if (isProjectUnpaidExpensesError(e)) {
          const msg = unpaidExpensesAlertMessage(e.expenses);
          setUnbilledTime([]);
          setUnbilledExp([]);
          setUnpaidExpensesBlockReason(msg);
          await showAlert({ message: msg });
          return;
        }
        throw e;
      }
      const allowed = skipPartnerGate
        || await requireFullyConfirmedPeriod(createProjectId, unbilledFrom, unbilledTo);
      if (!allowed) {
        const msg = t('timeTrackingPage.invoices.errors.confirmedOnlyRequired');
        setUnbilledTime([]);
        setSelTime(new Set());
        if (customBilledEnabled) {
          const expOnly = await fetchUnbilledExpenses({ projectId: createProjectId, dateFrom: unbilledFrom, dateTo: unbilledTo });
          setUnbilledExp(expOnly);
          setSelExp(new Set(expOnly.map((r) => r.id)));
        }
        else {
          setUnbilledExp([]);
          setUnbilledPartnerBlockReason(msg);
        }
        return;
      }
      const [timeRows, expRows] = await Promise.all([
        fetchUnbilledTimeEntries({ projectId: createProjectId, dateFrom: unbilledFrom, dateTo: unbilledTo }),
        fetchUnbilledExpenses({ projectId: createProjectId, dateFrom: unbilledFrom, dateTo: unbilledTo }),
      ]);

      let filteredTime = timeRows;
      if (!skipPartnerGate) {
        const matchingConfirm = confirmedReportsForCreate.find((r) =>
          String(r.projectId ?? '').trim() === createProjectId.trim()
          && String(r.dateFrom ?? '').slice(0, 10) === unbilledFrom.trim().slice(0, 10)
          && String(r.dateTo ?? '').slice(0, 10) === unbilledTo.trim().slice(0, 10)
          && String(r.status ?? '').trim().toLowerCase() === 'fully_confirmed');
        const snapId = String(matchingConfirm?.snapshotId ?? '').trim();
        if (snapId) {
          try {
            const snapshot = await getReportSnapshot(snapId);
            const snapRows = await loadSnapshotRowsForPartnerExcel(snapId, snapshot);
            const snapTeIds = collectConfirmedSnapshotTimeEntryIds(snapRows);
            if (snapTeIds.length > 0) {
              const { timeEntryIds } = intersectPreviewTimeEntryIdsWithSnapshot(
                timeRows.map((r) => r.id),
                snapTeIds,
              );
              const keep = new Set(timeEntryIds);
              filteredTime = timeRows.filter((r) => keep.has(r.id));
            }
          }
          catch {
          }
        }
      }

      setUnbilledTime(filteredTime);
      setUnbilledExp(expRows);
      if (opts?.selectAll) {
        setSelTime(new Set(filteredTime.map((r) => r.id)));
        setSelExp(new Set(expRows.map((r) => r.id)));
        if (skipPartnerGate) {
          const period = narrowPeriodToLineMonths(unbilledFrom, unbilledTo, [
            ...filteredTime.map((r) => r.workDate),
            ...expRows.map((r) => r.expenseDate),
          ]);
          setUnbilledFrom(period.from);
          setUnbilledTo(period.to);
        }
      }
      else if (!opts?.preserveSelections) {
        setSelTime(new Set());
        setSelExp(new Set());
      }
      else {
        const timeIds = new Set(filteredTime.map((r) => r.id));
        const expIds = new Set(expRows.map((r) => r.id));
        setSelTime((prev) => new Set([...prev].filter((id) => timeIds.has(id))));
        setSelExp((prev) => new Set([...prev].filter((id) => expIds.has(id))));
      }
    }
    catch (err: unknown) {
      setUnbilledTime([]);
      setUnbilledExp([]);
      if (isForbiddenError(err)) {
        const msg = err instanceof Error ? err.message.trim() : '';
        setUnbilledPartnerBlockReason(
          msg || t('timeTrackingPage.invoices.errors.unbilledAccessLimited'),
        );
      }
      else {
        setUnbilledPartnerBlockReason(null);
        await showAlert({ message: err instanceof Error ? err.message : t('timeTrackingPage.invoices.errors.unbilledLoadFailed') });
      }
    }
    finally {
      setUnbilledLoading(false);
    }
  }, [createProjectId, unbilledFrom, unbilledTo, confirmedReportsForCreate, requireFullyConfirmedPeriod, unpaidExpensesAlertMessage, showAlert, t, skipPartnerGate, customBilledEnabled]);

  useEffect(() => {
    if (!customBilledEnabled || !createProjectId || !unbilledFrom || !unbilledTo)
      return;
    let cancelled = false;
    setCustomExpLoading(true);
    void fetchUnbilledExpenses({ projectId: createProjectId, dateFrom: unbilledFrom, dateTo: unbilledTo })
      .then((rows) => {
        if (cancelled)
          return;
        setUnbilledExp(rows);
        setSelExp((prev) => {
          const ids = new Set(rows.map((r) => r.id));
          const kept = [...prev].filter((id) => ids.has(id));
          return new Set(kept.length > 0 ? kept : ids);
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled)
          setCustomExpLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customBilledEnabled, createProjectId, unbilledFrom, unbilledTo]);

  useEffect(() => {
    if (resumeAppliedRef.current)
      return;
    if (searchParams.get('resume') !== '1')
      return;
    const snap = readInvoicePreviewSession();
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.delete('resume');
      return p;
    }, { replace: true });
    if (!isInvoicePreviewSessionCreate(snap))
      return;
    resumeAppliedRef.current = true;
    const f = snap.form;
    setCreateClientId(f.createClientId);
    setCreateProjectId(f.createProjectId);
    setUnbilledFrom(f.unbilledFrom);
    setUnbilledTo(f.unbilledTo);
    setIssueDate(f.issueDate);
    setDueDate(f.dueDate);
    setCreateInvoiceNumber((f.invoiceNumber ?? '').trim());
    setSelTime(new Set(f.selTime));
    setSelExp(new Set(f.selExp));
    if (f.customBilledEnabled) {
      setCustomBilledEnabled(true);
      const ccy = String(f.customBilledCurrency ?? '').trim().toUpperCase();
      if (TIME_TRACKING_PROJECT_CURRENCIES.includes(ccy as TimeManagerProjectCurrency))
        setCustomBilledCurrency(ccy as TimeManagerProjectCurrency);
      const fromLines = (f.customBilledLines ?? [])
        .map((ln) => ({
          key: newBilledLineKey(),
          amount: String(ln.amount ?? '').trim(),
          description: String(ln.description ?? '').trim(),
        }))
        .filter((ln) => ln.amount || ln.description);
      if (fromLines.length > 0)
        setCustomBilledLines(fromLines);
      else {
        setCustomBilledLines([{
          key: newBilledLineKey(),
          amount: (f.customBilledAmount ?? '').trim(),
          description: (f.customBilledDescription ?? '').trim(),
        }]);
      }
    }
    resumeLoadProjectIdRef.current = f.createProjectId.trim() !== '' ? f.createProjectId : null;
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const fromProject = prefillLoadPendingRef.current;
    const want = fromProject ? (prefill?.projectId ?? null) : resumeLoadProjectIdRef.current;
    if (want == null || createProjectId !== want)
      return;
    if (projectsLoadedFor !== createClientId || !projects.some((p) => p.id === want))
      return;
    if (!confirmedLoaded)
      return;
    if (confirmedPeriod && (confirmedPeriod.from !== unbilledFrom || confirmedPeriod.to !== unbilledTo))
      return;
    prefillLoadPendingRef.current = false;
    resumeLoadProjectIdRef.current = null;
    void loadUnbilled(fromProject ? { selectAll: true } : { preserveSelections: true });
  }, [prefill, createClientId, createProjectId, projects, projectsLoadedFor, confirmedLoaded, confirmedPeriod, unbilledFrom, unbilledTo, loadUnbilled]);

  const openInvoicePreview = useCallback(async () => {
    const billProjectId = createProjectId.trim();
    if (billProjectId) {
      try {
        await assertNoApprovedUnpaidProjectExpenses(billProjectId);
      }
      catch (e) {
        if (isProjectUnpaidExpensesError(e)) {
          await showAlert({ message: unpaidExpensesAlertMessage(e.expenses) });
          return;
        }
        await showAlert({
          message: e instanceof Error ? e.message : t('timeTrackingPage.invoices.errors.previewFailed'),
        });
        return;
      }
    }
    const clientRow = clients.find((c) => c.id === createClientId);
    const clientLabel = clientRow?.name?.trim();
    const proj = projects.find((p) => p.id === createProjectId);
    const projectLabel = proj
      ? (proj.code ? `${proj.name} (${proj.code})` : proj.name).trim()
      : undefined;
    const selectedLineDates = [
      ...unbilledTime.filter((x) => selTime.has(x.id)).map((x) => String(x.workDate ?? '').slice(0, 10)),
      ...unbilledExp.filter((x) => selExp.has(x.id)).map((x) => String(x.expenseDate ?? '').slice(0, 10)),
    ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const selectedFrom = selectedLineDates[0];
    const selectedTo = selectedLineDates[selectedLineDates.length - 1];
    const prevSession = readInvoicePreviewSession();
    const prevDoc = prevSession?.mode === 'create' ? prevSession.documentOverrides : undefined;
    const reusedDoc = (() => {
      if (!prevDoc)
        return undefined;
      const next = { ...prevDoc };
      delete next.timeReport;
      delete next.combinedReport;
      if (next.cover && typeof next.cover === 'object' && !Array.isArray(next.cover)) {
        const cover = { ...(next.cover as Record<string, unknown>) };
        delete cover.servicesMonthYear;
        next.cover = cover;
      }
      return Object.keys(next).length > 0 ? next : undefined;
    })();
    const parsedLines = customBilledEnabled
      ? customBilledLines.map((ln) => ({
        description: ln.description.trim(),
        amount: parseBilledMoney(ln.amount),
      }))
      : [];
    if (customBilledEnabled) {
      if (parsedLines.length === 0 || parsedLines.some((ln) => !Number.isFinite(ln.amount) || ln.amount <= 0)) {
        await showAlert({ message: t('timeTrackingPage.invoices.createDialog.customBilledRequired') });
        return;
      }
      if (parsedLines.some((ln) => !ln.description)) {
        await showAlert({ message: t('timeTrackingPage.invoices.createDialog.customBilledDescriptionRequired') });
        return;
      }
    }
    const customAmountNum = customBilledEnabled
      ? Math.round(parsedLines.reduce((s, ln) => s + ln.amount, 0) * 100) / 100
      : NaN;
    const customDesc = customBilledEnabled ? (parsedLines[0]?.description ?? '') : '';
    const formattedCustomTotal = customBilledEnabled && Number.isFinite(customAmountNum)
      ? formatBilledAmountDisplay(customAmountNum, customBilledCurrency)
      : null;
    const serviceLinesOverride = customBilledEnabled
      ? parsedLines.map((ln) => ({
        description: ln.description,
        amountFormatted: formatBilledAmountDisplay(ln.amount, customBilledCurrency),
      }))
      : null;
    const nextDoc = (() => {
      if (!formattedCustomTotal)
        return reusedDoc;
      const base: Record<string, unknown> = reusedDoc ? { ...reusedDoc } : { v: 1 };
      const prevCover = base.cover;
      const prevLegal = base.legal;
      const cover = {
        ...((prevCover && typeof prevCover === 'object' && !Array.isArray(prevCover))
          ? (prevCover as Record<string, unknown>)
          : {}),
        totalFormatted: formattedCustomTotal,
      };
      const legal = {
        ...((prevLegal && typeof prevLegal === 'object' && !Array.isArray(prevLegal))
          ? (prevLegal as Record<string, unknown>)
          : {}),
        ...(customDesc ? { serviceDescriptionLine: customDesc } : {}),
        ...(serviceLinesOverride ? { serviceLines: serviceLinesOverride } : {}),
        extraExpensesAmount: formatBilledAmountDisplay(Number.isFinite(customExpensesInCcy) ? customExpensesInCcy : 0, customBilledCurrency),
      };
      return { ...base, v: 1, cover, legal };
    })();
    writeInvoicePreviewSession({
      v: 1,
      mode: 'create',
      form: {
        createClientId,
        createProjectId,
        unbilledFrom,
        unbilledTo,
        issueDate,
        dueDate,
        selTime: [...selTime],
        selExp: [...selExp],
        ...(createInvoiceNumber.trim() ? { invoiceNumber: createInvoiceNumber.trim() } : {}),
        ...(customBilledEnabled
          ? {
            customBilledEnabled: true,
            customBilledAmount: String(customAmountNum),
            customBilledCurrency,
            customBilledDescription: customDesc,
            customBilledExpenses: String(Number.isFinite(customExpensesInCcy) ? customExpensesInCcy : 0),
            customBilledLines: customBilledLines.map((ln) => ({
              amount: ln.amount.trim(),
              description: ln.description.trim(),
            })),
          }
          : { customBilledEnabled: false }),
      },
      meta: {
        ...(clientLabel ? { clientLabel } : {}),
        ...(projectLabel ? { projectLabel } : {}),
        ...(createInvoiceNumber.trim() ? { invoiceNumber: createInvoiceNumber.trim() } : {}),
        ...(selectedFrom ? { billingPeriodFrom: selectedFrom } : {}),
        ...(selectedTo ? { billingPeriodTo: selectedTo } : {}),
      },
      ...(nextDoc ? { documentOverrides: nextDoc } : {}),
    });
    navigate(routes.timeTrackingInvoicePreview);
  }, [clients, createClientId, createProjectId, unbilledFrom, unbilledTo, issueDate, dueDate, createInvoiceNumber, selTime, selExp, unbilledTime, unbilledExp, projects, navigate, unpaidExpensesAlertMessage, showAlert, t, customBilledEnabled, customBilledLines, customBilledCurrency, customExpensesInCcy]);

  const handleCreate = useCallback(async () => {
    if (!createClientId) {
      await showAlert({ message: t('timeTrackingPage.invoices.errors.selectClient') });
      return;
    }
    let billedAmountNum: number | undefined;
    let serviceDescription: string | undefined;
    let billedServiceLines: Array<{ description: string; amount: number }> | undefined;
    if (customBilledEnabled) {
      const parsed = customBilledLines.map((ln) => ({
        description: ln.description.trim(),
        amount: parseBilledMoney(ln.amount),
      }));
      if (parsed.length === 0 || parsed.some((ln) => !Number.isFinite(ln.amount) || ln.amount <= 0)) {
        await showAlert({ message: t('timeTrackingPage.invoices.createDialog.customBilledRequired') });
        return;
      }
      if (parsed.some((ln) => !ln.description)) {
        await showAlert({ message: t('timeTrackingPage.invoices.createDialog.customBilledDescriptionRequired') });
        return;
      }
      billedServiceLines = parsed.map((ln) => ({
        description: ln.description,
        amount: Math.round(ln.amount * 100) / 100,
      }));
      billedAmountNum = Math.round(billedServiceLines.reduce((s, ln) => s + ln.amount, 0) * 100) / 100;
      serviceDescription = billedServiceLines[0]?.description;
    }
    let extraFixedFeeAmount: number | undefined;
    let extraFixedFeeDescription: string | null | undefined;
    if (!customBilledEnabled && includeExtraFee) {
      const fee = parseInvoiceFixedFeeInput(extraFeeAmount);
      if (fee == null || fee <= 0) {
        await showAlert({ message: t('timeTrackingPage.invoices.createDialog.extraFixedFeeInvalid') });
        return;
      }
      extraFixedFeeAmount = fee;
      extraFixedFeeDescription = extraFeeDesc.trim()
        || t('timeTrackingPage.projects.modal.extraFixedFeeDescriptionPlaceholder');
    }
    else if (!customBilledEnabled && projectExtraFee.amount > 0) {
      extraFixedFeeAmount = 0;
      extraFixedFeeDescription = null;
    }
    const closingReportLines = selTime.size > 0 || selExp.size > 0;
    if (!closingReportLines && billedAmountNum == null) {
      await showAlert({ message: t('timeTrackingPage.invoices.errors.selectLines') });
      return;
    }
    const billProjectId = createProjectId.trim();
    if (!billProjectId) {
      await showAlert({
        message: t('timeTrackingPage.invoices.errors.selectProject'),
      });
      return;
    }
    try {
      await assertNoApprovedUnpaidProjectExpenses(billProjectId);
    }
    catch (e) {
      if (isProjectUnpaidExpensesError(e)) {
        const msg = unpaidExpensesAlertMessage(e.expenses);
        setUnpaidExpensesBlockReason(msg);
        await showAlert({ message: msg });
        return;
      }
      await showAlert({
        message: e instanceof Error ? e.message : t('timeTrackingPage.invoices.errors.createFailed'),
      });
      return;
    }
    if (closingReportLines && !(customBilledEnabled && selTime.size === 0)) {
      const confirmedAllowed = skipPartnerGate
        || await requireFullyConfirmedPeriod(billProjectId, unbilledFrom, unbilledTo);
      if (!confirmedAllowed) {
        const msg = t('timeTrackingPage.invoices.errors.confirmedOnlyRequired');
        setUnbilledPartnerBlockReason(msg);
        await showAlert({ message: msg });
        return;
      }
    }
    setCreateBusy(true);
    try {
      const manualNumber = createInvoiceNumber.trim();
      const projectCur = String(selectedProject?.currency ?? '').trim().toUpperCase();
      const clientCur = String(clients.find((c) => c.id === createClientId)?.currency ?? '').trim().toUpperCase();
      const currency = customBilledEnabled
        ? customBilledCurrency
        : (projectCur || clientCur || undefined);
      const expenseDates = unbilledExp
        .filter((x) => selExp.has(x.id))
        .map((x) => String(x.expenseDate ?? '').trim().slice(0, 10))
        .filter(Boolean);
      const prevMonthEnd = customBilledEnabled ? lastDayOfPreviousMonthIso(issueDate) : null;
      if (closingReportLines || customBilledEnabled || expenseDates.length > 0) {
        await ensureInvoiceFxRatesForBilling({
          dateFrom: closingReportLines ? unbilledFrom : undefined,
          dateTo: closingReportLines ? unbilledTo : undefined,
          issueDate,
          expenseDates,
          extraDates: prevMonthEnd ? [prevMonthEnd] : undefined,
          currency,
        });
      }
      const periodFrom = unbilledFrom.trim().slice(0, 10);
      const periodTo = unbilledTo.trim().slice(0, 10);
      const hasBillingPeriod = /^\d{4}-\d{2}-\d{2}$/.test(periodFrom)
        && /^\d{4}-\d{2}-\d{2}$/.test(periodTo);
      const created = await createInvoice({
        clientId: createClientId,
        projectId: billProjectId,
        issueDate,
        dueDate,
        ...(manualNumber ? { invoiceNumber: manualNumber } : {}),
        ...(currency ? { currency } : {}),
        ...(closingReportLines
          ? {
            timeEntryIds: [...selTime],
            expenseIds: [...selExp],
          }
          : {}),
        ...(hasBillingPeriod
          ? {
            partnerBillingPeriodFrom: periodFrom,
            partnerBillingPeriodTo: periodTo,
          }
          : {}),
        ...(skipPartnerGate ? { skipPartnerInvoiceConfirmation: true, deferPartnerConfirmation: true } : {}),
        ...(extraFixedFeeAmount !== undefined
          ? { extraFixedFeeAmount, extraFixedFeeDescription: extraFixedFeeDescription ?? null }
          : {}),
        ...(billedAmountNum != null
          ? {
            billedAmount: billedAmountNum,
            serviceDescription,
            ...(billedServiceLines && billedServiceLines.length > 0
              ? { billedServiceLines }
              : {}),
            taxPercent: 0,
            tax2Percent: 0,
            discountPercent: 0,
          }
          : {}),
      });
      notifyReportsInvalidated();
      navigate(getInvoiceDetailUrl(created.id), { replace: true });
    }
    catch (e) {
      const raw = e instanceof Error ? e.message : t('timeTrackingPage.invoices.errors.createFailed');
      const conflict = /409|уже существует|already exists/i.test(raw);
      const base = conflict ? t('timeTrackingPage.invoices.errors.invoiceNumberConflict') : raw;
      const hint = isForbiddenError(e) && !skipPartnerGate && closingReportLines
        ? t('timeTrackingPage.invoices.errors.partnerConfirmHint')
        : '';
      await showAlert({ message: `${base}${hint}` });
    }
    finally {
      setCreateBusy(false);
    }
  }, [
    createClientId,
    createProjectId,
    issueDate,
    dueDate,
    createInvoiceNumber,
    selTime,
    selExp,
    unbilledFrom,
    unbilledTo,
    unbilledExp,
    requireFullyConfirmedPeriod,
    unpaidExpensesAlertMessage,
    clients,
    navigate,
    showAlert,
    t,
    skipPartnerGate,
    selectedProject,
    customBilledEnabled,
    customBilledLines,
    customBilledCurrency,
    includeExtraFee,
    extraFeeAmount,
    extraFeeDesc,
    projectExtraFee.amount,
  ]);

  const goBack = () => {
    void navigate(prefill ? getProjectDetailUrl(prefill.projectId, prefill.clientId) : getInvoicesListUrl());
  };
  const backLabel = prefill
    ? t('timeTrackingPage.invoices.backToProject')
    : t('timeTrackingPage.invoices.backToInvoices');

  if (userLoading) {
    return (
      <div className="time-page time-page--enter time-page--invoice-sub" role="status" aria-live="polite" aria-busy="true">
        <main className="time-page__main">
          <nav className="time-page__navbar" aria-label={t('timeTrackingPage.invoices.createPage.navAria')}>
            <AppBackButton onClick={goBack} label={backLabel} ariaLabel={backLabel} hideLabelOnMobile />
            <AppHomeLogo withSeparator />
            <div className="time-page__navbar-sep" aria-hidden="true" />
            <span className="time-page__navbar-title">{t('timeTrackingPage.invoices.createDialog.title')}</span>
            <div className="time-page__navbar-spacer" />
            <div className="time-page__navbar-settings"><AppPageSettings /></div>
          </nav>
          <div className="time-page__content time-page__content--enter">
            <p className="tt-inv__muted">{t('timeTrackingPage.common.loading')}</p>
          </div>
        </main>
      </div>
    );
  }

  if (!user || !canAccessTimeTracking(user))
    return <Navigate to={routes.home} replace />;

  return (
    <div className="time-page time-page--enter time-page--invoice-sub">
      <main className="time-page__main">
        <nav className="time-page__navbar" aria-label={t('timeTrackingPage.invoices.createPage.navAria')}>
          <AppBackButton
            onClick={goBack}
            label={backLabel}
            ariaLabel={backLabel}
            hideLabelOnMobile
          />
          <AppHomeLogo withSeparator />
          <div className="time-page__navbar-sep" aria-hidden="true" />
          <span className="time-page__navbar-title">{t('timeTrackingPage.invoices.createDialog.title')}</span>
          <div className="time-page__navbar-spacer" />
          {invoiceKind === 'single' ? (
            <div className="tt-inv-page__nav-actions" role="group" aria-label={t('timeTrackingPage.invoices.createDialog.title')}>
              <button
                type="button"
                className="tt-reports__btn tt-reports__btn--outline tt-inv-page__nav-btn"
                onClick={() => void openInvoicePreview()}
                disabled={createBusy}
                title={t('timeTrackingPage.invoices.createDialog.previewTitle')}
              >
                {t('timeTrackingPage.invoices.createDialog.preview')}
              </button>
              <button
                type="button"
                className="tt-reports__btn tt-reports__btn--accent tt-inv-page__nav-btn"
                onClick={() => void handleCreate()}
                disabled={createBusy}
              >
                {createBusy
                  ? t('timeTrackingPage.invoices.createDialog.creating')
                  : t('timeTrackingPage.invoices.createDialog.createDraft')}
              </button>
            </div>
          ) : null}
          <div className="time-page__navbar-settings">
            <AppPageSettings />
          </div>
        </nav>
        <div className="time-page__content time-page__content--enter tt-inv-page" role="region" aria-labelledby="tt-inv-create-title">
          <header className="tt-inv-page__header">
            <div className="tt-inv-page__header-main">
              <h1 id="tt-inv-create-title" className="tt-inv-page__title">{t('timeTrackingPage.invoices.createDialog.title')}</h1>
              <p className="tt-inv-page__sub">{t('timeTrackingPage.invoices.createDialog.subtitle')}</p>
            </div>
          </header>

          <div className="tt-inv-page__body">
            <div className="tt-inv-kind" role="tablist" aria-label="Вид счёта">
              <button type="button" role="tab" aria-selected={invoiceKind === 'single'} className={invoiceKind === 'single' ? 'is-on' : ''} onClick={() => setInvoiceKind('single')}>Один проект</button>
              <button type="button" role="tab" aria-selected={invoiceKind === 'combined'} className={invoiceKind === 'combined' ? 'is-on' : ''} onClick={() => setInvoiceKind('combined')}>Сводный счёт</button>
            </div>
            {invoiceKind === 'combined' ? (
              <CombinedInvoicePanel
                clients={clients}
                projects={activeProjectsAll}
                onCreated={(invoiceId, splitInvoiceIds) => {
                  if (splitInvoiceIds !== undefined) {
                    void navigate(getInvoicesListUrl());
                    void showAlert({ title: 'Сводный счёт', message: `Создано черновиков: ${splitInvoiceIds.length + 1} — по одному на каждую компанию.` });
                    return;
                  }
                  void navigate(getInvoiceDetailUrl(invoiceId));
                }}
                onError={(message) => { void showAlert({ title: 'Сводный счёт', message }); }}
              />
            ) : (
              <>
                <section className="tt-inv-page__section">
                  <div className="tt-inv-page__section-head">
                    <h2 className="tt-inv-page__section-title">{t('timeTrackingPage.invoices.createDialog.clientRequired')}</h2>
                  </div>
                  <div className="tt-inv-dialog__grid tt-inv-dialog__grid--2">
                    <div className="tt-inv-dialog__field">
                      <label id="tt-inv-create-client-lbl" className="tt-inv-dialog__label" htmlFor="tt-inv-create-client-btn">{t('timeTrackingPage.invoices.createDialog.clientRequired')}</label>
                      <SearchableSelect<TimeManagerClientRow> className="tsp-srch tt-inv-dialog-searchable" buttonClassName="tsp-srch__btn tt-inv-dialog-searchable__btn" buttonId="tt-inv-create-client-btn" portalDropdown portalZIndex={12050} portalMinWidth={400} placeholder={clientsErr ? t('timeTrackingPage.invoices.createDialog.clientsLoadError') : clientsForCreate.length === 0 ? t('timeTrackingPage.invoices.createDialog.clientsLoading') : t('timeTrackingPage.invoices.createDialog.selectClient')} emptyListText={t('timeTrackingPage.common.noClients')} noMatchText={t('timeTrackingPage.common.clientNotFound')} value={createClientId} items={clientsForCreate} getOptionValue={(c) => c.id} getOptionLabel={(c) => c.name} getSearchText={(c) => `${c.name} ${c.id}`.trim()} onSelect={(c) => {
                        setCreateClientId(c.id);
                        setCreateProjectId('');
                      }} disabled={Boolean(clientsErr) || clientsForCreate.length === 0} aria-labelledby="tt-inv-create-client-lbl" />
                    </div>
                    <div className="tt-inv-dialog__field">
                      <label id="tt-inv-create-project-lbl" className="tt-inv-dialog__label" htmlFor="tt-inv-create-project-btn">{t('timeTrackingPage.invoices.createDialog.project')}</label>
                      <SearchableSelect<TimeManagerClientProjectRow> className="tsp-srch tt-inv-dialog-searchable" buttonClassName="tsp-srch__btn tt-inv-dialog-searchable__btn" buttonId="tt-inv-create-project-btn" portalDropdown portalZIndex={12050} portalMinWidth={560} placeholder={!createClientId ? t('timeTrackingPage.common.selectClientFirst') : projects.length === 0 ? t('timeTrackingPage.common.noProjects') : t('timeTrackingPage.invoices.createDialog.selectProject')} emptyListText={t('timeTrackingPage.common.noProjects')} noMatchText={t('timeTrackingPage.common.projectNotFound')} value={createProjectId} items={projects} getOptionValue={(p) => p.id} getOptionLabel={(p) => {
                        const base = p.code ? `${p.name} (${p.code})` : p.name;
                        return projectSkipsPartnerInvoiceConfirmation(p)
                          ? `${base} — ${t('timeTrackingPage.projects.modal.skipPartnerInvoiceConfirmation')}`
                          : base;
                      }} getSearchText={(p) => `${p.name} ${p.code ?? ''} ${p.id}`.trim()} onSelect={(p) => setCreateProjectId(p.id)} disabled={!createClientId} aria-labelledby="tt-inv-create-project-lbl" />
                    </div>
                  </div>
                  {showSkipPartnerToggle ? (
                    <div className="tt-inv-dialog__field" style={{ marginTop: '0.85rem' }}>
                      <label className="tt-ios-toggle-row">
                        <span className="tt-ios-toggle-row__text">
                          {t('timeTrackingPage.projects.modal.skipPartnerInvoiceConfirmation')}
                        </span>
                        <span className="tt-ios-toggle">
                          <input
                            type="checkbox"
                            className="tt-ios-toggle__input"
                            checked={selectedProjectSkipsPartner}
                            onChange={(e) => void onToggleSkipPartnerInvoice(e.target.checked)}
                            disabled={skipPartnerSaving || createBusy}
                            aria-describedby="tt-inv-skip-partner-hint"
                          />
                          <span className="tt-ios-toggle__slider" aria-hidden />
                        </span>
                      </label>
                      <p id="tt-inv-skip-partner-hint" className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                        {selectedProjectSkipsPartner
                          ? t('timeTrackingPage.invoices.createDialog.skipPartnerProjectHint')
                          : selectedProjectHasConfirmed
                            ? t('timeTrackingPage.projects.modal.skipPartnerInvoiceConfirmationHint')
                            : t('timeTrackingPage.invoices.createDialog.skipPartnerToggleNeed')}
                      </p>
                      {selectedProjectSkipsPartner ? null : (
                        <label className="tt-ios-toggle-row" style={{ marginTop: '0.75rem' }}>
                          <span className="tt-ios-toggle-row__text">
                            {t('timeTrackingPage.invoices.createDialog.oneOffSkipPartner')}
                          </span>
                          <span className="tt-ios-toggle">
                            <input
                              type="checkbox"
                              className="tt-ios-toggle__input"
                              checked={oneOffSkipPartner}
                              onChange={(e) => setOneOffSkipPartner(e.target.checked)}
                              disabled={createBusy}
                              aria-describedby="tt-inv-one-off-skip-hint"
                            />
                            <span className="tt-ios-toggle__slider" aria-hidden />
                          </span>
                        </label>
                      )}
                      {selectedProjectSkipsPartner ? null : (
                        <p id="tt-inv-one-off-skip-hint" className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                          {t('timeTrackingPage.invoices.createDialog.oneOffSkipPartnerHint')}
                        </p>
                      )}
                    </div>
                  ) : null}
                  {createProjectId && !customBilledEnabled ? (
                    <div className="tt-inv-dialog__field" style={{ marginTop: '0.85rem' }}>
                      <label className="tt-ios-toggle-row">
                        <span className="tt-ios-toggle-row__text">
                          {t('timeTrackingPage.invoices.createDialog.extraFixedFee')}
                        </span>
                        <span className="tt-ios-toggle">
                          <input
                            type="checkbox"
                            className="tt-ios-toggle__input"
                            checked={includeExtraFee}
                            onChange={(e) => setIncludeExtraFee(e.target.checked)}
                            disabled={createBusy}
                          />
                          <span className="tt-ios-toggle__slider" aria-hidden />
                        </span>
                      </label>
                      <p className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                        {t('timeTrackingPage.invoices.createDialog.extraFixedFeeHint')}
                      </p>
                      {includeExtraFee ? (
                        <div className="tt-inv-dialog__grid tt-inv-dialog__grid--2" style={{ marginTop: '0.65rem' }}>
                          <div className="tt-inv-dialog__field">
                            <label className="tt-inv-dialog__label" htmlFor="tt-inv-extra-fee">
                              {t('timeTrackingPage.invoices.createDialog.extraFixedFeeAmount')}
                              {invoiceCurrency ? ` (${invoiceCurrency})` : ''}
                            </label>
                            <input
                              id="tt-inv-extra-fee"
                              type="text"
                              inputMode="decimal"
                              className="tt-inv-dialog__control"
                              value={extraFeeAmount}
                              onChange={(e) => setExtraFeeAmount(e.target.value)}
                              disabled={createBusy}
                            />
                          </div>
                          <div className="tt-inv-dialog__field">
                            <label className="tt-inv-dialog__label" htmlFor="tt-inv-extra-fee-desc">
                              {t('timeTrackingPage.invoices.createDialog.extraFixedFeeDescription')}
                            </label>
                            <input
                              id="tt-inv-extra-fee-desc"
                              type="text"
                              className="tt-inv-dialog__control"
                              value={extraFeeDesc}
                              placeholder={t('timeTrackingPage.projects.modal.extraFixedFeeDescriptionPlaceholder')}
                              onChange={(e) => setExtraFeeDesc(e.target.value)}
                              disabled={createBusy}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>

                <section className="tt-inv-page__section">
                  <div className="tt-inv-page__section-head">
                    <h2 className="tt-inv-page__section-title">{t('timeTrackingPage.invoices.createDialog.issueDate')}</h2>
                  </div>
                  <div className="tt-inv-date-row">
                    <div className="tt-inv-dialog__field">
                      <span id="tt-inv-issue-date-lbl" className="tt-inv-dialog__label">{t('timeTrackingPage.invoices.createDialog.issueDate')}</span>
                      <DatePicker id="tt-inv-issue-date" className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={issueDate} max={dueDate || undefined} onChange={(iso) => setIssueDate(iso)} portal portalZIndex={12100} emptyLabel={t('timeTrackingPage.invoices.filters.dateEmpty')} title={t('timeTrackingPage.invoices.createDialog.issueDate')} showChevron aria-labelledby="tt-inv-issue-date-lbl" />
                    </div>
                    <InvoiceDueDayCalculator issueDate={issueDate} dueDate={dueDate} onDueDateChange={setDueDate} />
                    <div className="tt-inv-dialog__field">
                      <span id="tt-inv-due-date-lbl" className="tt-inv-dialog__label">{t('timeTrackingPage.invoices.createDialog.dueDate')}</span>
                      <DatePicker id="tt-inv-due-date" className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={dueDate} min={issueDate || undefined} onChange={(iso) => setDueDate(iso)} portal portalZIndex={12100} emptyLabel={t('timeTrackingPage.invoices.filters.dateEmpty')} title={t('timeTrackingPage.invoices.createDialog.dueDate')} showChevron aria-labelledby="tt-inv-due-date-lbl" />
                    </div>
                  </div>
                  <div className="tt-inv-dialog__grid tt-inv-dialog__grid--2" style={{ marginTop: '0.75rem' }}>
                    <div className="tt-inv-dialog__field">
                      <label className="tt-inv-dialog__label" htmlFor="tt-inv-create-number">{t('timeTrackingPage.invoices.createDialog.invoiceNumber')}</label>
                      <input
                        id="tt-inv-create-number"
                        type="text"
                        className="tt-inv-dialog__control"
                        value={createInvoiceNumber}
                        onChange={(e) => setCreateInvoiceNumber(e.target.value)}
                        placeholder={t('timeTrackingPage.invoices.createDialog.invoiceNumberPlaceholder')}
                        maxLength={64}
                        autoComplete="off"
                        disabled={createBusy}
                      />
                      <p className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                        {t('timeTrackingPage.invoices.createDialog.invoiceNumberHint')}
                      </p>
                    </div>
                  </div>
                </section>

                {(createClientId && createProjectId) ? (
                  <section className="tt-inv-page__section">
                    <div className="tt-inv-page__section-head">
                      <h2 className="tt-inv-page__section-title">{t('timeTrackingPage.invoices.createDialog.customBilledToggle')}</h2>
                    </div>
                    <label className="tt-ios-toggle-row">
                      <span className="tt-ios-toggle-row__text">
                        {t('timeTrackingPage.invoices.createDialog.customBilledToggle')}
                      </span>
                      <span className="tt-ios-toggle">
                        <input
                          type="checkbox"
                          className="tt-ios-toggle__input"
                          checked={customBilledEnabled}
                          onChange={(e) => enableCustomBilled(e.target.checked)}
                          disabled={createBusy}
                        />
                        <span className="tt-ios-toggle__slider" aria-hidden />
                      </span>
                    </label>
                    <p className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                      {t('timeTrackingPage.invoices.createDialog.customBilledHint')}
                    </p>
                    {selTime.size > 0 ? (
                      <p className="tt-inv-page__section-desc">
                        {t('timeTrackingPage.invoices.createDialog.customBilledWorkedTime').replace(
                          '{amount}',
                          fmtMoney(workedTimeTotal, workedTimeCurrency, locale),
                        )}
                      </p>
                    ) : null}
                    {selExp.size > 0 ? (
                      <p className="tt-inv-page__section-desc">
                        {t('timeTrackingPage.invoices.createDialog.customBilledWorkedExpenses').replace(
                          '{amount}',
                          fmtMoney(workedExpUsdTotal, 'USD', locale),
                        )}
                      </p>
                    ) : null}
                    {customBilledEnabled ? (
                      <div className="tt-inv-custom-billed" style={{ marginTop: '0.75rem' }}>
                        <div className="tt-inv-dialog__field" style={{ maxWidth: '12rem' }}>
                          <label className="tt-inv-dialog__label" htmlFor="tt-inv-custom-billed-ccy">
                            {t('timeTrackingPage.invoices.createDialog.customBilledCurrency')}
                          </label>
                          <select
                            id="tt-inv-custom-billed-ccy"
                            className="tt-inv-dialog__control"
                            value={customBilledCurrency}
                            disabled={createBusy}
                            onChange={(e) => {
                              const next = e.target.value;
                              setCustomBilledCurrency(
                                TIME_TRACKING_PROJECT_CURRENCIES.includes(next as TimeManagerProjectCurrency)
                                  ? (next as TimeManagerProjectCurrency)
                                  : 'USD',
                              );
                            }}
                          >
                            {TIME_TRACKING_PROJECT_CURRENCIES.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>

                        <div className="tt-inv-custom-billed__lines" role="list">
                          {customBilledLines.map((ln, idx) => (
                            <div key={ln.key} className="tt-inv-custom-billed__line" role="listitem">
                              <span className="tt-inv-custom-billed__no" aria-hidden>{idx + 1}</span>
                              <div className="tt-inv-dialog__field tt-inv-custom-billed__desc">
                                <label className="tt-inv-dialog__label" htmlFor={`tt-inv-custom-billed-desc-${ln.key}`}>
                                  {t('timeTrackingPage.invoices.createDialog.customBilledDescription')}
                                </label>
                                <input
                                  id={`tt-inv-custom-billed-desc-${ln.key}`}
                                  type="text"
                                  className="tt-inv-dialog__control"
                                  value={ln.description}
                                  onChange={(e) => {
                                    const value = e.target.value;
                                    setCustomBilledLines((prev) => prev.map((row) => (
                                      row.key === ln.key ? { ...row, description: value } : row
                                    )));
                                  }}
                                  disabled={createBusy}
                                />
                              </div>
                              <div className="tt-inv-dialog__field tt-inv-custom-billed__amt">
                                <label className="tt-inv-dialog__label" htmlFor={`tt-inv-custom-billed-amt-${ln.key}`}>
                                  {t('timeTrackingPage.invoices.createDialog.customBilledLineAmount')}
                                </label>
                                <input
                                  id={`tt-inv-custom-billed-amt-${ln.key}`}
                                  type="text"
                                  inputMode="decimal"
                                  className="tt-inv-dialog__control"
                                  value={ln.amount}
                                  onChange={(e) => {
                                    const value = e.target.value;
                                    setCustomBilledLines((prev) => prev.map((row) => (
                                      row.key === ln.key ? { ...row, amount: value } : row
                                    )));
                                  }}
                                  disabled={createBusy}
                                />
                              </div>
                              {customBilledLines.length > 1 ? (
                                <button
                                  type="button"
                                  className="tt-inv-custom-billed__remove"
                                  disabled={createBusy}
                                  aria-label={t('timeTrackingPage.invoices.createDialog.customBilledRemoveLine')}
                                  onClick={() => setCustomBilledLines((prev) => prev.filter((row) => row.key !== ln.key))}
                                >
                                  ×
                                </button>
                              ) : <span className="tt-inv-custom-billed__remove-spacer" aria-hidden />}
                            </div>
                          ))}
                        </div>

                        <div className="tt-inv-custom-billed__footer">
                          <button
                            type="button"
                            className="tt-inv-custom-billed__add"
                            disabled={createBusy || customBilledLines.length >= 20}
                            onClick={() => setCustomBilledLines((prev) => [
                              ...prev,
                              { key: newBilledLineKey(), amount: '', description: '' },
                            ])}
                          >
                            {t('timeTrackingPage.invoices.createDialog.customBilledAddLine')}
                          </button>
                          {selExp.size > 0 ? (
                            <>
                              <p className="tt-inv-custom-billed__total tt-inv-custom-billed__total--part">
                                <span>{t('timeTrackingPage.invoices.createDialog.customBilledServicesSum')}</span>
                                <span>{Number.isFinite(customBilledTotal) ? formatBilledAmountDisplay(customBilledTotal, customBilledCurrency) : '—'}</span>
                              </p>
                              <p className="tt-inv-custom-billed__total tt-inv-custom-billed__total--part">
                                <span>{t('timeTrackingPage.invoices.createDialog.customBilledExpensesLine').replace('{count}', String(selExp.size))}</span>
                                <span>{Number.isFinite(customExpensesInCcy) ? formatBilledAmountDisplay(customExpensesInCcy, customBilledCurrency) : '—'}</span>
                              </p>
                            </>
                          ) : null}
                          <p className="tt-inv-custom-billed__total">
                            <span>{t('timeTrackingPage.invoices.createDialog.customBilledAmount')}</span>
                            <strong>
                              {Number.isFinite(customBilledTotal) && Number.isFinite(customExpensesInCcy)
                                ? formatBilledAmountDisplay(Math.round((customBilledTotal + customExpensesInCcy) * 100) / 100, customBilledCurrency)
                                : '—'}
                            </strong>
                          </p>
                          {customExpLoading ? (
                            <p className="tt-inv-page__section-desc" role="status">{t('timeTrackingPage.invoices.createDialog.customBilledExpensesLoading')}</p>
                          ) : (createProjectId && unbilledExp.length === 0 ? (
                            <p className="tt-inv-page__section-desc">{t('timeTrackingPage.invoices.createDialog.customBilledExpensesNone')}</p>
                          ) : null)}
                        </div>

                        <p className="tt-inv-page__section-desc" style={{ margin: 0 }} role="status">
                          {customBilledFxLoading
                            ? t('timeTrackingPage.invoices.createDialog.customBilledFxLoading')
                            : customBilledFxError
                              ? customBilledFxError
                              : (customBilledFxHint ?? t('timeTrackingPage.invoices.createDialog.customBilledFxRule')
                                .replace('{currency}', effectiveInvoiceCurrency)
                                .replace('{date}', (customBilledFxRateDate ?? '').split('-').reverse().join('.') || '—'))}
                        </p>
                      </div>
                    ) : null}
                  </section>
                ) : null}

                <section className="tt-inv-page__section tt-inv-page__section--soft">
                  <div className="tt-inv-page__section-head">
                    <div>
                      <h2 className="tt-inv-page__section-title">{t('timeTrackingPage.invoices.createDialog.unbilledSectionTitle')}</h2>
                      <p className="tt-inv-page__section-desc">
                        {t('timeTrackingPage.invoices.createDialog.unbilledReimbursableNote')}
                      </p>
                    </div>
                  </div>
                  <div className="tt-inv-dialog__period-bar">
                    <div className="tt-inv-dialog__field">
                      <span id="tt-inv-unbill-from-lbl" className="tt-inv-dialog__label">{t('timeTrackingPage.invoices.createDialog.fromLabel')}</span>
                      <DatePicker id="tt-inv-unbill-from" className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={unbilledFrom} max={unbilledTo || undefined} onChange={unbilledPeriodEditable ? (iso) => setUnbilledFrom(iso) : () => { }} disabled={!unbilledPeriodEditable} portal portalZIndex={12100} emptyLabel={t('timeTrackingPage.invoices.filters.dateEmpty')} title={t('timeTrackingPage.invoices.createDialog.unbilledFrom')} showChevron aria-labelledby="tt-inv-unbill-from-lbl" />
                    </div>
                    <div className="tt-inv-dialog__field">
                      <span id="tt-inv-unbill-to-lbl" className="tt-inv-dialog__label">{t('timeTrackingPage.invoices.createDialog.toLabel')}</span>
                      <DatePicker id="tt-inv-unbill-to" className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={unbilledTo} min={unbilledFrom || undefined} onChange={unbilledPeriodEditable ? (iso) => setUnbilledTo(iso) : () => { }} disabled={!unbilledPeriodEditable} portal portalZIndex={12100} emptyLabel={t('timeTrackingPage.invoices.filters.dateEmpty')} title={t('timeTrackingPage.invoices.createDialog.unbilledTo')} showChevron aria-labelledby="tt-inv-unbill-to-lbl" />
                    </div>
                    <div className="tt-inv-dialog__period-action">
                      <div className="tt-reports__period-dropdown-wrap" ref={unbilledPeriodDropdownRef}>
                        <button
                          type="button"
                          className="tt-reports__btn tt-reports__btn--outline tt-reports__btn--dropdown"
                          onClick={() => unbilledPeriodEditable && setUnbilledPeriodDropdown((v) => !v)}
                          aria-expanded={unbilledPeriodDropdown}
                          disabled={!unbilledPeriodEditable}
                          title={t('timeTrackingPage.invoices.createDialog.periodPresetTitle')}
                        >
                          {ttReportPeriodLabel(unbilledPeriodGranularity, t)}
                          {' '}
                          <IcoChevDown />
                        </button>
                        {unbilledPeriodDropdown && unbilledPeriodEditable ? (
                          <div className="tt-reports__period-dropdown" role="listbox">
                            {PERIOD_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                role="option"
                                aria-selected={unbilledPeriodGranularity === opt.id}
                                className={`tt-reports__period-opt${unbilledPeriodGranularity === opt.id ? ' tt-reports__period-opt--active' : ''}`}
                                onClick={() => applyUnbilledPeriodPreset(opt.id)}
                              >
                                {ttReportPeriodLabel(opt.id, t)}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <button type="button" className="tt-reports__btn tt-reports__btn--outline tt-reports__btn--icon" onClick={() => void loadUnbilled()} disabled={unbilledLoading || !createProjectId} title={!createProjectId ? t('timeTrackingPage.invoices.createDialog.selectProjectFirst') : t('timeTrackingPage.invoices.createDialog.loadUnbilledTitle')}>
                        <IcoRefresh />
                        {unbilledLoading ? t('timeTrackingPage.common.loading') : t('timeTrackingPage.invoices.createDialog.loadUnbilled')}
                      </button>
                    </div>
                  </div>
                </section>

                {unpaidExpensesBlockReason ? (
                  <section className="tt-inv-page__section tt-inv-dialog__partner-gate" role="alert">
                    <p className="tt-inv-page__section-desc" style={{ marginBottom: '0.75rem', whiteSpace: 'pre-wrap' }}>{unpaidExpensesBlockReason}</p>
                    <p style={{ margin: 0 }} className="tt-inv-page__section-desc">
                      <Link className="tt-inv-dialog__partner-gate-link" to={routes.expenses}>
                        {t('timeTrackingPage.invoices.createDialog.openExpensesLink')}
                      </Link>
                    </p>
                  </section>
                ) : null}

                {unbilledPartnerBlockReason ? (
                  <section className="tt-inv-page__section tt-inv-dialog__partner-gate" role="alert">
                    <p className="tt-inv-page__section-desc" style={{ marginBottom: '0.75rem', whiteSpace: 'pre-wrap' }}>{unbilledPartnerBlockReason}</p>
                    <p style={{ margin: 0 }} className="tt-inv-page__section-desc">
                      <Link className="tt-inv-dialog__partner-gate-link" to={`${routes.timeTracking}?tab=reports`}>{t('timeTrackingPage.invoices.createDialog.openReportsLink')}</Link>
                      {createProjectId.trim() !== '' ? (
                        <>
                          {' '}·{' '}
                          <Link className="tt-inv-dialog__partner-gate-link" to={getProjectDetailUrl(createProjectId.trim())}>
                            {t('timeTrackingPage.invoices.empty.projectCardLink')}
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </section>
                ) : null}

                {unbilledTime.length > 0 && (
                  <section className="tt-inv-page__section">
                    <div className={`tt-inv-page__section-head${timeTableOpen ? '' : ' tt-inv-page__section-head--collapsed'}`}>
                      <h2 className="tt-inv-page__section-title" id="tt-inv-time-table-title">
                        {t('timeTrackingPage.invoices.createDialog.timeSection').replace('{count}', String(unbilledTime.length))}
                      </h2>
                      <button
                        type="button"
                        className="tt-inv-page__section-toggle"
                        aria-expanded={timeTableOpen}
                        aria-controls="tt-inv-time-table"
                        onClick={() => setTimeTableOpen((open) => !open)}
                      >
                        {timeTableOpen
                          ? t('timeTrackingPage.invoices.createDialog.hideTimeTable')
                          : t('timeTrackingPage.invoices.createDialog.showTimeTable')}
                      </button>
                    </div>
                    <div id="tt-inv-time-table" className="tt-reports__table-wrap tt-inv-page__table-wrap" role="region" aria-labelledby="tt-inv-time-table-title" hidden={!timeTableOpen}>
                      <table className="tt-inv-mini">
                        <thead>
                          <tr>
                            <th scope="col">
                              <input ref={timeSelectAllRef} type="checkbox" aria-label={t('timeTrackingPage.invoices.createDialog.timeSelectAll')} checked={unbilledTime.length > 0 && unbilledTime.every((x) => selTime.has(x.id))} onChange={() => {
                                setSelTime((prev) => {
                                  const ids = unbilledTime.map((x) => x.id);
                                  const allOn = ids.length > 0 && ids.every((id) => prev.has(id));
                                  if (allOn) {
                                    const n = new Set(prev);
                                    ids.forEach((id) => n.delete(id));
                                    return n;
                                  }
                                  return new Set([...prev, ...ids]);
                                });
                              }} />
                            </th>
                            <th>{t('timeTrackingPage.invoices.createDialog.date')}</th>
                            <th title={t('timeTrackingPage.invoices.createDialog.durationTitle')}>{t('timeTrackingPage.invoices.createDialog.duration')}</th>
                            <th title={t('timeTrackingPage.invoices.createDialog.hoursTitle')}>{t('timeTrackingPage.invoices.createDialog.hours')}</th>
                            <th>{t('timeTrackingPage.invoices.createDialog.amount')}</th>
                            <th>{t('timeTrackingPage.invoices.createDialog.description')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unbilledTime.map((x) => {
                            const seconds = typeof x.durationSeconds === 'number' && Number.isFinite(x.durationSeconds)
                              ? x.durationSeconds
                              : Math.round(Number(x.hours) * 3600);
                            return (
                              <tr key={x.id}>
                                <td>
                                  <input type="checkbox" checked={selTime.has(x.id)} onChange={() => setSelTime((prev) => {
                                    const n = new Set(prev);
                                    if (n.has(x.id))
                                      n.delete(x.id);
                                    else
                                      n.add(x.id);
                                    return n;
                                  })} />
                                </td>
                                <td>{x.workDate}</td>
                                <td>{formatHM(seconds)}</td>
                                <td>{Number(x.hours).toFixed(2)}</td>
                                <td>{fmtMoney(x.billableAmount, x.currency, locale)}{x.packageCovered ? ` (${t('timeTrackingPage.invoices.createDialog.packageCovered')})` : ''}</td>
                                <td>{invoiceDescriptionWithTask(x.description) || '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {unbilledExp.length > 0 && (
                  <section className="tt-inv-page__section">
                    <div className="tt-inv-page__section-head">
                      <h2 className="tt-inv-page__section-title">{t('timeTrackingPage.invoices.createDialog.expensesSection').replace('{count}', String(unbilledExp.length))}</h2>
                    </div>
                    <div className="tt-reports__table-wrap tt-inv-page__table-wrap">
                      <table className="tt-inv-mini">
                        <thead>
                          <tr>
                            <th scope="col">
                              <input ref={expSelectAllRef} type="checkbox" aria-label={t('timeTrackingPage.invoices.createDialog.expSelectAll')} checked={unbilledExp.length > 0 && unbilledExp.every((x) => selExp.has(x.id))} onChange={() => {
                                setSelExp((prev) => {
                                  const ids = unbilledExp.map((x) => x.id);
                                  const allOn = ids.length > 0 && ids.every((id) => prev.has(id));
                                  if (allOn) {
                                    const n = new Set(prev);
                                    ids.forEach((id) => n.delete(id));
                                    return n;
                                  }
                                  return new Set([...prev, ...ids]);
                                });
                              }} />
                            </th>
                            <th>{t('timeTrackingPage.invoices.createDialog.date')}</th>
                            <th>{t('timeTrackingPage.invoices.createDialog.expAmountUsd')}</th>
                            <th>{t('timeTrackingPage.invoices.createDialog.expStatus')}</th>
                            <th>{t('timeTrackingPage.invoices.createDialog.description')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unbilledExp.map((x) => (
                            <tr key={x.id}>
                              <td>
                                <input type="checkbox" checked={selExp.has(x.id)} onChange={() => setSelExp((prev) => {
                                  const n = new Set(prev);
                                  if (n.has(x.id))
                                    n.delete(x.id);
                                  else
                                    n.add(x.id);
                                  return n;
                                })} />
                              </td>
                              <td>{String(x.expenseDate)}</td>
                              <td>{fmtMoney(x.equivalentAmount, 'USD', locale)}</td>
                              <td>{x.status}</td>
                              <td>{x.description ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
