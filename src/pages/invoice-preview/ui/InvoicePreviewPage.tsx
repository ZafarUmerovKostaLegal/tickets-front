import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { getInvoiceCreateUrl, getInvoiceDetailUrl } from '@shared/config';
import { AppBackButton, AppHomeLogo, AppPageSettings, SearchableSelect, useAppToast } from '@shared/ui';
import { getInvoice, loadFirmBankingProfiles, patchInvoice, pickFirmBankingProfileForCurrency } from '@entities/time-tracking/api';
import {
    readInvoicePreviewSession,
    writeInvoicePreviewSession,
} from '@entities/time-tracking/model/invoicePreviewSession';
import { firmBankingToLegalOverrides, applyFirmBankingProfileToLegalOverrides, profileDisplayTitle, type FirmBankingProfile } from '@entities/time-tracking/lib/firmBankingDetailsStorage';
import type { InvoiceCoverLetterModel } from '../lib/invoiceCoverLetterModel';
import { buildInvoiceCoverLetterModel } from '../lib/invoiceCoverLetterModel';
import { applyCoverLetterLanguage, type InvoiceCoverLanguage } from '../lib/invoiceCoverLetterI18n';
import { applyLinkedTaskNamesToTimeReportPack, billedAmountsFromTimeReport, emptyInvoiceTimeReportPack, ensureMehnatSeparatedPack, formatTimeReportAmount, mergeTimeReportPackPreferLiveExpenses, orderTimeReportSummarySlots, parseTimeReportAmountDisplay, timeReportPackHasContent, trimTrailingEmptyDetailSlots, type InvoiceTimeReportDetailRow, type InvoiceTimeReportPack, type InvoiceTimeReportSummaryRow } from '../lib/invoiceTimeReportModel';
import { buildInvoicePreviewExportBasename, triggerBrowserDownload } from '../lib/invoicePreviewDownload';
import { packCurrencyCode } from '../lib/invoicePreviewPackShared';
import { splitDetailRowsByMeasure, splitDetailRowsForPagedTimeReport, type TimeReportMeasure } from '../lib/invoiceTimeReportChunking';
import { INVOICE_EXPORT_PAGE_CSS } from '../lib/invoiceExportPageCss';
import { measureTimeReport } from '../lib/measureTimeReport';
import { type InvoiceLegalPageOverrides } from '../lib/invoiceLegalPageModel';
import { getLegalInvoiceLabels } from '../lib/invoiceLegalPageI18n';
import {
    applyCoverDocumentOverrides,
    buildInvoiceDocumentOverridesPayload,
    parseInvoiceDocumentOverrides,
    scrubStaleBillingPeriodDocumentOverrides,
    type InvoiceDocumentOverridesV1,
} from '../lib/invoiceDocumentOverrides';
import {
    buildInvoicePreviewPageSlots,
    expandIncludedPageKeysIfCompleteSubset,
    normalizeIncludedPageKeys,
    pageKindLabelForSlot,
    type InvoicePreviewPageKey,
} from '../lib/invoicePreviewPageSlots';
import { resolveInvoiceCoverLetterModel } from '../lib/resolveInvoiceCoverLetterModel';
import { reconcileWithIssuedInvoice, type IssuedInvoiceFacts } from '../lib/issuedInvoiceTotals';
import { alignExpenseSlotsToInvoiceLines, resolveInvoiceTimeReportPack, overlayExpenseAmountsFromRegistry } from '../lib/resolveInvoiceTimeReportPack';
import { getUsers } from '@entities/user';
import { systemInitialsForDisplayedCode } from '@entities/time-tracking/lib/reportEmployeeInitials';
import { alignCombinedReportToProjectCurrency, applyLinkedTaskNames, applyStoredUserInitials, linkedTaskHintsForInvoiceLines, type CombinedReportSnapshot } from '@pages/time-tracking/lib/combinedInvoice';
import { invoiceLineKindSlug, summarizeBilledOverrideLines } from '@pages/time-tracking/lib/invoicePageShared';
import { planCombinedReportPreviewPages } from '../lib/combinedReportPreviewPages';
import { InvoiceCoverLetter } from './InvoiceCoverLetter';
import { CombinedReportPage } from './CombinedReportPage';
import { InvoiceTimeReportPage } from './InvoiceTimeReportPage';
import { InvoiceLegalInvoicePage } from './InvoiceLegalInvoicePage';
import '@fontsource/carlito/400.css';
import '@fontsource/carlito/700.css';
import '@pages/time-tracking/ui/TimePageShell.css';
import './InvoicePreviewPage.css';
import './InvoicePreviewToolbar.css';
import { findShownHoursRateMismatches, repairSavedTimeReportRates } from '../lib/invoiceTimeReportRateFix';

type BarIconName = 'chevron' | 'sliders' | 'more' | 'edit' | 'check' | 'download';

function BarIcon({ name }: { name: BarIconName }) {
    const paths: Record<BarIconName, ReactNode> = {
        chevron: <path d="m6 9 6 6 6-6" />,
        sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
        more: <><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>,
        edit: <><path d="M4 20h4L19 9l-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></>,
        check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
        download: <><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
    };
    return (
      <svg className="tt-inv-bar__icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {paths[name]}
      </svg>
    );
}

function BarMenu({ label, icon, iconOnly = false, align = 'left', buttonClassName = '', disabled = false, children }: {
    label: ReactNode;
    icon?: BarIconName;
    iconOnly?: boolean;
    align?: 'left' | 'right';
    buttonClassName?: string;
    disabled?: boolean;
    children: (close: () => void) => ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!open)
            return undefined;
        const onDown = (event: PointerEvent) => {
            const target = event.target as Element | null;
            if (rootRef.current?.contains(target) || target?.closest?.('.tt-inv-preview__bank-dd-menu'))
                return;
            setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape')
                setOpen(false);
        };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);
    return (
      <div className="tt-inv-menu" ref={rootRef}>
        <button
          type="button"
          className={`tt-inv-bar__btn${iconOnly ? ' tt-inv-bar__btn--icon' : ''}${open ? ' is-open' : ''} ${buttonClassName}`.trim()}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={iconOnly && typeof label === 'string' ? label : undefined}
          title={iconOnly && typeof label === 'string' ? label : undefined}
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
        >
          {icon ? <BarIcon name={icon} /> : null}
          {iconOnly ? null : <span>{label}</span>}
          {iconOnly && icon ? null : <BarIcon name="chevron" />}
        </button>
        {open ? (
          <div className={`tt-inv-menu__pop tt-inv-menu__pop--${align}`} role="menu">
            {children(() => setOpen(false))}
          </div>
        ) : null}
      </div>
    );
}

const INV_PREVIEW_PAGE_BASE_PX = 794;

