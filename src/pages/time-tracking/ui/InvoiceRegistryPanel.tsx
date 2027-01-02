import './TimeTrackingForms.css';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { getInvoiceDetailUrl } from '@shared/config';
import {
    formatAdvanceFeeLines,
    formatRegistryAmountCell,
    formatRegistryAmountUsd,
    INVOICE_REGISTRY_USD_COLUMN,
    registryUsdPersistItem,
    registryUsdRateDates,
    registryUsdRateHint,
    SYSTEM_INVOICE_REGISTRY_STATUSES,
    collectRegistryStatusOptions,
    normalizeRegistryStatusLabel,
    clientFilterAfterRename,
    rowsOfSameClient,
    withRegistryClientName,
    filterInvoiceRegistryRows,
    getInvoiceRegistrySheet,
    isInvoiceRegistryMoneyColumnKey,
    registryStatusToneClass,
    currentRegistryYear,
    hasInvoiceRegistrySeed,
    isInvoiceRegistryYearId,
    isManualRegistryYear,
    isSystemRegistryYear,
    loadInvoiceRegistryRows,
    registryCalendarYear,
    mergeRegistryPartnerNotes,
    parseRegistryAmount,
    formatRegistryAmount,
    splitSystemRowMoney,
    registryRowPartnerCodes,
    type InvoiceRegistryRow,
    type InvoiceRegistryYearId,
} from '@entities/time-tracking/model/invoiceRegistry';
import {
    fetchInvoiceUploadedPdfBlob,
    getInvoiceUploadedPdf,
    listInvoices,
    patchInvoice,
    registerInvoicePayment,
    replaceInvoicePdf,
    setInvoiceAmount,
    setInvoiceBankCommission,
    setInvoiceRegistryStatus,
    type InvoiceUploadedPdfMeta,
} from '@entities/time-tracking/api/domains/invoices';
import { INVOICE_STATUS_LABELS } from '@entities/time-tracking/invoiceUi';
import {
    createInvoiceRegistryRow,
    getInvoiceRegistrySheet as getInvoiceRegistrySheetApi,
    getInvoiceRegistryYears,
    MANUAL_2026_SEED_REVISION,
    patchInvoiceRegistryRow,
    replaceInvoiceRegistryArchiveSheet,
    replaceInvoiceRegistryRows,
    saveInvoiceRegistryClientName,
    saveInvoiceRegistryUsd,
    type InvoiceRegistryYearMeta,
} from '@entities/time-tracking/api/domains/invoiceRegistry';
import { fetchCbuParsedForDate, peekCachedCbuParsedForDate, type CbuParsed } from '@entities/expenses/model/cbuRates';
import { exportInvoiceRegistryExcel } from '@entities/time-tracking/lib/exportInvoiceRegistryExcel';
import { buildZip, uniqueZipName, type ZipEntry } from '@shared/lib/zipStore';
import { buildExistingInvoicePdfFile } from '../lib/invoicePageShared';
import {
    readInvoiceRegistryFilters,
    readInvoiceRegistryScroll,
    writeInvoiceRegistryFilters,
    writeInvoiceRegistryScroll,
    type InvoiceRegistryFilters,
} from '../lib/invoiceRegistryViewState';
import { useI18n } from '@shared/i18n';
import { useAppDialog } from '@shared/ui';
import { DatePicker } from '@shared/ui/DatePicker';
import { showToast } from '@shared/ui/app-toast';
import './InvoiceRegistryPanel.css';

type FocusCell = { rowId: string; key: string } | null;

function RegistryStatusDropdown({
    value,
    ariaLabel,
    readOnly,
    choices,
    allowCustom = true,
    onChange,
}: {
    value: string;
    ariaLabel: string;
    readOnly?: boolean;
    choices: readonly string[];
    allowCustom?: boolean;
    onChange: (next: string) => void;
}) {
    const uid = useId();
    const listId = `${uid}-list`;
    const [open, setOpen] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

    const label = normalizeRegistryStatusLabel(value) || '—';
    const [draft, setDraft] = useState(value);

    const options = useMemo(() => {
        const values = allowCustom
            ? collectRegistryStatusOptions([value, ...choices])
            : [...new Set(choices.map((item) => normalizeRegistryStatusLabel(item)).filter(Boolean))];
        return values.map((s) => ({ value: s, label: s }));
    }, [allowCustom, value, choices]);

    const updatePos = useCallback(() => {
        const btn = btnRef.current;
        if (!btn)
            return;
        const r = btn.getBoundingClientRect();
        const width = Math.max(r.width, 280);
        const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
        const below = r.bottom + 4;
        const menuH = Math.min(360, window.innerHeight - 16, (allowCustom ? 52 : 12) + options.length * 34);
        const top = below + menuH > window.innerHeight - 8
            ? Math.max(8, r.top - menuH - 4)
            : below;
        setMenuPos({ top, left, width });
    }, [allowCustom, options.length]);

    useLayoutEffect(() => {
        if (!open)
            return;
        updatePos();
    }, [open, updatePos]);

    useEffect(() => {
        if (!open)
            return;
        const onResize = () => updatePos();
        const onScroll = (e: Event) => {
            const target = e.target as Node | null;
            if (target && menuRef.current?.contains(target))
                return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                setOpen(false);
        };
        const onPointer = (e: PointerEvent) => {
            const t = e.target as Node;
            if (btnRef.current?.contains(t) || menuRef.current?.contains(t))
                return;
            setOpen(false);
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('scroll', onScroll, true);
        document.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onPointer, true);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('pointerdown', onPointer, true);
        };
    }, [open, updatePos]);

    return (
        <div className="tt-inv-reg-status">
            <button
                ref={btnRef}
                type="button"
                className={`tt-inv-reg-status__btn ${registryStatusToneClass(value)}${open ? ' tt-inv-reg-status__btn--open' : ''}`}
                aria-label={ariaLabel}
                aria-expanded={open}
                aria-haspopup="listbox"
                aria-controls={open ? listId : undefined}
                disabled={readOnly}
                title={value || undefined}
                onClick={() => {
                    if (readOnly)
                        return;
                    setDraft(value);
                    setOpen((v) => !v);
                }}
            >
                <span className="tt-inv-reg-status__label">{label}</span>
                <span className="tt-inv-reg-status__chev" aria-hidden>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <path d="M6 9l6 6 6-6"/>
                    </svg>
                </span>
            </button>
            {open && !readOnly && menuPos && createPortal(
                <div
                    ref={menuRef}
                    id={listId}
                    className="tt-inv-reg-status__menu"
                    role="listbox"
                    style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
                >
                    {options.map((opt) => {
                        const selected = opt.value === label;
                        return (
                            <button
                                key={opt.value || '__empty'}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                className={`tt-inv-reg-status__opt${selected ? ' tt-inv-reg-status__opt--active' : ''}`}
                                onClick={() => {
                                    onChange(opt.value);
                                    setOpen(false);
                                }}
                            >
                                <span className={`tt-inv-reg-status__dot ${registryStatusToneClass(opt.value)}`} aria-hidden />
                                {opt.label}
                            </button>
                        );
                    })}
                    {allowCustom && (
                    <form
                        className="tt-inv-reg-status__custom"
                        onSubmit={(e) => {
                            e.preventDefault();
                            onChange(draft.trim());
                            setOpen(false);
                        }}
                    >
                        <input
                            className="tt-inv-reg-status__custom-input"
                            value={draft}
                            aria-label={ariaLabel}
                            onChange={(e) => setDraft(e.target.value)}
                        />
                    </form>
                    )}
                </div>,
                document.body,
            )}
        </div>
    );
}

function registryMoney(value: number, hideZero = false): string {
    if (!Number.isFinite(value) || (hideZero && Math.abs(value) <= 0.009))
        return '';
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function applySystemRegistryStatus(invoiceId: string, label: string): Promise<{
    statusNote: string;
    dueOrPayment: string;
    balance: string;
}> {
    const updated = await setInvoiceRegistryStatus(invoiceId, label);
    const statusNote = INVOICE_STATUS_LABELS[updated.status] ?? label;
    return {
        statusNote,
        dueOrPayment: updated.dueDate || '',
        balance: registryMoney(updated.balanceDue, true),
    };
}

function systemInvoiceId(row: InvoiceRegistryRow): string {
    const explicit = String(row.invoiceId ?? '').trim();
    if (explicit)
        return explicit;
    return row.id.startsWith('sys-') ? row.id.slice(4) : '';
}

async function partnerNotesByInvoiceId(calendarYear: string): Promise<Map<string, string>> {
    const notes = new Map<string, string>();
    const limit = 500;
    for (let offset = 0; offset < 5000; offset += limit) {
        const page = await listInvoices({
            dateFrom: `${calendarYear}-01-01`,
            dateTo: `${calendarYear}-12-31`,
            limit,
            offset,
        });
        for (const item of page.items) {
            const raw = item as typeof item & { client_note?: string | null };
            const note = String(raw.clientNote ?? raw.client_note ?? '').trim();
            if (item.id && note)
                notes.set(item.id, note);
        }
        if (page.items.length < limit)
            break;
    }
    return notes;
}

const REGISTRY_PDF_MAX_MB = 25;

type RegistryPdfDoc = { blob: Blob; url: string; fileName: string; uploaded: InvoiceUploadedPdfMeta | null };

function formatPdfUploadedAt(iso: string | null | undefined): string {
    if (!iso)
        return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function loadRegistryPdf(invoiceId: string): Promise<Omit<RegistryPdfDoc, 'url'>> {
    let uploaded: InvoiceUploadedPdfMeta | null = null;
    try {
        uploaded = await getInvoiceUploadedPdf(invoiceId);
    }
    catch {
        uploaded = null;
    }
    if (uploaded)
        return { blob: await fetchInvoiceUploadedPdfBlob(invoiceId), fileName: uploaded.fileName, uploaded };
    const file = await buildExistingInvoicePdfFile(invoiceId);
    return { blob: file.blob, fileName: `${file.fileBase}.pdf`, uploaded: null };
}

function RegistryPdfPreview({
    invoiceId,
    canReplace,
    notice,
    onClose,
    onReplaced,
}: {
    invoiceId: string;
    canReplace: boolean;
    notice?: string;
    onClose: () => void;
    onReplaced?: (meta: InvoiceUploadedPdfMeta) => void;
}) {
    const { t } = useI18n();
    const { showConfirm } = useAppDialog();
    const [doc, setDoc] = useState<RegistryPdfDoc | null>(null);
    const [failed, setFailed] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        let objectUrl = '';
        let cancelled = false;
        setDoc(null);
        setFailed(false);
        void loadRegistryPdf(invoiceId)
            .then((loaded) => {
                if (cancelled)
                    return;
                objectUrl = URL.createObjectURL(loaded.blob);
                setDoc({ ...loaded, url: objectUrl });
            })
            .catch(() => {
                if (!cancelled)
                    setFailed(true);
            });
        return () => {
            cancelled = true;
            if (objectUrl)
                URL.revokeObjectURL(objectUrl);
        };
    }, [invoiceId, reloadKey]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !uploading)
                onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, uploading]);

    const download = () => {
        if (!doc)
            return;
        const a = document.createElement('a');
        a.href = doc.url;
        a.download = doc.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
    };

    const onFilePicked = async (file: File | undefined) => {
        if (fileInputRef.current)
            fileInputRef.current.value = '';
        if (!file)
            return;
        const looksLikePdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!looksLikePdf) {
            showToast({ message: t('timeTrackingPage.invoices.registry.pdf.notPdf'), variant: 'error' });
            return;
        }
        if (file.size > REGISTRY_PDF_MAX_MB * 1024 * 1024) {
            showToast({
                message: t('timeTrackingPage.invoices.registry.pdf.tooLarge').replace('{mb}', String(REGISTRY_PDF_MAX_MB)),
                variant: 'error',
            });
            return;
        }
        const ok = await showConfirm({
            title: t('timeTrackingPage.invoices.registry.pdf.replaceConfirmTitle'),
            message: t('timeTrackingPage.invoices.registry.pdf.replaceConfirmMessage').replace('{name}', file.name),
            confirmLabel: t('timeTrackingPage.invoices.registry.pdf.replaceConfirm'),
            cancelLabel: t('timeTrackingPage.common.cancel'),
        });
        if (!ok)
            return;
        setUploading(true);
        try {
            const meta = await replaceInvoicePdf(invoiceId, file);
            onReplaced?.(meta);
            setReloadKey((k) => k + 1);
            showToast({
                message: t('timeTrackingPage.invoices.registry.pdf.replaced').replace('{name}', meta.fileName),
                variant: 'success',
            });
        }
        catch (error: unknown) {
            showToast({
                message: error instanceof Error && error.message
                    ? error.message
                    : t('timeTrackingPage.invoices.registry.pdf.replaceFailed'),
                variant: 'error',
            });
        }
        finally {
            setUploading(false);
        }
    };

    const sourceLabel = doc?.uploaded
        ? `${t('timeTrackingPage.invoices.registry.pdf.uploaded')} · ${t('timeTrackingPage.invoices.registry.pdf.uploadedAt').replace('{date}', formatPdfUploadedAt(doc.uploaded.uploadedAt))}`
        : doc
            ? t('timeTrackingPage.invoices.registry.pdf.generated')
            : '';

    return createPortal(
        <div className="tt-inv-reg-pdf" role="presentation" onClick={uploading ? undefined : onClose}>
            <div
                className="tt-inv-reg-pdf__dialog"
                role="dialog"
                aria-modal="true"
                aria-label={doc?.fileName ?? 'PDF'}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="tt-inv-reg-pdf__bar">
                    <span className="tt-inv-reg-pdf__name">
                        {doc?.fileName ?? 'invoice.pdf'}
                        {sourceLabel ? (
                            <span className={`tt-inv-reg-pdf__source${doc?.uploaded ? ' tt-inv-reg-pdf__source--uploaded' : ''}`}>
                                {sourceLabel}
                            </span>
                        ) : null}
                    </span>
                    {canReplace ? (
                        <>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="application/pdf,.pdf"
                                hidden
                                onChange={(event) => void onFilePicked(event.target.files?.[0])}
                            />
                            <button
                                type="button"
                                className="tt-inv-reg__pdf"
                                disabled={uploading}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                {uploading
                                    ? t('timeTrackingPage.invoices.registry.pdf.replacing')
                                    : t('timeTrackingPage.invoices.registry.pdf.replace')}
                            </button>
                        </>
                    ) : null}
                    <button type="button" className="tt-inv-reg__pdf" disabled={!doc} onClick={download}>
                        {t('timeTrackingPage.invoices.detail.downloadPdf')}
                    </button>
                    <button type="button" className="tt-inv-reg__pdf" disabled={uploading} onClick={onClose}>
                        {t('timeTrackingPage.common.close')}
                    </button>
                </div>
                {notice ? <p className="tt-inv-reg-pdf__notice" role="status">{notice}</p> : null}
                {doc ? (
                    <iframe className="tt-inv-reg-pdf__frame" src={doc.url} title={doc.fileName} />
                ) : (
                    <p className="tt-inv-reg-pdf__status" role="status">
                        {failed
                            ? t('timeTrackingPage.invoices.errors.pdfFailed')
                            : t('timeTrackingPage.common.loading')}
                    </p>
                )}
            </div>
        </div>,
        document.body,
    );
}

function RegistryPdfButton({
    invoiceId,
    ariaLabel,
    uploadedFileName,
    staleHint = '',
    canReplace,
    onReplaced,
}: {
    invoiceId: string;
    ariaLabel: string;
    uploadedFileName?: string;
    staleHint?: string;
    canReplace: boolean;
    onReplaced?: (meta: InvoiceUploadedPdfMeta) => void;
}) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    const hasUpload = Boolean(uploadedFileName);
    return (
        <>
            <button
                type="button"
                className={`tt-inv-reg__pdf${hasUpload ? ' tt-inv-reg__pdf--uploaded' : ''}${staleHint ? ' tt-inv-reg__pdf--stale' : ''}`}
                disabled={!invoiceId}
                aria-label={ariaLabel}
                title={staleHint || (hasUpload ? `${t('timeTrackingPage.invoices.registry.pdf.uploaded')}: ${uploadedFileName}` : undefined)}
                onClick={() => {
                    if (invoiceId)
                        setOpen(true);
                }}
            >
                PDF
                {staleHint ? (
                    <span className="tt-inv-reg__pdf-badge tt-inv-reg__pdf-badge--stale">{t('timeTrackingPage.invoices.registry.pdf.staleBadge')}</span>
                ) : hasUpload ? (
                    <span className="tt-inv-reg__pdf-badge">{t('timeTrackingPage.invoices.registry.pdf.uploadedBadge')}</span>
                ) : null}
            </button>
            {open && invoiceId ? (
                <RegistryPdfPreview invoiceId={invoiceId} canReplace={canReplace} notice={staleHint} onClose={close} onReplaced={onReplaced} />
            ) : null}
        </>
    );
}

function IcoFullscreen({ exit }: { exit?: boolean }) {
    if (exit) {
        return (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M8 3v3a2 2 0 0 1-2 2H3"/>
                <path d="M21 8h-3a2 2 0 0 1-2-2V3"/>
                <path d="M3 16h3a2 2 0 0 1 2 2v3"/>
                <path d="M16 21v-3a2 2 0 0 1 2-2h3"/>
            </svg>
        );
    }
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 3H5a2 2 0 0 0-2 2v3"/>
            <path d="M21 8V5a2 2 0 0 0-2-2h-3"/>
            <path d="M3 16v3a2 2 0 0 0 2 2h3"/>
            <path d="M16 21h3a2 2 0 0 0 2-2v-3"/>
        </svg>
    );
}

function emptyRow(year: InvoiceRegistryYearId, keys: string[], index: number): InvoiceRegistryRow {
    const row: InvoiceRegistryRow = { id: `${year}-new-${Date.now()}-${index}` };
    for (const k of keys)
        row[k] = k === 'statusNote' ? 'Черновик' : '';
    return row;
}

const SYSTEM_DATE_KEYS = new Set(['issueDate', 'dueOrPayment']);

export function formatSystemRegistryDate(value: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
}

export function systemRegistryDisplayValue(key: string, value: string): string {
    if (SYSTEM_DATE_KEYS.has(key))
        return formatSystemRegistryDate(value);
    if (key === 'partner')
        return value.split(/\s*,\s*/).filter(Boolean).join('\n');
    return value;
}

function RegistrySystemMoneyCell({
    value,
    ariaLabel,
    hint,
    editable,
    staleHint = '',
    split = [],
    onStaleClick,
    onCommit,
}: {
    value: string;
    ariaLabel: string;
    hint: string;
    editable: boolean;
    staleHint?: string;
    split?: { partner: string; amount: number }[];
    onStaleClick?: () => void;
    onCommit: (next: string) => Promise<void>;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const editing = draft !== null;
    useEffect(() => {
        if (editing && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [editing]);

    const finish = async (next: string | null) => {
        setDraft(null);
        if (next === null || next.trim() === value.trim())
            return;
        setBusy(true);
        try {
            await onCommit(next);
        }
        catch {
        }
        finally {
            setBusy(false);
        }
    };

    if (draft !== null) {
        return (
            <td className="tt-inv-reg__td tt-inv-reg__td--editing tt-inv-reg__td--money" data-registry-edit="">
                <input
                    ref={inputRef}
                    type="text"
                    inputMode="decimal"
                    className="tt-inv-reg__input"
                    value={draft}
                    aria-label={ariaLabel}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={(e) => void finish(e.currentTarget.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            e.currentTarget.blur();
                        }
                        else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            void finish(null);
                        }
                    }}
                />
            </td>
        );
    }

    return (
        <td
            className={`tt-inv-reg__td tt-inv-reg__td--money${editable ? ' tt-inv-reg__td--sys-money' : ''}${busy ? ' is-busy' : ''}`}
            data-registry-edit={editable ? '' : undefined}
            tabIndex={editable ? 0 : undefined}
            role="gridcell"
            aria-label={ariaLabel}
            aria-busy={busy || undefined}
            title={editable ? hint : (value || undefined)}
            onClick={() => {
                if (editable && !busy)
                    setDraft(value);
            }}
            onKeyDown={(e) => {
                if (e.target === e.currentTarget && editable && !busy && (e.key === 'Enter' || e.key === 'F2')) {
                    e.preventDefault();
                    setDraft(value);
                }
            }}
        >
            {staleHint ? (
                <button
                    type="button"
                    className="tt-inv-reg__stale"
                    title={staleHint}
                    aria-label={staleHint}
                    onClick={(event) => {
                        event.stopPropagation();
                        onStaleClick?.();
                    }}
                >
                    PDF
                </button>
            ) : null}
            {split.length > 1 ? (
                <ul className="tt-inv-reg-fee tt-inv-reg-fee--split">
                    {split.map((part) => (
                        <li key={part.partner} className="tt-inv-reg-fee__row">
                            <span className="tt-inv-reg-fee__code">{part.partner}</span>
                            <span className="tt-inv-reg-fee__amounts">
                                <span className="tt-inv-reg-fee__amt">{formatRegistryAmount(part.amount)}</span>
                            </span>
                        </li>
                    ))}
                    <li className="tt-inv-reg-fee__row tt-inv-reg-fee__total">
                        <span className="tt-inv-reg-fee__amounts">
                            <span className="tt-inv-reg-fee__amt">{value}</span>
                        </span>
                    </li>
                </ul>
            ) : (
                <span className="tt-inv-reg__cell-text">{value || '\u00a0'}</span>
            )}
        </td>
    );
}

function AdvanceFeeReadout({ value }: { value: string }) {
    const lines = formatAdvanceFeeLines(value);
    if (lines.length === 0)
        return <span className="tt-inv-reg__cell-text">{'\u00a0'}</span>;
    return (
        <ul className="tt-inv-reg-fee">
            {lines.map((line, index) => (
                'partner' in line ? (
                    <li key={`${line.partner}-${index}`} className="tt-inv-reg-fee__row">
                        <span className="tt-inv-reg-fee__code">{line.partner}</span>
                        <span className="tt-inv-reg-fee__amounts">
                            {line.amounts.map((amount, amountIndex) => (
                                <span key={`${amount}-${amountIndex}`} className="tt-inv-reg-fee__amt">{amount}</span>
                            ))}
                        </span>
                    </li>
                ) : (
                    <li key={`text-${index}`} className="tt-inv-reg-fee__plain">{line.text}</li>
                )
            ))}
        </ul>
    );
}

function PartnerNoteDialog({
    value,
    title,
    onClose,
    onSave,
}: {
    value: string;
    title: string;
    onClose: () => void;
    onSave: (next: string) => Promise<void>;
}) {
    const { t } = useI18n();
    const [draft, setDraft] = useState(value);
    const [saving, setSaving] = useState(false);
    const areaRef = useRef<HTMLTextAreaElement | null>(null);
    useEffect(() => {
        areaRef.current?.focus();
    }, []);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !saving)
                onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, saving]);
    return createPortal(
        <div
            className="tt-inv-overlay tt-inv-reg-note-overlay"
            role="presentation"
            onClick={(event) => {
                event.stopPropagation();
                if (!saving)
                    onClose();
            }}
            onKeyDown={(event) => event.stopPropagation()}
        >
            <div
                className="tt-inv-dialog tt-inv-reg-note__dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="tt-inv-reg-note-title"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="tt-inv-dialog__head">
                    <div className="tt-inv-dialog__head-main">
                        <h3 id="tt-inv-reg-note-title">{title}</h3>
                    </div>
                    <button
                        type="button"
                        className="tt-inv-dialog__x"
                        aria-label={t('timeTrackingPage.common.close')}
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </div>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (saving)
                            return;
                        setSaving(true);
                        void onSave(draft).then(() => {
                            onClose();
                        }).catch(() => {
                            setSaving(false);
                        });
                    }}
                >
                    <div className="tt-inv-dialog__body">
                        <textarea
                            ref={areaRef}
                            className="tt-inv-reg-note__area"
                            value={draft}
                            rows={8}
                            aria-label={title}
                            onChange={(event) => setDraft(event.target.value)}
                        />
                    </div>
                    <div className="tt-inv-dialog__foot">
                        <button type="button" className="tt-reports__btn tt-reports__btn--outline" disabled={saving} onClick={onClose}>
                            {t('timeTrackingPage.common.cancel')}
                        </button>
                        <button type="submit" className="tt-reports__btn tt-reports__btn--accent" disabled={saving}>
                            {saving ? t('timeTrackingPage.common.loading') : t('timeTrackingPage.common.save')}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body,
    );
}