type InvoicePageSkeletonType = 'cover' | 'report' | 'invoice';
function InvoicePageSkeleton({ type }: { type: InvoicePageSkeletonType }) {
    return (
      <div className="tt-inv-skel-page" aria-hidden="true">
        <div className="tt-inv-skel-cover__header">
          <span className="tt-inv-skel-b tt-inv-skel-cover__logo"/>
          <div className="tt-inv-skel-cover__addr">
            {[90, 70, 80, 65].map((w, i) => (
              <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${i * 0.05}s` }}/>
            ))}
          </div>
        </div>

        {type === 'cover' && (
          <>
            <span className="tt-inv-skel-b tt-inv-skel-cover__date" style={{ animationDelay: '0.05s' }}/>
            <div className="tt-inv-skel-cover__block">
              {[120, 90].map((w, i) => (
                <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${0.08 + i * 0.04}s` }}/>
              ))}
            </div>
            <div className="tt-inv-skel-cover__block">
              {[100, 80].map((w, i) => (
                <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${0.14 + i * 0.04}s` }}/>
              ))}
            </div>
            <div className="tt-inv-skel-cover__block" style={{ marginTop: 8 }}>
              {[160, 440, 380].map((w, i) => (
                <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${0.2 + i * 0.04}s` }}/>
              ))}
            </div>
            <div className="tt-inv-skel-cover__block" style={{ marginTop: 16 }}>
              {[90].map((w, i) => (
                <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${0.3 + i * 0.04}s` }}/>
              ))}
            </div>
            <div className="tt-inv-skel-cover__block" style={{ marginTop: 32 }}>
              {[130, 60].map((w, i) => (
                <span key={i} className="tt-inv-skel-b tt-inv-skel-cover__line" style={{ width: w, animationDelay: `${0.36 + i * 0.04}s` }}/>
              ))}
            </div>
          </>
        )}

        {(type === 'report' || type === 'invoice') && (
          <>
            <div style={{ marginTop: 28 }}>
              <div className="tt-inv-skel-table__head tt-inv-skel-b" style={{ animationDelay: '0.04s' }}>
                {[60, 40, 120, 180, 55, 60, 70].map((w, i) => (
                  <span key={i} className="tt-inv-skel-table__head-cell" style={{ width: w }}/>
                ))}
              </div>
              {Array.from({ length: type === 'report' ? 12 : 5 }, (_, i) => (
                <div key={i} className="tt-inv-skel-table__row" style={{ animationDelay: `${0.04 + i * 0.03}s` }}>
                  {[60, 40, 120, 180, 55, 60, 70].map((w, j) => (
                    <span key={j} className="tt-inv-skel-b tt-inv-skel-table__cell" style={{ width: w, animationDelay: `${0.04 + i * 0.03 + j * 0.01}s` }}/>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
}
const SHEET_ZOOM_MIN = 50;
const SHEET_ZOOM_MAX = 250;
const SHEET_ZOOM_STEP = 10;

function fallbackCoverModel(): InvoiceCoverLetterModel {
    const iso = new Date().toISOString().slice(0, 10);
    return buildInvoiceCoverLetterModel({
        issueDateIso: iso,
        clientName: 'Company Name',
        clientAddress: null,
        contactName: null,
        totalAmount: null,
        currency: 'EUR',
    });
}

function globalDetailRowOffset(chunks: InvoiceTimeReportDetailRow[][], chunkIndex: number): number {
    let offset = 0;
    for (let c = 0; c < chunkIndex; c += 1)
        offset += chunks[c]?.length ?? 0;
    return offset;
}

async function captureCombinedReportPages(report: CombinedReportSnapshot | null | undefined): Promise<Uint8Array[] | null> {
    if (!report)
        return null;
    try {
        const { rasterizeCombinedReportPages } = await import('../lib/rasterizeCombinedReportPage');
        return await rasterizeCombinedReportPages(report);
    }
    catch {
        return null;
    }
}

export function InvoicePreviewPage() {
    const { pushToast } = useAppToast();
    const location = useLocation();
    const [downloadBusy, setDownloadBusy] = useState<'word' | 'pdf' | 'page' | null>(null);
    const [exportPlan, setExportPlan] = useState<number[] | 'measure' | null>(null);
    const exportHostRef = useRef<HTMLDivElement | null>(null);
    const [saveBusy, setSaveBusy] = useState(false);
    const [docLoaded, setDocLoaded] = useState(false);
    const [saveState, setSaveState] = useState<{ kind: 'idle' | 'saving' | 'saved' | 'error'; at?: Date }>({ kind: 'idle' });
    const session = useMemo(
        () => readInvoicePreviewSession(),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read stored session on navigation
        [location.key, location.pathname],
    );
    const [coverModel, setCoverModel] = useState<InvoiceCoverLetterModel | null>(null);
    const [editMode, setEditMode] = useState(false);
    const [legalOverrides, setLegalOverrides] = useState<InvoiceLegalPageOverrides>(() => firmBankingToLegalOverrides());
    const [bankProfiles, setBankProfiles] = useState<FirmBankingProfile[]>([]);
    const [selectedBankProfileId, setSelectedBankProfileId] = useState<string>('');
    const userPickedBankRef = useRef(false);
    const pendingDocOverridesRef = useRef<InvoiceDocumentOverridesV1 | null>(null);
    const skipNextAutosaveRef = useRef(true);
    const dirtyRef = useRef(0);
    const packEditedRef = useRef(false);
    const savedRef = useRef(0);
    const [dirtyTick, setDirtyTick] = useState(0);
    const includedPagesHydratedRef = useRef(false);
    const prevTrChunkCountRef = useRef(0);
    const [invoiceStatus, setInvoiceStatus] = useState<string | null>(null);
    const [includedPageKeys, setIncludedPageKeys] = useState<Set<InvoicePreviewPageKey> | null>(null);
    const [timeReportPack, setTimeReportPack] = useState<InvoiceTimeReportPack | null>(null);
    const [showInitiatorName, setShowInitiatorName] = useState(false);
    const [combinedReport, setCombinedReport] = useState<CombinedReportSnapshot | null>(null);
    const coverModelRef = useRef(coverModel);
    coverModelRef.current = coverModel;
    const timeReportPackRef = useRef(timeReportPack);
    timeReportPackRef.current = timeReportPack;
    const [existingBilledServices, setExistingBilledServices] = useState<{ amount: number; currency: string; expenses?: number } | null>(null);
    const [invoiceExpenses, setInvoiceExpenses] = useState<number | null>(null);
    const [issuedFacts, setIssuedFacts] = useState<IssuedInvoiceFacts | null>(null);
    const sheetStackRef = useRef<HTMLDivElement>(null);
    const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
    const [activePage, setActivePage] = useState(1);
    const [sheetZoomPct, setSheetZoomPct] = useState(100);

    useEffect(() => {
        let cancelled = false;
        void getUsers(true).then((users) => {
            if (cancelled)
                return;
            setCombinedReport((prev) => (prev ? applyStoredUserInitials(prev, users) : prev));
            setTimeReportPack((prev) => {
                if (!prev)
                    return prev;
                const mapCode = (code: string) => systemInitialsForDisplayedCode(code, users);
                let changed = false;
                const detailSlots = prev.detailSlots.map((row) => {
                    const initials = mapCode(row.initials);
                    if (initials === row.initials)
                        return row;
                    changed = true;
                    return { ...row, initials };
                });
                const summarySlots = prev.summarySlots.map((row) => {
                    const match = users.find((user) => (user.display_name ?? '').trim().toLowerCase() === row.name.trim().toLowerCase());
                    const initials = match?.initials?.trim()
                        ? match.initials.trim().toUpperCase()
                        : mapCode(row.initials);
                    if (initials === row.initials)
                        return row;
                    changed = true;
                    return { ...row, initials };
                });
                return changed ? { ...prev, detailSlots, summarySlots } : prev;
            });
        }).catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [timeReportPack, combinedReport]);

    const displayModel = useMemo(() => coverModel ?? fallbackCoverModel(), [coverModel]);

    const pagesZoomStyle = useMemo(() => ({
        zoom: `${sheetZoomPct}%`,
    } as CSSProperties), [sheetZoomPct]);

    const scrollToPage = useCallback((page: number) => {
        const root = sheetStackRef.current;
        const el = pageRefs.current[page - 1];
        if (!root || !el)
            return;
        const rootRect = root.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const nextTop = root.scrollTop + (elRect.top - rootRect.top) - 8;
        root.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
        setActivePage(page);
    }, []);

    const issueDateIso = useMemo(() => {
        if (session?.mode === 'existing')
            return session.meta.issueDateIso ?? coverModel?.issueDateIso ?? new Date().toISOString().slice(0, 10);
        if (session?.mode === 'create')
            return session.form.issueDate.slice(0, 10);
        return coverModel?.issueDateIso ?? new Date().toISOString().slice(0, 10);
    }, [session, coverModel?.issueDateIso]);

    const coverLanguage = displayModel.coverLanguage ?? 'ENG';

    const setCoverLanguage = useCallback((lang: InvoiceCoverLanguage) => {
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        const prevLabels = getLegalInvoiceLabels(coverLanguage);
        const period = coverModel?.servicesMonthYear ?? '';
        setCoverModel((prev) => applyCoverLetterLanguage(prev ?? fallbackCoverModel(), lang, issueDateIso));
        setLegalOverrides((prev) => {
            const service = prev.serviceDescriptionLine?.trim() ?? '';
            const disclaimer = prev.paymentDisclaimer?.trim() ?? '';
            const thanks = prev.thanksLine?.trim() ?? '';
            return {
                ...prev,
                serviceDescriptionLine: service && service !== prevLabels.serviceDescription(period)
                    ? prev.serviceDescriptionLine
                    : null,
                paymentDisclaimer: disclaimer && disclaimer !== prevLabels.paymentDisclaimer.trim()
                    ? prev.paymentDisclaimer
                    : null,
                thanksLine: thanks && thanks !== prevLabels.thanks.trim()
                    ? prev.thanksLine
                    : null,
            };
        });
    }, [coverLanguage, coverModel?.servicesMonthYear, issueDateIso]);

    const patchCoverModel = useCallback((patch: Partial<InvoiceCoverLetterModel>) => {
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setCoverModel((prev) => ({
            ...(prev ?? fallbackCoverModel()),
            ...patch,
        }));
    }, []);

    const patchLegalOverrides = useCallback((patch: Partial<InvoiceLegalPageOverrides>) => {
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setLegalOverrides((prev) => ({ ...prev, ...patch }));
    }, []);

    const applyBankProfile = useCallback((profile: FirmBankingProfile | null, opts?: { userInitiated?: boolean }) => {
        if (opts?.userInitiated) {
            userPickedBankRef.current = true;
            dirtyRef.current += 1;
            setDirtyTick(dirtyRef.current);
        }
        setSelectedBankProfileId(profile?.id ?? '');
        setLegalOverrides((prev) => applyFirmBankingProfileToLegalOverrides(prev, profile));
    }, []);

    const applyDocumentOverridesToState = useCallback((doc: InvoiceDocumentOverridesV1 | null | undefined, metaInvoiceNumber?: string | null) => {
        if (!doc)
            return;
        pendingDocOverridesRef.current = doc;
        skipNextAutosaveRef.current = true;
        setLegalOverrides((prev) => ({
            ...prev,
            ...(doc.legal ?? {}),
            invoiceNumber: (doc.legal?.invoiceNumber ?? metaInvoiceNumber ?? prev.invoiceNumber) || null,
        }));
        if (doc.cover) {
            setCoverModel((prev) => (prev ? applyCoverDocumentOverrides(prev, doc.cover, { trusted: doc.manual === true }) : prev));
        }
        setShowInitiatorName(doc.showServiceInitiatorName === true);
        setCombinedReport(doc.combinedReport ?? null);
    }, []);

    useEffect(() => {
        let cancelled = false;
        userPickedBankRef.current = false;
        savedRef.current = dirtyRef.current;
        packEditedRef.current = false;
        pendingDocOverridesRef.current = null;
        skipNextAutosaveRef.current = true;
        includedPagesHydratedRef.current = false;
        prevTrChunkCountRef.current = 0;
        setInvoiceStatus(null);
        setIncludedPageKeys(null);
        setTimeReportPack(null);
        setShowInitiatorName(false);
        setCombinedReport(null);
        setExistingBilledServices(null);
        setInvoiceExpenses(null);
        setIssuedFacts(null);
        setDocLoaded(false);
        setSaveState({ kind: 'idle' });
        setLegalOverrides(firmBankingToLegalOverrides());
        const sessionNow = readInvoicePreviewSession();
        void (async () => {
            const profiles = await loadFirmBankingProfiles({ migrateLocal: true });
            if (cancelled)
                return;
            setBankProfiles(profiles);

            let docFromApi: InvoiceDocumentOverridesV1 | null = null;
            let invoiceCurrency: string | null = null;
            let invoiceIssueDate: string | null = null;
            let invoiceLines: Awaited<ReturnType<typeof getInvoice>>['lines'] = [];
            let invoiceClientId = '';
            let invoiceProjectId = '';
            if (sessionNow?.mode === 'existing') {
                try {
                    const inv = await getInvoice(sessionNow.invoiceId, false);
                    invoiceLines = inv.lines ?? [];
                    invoiceClientId = inv.clientId ?? '';
                    invoiceProjectId = inv.projectId ?? '';
                    if (cancelled)
                        return;
                    setInvoiceStatus(String(inv.status ?? '').toLowerCase() || null);
                    invoiceCurrency = String(inv.currency ?? '').trim().toUpperCase() || null;
                    invoiceIssueDate = String(inv.issueDate ?? '').trim().slice(0, 10) || null;
                    const billedOverride = summarizeBilledOverrideLines(invoiceLines, invoiceCurrency);
                    setIssuedFacts({ currency: String(inv.currency ?? ''), totalAmount: Number(inv.totalAmount), taxAmount: Number(inv.taxAmount), lines: invoiceLines });
                    setInvoiceExpenses(Math.round(invoiceLines
                        .filter((ln) => invoiceLineKindSlug(ln) === 'expense')
                        .reduce((sum, ln) => sum + (Number(ln.lineTotal) || 0), 0) * 100) / 100);
                    if (billedOverride.isBilledOverride) {
                        const amount = Math.round(
                            billedOverride.visibleLines
                                .filter((ln) => invoiceLineKindSlug(ln) === 'manual')
                                .reduce((sum, ln) => sum + (Number(ln.lineTotal) || 0), 0) * 100,
                        ) / 100;
                        if (amount > 0) {
                            setExistingBilledServices({
                                amount,
                                currency: invoiceCurrency || billedOverride.workedCurrency || 'USD',
                                expenses: billedOverride.expensesAmount,
                            });
                        }
                    }
                    docFromApi = parseInvoiceDocumentOverrides(inv.documentOverrides);
                    if (
                        billedOverride.isBilledOverride
                        && billedOverride.visibleLines.length > 0
                        && !(docFromApi?.legal?.serviceLines && docFromApi.legal.serviceLines.length > 0)
                    ) {
                        const ccy = invoiceCurrency || billedOverride.workedCurrency || 'USD';
                        const serviceLines = billedOverride.visibleLines.filter((ln) => invoiceLineKindSlug(ln) === 'manual').map((ln) => ({
                            description: String(ln.description ?? '').trim() || 'Legal services',
                            amountFormatted: formatTimeReportAmount(Number(ln.lineTotal) || 0, ccy),
                        }));
                        docFromApi = {
                            ...(docFromApi ?? { v: 1 }),
                            v: 1,
                            legal: {
                                ...(docFromApi?.legal ?? {}),
                                serviceLines,
                                serviceDescriptionLine: serviceLines[0]?.description
                                    ?? docFromApi?.legal?.serviceDescriptionLine
                                    ?? null,
                            },
                        };
                    }
                    if (!docFromApi?.legal?.invoiceNumber && inv.invoiceNumber?.trim()) {
                        docFromApi = {
                            ...(docFromApi ?? { v: 1 }),
                            v: 1,
                            legal: {
                                ...(docFromApi?.legal ?? {}),
                                invoiceNumber: inv.invoiceNumber.trim(),
                            },
                        };
                    }
                }
                catch (e) {
                    console.error(e);
                    if (!cancelled) {
                        pushToast({
                            message: e instanceof Error ? e.message : 'Не удалось загрузить сохранённые правки счёта',
                            variant: 'warning',
                        });
                    }
                }
            }

            const docFromSession = parseInvoiceDocumentOverrides(sessionNow?.documentOverrides);
            const rawDoc = docFromApi ?? docFromSession;
            const periodIso = sessionNow?.mode === 'existing'
                ? (sessionNow.meta.billingPeriodTo || sessionNow.meta.billingPeriodFrom || null)
                : (sessionNow?.mode === 'create'
                    ? (sessionNow.meta.billingPeriodTo || sessionNow.meta.billingPeriodFrom
                        || sessionNow.form.unbilledTo || sessionNow.form.unbilledFrom || null)
                    : null);
            const issueIso = sessionNow?.mode === 'existing'
                ? (sessionNow.meta.issueDateIso ?? invoiceIssueDate ?? null)
                : (sessionNow?.mode === 'create' ? sessionNow.form.issueDate : null);
            let doc = issueIso
                ? scrubStaleBillingPeriodDocumentOverrides(rawDoc, {
                    issueDateIso: issueIso,
                    billingPeriodIso: periodIso,
                })
                : rawDoc;
            if (doc?.combinedReport && invoiceLines.length && !doc.manual) {
                const hints = await linkedTaskHintsForInvoiceLines(invoiceLines, invoiceClientId, invoiceProjectId);
                if (cancelled)
                    return;
                let combinedReport = hints.length
                    ? applyLinkedTaskNames(doc.combinedReport, hints)
                    : doc.combinedReport;
                combinedReport = await alignCombinedReportToProjectCurrency(combinedReport, invoiceLines);
                if (cancelled)
                    return;
                doc = { ...doc, combinedReport };
            }
            if (cancelled)
                return;

            if (doc) {
                applyDocumentOverridesToState(doc, sessionNow?.meta.invoiceNumber);
            }
            else if (sessionNow?.meta.invoiceNumber?.trim()) {
                skipNextAutosaveRef.current = true;
                setLegalOverrides((prev) => ({
                    ...prev,
                    invoiceNumber: sessionNow.meta.invoiceNumber,
                }));
            }

            const picked = pickFirmBankingProfileForCurrency(profiles, invoiceCurrency);
            const savedBank = Boolean(doc?.legal && (doc.legal.bankName?.trim() || doc.legal.accountNumber?.trim() || doc.legal.recipientName?.trim()));
            if (savedBank) {
                userPickedBankRef.current = true;
                if (picked)
                    setSelectedBankProfileId(picked.id);
            }
            else if (picked && !userPickedBankRef.current)
                applyBankProfile(picked);
        })().finally(() => {
            if (!cancelled)
                setDocLoaded(true);
        });
        return () => {
            cancelled = true;
        };
    }, [location.key, location.pathname, applyBankProfile, applyDocumentOverridesToState, pushToast]);

    useEffect(() => {
        if (!bankProfiles.length || !coverModel || userPickedBankRef.current)
            return;
        const currency = packCurrencyCode(coverModel);
        const picked = pickFirmBankingProfileForCurrency(bankProfiles, currency);
        if (!picked)
            return;
        const selected = bankProfiles.find((p) => p.id === selectedBankProfileId);
        const selectedCur = (selected?.accountCurrency ?? '').trim().toUpperCase();
        const needsSwitch = picked.id !== selectedBankProfileId
            || (Boolean(currency) && selectedCur !== currency);
        if (needsSwitch)
            applyBankProfile(picked);
    }, [coverModel, bankProfiles, selectedBankProfileId, applyBankProfile]);

    const persistPreviewEdits = useCallback(async (opts?: { silent?: boolean }) => {
        if (!session || !coverModel || !docLoaded)
            return false;
        const rawPack = timeReportPack ?? pendingDocOverridesRef.current?.timeReport ?? null;
        const pack = rawPack ? repairSavedTimeReportRates(rawPack) : null;
        let included: Iterable<InvoicePreviewPageKey> | null = includedPageKeys;
        if (pack) {
            const trChunks = splitDetailRowsForPagedTimeReport(pack.detailSlots);
            const slots = buildInvoicePreviewPageSlots(trChunks.length);
            included = expandIncludedPageKeysIfCompleteSubset(
                includedPageKeys ?? slots.map((s) => s.key),
                slots,
            );
        }
        const doc = buildInvoiceDocumentOverridesPayload({
            legal: legalOverrides,
            cover: coverModel,
            timeReport: pack,
            showServiceInitiatorName: showInitiatorName,
            combinedReport,
            includedPageKeys: included,
            persistIncludedPages: true,
        });
        const invNo = (legalOverrides.invoiceNumber ?? session.meta.invoiceNumber ?? '').trim();

        if (session.mode === 'create') {
            pendingDocOverridesRef.current = doc;
            writeInvoicePreviewSession({
                ...session,
                form: {
                    ...session.form,
                    ...(invNo ? { invoiceNumber: invNo } : { invoiceNumber: session.form.invoiceNumber }),
                },
                meta: {
                    ...session.meta,
                    ...(invNo ? { invoiceNumber: invNo } : {}),
                },
                documentOverrides: doc as unknown as Record<string, unknown>,
            });
            setSaveState({ kind: 'saved', at: new Date() });
            return true;
        }

        setSaveBusy(true);
        setSaveState({ kind: 'saving' });
        try {
            let status = invoiceStatus;
            if (!status) {
                try {
                    const inv = await getInvoice(session.invoiceId, false);
                    status = String(inv.status ?? '').toLowerCase() || null;
                    if (status)
                        setInvoiceStatus(status);
                }
                catch {
                    status = null;
                }
            }
            const body: Parameters<typeof patchInvoice>[1] = {
                documentOverrides: doc as unknown as Record<string, unknown>,
            };
            if (status === 'draft' && invNo)
                body.invoiceNumber = invNo;
            const updated = await patchInvoice(session.invoiceId, body);
            pendingDocOverridesRef.current = doc;
            setInvoiceStatus(String(updated.status ?? status ?? '').toLowerCase() || status);
            writeInvoicePreviewSession({
                v: 1,
                mode: 'existing',
                invoiceId: session.invoiceId,
                meta: {
                    ...session.meta,
                    invoiceNumber: updated.invoiceNumber?.trim() || invNo || session.meta.invoiceNumber,
                },
                documentOverrides: (updated.documentOverrides
                    ?? doc) as Record<string, unknown>,
            });
            if (updated.invoiceNumber?.trim()) {
                skipNextAutosaveRef.current = true;
                setLegalOverrides((prev) => ({
                    ...prev,
                    invoiceNumber: updated.invoiceNumber.trim(),
                }));
            }
            if (!opts?.silent) {
                pushToast({ message: 'Правки счёта сохранены', variant: 'info' });
            }
            setSaveState({ kind: 'saved', at: new Date() });
            return true;
        }
        catch (e) {
            setSaveState({ kind: 'error' });
            pushToast({
                message: e instanceof Error ? e.message : 'Не удалось сохранить правки счёта',
                variant: 'error',
            });
            return false;
        }
        finally {
            setSaveBusy(false);
        }
    }, [session, coverModel, docLoaded, timeReportPack, showInitiatorName, combinedReport, legalOverrides, includedPageKeys, invoiceStatus, pushToast]);

    const latestPersistRef = useRef(persistPreviewEdits);
    latestPersistRef.current = persistPreviewEdits;
    const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
    const queueSave = useCallback((opts?: { silent?: boolean }): Promise<boolean> => {
        const next = saveChainRef.current
            .catch(() => false)
            .then(() => new Promise<void>((resolve) => window.setTimeout(resolve, 0)))
            .then(() => latestPersistRef.current(opts));
        saveChainRef.current = next;
        return next;
    }, []);

    const togglePageEdit = useCallback(() => {
        if (editMode) {
            const tick = dirtyRef.current;
            void queueSave({ silent: false }).then((ok) => {
                if (ok && savedRef.current < tick)
                    savedRef.current = tick;
            }).finally(() => setEditMode(false));
            return;
        }
        setEditMode(true);
    }, [editMode, queueSave]);

    useEffect(() => {
        if (dirtyTick <= savedRef.current || !session || !coverModel || !docLoaded)
            return;
        const tick = dirtyTick;
        const t = window.setTimeout(() => {
            void queueSave({ silent: true }).then((ok) => {
                if (ok && savedRef.current < tick)
                    savedRef.current = tick;
            });
        }, 600);
        return () => window.clearTimeout(t);
    }, [dirtyTick, session, coverModel, docLoaded, queueSave]);

    const editingPage = editMode ? activePage : null;

    const timeReportFallback = useMemo(
        () => emptyInvoiceTimeReportPack(packCurrencyCode(displayModel)),
        [displayModel],
    );
    const resolvedTimeReportPack = ensureMehnatSeparatedPack(timeReportPack ?? timeReportFallback);
    const rateWarningShownRef = useRef('');
    useEffect(() => {
        if (!timeReportPack)
            return;
        const bad = findShownHoursRateMismatches(timeReportPack);
        const signature = bad.map((r) => `${r.where}|${r.date}|${r.initials}|${r.hours}|${r.rate}|${r.amount}`).join(';');
        if (!signature || signature === rateWarningShownRef.current)
            return;
        rateWarningShownRef.current = signature;
        const money = (n: number) => n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const lines = bad.slice(0, 5).map((r) => (
            `${r.where === 'summary' ? 'Summary' : r.date} ${r.initials}: ${money(r.hours)} ч × ${money(r.rate)} = ${money(r.expected)}, а в отчёте ${money(r.amount)}`
        ));
        if (bad.length > 5)
            lines.push(`…и ещё ${bad.length - 5}`);
        pushToast({
            variant: 'warning',
            message: ['В отчёте по времени часы × ставка не равны сумме:', ...lines, 'Проверьте ставки перед отправкой клиенту.'].join('\n'),
        });
    }, [timeReportPack, pushToast]);
    const reportBill = useMemo(
        () => (timeReportPack ? billedAmountsFromTimeReport(resolvedTimeReportPack) : null),
        [timeReportPack, resolvedTimeReportPack],
    );
    const customBilledOverride = useMemo(() => {
        if (session?.mode === 'create' && session.form.customBilledEnabled) {
            const currency = String(session.form.customBilledCurrency ?? '').trim().toUpperCase()
                || reportBill?.currency
                || packCurrencyCode(displayModel);
            const fromLines = (session.form.customBilledLines ?? [])
                .map((ln) => Number(String(ln.amount ?? '').trim().replace(/\s/g, '').replace(',', '.')))
                .filter((n) => Number.isFinite(n) && n > 0);
            const amount = fromLines.length > 0
                ? Math.round(fromLines.reduce((s, n) => s + n, 0) * 100) / 100
                : (() => {
                    const raw = String(session.form.customBilledAmount ?? '').trim().replace(/\s/g, '').replace(',', '.');
                    const n = Number(raw);
                    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : NaN;
                })();
            if (!Number.isFinite(amount) || amount <= 0)
                return null;
            const expenses = Number(session.form.customBilledExpenses ?? 0);
            return { amount, currency, expenses: Number.isFinite(expenses) && expenses > 0 ? expenses : 0 };
        }
        if (existingBilledServices && existingBilledServices.amount > 0)
            return existingBilledServices;
        return null;
    }, [session, reportBill?.currency, displayModel, existingBilledServices]);
    const pricedModelRaw = useMemo(() => {
        const base = coverModel ?? fallbackCoverModel();
        if (customBilledOverride) {
            const vat = parseTimeReportAmountDisplay(legalOverrides.vatAmount ?? '');
            const total = Math.round((customBilledOverride.amount + (invoiceExpenses ?? customBilledOverride.expenses ?? 0) + vat) * 100) / 100;
            return {
                ...base,
                servicesAmountFormatted: formatTimeReportAmount(customBilledOverride.amount, customBilledOverride.currency),
                totalFormatted: formatTimeReportAmount(total, customBilledOverride.currency),
            };
        }
        if (!reportBill)
            return base;
        const vat = parseTimeReportAmountDisplay(legalOverrides.vatAmount ?? '');
        const total = Math.round((reportBill.services + (invoiceExpenses ?? reportBill.expenses) + vat) * 100) / 100;
        return {
            ...base,
            servicesAmountFormatted: formatTimeReportAmount(reportBill.services, reportBill.currency),
            totalFormatted: formatTimeReportAmount(total, reportBill.currency),
        };
    }, [coverModel, reportBill, legalOverrides.vatAmount, customBilledOverride, invoiceExpenses]);
    const pricedLegalRaw = useMemo(() => {
        if (customBilledOverride) {
            const formLines = session?.mode === 'create' ? (session.form.customBilledLines ?? []) : [];
            const serviceLinesFromForm = formLines
                .map((ln) => {
                    const amount = Number(String(ln.amount ?? '').trim().replace(/\s/g, '').replace(',', '.'));
                    const description = String(ln.description ?? '').trim();
                    if (!description || !Number.isFinite(amount) || amount <= 0)
                        return null;
                    return {
                        description,
                        amountFormatted: formatTimeReportAmount(amount, customBilledOverride.currency),
                    };
                })
                .filter((ln): ln is { description: string; amountFormatted: string } => ln != null);
            const fallbackDesc = session?.mode === 'create'
                ? session.form.customBilledDescription?.trim()
                : '';
            return {
                ...legalOverrides,
                extraExpensesAmount: formatTimeReportAmount(invoiceExpenses ?? customBilledOverride.expenses ?? 0, customBilledOverride.currency),
                ...(serviceLinesFromForm.length > 0
                    ? {
                        serviceLines: serviceLinesFromForm,
                        serviceDescriptionLine: serviceLinesFromForm[0]?.description ?? fallbackDesc ?? null,
                    }
                    : (fallbackDesc
                        ? {
                            serviceDescriptionLine: fallbackDesc,
                            serviceLines: [{
                                description: fallbackDesc,
                                amountFormatted: formatTimeReportAmount(
                                    customBilledOverride.amount,
                                    customBilledOverride.currency,
                                ),
                            }],
                        }
                        : {})),
            };
        }
        if (!reportBill)
            return legalOverrides;
        return {
            ...legalOverrides,
            extraExpensesAmount: formatTimeReportAmount(invoiceExpenses ?? reportBill.expenses, reportBill.currency),
        };
    }, [legalOverrides, reportBill, customBilledOverride, session, invoiceExpenses]);

    const reconciled = useMemo(
        () => (issuedFacts ? reconcileWithIssuedInvoice(pricedModelRaw, pricedLegalRaw, issuedFacts) : { model: pricedModelRaw, legal: pricedLegalRaw }),
        [issuedFacts, pricedModelRaw, pricedLegalRaw],
    );
    const pricedModel = reconciled.model;
    const pricedLegal = reconciled.legal;

    const combinedReportPages = useMemo(
        () => combinedReport ? Math.max(1, planCombinedReportPreviewPages(combinedReport).length) : 0,
        [combinedReport],
    );

    const [timeReportMeasure, setTimeReportMeasure] = useState<TimeReportMeasure | null>(null);
    const timeReportChunks = useMemo(
        () => combinedReport
            ? Array.from({ length: combinedReportPages }, () => resolvedTimeReportPack.detailSlots)
            : splitDetailRowsByMeasure(resolvedTimeReportPack.detailSlots, timeReportMeasure) ?? splitDetailRowsForPagedTimeReport(resolvedTimeReportPack.detailSlots, {
                summaryRows: resolvedTimeReportPack.summarySlots.filter((row) =>
                    [row.initials, row.name, row.title, row.hours, row.hourlyRate, row.totalPrice].some((cell) => String(cell).trim().length > 0),
                ).length,
            }),
        [combinedReport, combinedReportPages, resolvedTimeReportPack.detailSlots, resolvedTimeReportPack.summarySlots, timeReportMeasure],
    );

    const summaryOnOwnPage = false;
    const timeReportPageCount = timeReportChunks.length + (summaryOnOwnPage ? 1 : 0);

    const allPageSlots = useMemo(
        () => buildInvoicePreviewPageSlots(timeReportPageCount),
        [timeReportPageCount],
    );

    const resolvedIncludedKeys = useMemo(
        () => normalizeIncludedPageKeys(includedPageKeys, allPageSlots),
        [includedPageKeys, allPageSlots],
    );

    const visiblePageSlots = useMemo(
        () => allPageSlots.filter((slot) => resolvedIncludedKeys.has(slot.key)),
        [allPageSlots, resolvedIncludedKeys],
    );

    const hostQueue = useRef<Promise<unknown>>(Promise.resolve());
    /** The hidden host shows one thing at a time: measuring and exporting wait for each other. */
    const runInExportHost = useCallback(<T,>(plan: number[] | 'measure', task: (host: HTMLElement | null) => Promise<T>): Promise<T> => {
        const run = hostQueue.current.then(async () => {
            flushSync(() => setExportPlan(plan));
            try {
                return await task(exportHostRef.current);
            }
            finally {
                flushSync(() => setExportPlan(null));
            }
        });
        hostQueue.current = run.catch(() => undefined);
        return run;
    }, []);

    const canMeasure = coverModel != null && !combinedReport && timeReportPack != null;
    const remeasureTimeReport = useCallback(async () => {
        const next = await runInExportHost('measure', async (host) => (host ? measureTimeReport(host) : null));
        flushSync(() => setTimeReportMeasure(next));
    }, [runInExportHost]);

    useEffect(() => {
        // While typing the rows stay on their pages; they are laid out again when editing ends.
        if (!canMeasure || editMode)
            return undefined;
        const timer = window.setTimeout(() => void remeasureTimeReport(), 150);
        return () => window.clearTimeout(timer);
    }, [canMeasure, editMode, timeReportPack, displayModel, showInitiatorName, remeasureTimeReport]);

    const pageCount = visiblePageSlots.length;

    /** Номер на листе отчёта: считаются только страницы time report (без сопроводительного письма и счёта). */
    const reportPageNumberByKey = useMemo(() => {
        const map = new Map<InvoicePreviewPageKey, number>();
        let n = 0;
        for (const slot of visiblePageSlots) {
            if (slot.kind === 'timeReport')
                map.set(slot.key, ++n);
        }
        return map;
    }, [visiblePageSlots]);
    const reportPageNumberFor = (slot: { key: InvoicePreviewPageKey; kind: string } & { chunkIndex?: number }) =>
        reportPageNumberByKey.get(slot.key) ?? (slot.chunkIndex ?? 0) + 1;
    const fullPackPageCount = allPageSlots.length;

    const exportPageNumbers = useMemo(() => {
        const nums: number[] = [];
        allPageSlots.forEach((slot, idx) => {
            if (resolvedIncludedKeys.has(slot.key))
                nums.push(idx + 1);
        });
        return nums;
    }, [allPageSlots, resolvedIncludedKeys]);

    useEffect(() => {
        if (timeReportPack == null)
            return;
        if (includedPagesHydratedRef.current && includedPageKeys != null)
            return;
        if (allPageSlots.length === 0)
            return;
        const pending = pendingDocOverridesRef.current?.includedPageKeys;
        if (pending?.length) {
            includedPagesHydratedRef.current = true;
            setIncludedPageKeys(expandIncludedPageKeysIfCompleteSubset(pending, allPageSlots));
            return;
        }
        if (includedPageKeys == null) {
            includedPagesHydratedRef.current = true;
            setIncludedPageKeys(new Set(allPageSlots.map((s) => s.key)));
        }
    }, [timeReportPack, allPageSlots, includedPageKeys]);

    useEffect(() => {
        if (timeReportPack == null || includedPageKeys == null || !includedPagesHydratedRef.current)
            return;
        const nextCount = timeReportChunks.length;
        const prevCount = prevTrChunkCountRef.current;
        prevTrChunkCountRef.current = nextCount;
        if (prevCount <= 0 || nextCount <= prevCount)
            return;
        setIncludedPageKeys((prev) => {
            if (prev == null)
                return prev;
            const expanded = expandIncludedPageKeysIfCompleteSubset(prev, allPageSlots);
            if (expanded.size === prev.size && [...expanded].every((k) => prev.has(k)))
                return prev;
            skipNextAutosaveRef.current = false;
            return expanded;
        });
    }, [timeReportPack, timeReportChunks.length, allPageSlots, includedPageKeys]);

    const removePageKey = useCallback((key: InvoicePreviewPageKey) => {
        setIncludedPageKeys((prev) => {
            const base = normalizeIncludedPageKeys(prev, allPageSlots);
            if (base.size <= 1) {
                pushToast({ variant: 'warning', message: 'В счёте должна остаться хотя бы одна страница' });
                return prev ?? base;
            }
            if (!base.has(key))
                return prev ?? base;
            const next = new Set(base);
            next.delete(key);
            skipNextAutosaveRef.current = false;
            return next;
        });
    }, [allPageSlots, pushToast]);

    const restorePageKey = useCallback((key: InvoicePreviewPageKey) => {
        setIncludedPageKeys((prev) => {
            const base = normalizeIncludedPageKeys(prev, allPageSlots);
            if (base.has(key))
                return prev ?? base;
            const next = new Set(base);
            next.add(key);
            skipNextAutosaveRef.current = false;
            return next;
        });
    }, [allPageSlots]);

    const restoreAllPages = useCallback(() => {
        skipNextAutosaveRef.current = false;
        setIncludedPageKeys(new Set(allPageSlots.map((s) => s.key)));
    }, [allPageSlots]);

    const editModeRef = useRef(editMode);
    editModeRef.current = editMode;

    useEffect(() => {
        const flush = () => {
            if (editModeRef.current || dirtyRef.current > savedRef.current) {
                savedRef.current = dirtyRef.current;
                void queueSave({ silent: true });
            }
        };
        window.addEventListener('pagehide', flush);
        return () => {
            window.removeEventListener('pagehide', flush);
            flush();
        };
    }, [queueSave]);

    useEffect(() => {
        if (!session || !coverModel || includedPageKeys == null || !docLoaded)
            return;
        if (skipNextAutosaveRef.current)
            return;
        const t = window.setTimeout(() => {
            void queueSave({ silent: true }).finally(() => {
                skipNextAutosaveRef.current = true;
            });
        }, 500);
        return () => window.clearTimeout(t);
    }, [includedPageKeys, session, coverModel, docLoaded, queueSave]);

    const selectAllPagesForExport = useCallback(() => {
        restoreAllPages();
    }, [restoreAllPages]);

    useEffect(() => {
        setActivePage((prev) => (prev > pageCount ? Math.max(1, pageCount) : prev));
    }, [pageCount]);

    useEffect(() => {
        setEditMode(false);
    }, [pageCount]);

    useEffect(() => {
        let cancel = false;
        void resolveInvoiceCoverLetterModel(session).then((m) => {
            if (cancel)
                return;
            const pending = pendingDocOverridesRef.current;
            const scrubbed = scrubStaleBillingPeriodDocumentOverrides(pending, {
                issueDateIso: m.issueDateIso,
                billingPeriodIso: m.billingPeriodIso,
            });
            if (scrubbed)
                pendingDocOverridesRef.current = scrubbed;
            const coverSrc = scrubbed?.cover ?? pending?.cover;
            const withCover = applyCoverDocumentOverrides(m, coverSrc, { trusted: (scrubbed ?? pending)?.manual === true });
            setCoverModel(withCover);
            if (scrubbed?.legal) {
                setLegalOverrides((prev) => ({
                    ...prev,
                    ...scrubbed.legal,
                }));
            }
        });
        return () => {
            cancel = true;
        };
    }, [session]);

    const coverReady = coverModel != null;
    useEffect(() => {
        const cover = coverModelRef.current;
        if (!session || !coverReady || cover == null)
            return;
        const edited = packEditedRef.current ? timeReportPackRef.current : null;
        const savedPack = edited ?? pendingDocOverridesRef.current?.timeReport;
        if (savedPack && timeReportPackHasContent(savedPack) && (edited != null || pendingDocOverridesRef.current?.manual === true)) {
            setTimeReportPack(ensureMehnatSeparatedPack(repairSavedTimeReportRates(savedPack)));
            if (session.mode !== 'existing')
                return;
            let stop = false;
            void getInvoice(session.invoiceId, false).then((inv) => {
                if (!stop)
                    setTimeReportPack((prev) => (prev ? alignExpenseSlotsToInvoiceLines(prev, inv.lines ?? []) : prev));
            }).catch(() => undefined);
            return () => {
                stop = true;
            };
        }
        let cancel = false;
        void (async () => {
            let projectId: string | null = session.mode === 'create'
                ? (session.form.createProjectId?.trim() || null)
                : null;
            if (!projectId && session.mode === 'existing') {
                try {
                    const inv = await getInvoice(session.invoiceId, false);
                    projectId = inv.projectId?.trim() || null;
                }
                catch {
                    projectId = null;
                }
            }
            if (cancel)
                return;
            try {
                const live = await resolveInvoiceTimeReportPack(session, cover, {
                    onPartnerConfirmationBlocked(message) {
                        if (!cancel)
                            pushToast({ message, variant: 'warning' });
                    },
                });
                if (cancel)
                    return;
                const merged = savedPack && timeReportPackHasContent(savedPack)
                    ? mergeTimeReportPackPreferLiveExpenses(savedPack, live)
                    : live;
                let healed = projectId
                    ? await overlayExpenseAmountsFromRegistry(merged, projectId, { trustCurrent: session.mode === 'existing' })
                    : merged;
                if (session.mode === 'existing') {
                    try {
                        const inv = await getInvoice(session.invoiceId, true);
                        const hints = await linkedTaskHintsForInvoiceLines(inv.lines ?? [], inv.clientId ?? '', inv.projectId ?? '');
                        healed = applyLinkedTaskNamesToTimeReportPack(healed, hints);
                    }
                    catch {
                    }
                }
                if (cancel)
                    return;
                setTimeReportPack(ensureMehnatSeparatedPack(healed));
            }
            catch (err) {
                console.error(err);
                if (cancel)
                    return;
                if (savedPack && timeReportPackHasContent(savedPack)) {
                    const healed = projectId
                        ? await overlayExpenseAmountsFromRegistry(savedPack, projectId, { trustCurrent: session.mode === 'existing' })
                        : savedPack;
                    if (!cancel) {
                        setTimeReportPack(ensureMehnatSeparatedPack({
                            ...healed,
                            summarySlots: orderTimeReportSummarySlots(healed.summarySlots),
                        }));
                    }
                }
                else
                    pushToast({ message: 'Не удалось загрузить time report для счёта', variant: 'error' });
            }
        })();
        return () => {
            cancel = true;
        };
    }, [session, coverLanguage, coverReady, pushToast]);

    const patchDetailRowInChunk = useCallback((chunkIndex: number, rowIndex: number, field: keyof InvoiceTimeReportDetailRow, value: string) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => {
            const base = prev ?? resolvedTimeReportPack;
            const globalIdx = globalDetailRowOffset(timeReportChunks, chunkIndex) + rowIndex;
            const nextSlots = [...base.detailSlots];
            while (nextSlots.length <= globalIdx)
                nextSlots.push({ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' });
            nextSlots[globalIdx] = { ...nextSlots[globalIdx]!, [field]: value };
            return { ...base, detailSlots: nextSlots };
        });
    }, [resolvedTimeReportPack, timeReportChunks]);

    const patchSummaryRow = useCallback((rowIndex: number, field: keyof InvoiceTimeReportSummaryRow, value: string) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => {
            const base = prev ?? resolvedTimeReportPack;
            const nextSlots = [...base.summarySlots];
            while (nextSlots.length <= rowIndex)
                nextSlots.push({ initials: '', name: '', title: '', hours: '', hourlyRate: '', totalPrice: '' });
            nextSlots[rowIndex] = { ...nextSlots[rowIndex]!, [field]: value };
            return { ...base, summarySlots: nextSlots };
        });
    }, [resolvedTimeReportPack]);

    const patchExpenseRow = useCallback((rowIndex: number, field: keyof InvoiceTimeReportDetailRow, value: string) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => {
            const base = prev ?? resolvedTimeReportPack;
            const nextSlots = [...(base.expenseSlots ?? [])];
            while (nextSlots.length <= rowIndex)
                nextSlots.push({ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' });
            nextSlots[rowIndex] = { ...nextSlots[rowIndex]!, [field]: value };
            return { ...base, expenseSlots: nextSlots };
        });
    }, [resolvedTimeReportPack]);

    const patchMehnatRow = useCallback((rowIndex: number, field: keyof InvoiceTimeReportDetailRow, value: string) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => {
            const base = prev ?? resolvedTimeReportPack;
            const nextSlots = [...(base.mehnatSlots ?? [])];
            while (nextSlots.length <= rowIndex)
                nextSlots.push({ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' });
            nextSlots[rowIndex] = { ...nextSlots[rowIndex]!, [field]: value };
            return { ...base, mehnatSlots: nextSlots };
        });
    }, [resolvedTimeReportPack]);

    const patchFixedFeeRow = useCallback((rowIndex: number, field: keyof InvoiceTimeReportDetailRow, value: string) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => {
            const base = prev ?? resolvedTimeReportPack;
            const nextSlots = [...(base.fixedFeeSlots ?? [])];
            while (nextSlots.length <= rowIndex)
                nextSlots.push({ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' });
            nextSlots[rowIndex] = { ...nextSlots[rowIndex]!, [field]: value };
            return { ...base, fixedFeeSlots: nextSlots };
        });
    }, [resolvedTimeReportPack]);

    const patchTimeReportPack = useCallback((patch: Partial<Pick<InvoiceTimeReportPack, 'detailTotalHoursDisplay' | 'detailTotalAmountDisplay' | 'expenseTotalAmountDisplay' | 'mehnatTotalHoursDisplay' | 'mehnatTotalAmountDisplay' | 'fixedFeeTotalAmountDisplay' | 'summaryGrandHoursDisplay' | 'summaryGrandAmountDisplay' | 'reportTitle' | 'reportTitleContinued'>>) => {
        packEditedRef.current = true;
        dirtyRef.current += 1;
        setDirtyTick(dirtyRef.current);
        setTimeReportPack((prev) => ({ ...(prev ?? resolvedTimeReportPack), ...patch }));
    }, [resolvedTimeReportPack]);

    useEffect(() => {
        const root = sheetStackRef.current;
        if (!root)
            return;
        const els = pageRefs.current.filter((n): n is HTMLDivElement => n != null);
        if (els.length === 0)
            return;

        const obs = new IntersectionObserver(
            (entries) => {
                const best = entries
                    .filter((e) => e.isIntersecting && e.intersectionRatio > 0)
                    .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
                if (!best?.target)
                    return;
                const idx = els.indexOf(best.target as HTMLDivElement);
                if (idx >= 0)
                    setActivePage(idx + 1);
            },
            { root, rootMargin: '-8% 0px -35% 0px', threshold: [0.1, 0.25, 0.45, 0.65, 0.85] },
        );

        for (const el of els)
            obs.observe(el);
        return () => obs.disconnect();
    }, [coverModel, pageCount, timeReportChunks.length]);

    const zoomOut = useCallback(() => {
        setSheetZoomPct((z) => Math.max(SHEET_ZOOM_MIN, z - SHEET_ZOOM_STEP));
    }, []);
    const zoomIn = useCallback(() => {
        setSheetZoomPct((z) => Math.min(SHEET_ZOOM_MAX, z + SHEET_ZOOM_STEP));
    }, []);
    const zoomReset = useCallback(() => setSheetZoomPct(100), []);
    const zoomFitWidth = useCallback(() => {
        const el = sheetStackRef.current;
        if (!el)
            return;
        const cs = window.getComputedStyle(el);
        const px = Number.parseFloat(cs.paddingLeft) + Number.parseFloat(cs.paddingRight);
        const cw = Math.max(0, el.clientWidth - (Number.isFinite(px) ? px : 48));
        const next = Math.round((cw / INV_PREVIEW_PAGE_BASE_PX) * 100);
        setSheetZoomPct(Math.min(SHEET_ZOOM_MAX, Math.max(SHEET_ZOOM_MIN, next)));
    }, []);

    const subtitleParts = session?.mode === 'existing'
        ? [
            (legalOverrides.invoiceNumber ?? session.meta.invoiceNumber)?.trim() || null,
            session.meta.clientLabel,
        ].filter(Boolean)
        : [session?.meta.clientLabel, session?.meta.projectLabel].filter(Boolean);
    const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : null;

    const defaultFilename = useMemo(() => {
        if (!session)
            return 'Schet_predprosmotr';
        if (session.mode === 'existing') {
            return buildInvoicePreviewExportBasename({
                invoiceNumber: legalOverrides.invoiceNumber ?? session.meta.invoiceNumber,
                clientLabel: session.meta.clientLabel,
                issueDateIso: session.meta.issueDateIso,
            });
        }
        return buildInvoicePreviewExportBasename({
            clientLabel: session.meta.clientLabel,
            issueDateIso: session.form.issueDate.slice(0, 10),
        });
    }, [session, legalOverrides.invoiceNumber]);

    const backHref = session?.mode === 'existing'
        ? getInvoiceDetailUrl(session.invoiceId)
        : getInvoiceCreateUrl({ resume: true });

    const exportInput = useMemo(() => ({
        model: pricedModel,
        session,
        timeReportPack: resolvedTimeReportPack,
        legalOverrides: pricedLegal,
        selectedPageNumbers: exportPageNumbers,
        timeReportChunkSizes: combinedReport ? undefined : timeReportChunks.map((chunk) => chunk.length),
        showServiceInitiatorName: showInitiatorName,
        combinedReport,
    }), [pricedModel, session, resolvedTimeReportPack, pricedLegal, exportPageNumbers, timeReportChunks, showInitiatorName, combinedReport]);

    const latestExport = useRef({ exportInput, visiblePageSlots, allPageSlots, canMeasure });
    latestExport.current = { exportInput, visiblePageSlots, allPageSlots, canMeasure };
    /** Waits until the pages are laid out for the current content and returns them. */
    const settleExport = useCallback(async () => {
        if (latestExport.current.canMeasure) {
            await remeasureTimeReport();
            await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
        return latestExport.current;
    }, [remeasureTimeReport]);

    const handleDownloadWord = useCallback(async () => {
        if (exportPageNumbers.length === 0) {
            pushToast({ variant: 'warning', message: 'Выберите хотя бы одну страницу для экспорта' });
            return;
        }
        setDownloadBusy('word');
        try {
            const { buildInvoicePreviewDocxBlob } = await import('../lib/buildInvoicePreviewDocx');
            const blob = await buildInvoicePreviewDocxBlob((await settleExport()).exportInput);
            triggerBrowserDownload(blob, `${defaultFilename}.docx`);
        }
        catch (e) {
            pushToast({
                variant: 'error',
                message: e instanceof Error ? e.message : 'Не удалось сформировать документ Word',
            });
        }
        finally {
            setDownloadBusy(null);
        }
    }, [defaultFilename, settleExport, pushToast, exportPageNumbers.length]);

    const captureExportHtml = useCallback((pages: number[]): Promise<string> => runInExportHost(pages, async (host) => {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!host)
            throw new Error('Страницы для PDF не отрисовались');
        await Promise.all(Array.from(host.querySelectorAll('img')).map((img) => (img.complete
            ? null
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
            }))));
        const { buildInvoiceExportHtml } = await import('../lib/invoiceHtmlExport');
        return await buildInvoiceExportHtml(host);
    }), [runInExportHost]);

    const renderPreviewPdf = useCallback(async (pages: number[], fallback: () => Promise<Blob>): Promise<Blob> => {
        try {
            const html = await captureExportHtml(pages);
            const { renderInvoiceHtmlToPdf } = await import('../lib/invoiceHtmlExport');
            return await renderInvoiceHtmlToPdf(html);
        }
        catch (error) {
            console.warn('Server PDF failed, falling back to the built-in renderer', error);
            return fallback();
        }
    }, [captureExportHtml]);

    const handleDownloadPdf = useCallback(async () => {
        if (exportPageNumbers.length === 0) {
            pushToast({ variant: 'warning', message: 'Выберите хотя бы одну страницу для экспорта' });
            return;
        }
        setDownloadBusy('pdf');
        try {
            const settled = await settleExport();
            const blob = await renderPreviewPdf(settled.visiblePageSlots.map((_, index) => index + 1), async () => {
                const { buildInvoicePreviewPdfBlob } = await import('../lib/buildInvoicePreviewPdf');
                return buildInvoicePreviewPdfBlob({
                    ...settled.exportInput,
                    combinedReportPagePngs: await captureCombinedReportPages(settled.exportInput.combinedReport),
                });
            });
            triggerBrowserDownload(blob, `${defaultFilename}.pdf`);
        }
        catch (e) {
            pushToast({
                variant: 'error',
                message: e instanceof Error ? e.message : 'Не удалось сформировать PDF',
            });
        }
        finally {
            setDownloadBusy(null);
        }
    }, [defaultFilename, settleExport, pushToast, exportPageNumbers.length, renderPreviewPdf]);

    const handleDownloadActivePage = useCallback(async () => {
        const slot = visiblePageSlots[activePage - 1];
        if (!slot) {
            pushToast({ variant: 'warning', message: 'Нет активной страницы для сохранения' });
            return;
        }
        setDownloadBusy('page');
        try {
            await queueSave({ silent: true });
            const settled = await settleExport();
            const pageIdx = settled.visiblePageSlots.findIndex((s) => s.key === slot.key);
            const packIdx = settled.allPageSlots.findIndex((s) => s.key === slot.key);
            if (pageIdx < 0 || packIdx < 0)
                throw new Error('Страницы пересобрались, выберите страницу ещё раз');
            const blob = await renderPreviewPdf([pageIdx + 1], async () => {
                const { buildInvoicePreviewPdfBlob } = await import('../lib/buildInvoicePreviewPdf');
                return buildInvoicePreviewPdfBlob({
                    ...settled.exportInput,
                    selectedPageNumbers: [packIdx + 1],
                    combinedReportPagePngs: await captureCombinedReportPages(settled.exportInput.combinedReport),
                });
            });
            const pageSuffix = slot.kind === 'cover'
                ? 'letter'
                : slot.kind === 'invoice'
                    ? 'invoice'
                    : `time-report-${slot.chunkIndex + 1}`;
            triggerBrowserDownload(blob, `${defaultFilename}_${pageSuffix}.pdf`);
            pushToast({ message: `Страница «${pageKindLabelForSlot(slot)}» сохранена`, variant: 'info' });
        }
        catch (e) {
            pushToast({
                variant: 'error',
                message: e instanceof Error ? e.message : 'Не удалось сохранить страницу',
            });
        }
        finally {
            setDownloadBusy(null);
        }
    }, [visiblePageSlots, activePage, queueSave, settleExport, defaultFilename, pushToast, renderPreviewPdf]);

    const handleSaveActivePageEdits = useCallback(async () => {
        const tick = dirtyRef.current;
        const ok = await queueSave({ silent: false });
        if (ok && savedRef.current < tick)
            savedRef.current = tick;
        if (ok && editMode)
            setEditMode(false);
    }, [queueSave, editMode]);

    const toolbarTitle = subtitle ?? defaultFilename;
    const deletedPageCount = fullPackPageCount - pageCount;
    const isEditingActivePage = editMode;
    const exportSelectionLabel = deletedPageCount === 0
        ? `все ${pageCount}`
        : `${pageCount} из ${fullPackPageCount}`;
    const pdfToolbarTip = 'Удалите ненужные страницы слева — состав сохраняется вместе с правками. «Скачать страницу» экспортирует только текущий лист. «Редактировать» / «Готово» сохраняет правки документа.';

    const activeSlot = visiblePageSlots[activePage - 1] ?? null;

    const renderStaticPage = (slot: (typeof visiblePageSlots)[number]) => {
        if (slot.kind === 'cover') {
            return (
              <div key={slot.key} className="tt-inv-a4-page tt-inv-a4-page--cover">
                <InvoiceCoverLetter model={pricedModel} />
              </div>
            );
        }
        if (slot.kind === 'timeReport') {
            const summaryOnly = summaryOnOwnPage && slot.chunkIndex >= timeReportChunks.length;
            const chunk = summaryOnly ? [] : (timeReportChunks[slot.chunkIndex] ?? []);
            const lastDetail = timeReportChunks.length - 1;
            return (
              <div key={slot.key} className={`tt-inv-a4-page tt-inv-a4-page--timerpt${combinedReport ? ' tt-inv-a4-page--creport' : ''}`}>
                {combinedReport
                  ? <CombinedReportPage report={combinedReport} pageIndex={slot.chunkIndex} pageNumber={reportPageNumberFor(slot)} />
                  : (
                    <InvoiceTimeReportPage
                      model={displayModel}
                      pack={resolvedTimeReportPack}
                      pageNumber={reportPageNumberFor(slot)}
                      detailRows={chunk}
                      continuation={slot.chunkIndex > 0}
                      summaryOnly={summaryOnly}
                      showDetailTotalRow={!summaryOnly && slot.chunkIndex === lastDetail}
                      showExpenseSection={!summaryOnly && slot.chunkIndex === lastDetail}
                      showMehnatSection={!summaryOnly && slot.chunkIndex === lastDetail}
                      showSummarySection={summaryOnly || slot.chunkIndex === lastDetail}
                      showInitiatorName={showInitiatorName}
                    />
                  )}
              </div>
            );
        }
        return (
          <div key={slot.key} className="tt-inv-a4-page tt-inv-a4-page--invoice">
            <InvoiceLegalInvoicePage model={pricedModel} session={session} legalOverrides={pricedLegal} />
          </div>
        );
    };

    const renderMeasurePages = () => {
        const rows = trimTrailingEmptyDetailSlots(resolvedTimeReportPack.detailSlots);
        return [rows, rows.slice(0, 1)].map((detailRows, index) => (
          <div key={index} className="tt-inv-a4-page tt-inv-a4-page--timerpt">
            <InvoiceTimeReportPage
              model={displayModel}
              pack={resolvedTimeReportPack}
              pageNumber={index + 1}
              detailRows={detailRows}
              continuation={index > 0}
              showInitiatorName={showInitiatorName}
            />
          </div>
        ));
    };

    return (<div className="tt-inv-preview">
      <nav className="time-page__navbar tt-inv-preview__navbar" aria-label="Предпросмотр счёта">
        <AppBackButton to={backHref} hideLabelOnMobile />
        <AppHomeLogo withSeparator />
        <div className="time-page__navbar-sep" aria-hidden="true"/>
        <span className="time-page__navbar-title">Счета</span>
        <div className="time-page__navbar-sep" aria-hidden="true"/>
        <div className="time-page__navbar-tabs" role="tablist" aria-label="Текущий раздел">
          <span className="time-page__navbar-tab time-page__navbar-tab--active" role="tab" aria-selected="true" tabIndex={-1}>
            Предпросмотр
          </span>
        </div>
        <div className="time-page__navbar-spacer"/>
        <div className="tt-inv-dl" role="group" aria-label="Скачать">
          <button
            type="button"
            className="tt-inv-dl__main"
            disabled={downloadBusy != null || exportPageNumbers.length === 0}
            onClick={() => void handleDownloadPdf()}
          >
            <BarIcon name="download" />
            <span>{downloadBusy != null ? 'Подготовка…' : 'Скачать PDF'}</span>
          </button>
          <BarMenu label="Другие форматы" icon="chevron" iconOnly align="right" buttonClassName="tt-inv-dl__more" disabled={downloadBusy != null}>
            {(close) => (
              <>
                <button type="button" role="menuitem" className="tt-inv-menu__item" disabled={exportPageNumbers.length === 0}
                  onClick={() => {
                      close();
                      void handleDownloadWord();
                  }}>
                  <strong>Word (.docx)</strong>
                  <small>Все страницы, можно править</small>
                </button>
                <button type="button" role="menuitem" className="tt-inv-menu__item" disabled={!activeSlot}
                  onClick={() => {
                      close();
                      void handleDownloadActivePage();
                  }}>
                  <strong>Только текущая страница</strong>
                  <small>PDF, страница {activePage}</small>
                </button>
              </>
            )}
          </BarMenu>
        </div>
        <div className="time-page__navbar-settings">
          <AppPageSettings />
        </div>
      </nav>

      <main className="tt-inv-preview__main">
        <div className="tt-inv-preview__viewer" aria-label="Область просмотра документа">
          <aside className="tt-inv-preview__thumbs" aria-label="Миниатюры страниц">
            <div className="tt-inv-preview__thumbs-head">
              <span className="tt-inv-preview__thumbs-title">Страницы</span>
              {coverModel
                ? (
                    <button type="button" className="tt-inv-preview__thumbs-all" onClick={selectAllPagesForExport} title="Восстановить все страницы">
                      Все
                    </button>
                  )
                : null}
            </div>
            {!coverModel
              ? (
                  [1, 2, 3].map((n) => (
                    <div key={n} className={`tt-inv-preview__thumb-wrap${n === 1 ? ' tt-inv-preview__thumb-wrap--active' : ''}`}>
                      <span className="tt-inv-preview__thumb-sheet" aria-hidden>
                        <span className="tt-inv-skel-thumb"/>
                      </span>
                      <div className="tt-inv-preview__thumb-meta">
                        <span className="tt-inv-preview__thumb-num">{n}</span>
                      </div>
                    </div>
                  ))
                )
              : null}
            {coverModel
              ? allPageSlots.map((slot) => {
                const included = resolvedIncludedKeys.has(slot.key);
                const visibleIdx = included
                    ? visiblePageSlots.findIndex((s) => s.key === slot.key)
                    : -1;
                const displayNum = visibleIdx >= 0 ? visibleIdx + 1 : null;
                const isActive = included && displayNum === activePage;
                const summaryOnly = summaryOnOwnPage && slot.kind === 'timeReport' && slot.chunkIndex >= timeReportChunks.length;
                const lastDetail = timeReportChunks.length - 1;
                return (
                  <div
                    key={slot.key}
                    className={`tt-inv-preview__thumb-wrap${isActive ? ' tt-inv-preview__thumb-wrap--active' : ''}${!included ? ' tt-inv-preview__thumb-wrap--off tt-inv-preview__thumb-wrap--deleted' : ''}`}
                  >
                    <button
                      type="button"
                      className={`tt-inv-preview__thumb${isActive ? ' tt-inv-preview__thumb--active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={`${pageKindLabelForSlot(slot)}${included ? '' : ', удалена'}`}
                      disabled={!included}
                      onClick={() => {
                          if (displayNum != null)
                              scrollToPage(displayNum);
                      }}
                    >
                      <span className="tt-inv-preview__thumb-sheet" aria-hidden>
                        <span className="tt-inv-preview__thumb-scale">
                          {slot.kind === 'cover'
                            ? (
                                <div className="tt-inv-preview__thumb-doc tt-inv-preview__thumb-doc--letter">
                                  <InvoiceCoverLetter model={pricedModel}/>
                                </div>
                              )
                            : slot.kind === 'timeReport' && (summaryOnly || timeReportChunks[slot.chunkIndex])
                              ? (
                                  <div className="tt-inv-preview__thumb-doc tt-inv-preview__thumb-doc--timerpt">
                                    {combinedReport
                                      ? <CombinedReportPage report={combinedReport} pageIndex={slot.chunkIndex} pageNumber={reportPageNumberFor(slot)} />
                                      : (
                                    <InvoiceTimeReportPage
                                      model={displayModel}
                                      pack={resolvedTimeReportPack}
                                      pageNumber={reportPageNumberFor(slot)}
                                      detailRows={summaryOnly ? [] : timeReportChunks[slot.chunkIndex]}
                                      continuation={slot.chunkIndex > 0}
                                      summaryOnly={summaryOnly}
                                      showDetailTotalRow={!summaryOnly && slot.chunkIndex === lastDetail}
                                      showExpenseSection={!summaryOnly && slot.chunkIndex === lastDetail}
                                      showMehnatSection={!summaryOnly && slot.chunkIndex === lastDetail}
                                      showSummarySection={summaryOnly || slot.chunkIndex === lastDetail}
                                      showInitiatorName={showInitiatorName}
                                    />
                                      )}
                                  </div>
                                )
                              : slot.kind === 'invoice'
                                ? (
                                    <div className="tt-inv-preview__thumb-doc tt-inv-preview__thumb-doc--invoice">
                                      <InvoiceLegalInvoicePage model={pricedModel} session={session} legalOverrides={pricedLegal}/>
                                    </div>
                                  )
                                : (
                                    <div className="tt-inv-preview__thumb-doc tt-inv-preview__thumb-doc--blank" aria-hidden/>
                                  )}
                        </span>
                      </span>
                    </button>
                    <div className="tt-inv-preview__thumb-meta">
                      {included
                        ? (
                            <button
                              type="button"
                              className="tt-inv-preview__thumb-remove"
                              title={`Удалить страницу «${pageKindLabelForSlot(slot)}» из счёта`}
                              aria-label={`Удалить страницу «${pageKindLabelForSlot(slot)}»`}
                              onClick={() => removePageKey(slot.key)}
                            >
                              ×
                            </button>
                          )
                        : (
                            <button
                              type="button"
                              className="tt-inv-preview__thumb-restore"
                              title={`Вернуть страницу «${pageKindLabelForSlot(slot)}»`}
                              aria-label={`Вернуть страницу «${pageKindLabelForSlot(slot)}»`}
                              onClick={() => restorePageKey(slot.key)}
                            >
                              ↩
                            </button>
                          )}
                      <span className="tt-inv-preview__thumb-num">
                        {included ? displayNum : '—'}
                      </span>
                    </div>
                  </div>
                );
            })
              : null}
          </aside>

          <div className="tt-inv-preview__stage">
            <div className="tt-inv-preview__pdf-toolbar tt-inv-bar" role="toolbar" aria-label="Просмотр документа">
              <div className="tt-inv-bar__doc" title={pdfToolbarTip}>
                <span className="tt-inv-bar__title" title={toolbarTitle}>{toolbarTitle}</span>
                <span className="tt-inv-bar__meta">
                  {!coverModel
                    ? <span role="status">Загрузка…</span>
                    : <span title="Страницы, входящие в счёт. Лишние можно удалить в списке слева.">Страниц в счёте: {exportSelectionLabel}</span>}
                  <span className={`tt-inv-bar__save is-${saveState.kind}`} role="status" aria-live="polite">
                    {saveState.kind === 'saving'
                      ? 'Сохранение…'
                      : saveState.kind === 'saved' && saveState.at
                        ? `Сохранено в ${saveState.at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
                        : saveState.kind === 'error'
                          ? 'Не сохранено'
                          : ''}
                  </span>
                </span>
              </div>

              <div className="tt-inv-bar__actions">
                <button
                  type="button"
                  className={`tt-inv-bar__btn${isEditingActivePage ? ' tt-inv-bar__btn--primary' : ''}`}
                  onClick={togglePageEdit}
                  disabled={!coverModel || !docLoaded}
                  aria-pressed={isEditingActivePage}
                  title={editMode ? 'Сохранить и завершить редактирование' : `Редактировать страницу ${activePage}`}
                >
                  <BarIcon name={editMode ? 'check' : 'edit'} />
                  <span>{editMode ? 'Готово' : docLoaded ? 'Редактировать' : 'Загрузка…'}</span>
                </button>
                <BarMenu label="Параметры" icon="sliders" disabled={!coverModel}>
                  {() => (
                    <div className="tt-inv-menu__panel">
                      <div className="tt-inv-menu__field">
                        <span className="tt-inv-menu__label">Язык письма</span>
                        <div className="tt-inv-preview__lang-toggle" role="group" aria-label="Язык документа">
                          <button
                            type="button"
                            className={`tt-inv-preview__lang-btn${coverLanguage === 'ENG' ? ' tt-inv-preview__lang-btn--active' : ''}`}
                            aria-pressed={coverLanguage === 'ENG'}
                            onClick={() => setCoverLanguage('ENG')}
                          >
                            English
                          </button>
                          <button
                            type="button"
                            className={`tt-inv-preview__lang-btn${coverLanguage === 'RU' ? ' tt-inv-preview__lang-btn--active' : ''}`}
                            aria-pressed={coverLanguage === 'RU'}
                            onClick={() => setCoverLanguage('RU')}
                          >
                            Русский
                          </button>
                        </div>
                      </div>
                      {bankProfiles.length > 0 ? (
                        <div className="tt-inv-menu__field">
                          <span className="tt-inv-menu__label" id="tt-inv-bank-select-lbl">Банковские реквизиты</span>
                          <SearchableSelect<FirmBankingProfile>
                            className="tt-inv-preview__bank-dd"
                            buttonClassName="tt-inv-preview__bank-dd-btn"
                            value={selectedBankProfileId}
                            items={bankProfiles}
                            getOptionValue={(p) => p.id}
                            getOptionLabel={(p) => {
                                const title = profileDisplayTitle(p, 'Без названия');
                                const bits = [title];
                                if (p.isDefault)
                                    bits.push('по умолчанию');
                                if (p.accountCurrency.trim())
                                    bits.push(p.accountCurrency.trim());
                                return bits.join(' · ');
                            }}
                            getSearchText={(p) => [
                                p.title,
                                p.bankName,
                                p.accountCurrency,
                                p.accountNumber,
                                p.swift,
                            ].filter(Boolean).join(' ')}
                            renderButtonContent={(p) => (
                              <span className="tt-inv-preview__bank-dd-btn-text">
                                <span className="tt-inv-preview__bank-dd-btn-title">
                                  {profileDisplayTitle(p, 'Без названия')}
                                </span>
                                {p.accountCurrency.trim() ? (
                                  <span className="tt-inv-preview__bank-dd-btn-meta">{p.accountCurrency.trim()}</span>
                                ) : null}
                              </span>
                            )}
                            renderOption={(p, { selected }) => (
                              <span className={`tt-inv-preview__bank-dd-opt${selected ? ' tt-inv-preview__bank-dd-opt--selected' : ''}`}>
                                <span className="tt-inv-preview__bank-dd-opt-title">
                                  {profileDisplayTitle(p, 'Без названия')}
                                  {p.isDefault ? (
                                    <span className="tt-inv-preview__bank-dd-opt-badge">по умолчанию</span>
                                  ) : null}
                                </span>
                                <span className="tt-inv-preview__bank-dd-opt-meta">
                                  {[p.accountCurrency, p.bankName, p.accountNumber].map((x) => x.trim()).filter(Boolean).join(' · ')}
                                </span>
                              </span>
                            )}
                            onSelect={(p) => applyBankProfile(p, { userInitiated: true })}
                            placeholder="Выберите реквизиты"
                            emptyListText="Нет реквизитов"
                            noMatchText="Ничего не найдено"
                            portalDropdown
                            portalZIndex={12000}
                            portalMinWidth={280}
                            portalDropdownClassName="tt-inv-preview__bank-dd-menu"
                            aria-labelledby="tt-inv-bank-select-lbl"
                          />
                        </div>
                      ) : null}
                      <label className="tt-inv-menu__check">
                        <input
                          type="checkbox"
                          checked={showInitiatorName}
                          onChange={(e) => {
                              dirtyRef.current += 1;
                              setDirtyTick(dirtyRef.current);
                              setShowInitiatorName(e.target.checked);
                          }}
                        />
                        <span>
                          <strong>Показать имя инициатора</strong>
                          <small>Имя после /, * или = в заметке уходит в отдельный столбец time report.</small>
                        </span>
                      </label>
                    </div>
                  )}
                </BarMenu>
                <BarMenu label="Ещё" icon="more" iconOnly>
                  {(close) => (
                    <>
                      <button type="button" role="menuitem" className="tt-inv-menu__item"
                        disabled={!coverModel || !docLoaded || saveBusy || downloadBusy != null}
                        onClick={() => {
                            close();
                            void handleSaveActivePageEdits();
                        }}>
                        <strong>{saveBusy ? 'Сохранение…' : 'Сохранить сейчас'}</strong>
                        <small>Правки и состав страниц сохраняются и сами</small>
                      </button>
                    </>
                  )}
                </BarMenu>
              </div>

              <div className="tt-inv-bar__view">
                <div className="tt-inv-bar__zoom" role="group" aria-label="Масштаб страницы документа">
                  <button type="button" className="tt-inv-bar__zoom-btn" onClick={zoomOut} disabled={sheetZoomPct <= SHEET_ZOOM_MIN} aria-label="Уменьшить масштаб" title="Уменьшить">−</button>
                  <BarMenu label={<span aria-live="polite">{sheetZoomPct}%</span>} align="right" buttonClassName="tt-inv-bar__zoom-val">
                    {(close) => (
                      <>
                        <button type="button" role="menuitem" className="tt-inv-menu__item tt-inv-menu__item--compact" onClick={() => {
                            close();
                            zoomFitWidth();
                        }}>По ширине окна</button>
                        <button type="button" role="menuitem" className="tt-inv-menu__item tt-inv-menu__item--compact" onClick={() => {
                            close();
                            zoomReset();
                        }}>Реальный размер (100%)</button>
                      </>
                    )}
                  </BarMenu>
                  <button type="button" className="tt-inv-bar__zoom-btn" onClick={zoomIn} disabled={sheetZoomPct >= SHEET_ZOOM_MAX} aria-label="Увеличить масштаб" title="Увеличить">+</button>
                </div>
                <span className="tt-inv-bar__pages" aria-live="polite" title="Текущая страница">
                  {activePage}&nbsp;/&nbsp;{pageCount}
                </span>
              </div>
            </div>
            <div ref={sheetStackRef} className="tt-inv-preview__sheet-stack" aria-label="Документ, прокрутка колёсиком мыши или жестами">
              <div className="tt-inv-preview__pages" style={pagesZoomStyle}>
                {!coverModel
                  ? (
                      <>
                        <InvoicePageSkeleton type="cover"/>
                        <InvoicePageSkeleton type="report"/>
                        <InvoicePageSkeleton type="invoice"/>
                      </>
                    )
                  : null}
                {coverModel
                  ? visiblePageSlots.map((slot, visibleIdx) => {
                      const pageNum = visibleIdx + 1;
                      if (slot.kind === 'cover') {
                          return (
                            <div
                              key={slot.key}
                              ref={(el) => {
                                pageRefs.current[visibleIdx] = el;
                              }}
                              className={`tt-inv-a4-page tt-inv-a4-page--cover${editingPage === pageNum ? ' tt-inv-a4-page--editing' : ''}`}
                              aria-label={`Страница ${pageNum} из ${pageCount} — сопроводительное письмо${editingPage === pageNum ? ', режим редактирования' : ''}`}
                            >
                              <InvoiceCoverLetter
                                model={pricedModel}
                                editable={editingPage === pageNum}
                                onChange={patchCoverModel}
                              />
                            </div>
                          );
                      }
                      if (slot.kind === 'timeReport') {
                          const summaryOnly = summaryOnOwnPage && slot.chunkIndex >= timeReportChunks.length;
                          const chunk = summaryOnly ? [] : (timeReportChunks[slot.chunkIndex] ?? []);
                          const lastDetail = timeReportChunks.length - 1;
                          return (
                            <div
                              key={slot.key}
                              ref={(el) => {
                                pageRefs.current[visibleIdx] = el;
                              }}
                              className={`tt-inv-a4-page tt-inv-a4-page--timerpt${combinedReport ? ' tt-inv-a4-page--creport' : ''}${editingPage === pageNum ? ' tt-inv-a4-page--editing' : ''}`}
                              aria-label={`Страница ${pageNum} из ${pageCount} — time report${slot.chunkIndex > 0 ? ', продолжение' : ''}`}
                            >
                              {combinedReport
                                ? (
                                    <CombinedReportPage
                                      report={combinedReport}
                                      pageIndex={slot.chunkIndex}
                                      pageNumber={reportPageNumberFor(slot)}
                                      editable={editingPage === pageNum}
                                      onChange={(next) => {
                                          dirtyRef.current += 1;
                                          setDirtyTick(dirtyRef.current);
                                          setCombinedReport(next);
                                      }}
                                    />
                                  )
                                : (
                              <InvoiceTimeReportPage
                                model={displayModel}
                                pack={resolvedTimeReportPack}
                                pageNumber={reportPageNumberFor(slot)}
                                detailRows={chunk}
                                continuation={slot.chunkIndex > 0}
                                summaryOnly={summaryOnly}
                                showDetailTotalRow={!summaryOnly && slot.chunkIndex === lastDetail}
                                showExpenseSection={!summaryOnly && slot.chunkIndex === lastDetail}
                                showMehnatSection={!summaryOnly && slot.chunkIndex === lastDetail}
                                showSummarySection={summaryOnly || slot.chunkIndex === lastDetail}
                                showInitiatorName={showInitiatorName}
                                editable={editingPage === pageNum}
                                onPatchDetailRow={(rowIndex, field, value) => patchDetailRowInChunk(slot.chunkIndex, rowIndex, field, value)}
                                onPatchExpenseRow={patchExpenseRow}
                                onPatchMehnatRow={patchMehnatRow}
                                onPatchFixedFeeRow={patchFixedFeeRow}
                                onPatchSummaryRow={patchSummaryRow}
                                onPatchPack={patchTimeReportPack}
                              />
                                )}
                            </div>
                          );
                      }
                      return (
                        <div
                          key={slot.key}
                          ref={(el) => {
                            pageRefs.current[visibleIdx] = el;
                          }}
                          className={`tt-inv-a4-page tt-inv-a4-page--invoice${editingPage === pageNum ? ' tt-inv-a4-page--editing' : ''}`}
                          aria-label={`Страница ${pageNum} из ${pageCount} — счёт`}
                        >
                          <InvoiceLegalInvoicePage
                            model={pricedModel}
                            session={session}
                            editable={editingPage === pageNum}
                            legalOverrides={pricedLegal}
                            onChangeLegalOverrides={patchLegalOverrides}
                            onChangeModel={patchCoverModel}
                          />
                        </div>
                      );
                  })
                  : null}
              </div>
            </div>
          </div>
        </div>
      </main>
      {exportPlan && coverModel ? <style>{INVOICE_EXPORT_PAGE_CSS}</style> : null}
      {exportPlan && coverModel ? (
        <div
          ref={exportHostRef}
          className="tt-inv-preview tt-inv-export"
          aria-hidden
          style={{ position: 'fixed', left: -20000, top: 0, width: '210mm', height: 'auto', overflow: 'visible', display: 'block', pointerEvents: 'none' }}
        >
          <div className="tt-inv-preview__pages">
            {exportPlan === 'measure'
              ? renderMeasurePages()
              : visiblePageSlots.map((slot, index) => (exportPlan.includes(index + 1) ? renderStaticPage(slot) : null))}
          </div>
        </div>
      ) : null}
    </div>);
}