function ClientNameDialog({
    row,
    sameCount,
    onClose,
    onSave,
}: {
    row: InvoiceRegistryRow;
    sameCount: number;
    onClose: () => void;
    onSave: (name: string, everywhere: boolean) => Promise<void>;
}) {
    const { t } = useI18n();
    const titleId = useId();
    const current = String(row.billedTo ?? '');
    const original = String(row.billedToOriginal ?? '');
    const [draft, setDraft] = useState(current);
    const [everywhere, setEverywhere] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement | null>(null);
    useEffect(() => {
        inputRef.current?.select();
    }, []);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !saving)
                onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, saving]);
    const save = (name: string) => {
        setSaving(true);
        setError('');
        onSave(name, everywhere).then(onClose).catch((e: unknown) => {
            setError(e instanceof Error && e.message ? e.message : t('timeTrackingPage.invoices.registry.clientNameFailed'));
            setSaving(false);
        });
    };
    const unchanged = draft.trim() === '' || draft.trim() === current.trim();
    return createPortal(
        <div
            className="tt-inv-overlay tt-inv-reg-note-overlay"
            role="presentation"
            onClick={() => {
                if (!saving)
                    onClose();
            }}
        >
            <div
                className="tt-inv-dialog tt-inv-reg-note__dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="tt-inv-dialog__head">
                    <div className="tt-inv-dialog__head-main">
                        <h3 id={titleId}>{t('timeTrackingPage.invoices.registry.clientNameTitle')}</h3>
                    </div>
                    <button type="button" className="tt-inv-dialog__x" aria-label={t('timeTrackingPage.common.close')} disabled={saving} onClick={onClose}>×</button>
                </div>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!saving && !unchanged)
                            save(draft);
                    }}
                >
                    <div className="tt-inv-dialog__body tt-inv-reg-client">
                        <input
                            ref={inputRef}
                            type="text"
                            className="tt-inv-reg-note__area tt-inv-reg-client__input"
                            value={draft}
                            maxLength={300}
                            aria-label={t('timeTrackingPage.invoices.registry.clientNameTitle')}
                            onChange={(event) => setDraft(event.target.value)}
                        />
                        {sameCount > 1 ? (
                            <label className="tt-inv-reg-client__all">
                                <input type="checkbox" checked={everywhere} disabled={saving} onChange={(event) => setEverywhere(event.target.checked)} />
                                <span>
                                    {t('timeTrackingPage.invoices.registry.clientNameAll')
                                        .replace('{count}', String(sameCount))
                                        .replace('{name}', () => current)}
                                </span>
                            </label>
                        ) : null}
                        <p className="tt-inv-reg-client__hint">{t('timeTrackingPage.invoices.registry.clientNameHint')}</p>
                        {original ? (
                            <p className="tt-inv-reg-client__hint">
                                {t('timeTrackingPage.invoices.registry.clientNameOriginal').replace('{name}', () => original)}
                                {' '}
                                <button type="button" className="tt-inv-reg-client__restore" disabled={saving} onClick={() => save('')}>
                                    {t('timeTrackingPage.invoices.registry.clientNameRestore')}
                                </button>
                            </p>
                        ) : null}
                        {error ? <p className="tt-inv-reg-client__error" role="alert">{error}</p> : null}
                    </div>
                    <div className="tt-inv-dialog__foot">
                        <button type="button" className="tt-reports__btn tt-reports__btn--outline" disabled={saving} onClick={onClose}>
                            {t('timeTrackingPage.common.cancel')}
                        </button>
                        <button type="submit" className="tt-reports__btn tt-reports__btn--accent" disabled={saving || unchanged}>
                            {saving ? t('timeTrackingPage.common.loading') : t('timeTrackingPage.common.save')}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body,
    );
}

function RegistryClientCell({ value, ariaLabel, onEdit }: { value: string; ariaLabel: string; onEdit: () => void }) {
    const { t } = useI18n();
    return (
        <td className="tt-inv-reg__td tt-inv-reg__td--wide" title={value || undefined}>
            <div className="tt-inv-reg-note">
                <span className="tt-inv-reg__cell-text">{value || '\u00a0'}</span>
                <button
                    type="button"
                    className="tt-inv-reg-note__edit"
                    aria-label={ariaLabel}
                    title={t('timeTrackingPage.invoices.registry.clientNameTitle')}
                    onClick={onEdit}
                >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                </button>
            </div>
        </td>
    );
}

function RegistryPartnerNoteCell({
    value,
    ariaLabel,
    title,
    editable,
    onSave,
}: {
    value: string;
    ariaLabel: string;
    title: string;
    editable: boolean;
    onSave: (next: string) => Promise<void>;
}) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    return (
        <td className="tt-inv-reg__td tt-inv-reg__td--wide tt-inv-reg__td--note" title={value || undefined} data-registry-edit="">
            <div className="tt-inv-reg-note">
                <span className="tt-inv-reg__cell-text">{value || '\u00a0'}</span>
                {editable ? (
                    <button
                        type="button"
                        className="tt-inv-reg-note__edit"
                        aria-label={ariaLabel}
                        title={t('timeTrackingPage.invoices.registry.editPartnerNote')}
                        onClick={() => setOpen(true)}
                    >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                    </button>
                ) : null}
            </div>
            {open ? (
                <PartnerNoteDialog value={value} title={title} onClose={close} onSave={onSave} />
            ) : null}
        </td>
    );
}

function RegistryEditableCell({
    value,
    ariaLabel,
    wide,
    columnKey,
    editor = 'text',
    money = false,
    readOnly,
    active,
    invoiceId = '',
    statusChoices,
    allowCustomStatus = true,
    title,
    noteEditable = false,
    onSaveNote,
    pdfFileName,
    pdfStaleHint,
    pdfCanReplace = false,
    onPdfReplaced,
    onActivate,
    onChange,
    onBlurCommit,
}: {
    value: string;
    ariaLabel: string;
    wide?: boolean;
    columnKey?: string;
    editor?: 'text' | 'status' | 'pdf' | 'note';
    money?: boolean;
    readOnly?: boolean;
    active: boolean;
    invoiceId?: string;
    statusChoices: readonly string[];
    allowCustomStatus?: boolean;
    title?: string;
    noteEditable?: boolean;
    onSaveNote?: (next: string) => Promise<void>;
    pdfFileName?: string;
    pdfStaleHint?: string;
    pdfCanReplace?: boolean;
    onPdfReplaced?: (meta: InvoiceUploadedPdfMeta) => void;
    onActivate: () => void;
    onChange: (next: string) => void;
    onBlurCommit: () => void;
}) {
    const ref = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
    const isMoney = money && editor === 'text';
    useEffect(() => {
        if (active && editor === 'text' && ref.current) {
            ref.current.focus();
            if ('select' in ref.current)
                ref.current.select();
        }
    }, [active, editor]);

    if (editor === 'note' && onSaveNote) {
        return (
            <RegistryPartnerNoteCell
                value={value}
                ariaLabel={ariaLabel}
                title={title || ariaLabel}
                editable={noteEditable}
                onSave={onSaveNote}
            />
        );
    }

    if (editor === 'pdf') {
        return (
            <td className="tt-inv-reg__td tt-inv-reg__td--pdf">
                <RegistryPdfButton
                    invoiceId={invoiceId}
                    ariaLabel={ariaLabel}
                    uploadedFileName={pdfFileName}
                    staleHint={pdfStaleHint}
                    canReplace={pdfCanReplace}
                    onReplaced={onPdfReplaced}
                />
            </td>
        );
    }

    if (editor === 'status') {
        return (
            <td className="tt-inv-reg__td tt-inv-reg__td--status">
                <RegistryStatusDropdown
                    value={value}
                    ariaLabel={ariaLabel}
                    readOnly={readOnly}
                    choices={statusChoices}
                    allowCustom={allowCustomStatus}
                    onChange={onChange}
                />
            </td>
        );
    }

    if (!active) {
        const display = isMoney ? formatRegistryAmountCell(value) : value;
        const fee = columnKey === 'advanceFee';
        return (
            <td
                className={`tt-inv-reg__td${wide ? ' tt-inv-reg__td--wide' : ''}${isMoney ? ' tt-inv-reg__td--money' : ''}${fee ? ' tt-inv-reg__td--fee' : ''}${columnKey === 'seqNo' ? ' tt-inv-reg__td--pin' : ''}`}
                data-registry-edit={columnKey === 'details' ? '' : undefined}
                onClick={onActivate}
                onFocus={onActivate}
                tabIndex={0}
                role="gridcell"
                aria-label={ariaLabel}
                title={title || (fee ? value : (display || undefined))}
            >
                {fee ? <AdvanceFeeReadout value={value} /> : <span className="tt-inv-reg__cell-text">{display || '\u00a0'}</span>}
            </td>
        );
    }

    const multiline = !isMoney && (wide || value.includes('\n') || value.length > 48);
    if (multiline) {
        return (
            <td className={`tt-inv-reg__td tt-inv-reg__td--editing${wide ? ' tt-inv-reg__td--wide' : ''}`}>
                <textarea
                    ref={(el) => { ref.current = el; }}
                    className="tt-inv-reg__input tt-inv-reg__input--area"
                    value={value}
                    aria-label={ariaLabel}
                    rows={Math.min(6, Math.max(2, value.split('\n').length + 1))}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={() => {
                        if (isMoney) {
                            const next = formatRegistryAmountCell(value);
                            if (next !== value)
                                onChange(next);
                        }
                        onBlurCommit();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                            e.preventDefault();
                            (e.target as HTMLTextAreaElement).blur();
                        }
                    }}
                />
            </td>
        );
    }

    return (
        <td className={`tt-inv-reg__td tt-inv-reg__td--editing${isMoney ? ' tt-inv-reg__td--money' : ''}`}>
            <input
                ref={(el) => { ref.current = el; }}
                type="text"
                inputMode={isMoney ? 'decimal' : undefined}
                className="tt-inv-reg__input"
                value={value}
                aria-label={ariaLabel}
                onChange={(e) => onChange(e.target.value)}
                onBlur={(e) => {
                    if (isMoney) {
                        const next = formatRegistryAmountCell(e.currentTarget.value);
                        if (next !== value)
                            onChange(next);
                    }
                    onBlurCommit();
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                    }
                }}
            />
        </td>
    );
}

function RegistryMonthMenu({
    labels,
    selected,
    allLabel,
    ariaLabel,
    onToggle,
}: {
    labels: string[];
    selected: Set<number>;
    allLabel: string;
    ariaLabel: string;
    onToggle: (month: number) => void;
}) {
    const uid = useId();
    const listId = `${uid}-months`;
    const [open, setOpen] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

    const buttonLabel = selected.size === 0
        ? allLabel
        : selected.size === 1
            ? labels[[...selected][0]! - 1] ?? allLabel
            : `${allLabel} (${selected.size})`;

    const updatePos = useCallback(() => {
        const btn = btnRef.current;
        if (!btn)
            return;
        const r = btn.getBoundingClientRect();
        const width = Math.max(r.width, 220);
        const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
        const menuH = 320;
        const below = r.bottom + 4;
        const top = below + menuH > window.innerHeight - 8
            ? Math.max(8, r.top - menuH - 4)
            : below;
        setMenuPos({ top, left, width });
    }, []);

    useLayoutEffect(() => {
        if (!open)
            return;
        updatePos();
    }, [open, updatePos]);

    useEffect(() => {
        if (!open)
            return;
        const onResize = () => updatePos();
        const onScroll = (e: Event) => {
            const target = e.target as Node | null;
            if (target && menuRef.current?.contains(target))
                return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                setOpen(false);
        };
        const onPointer = (e: PointerEvent) => {
            const t = e.target as Node;
            if (btnRef.current?.contains(t) || menuRef.current?.contains(t))
                return;
            setOpen(false);
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('scroll', onScroll, true);
        document.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onPointer, true);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('pointerdown', onPointer, true);
        };
    }, [open, updatePos]);

    return (
        <>
            <button
                ref={btnRef}
                type="button"
                className={`tt-inv-reg__filter tt-inv-reg__month-btn${open ? ' tt-inv-reg__month-btn--open' : ''}`}
                aria-label={ariaLabel}
                aria-expanded={open}
                aria-haspopup="listbox"
                aria-controls={open ? listId : undefined}
                onClick={() => setOpen((v) => !v)}
            >
                <span className="tt-inv-reg__month-btn-label">{buttonLabel}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                    <path d="M6 9l6 6 6-6"/>
                </svg>
            </button>
            {open && menuPos && createPortal(
                <div
                    ref={menuRef}
                    id={listId}
                    className="tt-inv-reg__month-menu"
                    role="listbox"
                    aria-multiselectable
                    style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
                >
                    {labels.map((label, index) => {
                        const month = index + 1;
                        const on = selected.has(month);
                        return (
                            <button
                                key={label}
                                type="button"
                                role="option"
                                aria-selected={on}
                                className={`tt-inv-reg__month-opt${on ? ' tt-inv-reg__month-opt--on' : ''}`}
                                onClick={() => onToggle(month)}
                            >
                                <span className="tt-inv-reg__month-check" aria-hidden>{on ? '✓' : ''}</span>
                                {label}
                            </button>
                        );
                    })}
                </div>,
                document.body,
            )}
        </>
    );
}

function RegistryChoiceMenu({
    options,
    selected,
    allLabel,
    ariaLabel,
    searchPlaceholder,
    emptyLabel,
    onToggle,
    menuWidth = 240,
}: {
    options: string[];
    selected: Set<string>;
    allLabel: string;
    ariaLabel: string;
    searchPlaceholder: string;
    emptyLabel: string;
    onToggle: (value: string) => void;
    menuWidth?: number;
}) {
    const uid = useId();
    const listId = `${uid}-choices`;
    const searchRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

    const buttonLabel = selected.size === 0
        ? allLabel
        : selected.size === 1
            ? [...selected][0] ?? allLabel
            : `${allLabel} (${selected.size})`;
    const needle = query.trim().toLocaleLowerCase('ru');
    const shown = needle
        ? options.filter((option) => option.toLocaleLowerCase('ru').includes(needle))
        : options;

    const updatePos = useCallback(() => {
        const btn = btnRef.current;
        if (!btn)
            return;
        const r = btn.getBoundingClientRect();
        const width = Math.max(r.width, menuWidth);
        const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
        const menuH = 320;
        const below = r.bottom + 4;
        const top = below + menuH > window.innerHeight - 8
            ? Math.max(8, r.top - menuH - 4)
            : below;
        setMenuPos({ top, left, width });
    }, [menuWidth]);

    useEffect(() => {
        if (!open)
            setQuery('');
    }, [open]);

    useLayoutEffect(() => {
        if (!open)
            return;
        updatePos();
        searchRef.current?.focus();
    }, [open, updatePos]);

    useEffect(() => {
        if (!open)
            return;
        const onResize = () => updatePos();
        const onScroll = (e: Event) => {
            const target = e.target as Node | null;
            if (target && menuRef.current?.contains(target))
                return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                setOpen(false);
        };
        const onPointer = (e: PointerEvent) => {
            const t = e.target as Node;
            if (btnRef.current?.contains(t) || menuRef.current?.contains(t))
                return;
            setOpen(false);
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('scroll', onScroll, true);
        document.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onPointer, true);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('pointerdown', onPointer, true);
        };
    }, [open, updatePos]);

    return (
        <>
            <button
                ref={btnRef}
                type="button"
                className={`tt-inv-reg__filter tt-inv-reg__month-btn${open ? ' tt-inv-reg__month-btn--open' : ''}`}
                aria-label={ariaLabel}
                aria-expanded={open}
                aria-haspopup="listbox"
                aria-controls={open ? listId : undefined}
                onClick={() => setOpen((v) => !v)}
            >
                <span className="tt-inv-reg__month-btn-label">{buttonLabel}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                    <path d="M6 9l6 6 6-6"/>
                </svg>
            </button>
            {open && menuPos && createPortal(
                <div
                    ref={menuRef}
                    id={listId}
                    className="tt-inv-reg__month-menu tt-inv-reg__choice-menu"
                    role="listbox"
                    aria-multiselectable
                    style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
                >
                    <input
                        ref={searchRef}
                        type="search"
                        className="tt-inv-reg__menu-search"
                        value={query}
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    <div className="tt-inv-reg__menu-list">
                        {shown.length === 0 ? (
                            <p className="tt-inv-reg__menu-empty">{emptyLabel}</p>
                        ) : shown.map((option) => {
                            const on = selected.has(option);
                            return (
                                <button
                                    key={option}
                                    type="button"
                                    role="option"
                                    aria-selected={on}
                                    className={`tt-inv-reg__month-opt${on ? ' tt-inv-reg__month-opt--on' : ''}`}
                                    onClick={() => onToggle(option)}
                                >
                                    <span className="tt-inv-reg__month-check" aria-hidden>{on ? '✓' : ''}</span>
                                    <span className="tt-inv-reg__month-opt-label">{option}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
}

const REGISTRY_YEAR_KEY = 'tt-inv-reg-year';

function readRegistryYear(): InvoiceRegistryYearId {
    try {
        const saved = window.localStorage.getItem(REGISTRY_YEAR_KEY) ?? window.sessionStorage.getItem(REGISTRY_YEAR_KEY);
        if (saved && isInvoiceRegistryYearId(saved))
            return saved;
    }
    catch {
    }
    return currentRegistryYear();
}

export function InvoiceRegistryPanel({
    readOnly = false,
    variant = 'default',
}: {
    readOnly?: boolean;
    variant?: 'default' | 'accounting';
}) {
    const { t, locale } = useI18n();
    const { showConfirm } = useAppDialog();
    const navigate = useNavigate();
    const accountingEmbed = variant === 'accounting';
    const openInvoiceDetail = useCallback((invoiceId: string) => {
        const id = invoiceId.trim();
        if (!id)
            return;
        navigate(getInvoiceDetailUrl(id, accountingEmbed ? { variant: 'accounting' } : undefined));
    }, [accountingEmbed, navigate]);
    const [year, setYear] = useState<InvoiceRegistryYearId>(readRegistryYear);
    const [rows, setRows] = useState<InvoiceRegistryRow[]>([]);
    const [years, setYears] = useState<InvoiceRegistryYearMeta[]>([]);
    const [sheetMode, setSheetMode] = useState<'active' | 'archive' | 'system'>('active');
    const [loading, setLoading] = useState(true);
    const [dirty, setDirty] = useState(false);
    const [focus, setFocus] = useState<FocusCell>(null);
    const [clientEdit, setClientEdit] = useState<InvoiceRegistryRow | null>(null);
    const [stalePdfRow, setStalePdfRow] = useState<InvoiceRegistryRow | null>(null);
    const closeStalePdf = useCallback(() => setStalePdfRow(null), []);
    const closeClientEdit = useCallback(() => setClientEdit(null), []);
    const [initialFilters] = useState(() => readInvoiceRegistryFilters(year));
    const [search, setSearch] = useState(initialFilters.search);
    const [partners, setPartners] = useState<Set<string>>(() => new Set(initialFilters.partners));
    const [clients, setClients] = useState<Set<string>>(() => new Set(initialFilters.clients));
    const [currencies, setCurrencies] = useState<Set<string>>(() => new Set(initialFilters.currencies));
    const [statuses, setStatuses] = useState<Set<string>>(() => new Set(initialFilters.statuses));
    const [numberQuery, setNumberQuery] = useState(initialFilters.numberQuery);
    const [dateFrom, setDateFrom] = useState(initialFilters.dateFrom);
    const [dateTo, setDateTo] = useState(initialFilters.dateTo);
    const [months, setMonths] = useState<Set<number>>(() => new Set(initialFilters.months));
    const filtersYearRef = useRef<InvoiceRegistryYearId>(year);
    const tableWrapRef = useRef<HTMLDivElement | null>(null);
    const scrollSaveFrame = useRef<number | null>(null);
    const [fullscreen, setFullscreen] = useState(false);
    const [exportBusy, setExportBusy] = useState(false);
    const [pdfZip, setPdfZip] = useState<{ done: number; total: number } | null>(null);
    const sheet = useMemo(() => getInvoiceRegistrySheet(year), [year]);
    const columns = sheet.columns;
    const columnKeys = useMemo(
        () => columns.map((c) => c.key).filter((key) => key !== INVOICE_REGISTRY_USD_COLUMN),
        [columns],
    );
    const [usdRates, setUsdRates] = useState<Record<string, CbuParsed>>({});
    const [usdFailed, setUsdFailed] = useState<Record<string, true>>({});
    const usdRatesRef = useRef(usdRates);
    const usdFailedRef = useRef(usdFailed);
    usdRatesRef.current = usdRates;
    usdFailedRef.current = usdFailed;
    const usdRateDates = useMemo(() => registryUsdRateDates(rows), [rows]);

    useEffect(() => {
        let cancelled = false;
        const knownRates = usdRatesRef.current;
        const knownFailed = usdFailedRef.current;
        const cached = usdRateDates.filter((iso) => !knownRates[iso] && peekCachedCbuParsedForDate(iso));
        if (cached.length > 0) {
            setUsdRates((prev) => {
                const next = { ...prev };
                for (const iso of cached) {
                    const parsed = peekCachedCbuParsedForDate(iso);
                    if (parsed)
                        next[iso] = parsed;
                }
                return next;
            });
        }
        const missing = usdRateDates.filter((iso) => !knownRates[iso] && !knownFailed[iso] && !peekCachedCbuParsedForDate(iso));
        if (missing.length === 0)
            return () => {
                cancelled = true;
            };
        void (async () => {
            for (let index = 0; index < missing.length; index += 4) {
                const chunk = missing.slice(index, index + 4);
                const loaded = await Promise.all(chunk.map(async (iso) => {
                    try {
                        return [iso, await fetchCbuParsedForDate(iso)] as const;
                    }
                    catch {
                        return [iso, null] as const;
                    }
                }));
                if (cancelled)
                    return;
                setUsdRates((prev) => {
                    const next = { ...prev };
                    for (const [iso, parsed] of loaded) {
                        if (parsed)
                            next[iso] = parsed;
                    }
                    return next;
                });
                setUsdFailed((prev) => {
                    const next = { ...prev };
                    for (const [iso, parsed] of loaded) {
                        if (!parsed)
                            next[iso] = true;
                    }
                    return next;
                });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [usdRateDates]);

    const usdSaveKey = useRef('');
    useEffect(() => {
        if (year === 'checklist')
            return undefined;
        const items = rows.flatMap((row) => {
            const item = registryUsdPersistItem(row, usdRates, usdFailed);
            return item ? [item] : [];
        });
        if (items.length === 0)
            return undefined;
        const key = `${year}:${items.map((item) => `${item.id}=${item.basis}:${item.amountUsd}`).join(';')}`;
        if (usdSaveKey.current === key)
            return undefined;
        usdSaveKey.current = key;
        let cancelled = false;
        void saveInvoiceRegistryUsd(year, items)
            .then(() => {
                if (cancelled)
                    return;
                const byId = new Map(items.map((item) => [item.id, item]));
                setRows((prev) => prev.map((row) => {
                    const item = byId.get(row.id);
                    return item ? { ...row, amountUsd: item.amountUsd, amountUsdBasis: item.basis } : row;
                }));
            })
            .catch(() => {
                if (usdSaveKey.current === key)
                    usdSaveKey.current = '';
            });
        return () => {
            cancelled = true;
            if (usdSaveKey.current === key)
                usdSaveKey.current = '';
        };
    }, [rows, usdFailed, usdRates, year]);

    const systemSheet = isSystemRegistryYear(year);
    const manualSheet = isManualRegistryYear(year);
    const canEditYear = !readOnly && !systemSheet && year !== 'checklist';
    const seededYearsRef = useRef<Set<string>>(new Set());

    const refreshYears = useCallback(() => {
        void getInvoiceRegistryYears()
            .then((payload) => setYears(payload.years))
            .catch(() => {
                showToast({
                    message: t('timeTrackingPage.invoices.registry.loadFailed'),
                    variant: 'error',
                });
            });
    }, [t]);

    useEffect(() => {
        refreshYears();
    }, [refreshYears]);

    // A remembered or a default year the server does not list (e.g. the clock of this computer is ahead).
    useEffect(() => {
        if (years.length > 0 && !years.some((item) => item.id === year))
            setYear(years[0]!.id);
    }, [years, year]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setFocus(null);
        setClientEdit(null);
        if (filtersYearRef.current !== year) {
            const saved = readInvoiceRegistryFilters(year);
            setSearch(saved.search);
            setPartners(new Set(saved.partners));
            setClients(new Set(saved.clients));
            setCurrencies(new Set(saved.currencies));
            setStatuses(new Set(saved.statuses));
            setNumberQuery(saved.numberQuery);
            setDateFrom(saved.dateFrom);
            setDateTo(saved.dateTo);
            setMonths(new Set(saved.months));
        }

        const loadSheet = async () => {
            try {
                let loadedSheet = await getInvoiceRegistrySheetApi(year);
                if (cancelled)
                    return;

                const apiRows = Array.isArray(loadedSheet.rows) ? loadedSheet.rows : [];
                const needsSeed = hasInvoiceRegistrySeed(year)
                    && apiRows.length === 0
                    && !seededYearsRef.current.has(year)
                    && !readOnly;

                if (year === '2026' && !readOnly) {
                    const catalog = await getInvoiceRegistryYears();
                    if (cancelled)
                        return;
                    setYears(catalog.years);
                    if (catalog.seedRevision2026 !== null && catalog.seedRevision2026 !== MANUAL_2026_SEED_REVISION) {
                        const { rows: seedRows } = await loadInvoiceRegistryRows('2026');
                        if (cancelled)
                            return;
                        await replaceInvoiceRegistryRows('2026', seedRows, {
                            force: seedRows.length === 0,
                            seedRevision: MANUAL_2026_SEED_REVISION,
                        });
                        loadedSheet = await getInvoiceRegistrySheetApi('2026');
                        if (cancelled)
                            return;
                        refreshYears();
                    }
                }

                if (needsSeed) {
                    seededYearsRef.current.add(year);
                    const { rows: seedRows } = await loadInvoiceRegistryRows(year);
                    if (cancelled)
                        return;
                    if (seedRows.length > 0) {
                        if (year === '2026') {
                            await replaceInvoiceRegistryRows(year, seedRows, { seedRevision: MANUAL_2026_SEED_REVISION });
                        }
                        else {
                            await replaceInvoiceRegistryArchiveSheet(year, seedRows);
                        }
                        loadedSheet = await getInvoiceRegistrySheetApi(year);
                        if (cancelled)
                            return;
                        showToast({
                            message: t('timeTrackingPage.invoices.registry.seedImported')
                                .replace('{count}', String(seedRows.length))
                                .replace('{year}', year === 'checklist' ? 'check list' : year),
                            variant: 'info',
                        });
                        refreshYears();
                    }
                }

                if (cancelled)
                    return;
                let nextRows = Array.isArray(loadedSheet.rows) ? loadedSheet.rows : [];
                if (isSystemRegistryYear(year) && nextRows.length > 0) {
                    try {
                        nextRows = mergeRegistryPartnerNotes(nextRows, await partnerNotesByInvoiceId(registryCalendarYear(year)));
                    }
                    catch {
                    }
                    if (cancelled)
                        return;
                }
                setRows(nextRows);
                setSheetMode(loadedSheet.mode === 'archive' || loadedSheet.mode === 'system' ? loadedSheet.mode : 'active');
                setDirty(false);
            }
            catch {
                if (cancelled)
                    return;
                setRows([]);
                showToast({
                    message: t('timeTrackingPage.invoices.registry.loadFailed'),
                    variant: 'error',
                });
            }
            finally {
                if (!cancelled)
                    setLoading(false);
            }
        };

        void loadSheet();
        return () => {
            cancelled = true;
        };
    }, [year, t, readOnly, refreshYears]);

    useEffect(() => {
        if (filtersYearRef.current !== year) {
            filtersYearRef.current = year;
            return;
        }
        const filters: InvoiceRegistryFilters = {
            search,
            partners: [...partners],
            clients: [...clients],
            currencies: [...currencies],
            statuses: [...statuses],
            numberQuery,
            dateFrom,
            dateTo,
            months: [...months],
        };
        writeInvoiceRegistryFilters(year, filters);
    }, [year, search, partners, clients, currencies, statuses, numberQuery, dateFrom, dateTo, months]);

    // The table gets exactly the height left below the filters, so both of its scrollbars stay on screen
    // and the page itself does not scroll as well. Fullscreen and the accounting page size it with CSS.
    const [fitHeight, setFitHeight] = useState<number | null>(null);
    useLayoutEffect(() => {
        const wrap = tableWrapRef.current;
        if (loading || fullscreen || accountingEmbed || !wrap) {
            setFitHeight(null);
            return;
        }
        const scroller = wrap.closest<HTMLElement>('.time-page__content');
        const update = () => {
            let available: number;
            if (scroller) {
                const top = wrap.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
                // What the page shows below the table: later siblings, margins and bottom paddings of each
                // wrapper up to the scroll container (not a wrapper's empty space from a min-height).
                const px = (node: Element, prop: 'marginBottom' | 'paddingBottom' | 'borderBottomWidth') =>
                    Number.parseFloat(getComputedStyle(node)[prop]) || 0;
                let below = 0;
                let el: HTMLElement = wrap;
                for (;;) {
                    const parent: HTMLElement | null = el.parentElement;
                    if (!parent)
                        break;
                    const last = parent.lastElementChild;
                    below += last && last !== el
                        ? last.getBoundingClientRect().bottom + px(last, 'marginBottom') - el.getBoundingClientRect().bottom
                        : px(el, 'marginBottom');
                    below += px(parent, 'paddingBottom') + px(parent, 'borderBottomWidth');
                    if (parent === scroller)
                        break;
                    el = parent;
                }
                available = scroller.clientHeight - top - below;
            }
            else {
                available = window.innerHeight - wrap.getBoundingClientRect().top - window.scrollY - 16;
            }
            setFitHeight(Math.max(320, Math.floor(available)));
        };
        update();
        const observer = new ResizeObserver(update);
        if (scroller)
            observer.observe(scroller);
        for (const sibling of Array.from(wrap.parentElement?.children ?? [])) {
            if (sibling !== wrap)
                observer.observe(sibling);
        }
        window.addEventListener('resize', update);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', update);
        };
    }, [loading, fullscreen, accountingEmbed]);

    useLayoutEffect(() => {
        if (loading)
            return;
        const wrap = tableWrapRef.current;
        const saved = readInvoiceRegistryScroll(year);
        if (!wrap || !saved)
            return;
        wrap.scrollTop = saved.top;
        wrap.scrollLeft = saved.left;
    }, [loading, year]);

    useEffect(() => () => {
        if (scrollSaveFrame.current !== null)
            window.cancelAnimationFrame(scrollSaveFrame.current);
    }, []);

    const onTableScroll = useCallback(() => {
        if (scrollSaveFrame.current !== null)
            return;
        scrollSaveFrame.current = window.requestAnimationFrame(() => {
            scrollSaveFrame.current = null;
            const wrap = tableWrapRef.current;
            if (wrap)
                writeInvoiceRegistryScroll(year, { top: wrap.scrollTop, left: wrap.scrollLeft });
        });
    }, [year]);

    const statusChoices = useMemo(() => {
        if (systemSheet)
            return [...SYSTEM_INVOICE_REGISTRY_STATUSES];
        return collectRegistryStatusOptions(rows.map((row) => String(row.statusNote ?? '')));
    }, [rows, systemSheet]);
    const archiveSaveTimer = useRef<number | null>(null);
    const pendingArchiveSave = useRef<{ year: InvoiceRegistryYearId; rows: InvoiceRegistryRow[] } | null>(null);

    const persistArchiveRows = useCallback((next: InvoiceRegistryRow[], sheetYear: InvoiceRegistryYearId) => {
        if (isManualRegistryYear(sheetYear) || isSystemRegistryYear(sheetYear) || sheetYear === 'checklist')
            return;
        pendingArchiveSave.current = { year: sheetYear, rows: next };
        if (archiveSaveTimer.current !== null)
            window.clearTimeout(archiveSaveTimer.current);
        archiveSaveTimer.current = window.setTimeout(() => {
            archiveSaveTimer.current = null;
            pendingArchiveSave.current = null;
            void replaceInvoiceRegistryArchiveSheet(
                sheetYear,
                next,
            ).catch(() => {
                showToast({
                    message: t('timeTrackingPage.invoices.registry.loadFailed'),
                    variant: 'error',
                });
            });
        }, 400);
    }, [t]);

    useEffect(() => () => {
        if (archiveSaveTimer.current !== null)
            window.clearTimeout(archiveSaveTimer.current);
        const pending = pendingArchiveSave.current;
        pendingArchiveSave.current = null;
        if (!pending || isManualRegistryYear(pending.year) || isSystemRegistryYear(pending.year) || pending.year === 'checklist')
            return;
        void replaceInvoiceRegistryArchiveSheet(
            pending.year,
            pending.rows,
        );
    }, [year]);

    const partnerOptions = useMemo(() => {
        const codes = new Map<string, string>();
        for (const row of rows) {
            for (const code of registryRowPartnerCodes(String(row.partner ?? ''))) {
                if (!codes.has(code.toUpperCase()))
                    codes.set(code.toUpperCase(), code);
            }
        }
        return [...codes.values()].sort((a, b) => a.localeCompare(b, 'ru'));
    }, [rows]);
    const clientOptions = useMemo(() => {
        const byKey = new Map<string, string>();
        for (const row of rows) {
            const name = String(row.billedTo ?? '').trim();
            if (!name)
                continue;
            const key = name.toLocaleLowerCase('ru');
            if (!byKey.has(key))
                byKey.set(key, name);
        }
        return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'ru'));
    }, [rows]);
    const currencyOptions = useMemo(() => {
        const codes = new Set<string>();
        for (const row of rows) {
            const code = String(row.currency ?? '').trim().toUpperCase();
            if (code)
                codes.add(code);
        }
        return [...codes].sort((a, b) => a.localeCompare(b, 'en'));
    }, [rows]);
    const monthLabels = useMemo(() => {
        const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'ru', { month: 'long' });
        return Array.from({ length: 12 }, (_, index) => {
            const raw = fmt.format(new Date(2026, index, 1));
            return raw.charAt(0).toUpperCase() + raw.slice(1);
        });
    }, [locale]);
    const filtersActive = partners.size > 0
        || clients.size > 0
        || currencies.size > 0
        || statuses.size > 0
        || numberQuery.trim() !== ''
        || dateFrom !== ''
        || dateTo !== ''
        || months.size > 0;
    const filteredRows = useMemo(() => filterInvoiceRegistryRows(rows, {
        search,
        searchKeys: columnKeys,
        partners,
        clients,
        currencies,
        statuses,
        numberQuery,
        dateFrom,
        dateTo,
        months,
    }), [rows, search, columnKeys, partners, clients, currencies, statuses, numberQuery, dateFrom, dateTo, months]);

    const yearExportLabel = year === 'checklist'
        ? t('timeTrackingPage.invoices.registry.checklistTab')
        : systemSheet
            ? t('timeTrackingPage.invoices.registry.systemTab').replace('{year}', registryCalendarYear(year))
            : year;

    const handleDownloadAllPdf = useCallback(async () => {
        if (pdfZip)
            return;
        const targets = filteredRows
            .map((row) => ({ row, invoiceId: systemInvoiceId(row) }))
            .filter((item) => item.invoiceId);
        if (targets.length === 0) {
            showToast({ message: t('timeTrackingPage.invoices.registry.pdfZipEmpty'), variant: 'warning' });
            return;
        }
        setPdfZip({ done: 0, total: targets.length });
        const entries: ZipEntry[] = [];
        const failed: string[] = [];
        const taken = new Set<string>();
        let next = 0;
        let done = 0;
        const worker = async () => {
            while (next < targets.length) {
                const { row, invoiceId } = targets[next++]!;
                const label = String(row.clientNumber || invoiceId);
                try {
                    const doc = await loadRegistryPdf(invoiceId);
                    entries.push({ name: uniqueZipName(doc.fileName || `${label}.pdf`, taken), data: new Uint8Array(await doc.blob.arrayBuffer()) });
                }
                catch (error) {
                    failed.push(`${label} — ${error instanceof Error ? error.message : String(error)}`);
                }
                done += 1;
                setPdfZip({ done, total: targets.length });
            }
        };
        try {
            await Promise.all([worker(), worker(), worker()]);
            entries.sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
            if (failed.length > 0)
                entries.push({ name: '_не_скачались.txt', data: new TextEncoder().encode(failed.join('\r\n')) });
            const stamp = new Date().toISOString().slice(0, 10);
            const fileName = `Счета ${yearExportLabel} ${stamp}.zip`;
            const url = URL.createObjectURL(buildZip(entries));
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
            showToast({
                message: t('timeTrackingPage.invoices.registry.pdfZipDone')
                    .replace('{ok}', String(targets.length - failed.length))
                    .replace('{total}', String(targets.length)),
                variant: failed.length > 0 ? 'warning' : 'success',
            });
        }
        catch {
            showToast({ message: t('timeTrackingPage.invoices.registry.pdfZipFailed'), variant: 'error' });
        }
        finally {
            setPdfZip(null);
        }
    }, [filteredRows, pdfZip, t, yearExportLabel]);

    const handleExportExcel = useCallback(async () => {
        if (exportBusy)
            return;
        if (filteredRows.length === 0) {
            showToast({ message: t('timeTrackingPage.invoices.registry.exportExcelEmpty'), variant: 'warning' });
            return;
        }
        setExportBusy(true);
        try {
            const file = await exportInvoiceRegistryExcel({
                rows: systemSheet
                    ? filteredRows.map((row) => ({
                        ...row,
                        issueDate: formatSystemRegistryDate(String(row.issueDate ?? '')),
                        dueOrPayment: formatSystemRegistryDate(String(row.dueOrPayment ?? '')),
                    }))
                    : filteredRows,
                columns,
                sheetName: sheet.sheetName,
                yearLabel: yearExportLabel,
                usdRates,
                usdFailed,
            });
            showToast({
                message: t('timeTrackingPage.invoices.registry.exportExcelDone').replace('{file}', file),
                variant: 'info',
            });
        }
        catch (e) {
            const msg = e instanceof Error && e.message === 'empty'
                ? t('timeTrackingPage.invoices.registry.exportExcelEmpty')
                : (e instanceof Error ? e.message : t('timeTrackingPage.invoices.registry.exportExcelFailed'));
            showToast({
                message: msg || t('timeTrackingPage.invoices.registry.exportExcelFailed'),
                variant: 'error',
            });
        }
        finally {
            setExportBusy(false);
        }
    }, [columns, exportBusy, filteredRows, sheet.sheetName, t, systemSheet, usdFailed, usdRates, yearExportLabel]);

    const toggleCurrency = (code: string) => {
        setCurrencies((prev) => {
            const next = new Set(prev);
            if (next.has(code))
                next.delete(code);
            else
                next.add(code);
            return next;
        });
    };
    const togglePartner = (code: string) => {
        setPartners((prev) => {
            const next = new Set(prev);
            if (next.has(code))
                next.delete(code);
            else
                next.add(code);
            return next;
        });
    };
    const toggleClient = (name: string) => {
        setClients((prev) => {
            const next = new Set(prev);
            if (next.has(name))
                next.delete(name);
            else
                next.add(name);
            return next;
        });
    };
    const saveClientName = async (row: InvoiceRegistryRow, name: string, everywhere: boolean) => {
        const targets = everywhere ? rowsOfSameClient(rows, row) : [row];
        await saveInvoiceRegistryClientName(year, targets.map(systemInvoiceId).filter(Boolean), name);
        const ids = new Set(targets.map((item) => item.id));
        const next = rows.map((item) => (ids.has(item.id) ? withRegistryClientName(item, name) : item));
        setRows((prev) => prev.map((item) => (ids.has(item.id) ? withRegistryClientName(item, name) : item)));
        setClients((prev) => clientFilterAfterRename(prev, String(row.billedTo ?? ''), next, next.filter((item) => ids.has(item.id))));
        showToast({
            message: t('timeTrackingPage.invoices.registry.clientNameSaved').replace('{count}', String(targets.length)),
            variant: 'success',
        });
    };
    const toggleMonth = (month: number) => {
        setMonths((prev) => {
            const next = new Set(prev);
            if (next.has(month))
                next.delete(month);
            else
                next.add(month);
            return next;
        });
    };
    const toggleStatus = (label: string) => {
        setStatuses((prev) => {
            const next = new Set(prev);
            if (next.has(label))
                next.delete(label);
            else
                next.add(label);
            return next;
        });
    };
    const clearFilters = () => {
        setPartners(new Set());
        setClients(new Set());
        setCurrencies(new Set());
        setStatuses(new Set());
        setNumberQuery('');
        setDateFrom('');
        setDateTo('');
        setMonths(new Set());
    };

    const pdfStaleHint = (row: InvoiceRegistryRow | undefined) => {
        const printed = String(row?.pdfAmount ?? '').trim();
        return row && printed
            ? t('timeTrackingPage.invoices.registry.pdf.staleHint').replace('{pdf}', printed).replace('{amount}', String(row.amount ?? ''))
            : '';
    };
    const markPdfReplaced = (rowId: string, meta: InvoiceUploadedPdfMeta) => {
        setRows((prev) => prev.map((item) => (
            item.id === rowId
                ? { ...item, pdfFileName: meta.fileName, pdfUploadedAt: meta.uploadedAt ?? '', pdfAmount: '' }
                : item
        )));
    };

    const saveSystemMoney = useCallback(async (row: InvoiceRegistryRow, key: string, next: string) => {
        const invoiceId = systemInvoiceId(row);
        if (!invoiceId || readOnly)
            return;
        const fail = (message: string) => {
            showToast({ message, variant: 'error' });
            throw new Error(message);
        };
        const amount = next.trim() ? parseRegistryAmount(next) : null;
        if (next.trim() && (amount == null || amount < 0))
            fail(t('timeTrackingPage.invoices.registry.paidInvalid'));
        const errorText = (error: unknown) => (error instanceof Error && error.message
            ? error.message
            : t('timeTrackingPage.invoices.registry.loadFailed'));

        if (key === 'amount') {
            if (amount == null || amount < 0.005)
                fail(t('timeTrackingPage.invoices.registry.amountInvalid'));
            const from = parseRegistryAmount(String(row.amount ?? '')) ?? 0;
            const to = Math.round((amount ?? 0) * 100) / 100;
            if (Math.abs(to - from) < 0.005)
                return;
            const agreed = await showConfirm({
                title: t('timeTrackingPage.invoices.registry.amountConfirmTitle'),
                message: t('timeTrackingPage.invoices.registry.amountConfirmMessage')
                    .replace('{invoice}', String(row.clientNumber ?? '') || invoiceId)
                    .replace('{from}', registryMoney(from))
                    .replace('{to}', registryMoney(to))
                    .replace('{currency}', String(row.currency ?? '').trim()),
                confirmLabel: t('timeTrackingPage.invoices.registry.amountConfirmConfirm'),
                cancelLabel: t('timeTrackingPage.invoices.registry.paidConfirmCancel'),
            });
            if (!agreed)
                return;
            try {
                const saved = await setInvoiceAmount(invoiceId, to);
                setRows((prev) => prev.map((item) => (
                    item.id === row.id
                        ? {
                            ...item,
                            amount: registryMoney(saved.totalAmount),
                            pdfAmount: saved.pdfTotalAmount == null ? '' : registryMoney(saved.pdfTotalAmount),
                            balance: registryMoney(saved.balanceDue, true),
                            statusNote: INVOICE_STATUS_LABELS[saved.status] ?? item.statusNote ?? '',
                        }
                        : item
                )));
                showToast({
                    message: t(saved.pdfTotalAmount == null ? 'timeTrackingPage.invoices.registry.amountSaved' : 'timeTrackingPage.invoices.registry.amountSavedPdf'),
                    variant: 'success',
                });
            }
            catch (error: unknown) {
                fail(errorText(error));
            }
            return;
        }

        if (key === 'bankCommission') {
            try {
                const saved = await setInvoiceBankCommission(invoiceId, amount);
                setRows((prev) => prev.map((item) => (
                    item.id === row.id
                        ? {
                            ...item,
                            bankCommission: saved.bankCommission == null ? '' : registryMoney(saved.bankCommission),
                            balance: registryMoney(saved.balanceDue, true),
                            statusNote: INVOICE_STATUS_LABELS[saved.status] ?? item.statusNote ?? '',
                        }
                        : item
                )));
                showToast({ message: t('timeTrackingPage.invoices.registry.commissionSaved'), variant: 'success' });
            }
            catch (error: unknown) {
                fail(errorText(error));
            }
            return;
        }

        const before = parseRegistryAmount(String(row.advanceFee ?? '')) ?? 0;
        const after = amount ?? 0;
        const delta = Math.round((after - before) * 100) / 100;
        if (Math.abs(delta) < 0.005)
            return;
        if (delta < 0)
            fail(t('timeTrackingPage.invoices.registry.paidDecrease'));
        const currency = String(row.currency ?? '').trim();
        const ok = await showConfirm({
            title: t('timeTrackingPage.invoices.registry.paidConfirmTitle'),
            message: t('timeTrackingPage.invoices.registry.paidConfirmMessage')
                .replace('{invoice}', String(row.clientNumber ?? '') || invoiceId)
                .replace('{from}', registryMoney(before))
                .replace('{to}', registryMoney(after))
                .replace('{delta}', registryMoney(delta))
                .replace('{currency}', currency),
            confirmLabel: t('timeTrackingPage.invoices.registry.paidConfirmConfirm'),
            cancelLabel: t('timeTrackingPage.invoices.registry.paidConfirmCancel'),
        });
        if (!ok)
            return;
        try {
            const saved = await registerInvoicePayment(invoiceId, {
                amount: delta.toFixed(2),
                note: t('timeTrackingPage.invoices.registry.paidNote'),
            });
            setRows((prev) => prev.map((item) => (
                item.id === row.id
                    ? {
                        ...item,
                        advanceFee: registryMoney(saved.amountPaid, true),
                        balance: registryMoney(saved.balanceDue, true),
                        statusNote: INVOICE_STATUS_LABELS[saved.status] ?? item.statusNote ?? '',
                    }
                    : item
            )));
            showToast({ message: t('timeTrackingPage.invoices.registry.paidSaved'), variant: 'success' });
        }
        catch (error: unknown) {
            fail(errorText(error));
        }
    }, [readOnly, showConfirm, t]);

    const patchCell = useCallback((rowId: string, key: string, value: string) => {
        const apply = () => {
        if (systemSheet) {
            if (readOnly || key !== 'statusNote')
                return;
            const row = rows.find((item) => item.id === rowId);
            const invoiceId = row ? systemInvoiceId(row) : '';
            const previous = String(row?.statusNote ?? '');
            if (!invoiceId || value === previous)
                return;
            setRows((prev) => prev.map((item) => (item.id === rowId ? { ...item, statusNote: value } : item)));
            void applySystemRegistryStatus(invoiceId, value)
                .then((saved) => {
                    setRows((prev) => prev.map((item) => (item.id === rowId ? { ...item, ...saved } : item)));
                })
                .catch((error: unknown) => {
                    setRows((prev) => prev.map((item) => (item.id === rowId ? { ...item, statusNote: previous } : item)));
                    showToast({
                        message: error instanceof Error && error.message
                            ? error.message
                            : t('timeTrackingPage.invoices.registry.loadFailed'),
                        variant: 'error',
                    });
                });
            return;
        }
        if (!canEditYear)
            return;
        setRows((prev) => {
            const next = prev.map((r) => (r.id === rowId ? { ...r, [key]: value } : r));
            if (!manualSheet)
                persistArchiveRows(next, year);
            return next;
        });
        setDirty(true);
        if (manualSheet) {
            void patchInvoiceRegistryRow(year, rowId, { [key]: value })
                .catch(() => {
                    showToast({
                        message: t('timeTrackingPage.invoices.registry.loadFailed'),
                        variant: 'error',
                    });
                });
        }
        };
        if (key !== 'statusNote') {
            apply();
            return;
        }
        const row = rows.find((item) => item.id === rowId);
        const previous = String(row?.statusNote ?? '');
        if (value === previous)
            return;
        const invoiceLabel = [String(row?.clientNumber ?? '').trim(), String(row?.billedTo ?? '').trim()]
            .filter(Boolean)
            .join(' · ') || t('timeTrackingPage.invoices.registry.confirmStatusInvoice');
        void showConfirm({
            title: t('timeTrackingPage.invoices.registry.confirmStatusTitle'),
            message: t('timeTrackingPage.invoices.registry.confirmStatusMessage')
                .replace('{invoice}', invoiceLabel)
                .replace('{from}', previous || '—')
                .replace('{to}', value || '—'),
            confirmLabel: t('timeTrackingPage.invoices.registry.confirmStatusConfirm'),
            cancelLabel: t('timeTrackingPage.invoices.registry.confirmStatusCancel'),
        }).then((ok) => {
            if (ok)
                apply();
        });
    }, [canEditYear, manualSheet, persistArchiveRows, readOnly, rows, showConfirm, systemSheet, t, year]);

    const addRow = useCallback(() => {
        if (!canEditYear)
            return;
        if (!manualSheet) {
            setRows((prev) => {
                const next = [...prev, emptyRow(year, columnKeys, prev.length + 1)];
                persistArchiveRows(next, year);
                return next;
            });
            setDirty(true);
            return;
        }
        const draft = emptyRow(year, columnKeys, rows.length + 1);
        setRows((prev) => [...prev, draft]);
        void createInvoiceRegistryRow(year, {
            seqNo: '',
            billedTo: '',
            currency: 'USD',
            amount: '',
            details: '',
            partner: '',
            issueDate: '',
            dueOrPayment: '',
            clientNumber: '',
            statusNote: 'Черновик',
            advanceFee: '',
            balance: '',
        }).then((created) => {
            setRows((prev) => prev.map((r) => (r.id === draft.id ? created : r)));
            setDirty(true);
            refreshYears();
        }).catch(() => {
            showToast({ message: t('timeTrackingPage.invoices.registry.loadFailed'), variant: 'error' });
        });
    }, [canEditYear, manualSheet, persistArchiveRows, rows.length, year, columnKeys, t, refreshYears]);

    const resetToSeed = useCallback(() => {
        // Without an Excel sheet a reset would only erase the year.
        if (readOnly || !hasInvoiceRegistrySeed(year))
            return;
        setLoading(true);
        void loadInvoiceRegistryRows(year)
            .then(async ({ rows: seedRows }) => {
                if (year === '2026')
                    await replaceInvoiceRegistryRows(year, seedRows, { force: seedRows.length === 0, seedRevision: MANUAL_2026_SEED_REVISION });
                else
                    await replaceInvoiceRegistryArchiveSheet(year, seedRows, { force: seedRows.length === 0 });
                return getInvoiceRegistrySheetApi(year);
            })
            .then((loadedSheet) => {
                setRows(Array.isArray(loadedSheet.rows) ? loadedSheet.rows : []);
                setSheetMode(loadedSheet.mode === 'archive' || loadedSheet.mode === 'system' ? loadedSheet.mode : 'active');
                setDirty(false);
                showToast({
                    message: t('timeTrackingPage.invoices.registry.resetDone'),
                    variant: 'info',
                });
                refreshYears();
            })
            .catch(() => {
                showToast({
                    message: t('timeTrackingPage.invoices.registry.loadFailed'),
                    variant: 'error',
                });
            })
            .finally(() => setLoading(false));
    }, [readOnly, year, t, refreshYears]);

    useEffect(() => {
        if (!fullscreen)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !focus && !clientEdit) {
                e.preventDefault();
                setFullscreen(false);
            }
        };
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [fullscreen, focus, clientEdit]);

    const panel = (
        <div className={`tt-inv-reg${fullscreen ? ' tt-inv-reg--fullscreen' : ''}`} role="tabpanel" aria-label={t('timeTrackingPage.invoices.tabs.registry')}>
            <div className="tt-inv-reg__toolbar">
                <nav className="tt-reports__type-nav tt-inv-reg__year-nav" role="tablist" aria-label={t('timeTrackingPage.invoices.registry.yearTabsAria')}>
                    {(years.length > 0 ? years : [{ id: year, sheetName: sheet.sheetName, mode: sheetMode, rowCount: rows.length }]).map((s) => (
                        <button
                            key={s.id}
                            type="button"
                            role="tab"
                            aria-selected={year === s.id}
                            className={`tt-reports__type-tab${year === s.id ? ' tt-reports__type-tab--active' : ''}`}
                            onClick={() => {
                                setYear(s.id);
                                try {
                                    window.localStorage.setItem(REGISTRY_YEAR_KEY, s.id);
                                }
                                catch {
                                }
                            }}
                        >
                            {s.id === 'checklist'
                                ? t('timeTrackingPage.invoices.registry.checklistTab')
                                : isSystemRegistryYear(s.id)
                                    ? t('timeTrackingPage.invoices.registry.systemTab').replace('{year}', registryCalendarYear(s.id))
                                    : s.id}
                        </button>
                    ))}
                </nav>
                <div className="tt-inv-reg__toolbar-actions">
                    <input
                        type="search"
                        className="tt-settings__search tt-inv-reg__search"
                        placeholder={t('timeTrackingPage.invoices.registry.searchPlaceholder')}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label={t('timeTrackingPage.invoices.registry.searchAria')}
                    />
                    {!readOnly && (
                        <>
                            {canEditYear && (
                                <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={addRow} disabled={loading}>
                                    {t('timeTrackingPage.invoices.registry.addRow')}
                                </button>
                            )}
                            {hasInvoiceRegistrySeed(year) && (
                            <button
                                type="button"
                                className="tt-reports__btn tt-reports__btn--outline"
                                onClick={resetToSeed}
                                disabled={loading}
                                title={rows.length === 0
                                    ? t('timeTrackingPage.invoices.registry.seedHint')
                                    : t('timeTrackingPage.invoices.registry.resetHint')}
                            >
                                {rows.length === 0
                                    ? t('timeTrackingPage.invoices.registry.seedFromExcel')
                                    : t('timeTrackingPage.invoices.registry.reset')}
                            </button>
                            )}
                        </>
                    )}
                    <button
                        type="button"
                        className="tt-reports__btn tt-reports__btn--outline"
                        onClick={() => void handleExportExcel()}
                        disabled={loading || exportBusy || filteredRows.length === 0}
                        title={exportBusy
                            ? t('timeTrackingPage.invoices.registry.exportExcelBusy')
                            : t('timeTrackingPage.invoices.registry.exportExcel')}
                    >
                        {exportBusy
                            ? t('timeTrackingPage.invoices.registry.exportExcelBusy')
                            : t('timeTrackingPage.invoices.registry.exportExcel')}
                    </button>
                    {systemSheet ? (
                        <button
                            type="button"
                            className="tt-reports__btn tt-reports__btn--outline"
                            onClick={() => void handleDownloadAllPdf()}
                            disabled={loading || pdfZip != null || filteredRows.length === 0}
                            aria-busy={pdfZip != null}
                        >
                            {pdfZip
                                ? t('timeTrackingPage.invoices.registry.pdfZipBusy').replace('{done}', String(pdfZip.done)).replace('{total}', String(pdfZip.total))
                                : t('timeTrackingPage.invoices.registry.pdfZip')}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        className="tt-inv-reg__fullscreen-btn"
                        onClick={() => setFullscreen((v) => !v)}
                        title={fullscreen
                            ? t('timeTrackingPage.invoices.registry.exitFullscreen')
                            : t('timeTrackingPage.invoices.registry.enterFullscreen')}
                        aria-label={fullscreen
                            ? t('timeTrackingPage.invoices.registry.exitFullscreen')
                            : t('timeTrackingPage.invoices.registry.enterFullscreen')}
                        aria-pressed={fullscreen}
                    >
                        <IcoFullscreen exit={fullscreen} />
                    </button>
                </div>
            </div>

            <div className="tt-inv-reg__filters">
                <RegistryChoiceMenu
                    options={partnerOptions}
                    selected={partners}
                    allLabel={t('timeTrackingPage.invoices.registry.filterPartnerAll')}
                    ariaLabel={t('timeTrackingPage.invoices.registry.filterPartner')}
                    searchPlaceholder={t('timeTrackingPage.invoices.registry.filterSearch')}
                    emptyLabel={t('timeTrackingPage.invoices.registry.filterEmpty')}
                    onToggle={togglePartner}
                />
                <RegistryChoiceMenu
                    options={clientOptions}
                    selected={clients}
                    allLabel={t('timeTrackingPage.invoices.registry.filterClientAll')}
                    ariaLabel={t('timeTrackingPage.invoices.registry.filterClient')}
                    searchPlaceholder={t('timeTrackingPage.invoices.registry.filterSearch')}
                    emptyLabel={t('timeTrackingPage.invoices.registry.filterEmpty')}
                    onToggle={toggleClient}
                    menuWidth={320}
                />
                <RegistryChoiceMenu
                    options={currencyOptions}
                    selected={currencies}
                    allLabel={t('timeTrackingPage.invoices.registry.filterCurrencyAll')}
                    ariaLabel={t('timeTrackingPage.invoices.registry.filterCurrency')}
                    searchPlaceholder={t('timeTrackingPage.invoices.registry.filterSearch')}
                    emptyLabel={t('timeTrackingPage.invoices.registry.filterEmpty')}
                    onToggle={toggleCurrency}
                    menuWidth={180}
                />
                <RegistryChoiceMenu
                    options={statusChoices}
                    selected={statuses}
                    allLabel={t('timeTrackingPage.invoices.registry.filterStatusAll')}
                    ariaLabel={t('timeTrackingPage.invoices.registry.filterStatus')}
                    searchPlaceholder={t('timeTrackingPage.invoices.registry.filterSearch')}
                    emptyLabel={t('timeTrackingPage.invoices.registry.filterEmpty')}
                    onToggle={toggleStatus}
                    menuWidth={280}
                />
                <input
                    type="search"
                    className="tt-settings__search tt-inv-reg__filter tt-inv-reg__filter--number"
                    placeholder={t('timeTrackingPage.invoices.registry.filterNumber')}
                    aria-label={t('timeTrackingPage.invoices.registry.filterNumber')}
                    value={numberQuery}
                    onChange={(e) => setNumberQuery(e.target.value)}
                />
                <label className="tt-inv-reg__filter-label">
                    {t('timeTrackingPage.invoices.registry.filterDateFrom')}
                    <DatePicker
                        className="tt-inv-reg__date"
                        value={dateFrom}
                        max={dateTo || undefined}
                        portal
                        portalZIndex={1400}
                        emptyLabel="дд.мм.гггг"
                        showChevron={false}
                        title={t('timeTrackingPage.invoices.registry.filterDateFrom')}
                        onChange={setDateFrom}
                    />
                </label>
                <label className="tt-inv-reg__filter-label">
                    {t('timeTrackingPage.invoices.registry.filterDateTo')}
                    <DatePicker
                        className="tt-inv-reg__date"
                        value={dateTo}
                        min={dateFrom || undefined}
                        portal
                        portalZIndex={1400}
                        emptyLabel="дд.мм.гггг"
                        showChevron={false}
                        title={t('timeTrackingPage.invoices.registry.filterDateTo')}
                        onChange={setDateTo}
                    />
                </label>
                <RegistryMonthMenu
                    labels={monthLabels}
                    selected={months}
                    allLabel={t('timeTrackingPage.invoices.registry.filterMonthAll')}
                    ariaLabel={t('timeTrackingPage.invoices.registry.filterMonth')}
                    onToggle={toggleMonth}
                />
                {filtersActive && (
                    <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={clearFilters}>
                        {t('timeTrackingPage.invoices.registry.filterClear')}
                    </button>
                )}
                {(partners.size > 0 || clients.size > 0 || currencies.size > 0 || statuses.size > 0 || months.size > 0) && (
                    <div className="tt-inv-reg__chips">
                        {[...partners].map((code) => (
                            <button key={code} type="button" className="tt-inv-reg__chip" onClick={() => togglePartner(code)}>
                                {code}
                                <span aria-hidden>×</span>
                            </button>
                        ))}
                        {[...clients].map((name) => (
                            <button key={name} type="button" className="tt-inv-reg__chip" onClick={() => toggleClient(name)}>
                                {name}
                                <span aria-hidden>×</span>
                            </button>
                        ))}
                        {[...currencies].map((code) => (
                            <button key={code} type="button" className="tt-inv-reg__chip" onClick={() => toggleCurrency(code)}>
                                {code}
                                <span aria-hidden>×</span>
                            </button>
                        ))}
                        {[...statuses].map((label) => (
                            <button key={label} type="button" className="tt-inv-reg__chip" onClick={() => toggleStatus(label)}>
                                {label}
                                <span aria-hidden>×</span>
                            </button>
                        ))}
                        {[...months].sort((a, b) => a - b).map((month) => (
                            <button key={month} type="button" className="tt-inv-reg__chip" onClick={() => toggleMonth(month)}>
                                {monthLabels[month - 1]}
                                <span aria-hidden>×</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <p className="tt-inv-reg__meta">
                {t('timeTrackingPage.invoices.registry.sheetLabel').replace('{sheet}', sheet.sheetName)}
                {' · '}
                {t('timeTrackingPage.invoices.registry.rowCount')
                    .replace('{shown}', String(filteredRows.length))
                    .replace('{total}', String(rows.length))}
                {dirty ? ` · ${t('timeTrackingPage.invoices.registry.savedOnServer')}` : ''}
                {sheetMode === 'system' ? ` · ${t('timeTrackingPage.invoices.registry.systemReadonly')}` : ''}
            </p>

            {loading ? (
                <p className="tt-tm-hint" role="status">{t('timeTrackingPage.common.loading')}</p>
            ) : (
                <div
                    className="tt-inv-reg__table-wrap"
                    ref={tableWrapRef}
                    onScroll={onTableScroll}
                    style={fitHeight === null ? undefined : { height: fitHeight, maxHeight: fitHeight }}
                >
                    <table className={`tt-inv-reg__table${canEditYear ? ' tt-inv-reg__table--editable' : ''}`} role="grid">
                        <thead>
                            <tr>
                                {columns.map((col) => (
                                    <th
                                        key={col.key}
                                        className={`tt-inv-reg__th${col.wide ? ' tt-inv-reg__th--wide' : ''}${col.key === 'seqNo' ? ' tt-inv-reg__th--pin' : ''}`}
                                        scope="col"
                                        title={col.label}
                                    >
                                        {col.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td
                                        className="tt-inv-reg__empty-cell"
                                        colSpan={columns.length}
                                    >
                                        {search.trim()
                                            ? t('timeTrackingPage.invoices.registry.noRows')
                                            : t('timeTrackingPage.invoices.registry.emptyDb')}
                                    </td>
                                </tr>
                            ) : filteredRows.map((row, idx) => {
                                const invoiceId = systemInvoiceId(row);
                                const canOpenInvoice = Boolean(invoiceId) && !canEditYear;
                                return (
                                <tr
                                    key={row.id}
                                    className={`tt-inv-reg__tr${canOpenInvoice ? ' tt-inv-reg__tr--openable' : ''}`}
                                    tabIndex={canOpenInvoice ? 0 : undefined}
                                    aria-label={canOpenInvoice
                                        ? t('timeTrackingPage.invoices.registry.openInvoiceAria')
                                            .replace('{number}', String(row.clientNumber || invoiceId))
                                        : undefined}
                                    onClick={(event) => {
                                        if (!canOpenInvoice)
                                            return;
                                        const target = event.target as HTMLElement | null;
                                        if (target?.closest('button, a, input, textarea, select, .tt-inv-reg__td--status, .tt-inv-reg__td--pdf, .tt-inv-reg-status, [data-registry-edit]'))
                                            return;
                                        openInvoiceDetail(invoiceId);
                                    }}
                                    onKeyDown={(event) => {
                                        if (!canOpenInvoice)
                                            return;
                                        if (event.key !== 'Enter' && event.key !== ' ')
                                            return;
                                        const target = event.target as HTMLElement | null;
                                        if (target?.closest('button, a, input, textarea, select, .tt-inv-reg__td--status, .tt-inv-reg__td--pdf, .tt-inv-reg-status, [data-registry-edit]'))
                                            return;
                                        event.preventDefault();
                                        openInvoiceDetail(invoiceId);
                                    }}
                                >
                                    {columns.map((col) => {
                                        const usdColumn = col.key === INVOICE_REGISTRY_USD_COLUMN;
                                        const rawVal = usdColumn
                                            ? formatRegistryAmountUsd(row, usdRates, usdFailed)
                                            : (row[col.key] ?? '');
                                        const val = systemSheet ? systemRegistryDisplayValue(col.key, rawVal) : rawVal;
                                        const usdHint = usdColumn
                                            ? registryUsdRateHint(row, usdRates, usdFailed)
                                            : '';
                                        const active = focus?.rowId === row.id && focus.key === col.key;
                                        const money = isInvoiceRegistryMoneyColumnKey(col.key);
                                        const systemStatus = systemSheet && col.key === 'statusNote';
                                        const canEditCell = !usdColumn && (canEditYear || (systemStatus && !readOnly));
                                        if (col.key === 'billedTo' && systemSheet && !readOnly && invoiceId) {
                                            return (
                                                <RegistryClientCell
                                                    key={col.key}
                                                    value={val}
                                                    ariaLabel={`${t('timeTrackingPage.invoices.registry.clientNameTitle')}, ${t('timeTrackingPage.invoices.registry.rowN').replace('{n}', String(idx + 1))}`}
                                                    onEdit={() => setClientEdit(row)}
                                                />
                                            );
                                        }
                                        if (col.editor === 'systemMoney') {
                                            return (
                                                <RegistrySystemMoneyCell
                                                    key={col.key}
                                                    value={val}
                                                    hint={t('timeTrackingPage.invoices.registry.moneyCellHint')}
                                                    editable={!readOnly && Boolean(invoiceId)}
                                                    ariaLabel={`${col.label}, ${t('timeTrackingPage.invoices.registry.rowN').replace('{n}', String(idx + 1))}`}
                                                    staleHint={col.key === 'amount' ? pdfStaleHint(row) : ''}
                                                    split={col.key === 'advanceFee' ? splitSystemRowMoney(row, val) : undefined}
                                                    onStaleClick={() => setStalePdfRow(row)}
                                                    onCommit={(next) => saveSystemMoney(row, col.key, next)}
                                                />
                                            );
                                        }
                                        return (
                                            <RegistryEditableCell
                                                key={col.key}
                                                value={val}
                                                wide={col.wide}
                                                columnKey={col.key}
                                                editor={col.editor}
                                                invoiceId={invoiceId}
                                                money={money}
                                                readOnly={!canEditCell}
                                                statusChoices={statusChoices}
                                                allowCustomStatus={!systemStatus}
                                                title={usdHint || col.label}
                                                noteEditable={col.editor === 'note' && !readOnly && Boolean(invoiceId)}
                                                pdfFileName={String(row.pdfFileName ?? '')}
                                                pdfStaleHint={pdfStaleHint(row)}
                                                pdfCanReplace={col.editor === 'pdf' && systemSheet && !readOnly && Boolean(invoiceId)}
                                                onPdfReplaced={col.editor === 'pdf' ? (meta) => markPdfReplaced(row.id, meta) : undefined}
                                                onSaveNote={col.editor === 'note' ? async (next) => {
                                                    const previous = val;
                                                    if (!invoiceId || next === previous)
                                                        return;
                                                    const internal = col.key === 'details';
                                                    setRows((prev) => prev.map((item) => (
                                                        item.id === row.id ? { ...item, [col.key]: next } : item
                                                    )));
                                                    try {
                                                        const value = next.trim() ? next : null;
                                                        const saved = await patchInvoice(invoiceId, internal ? { internalNote: value } : { clientNote: value });
                                                        const stored = (internal ? saved.internalNote : saved.clientNote) ?? '';
                                                        setRows((prev) => prev.map((item) => (
                                                            item.id === row.id ? { ...item, [col.key]: stored } : item
                                                        )));
                                                    }
                                                    catch (error: unknown) {
                                                        setRows((prev) => prev.map((item) => (
                                                            item.id === row.id ? { ...item, [col.key]: previous } : item
                                                        )));
                                                        showToast({
                                                            message: error instanceof Error && error.message
                                                                ? error.message
                                                                : t('timeTrackingPage.invoices.registry.loadFailed'),
                                                            variant: 'error',
                                                        });
                                                        throw error;
                                                    }
                                                } : undefined}
                                                active={canEditCell && active && col.editor !== 'status'}
                                                ariaLabel={`${col.label}, ${t('timeTrackingPage.invoices.registry.rowN').replace('{n}', String(idx + 1))}`}
                                                onActivate={() => {
                                                    if (canEditCell && col.editor !== 'status')
                                                        setFocus({ rowId: row.id, key: col.key });
                                                }}
                                                onChange={(next) => patchCell(row.id, col.key, next)}
                                                onBlurCommit={() => setFocus(null)}
                                            />
                                        );
                                    })}
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {stalePdfRow ? (
                <RegistryPdfPreview
                    invoiceId={systemInvoiceId(stalePdfRow)}
                    canReplace={!readOnly}
                    notice={pdfStaleHint(rows.find((item) => item.id === stalePdfRow.id))}
                    onClose={closeStalePdf}
                    onReplaced={(meta) => markPdfReplaced(stalePdfRow.id, meta)}
                />
            ) : null}
            {clientEdit ? (
                <ClientNameDialog
                    row={clientEdit}
                    sameCount={rowsOfSameClient(rows, clientEdit).length}
                    onClose={closeClientEdit}
                    onSave={(name, everywhere) => saveClientName(clientEdit, name, everywhere)}
                />
            ) : null}
        </div>
    );

    if (fullscreen && typeof document !== 'undefined')
        return createPortal(panel, document.body);
    return panel;
}
