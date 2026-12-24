import { useState, useCallback, useRef, useEffect, useMemo, type Dispatch, type SetStateAction, type TransitionEvent } from 'react';
import { createPortal } from 'react-dom';
import { type ExpenseRequest, type ExpenseFormValues, type ExpenseFormErrors, type ExpenseFilesByKind, type AttachmentItem, EXPENSE_ATTACHMENT_MAX_BYTES, EXPENSE_ATTACHMENT_MAX_COUNT, EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG, } from '@entities/expenses/model/types';
import { EXPENSE_CURRENCIES, EXPENSE_TYPES, PARTNER_EXPENSE_CATEGORIES, getPartnerExpenseSubtypeLabel, PAYMENT_METHODS, COMPANY_PRIVATE_EXPENSE_TYPE, canManageCompanyExpense, } from '@entities/expenses/model/constants';
import { computeAmountUzsForApi, computeUsdEquivalent, formatExchangeRate, keptUzsForTypedAmount, needsForeignUsdRate, parseExpenseMoney, roundMoney2 } from '@entities/expenses/model/expenseCurrency';
import { formatReimbursementCardNumber, isEmployeePersonalFundsPayout, isValidReimbursementCardNumber, reimbursementCardDigits } from '@entities/expenses/model/expensePaymentDetails';
import { fetchCbuParsedForDate, foreignUnitsPerUsd, type CbuParsed } from '@entities/expenses/model/cbuRates';
import type { ExpenseAmountCurrency } from '@entities/expenses/model/types';
import { approveExpense, rejectExpense, reviseExpense, deleteAttachment, deleteExpense, fetchExpenseAttachmentBlob, openExpenseAttachmentInNewTab, payExpense, unpayExpense, unapproveExpense, withdrawExpense, fetchApprovalRoutingMeta, type ApprovalRoutingMeta, } from '@entities/expenses/model/expensesApi';
import type { AttachmentPreviewModel } from '@entities/expenses/lib/buildAttachmentPreview';
import { ExpenseAttachmentPreviewModal } from './ExpenseAttachmentPreviewModal';
import { isModerationBlockedForOwnExpense, showLifecycleModerationRow, showOwnPendingModerationBlockedHint, showPayExpenseAction, showUnpayExpenseAction, showUnapproveExpenseAction, showPendingApprovalModeration, showWithdrawExpenseAction, showDeleteExpenseAction, } from '@entities/expenses/model/expenseStatusPolicy';
import { expensePayActionLabel, expenseStatusBadgeClass, expenseStatusLabel } from '@entities/expenses/model/expenseStatusLabels';
import { isExpensePaymentConfirmer } from '@entities/expenses/model/expensePaymentConfirmer';
import { asExpenseNumber } from '@entities/expenses/model/coerceExpense';
import { formatExpenseAuthorLabel, formatExpensePaidByLabel } from '@entities/expenses/model/expenseAuthor';
import { ExpenseConfirmDialog } from './ExpenseConfirmDialog';
import { ExpenseSearchableSelect } from './ExpenseSearchableSelect';
import { listPartners, type UserPublic } from '@entities/user';
import { listProjectsForExpenses, listProjectExpenseCategories, type TimeManagerClientRow, type TimeManagerClientProjectRow, type TimeTrackingProjectForExpense, type ProjectExpenseCategoryRow, } from '@entities/time-tracking';
import { useI18n, ttProjectTypeLabel } from '@shared/i18n';
import { showToast } from '@shared/ui/app-toast';
import { DatePicker, useAppDialog } from '@shared/ui';
import './ExpensesPage.css';
import { inertObjectUrl } from '@shared/lib/inertBlob';

async function copyTextToClipboard(text: string): Promise<boolean> {
    if (!text.trim())
        return false;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    }
    catch {

    }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    }
    catch {
        return false;
    }
}
type ExpenseClientProjectsGroup = {
    client: TimeManagerClientRow;
    projects: TimeManagerClientProjectRow[];
};
type ExpenseProjectPickRow = {
    client: TimeManagerClientRow;
    project: TimeManagerClientProjectRow;
};
function syntheticClientFromExpense(id: string, name: string): TimeManagerClientRow {
    return {
        id,
        name: name.trim() || '—',
        address: null,
        currency: 'UZS',
        invoice_due_mode: 'custom',
        invoice_due_days_after_issue: null,
        tax_percent: null,
        tax2_percent: null,
        discount_percent: null,
        created_at: '',
        updated_at: null,
    };
}
function ttExpenseProjectToProjectRow(p: TimeTrackingProjectForExpense): TimeManagerClientProjectRow {
    return {
        id: p.id,
        client_id: p.clientId,
        name: p.name,
        code: p.code,
        start_date: null,
        end_date: null,
        notes: null,
        report_visibility: '',
        project_type: 'time_and_materials',
        billable_rate_type: null,
        project_billable_rate_amount: null,
        budget_type: null,
        budget_amount: null,
        progress_budget_amount: null,
        budget_hours: null,
        budget_resets_every_month: false,
        budget_includes_expenses: false,
        send_budget_alerts: false,
        budget_alert_threshold_percent: null,
        fixed_fee_amount: null,
        usage_count: 0,
        deletable: false,
        created_at: '',
        updated_at: null,
    };
}
function groupProjectsForExpenseForm(rows: TimeTrackingProjectForExpense[]): ExpenseClientProjectsGroup[] {
    const m = new Map<string, ExpenseClientProjectsGroup>();
    for (const p of rows) {
        if (p.isArchived)
            continue;
        if (!m.has(p.clientId)) {
            m.set(p.clientId, {
                client: syntheticClientFromExpense(p.clientId, p.clientName),
                projects: [],
            });
        }
        m.get(p.clientId)!.projects.push(ttExpenseProjectToProjectRow(p));
    }
    for (const g of m.values()) {
        g.projects.sort((a, b) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' }));
    }
    return [...m.values()].sort((a, b) => a.client.name.localeCompare(b.client.name, 'ru', { sensitivity: 'base' }));
}
function formatExpenseProjectDateShort(iso: string | null | undefined): string {
    if (!iso)
        return '';
    const s = String(iso).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
        return '';
    const [y, m, d] = s.split('-');
    return `${d}.${m}.${y}`;
}
function ExpenseProjectCardBody({ project }: {
    project: TimeManagerClientProjectRow;
}) {
    const { t } = useI18n();
    const typeLabel = ttProjectTypeLabel(project.project_type, t);
    const dateFrom = formatExpenseProjectDateShort(project.start_date);
    const dateTo = formatExpenseProjectDateShort(project.end_date);
    const dateRange = dateFrom && dateTo
        ? `${dateFrom} — ${dateTo}`
        : (dateFrom || dateTo || '');
    const metaParts = [
        typeLabel,
        dateRange,
        project.usage_count > 0 ? `записей времени: ${project.usage_count}` : '',
    ].filter(Boolean);
    return (<div className="exp-project-picker__card-body">
        <div className="exp-project-picker__card-title">
            <span className="exp-project-picker__card-name">{project.name}</span>
            {project.code ? <span className="exp-project-picker__code">{project.code}</span> : null}
        </div>
        {metaParts.length > 0 ? (
            <p className="exp-project-picker__meta">{metaParts.join(' · ')}</p>
        ) : null}
    </div>);
}
export type PanelMode = 'create' | 'edit' | 'view';
type PanelConfirmState = null | {
    kind: 'approve';
} | {
    kind: 'pay';
} | {
    kind: 'withdraw';
} | {
    kind: 'delete';
};
type Props = {
    isOpen: boolean;
    mode: PanelMode;
    editingRequest?: ExpenseRequest | null;
    onClose: () => void;
    onExited?: () => void;
    onSaveDraft: (values: ExpenseFormValues, files: ExpenseFilesByKind) => void;
    onSubmit: (values: ExpenseFormValues, files: ExpenseFilesByKind) => void;
    saveDraftPending?: boolean;
    submitPending?: boolean;
    formActionError?: string | null;
    onExpenseSnapshotUpdated?: (expense: ExpenseRequest) => void;
    canModerate?: boolean;
    onExpenseUpdated?: (expense: ExpenseRequest) => void;
    onExpenseDeleted?: (expenseId: string) => void;
    emailModerationIntent?: 'approve' | 'reject' | 'pay' | null;
    onEmailModerationIntentConsumed?: () => void;
    allowPaymentReceiptUpload?: boolean;
    onUploadPaymentReceipts?: (files: File[]) => Promise<void>;
    receiptUploadPending?: boolean;
    currentUserId?: number | null;
    currentUserRole?: string | null;
    currentUserPosition?: string | null;
    currentUserEmail?: string | null;
    currentUserDisplayName?: string | null;
    formScope?: 'company' | 'partner' | 'client';
    presetValues?: Partial<ExpenseFormValues> | null;
};
function PanelBtnSpinner({ className }: {
    className?: string;
}) {
    return (<svg className={className ?? 'exp-panel-btn__spinner'} viewBox="0 0 24 24" aria-hidden width={18} height={18}>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" opacity={0.2} />
        <path fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" d="M12 3a9 9 0 0 1 9 9" />
    </svg>);
}
function todayIsoLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
function fmtIsoDateRu(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
    if (!m)
        return iso;
    return `${m[3]}.${m[2]}.${m[1]}`;
}

const EXPENSE_TYPE_CLIENT = 'client_expense';
const EMPTY: ExpenseFormValues = {
    description: '',
    expenseDate: '',
    expenseType: '',
    expenseSubtype: '',
    isReimbursable: false,
    amountCurrency: 'UZS',
    foreignPerUsd: '',
    amountUzs: '',
    lockedAmountUzs: null,
    uzsAnchor: null,
    exchangeRate: '',
    paymentMethod: '',
    reimbursementCardNumber: '',
    projectId: '',
    expenseCategoryId: '',
    vendor: '',
    businessPurpose: '',
    comment: '',
    partnerUserId: '',
};
type ValidateOpts = {
    forSubmit?: boolean;
    filesPaymentDoc: File[];
    filesReceipt: File[];
    serverAttachments?: AttachmentItem[];
    projectExpenseCategoryCount?: number;
    mode?: 'create' | 'edit' | 'view';
    cbuReady?: boolean;
    cbuError?: string | null;
};
function validate(v: ExpenseFormValues, opts?: ValidateOpts): ExpenseFormErrors {
    const e: ExpenseFormErrors = {};
    if (!v.description.trim())
        e.description = 'Обязательное поле';
    if (!v.expenseDate)
        e.expenseDate = 'Укажите дату';
    if (v.expenseDate && v.expenseType !== EXPENSE_TYPE_CLIENT) {
        const today = todayIsoLocal();
        if (v.expenseDate > today)
            e.expenseDate = 'Дата не может быть в будущем';
    }
    if (opts?.mode === 'create' && v.expenseType === EXPENSE_TYPE_CLIENT && v.expenseDate && v.expenseDate !== todayIsoLocal()) {
        e.expenseDate = 'Для типа «За клиента» дата расхода — сегодняшний день';
    }
    if (!v.expenseType)
        e.expenseType = 'Выберите тип расхода';
    if (v.expenseType === 'partner_expense' && !v.expenseSubtype.trim()) {
        e.expenseSubtype = 'Выберите категорию расхода партнёра';
    }
    const amt = parseExpenseMoney(v.amountUzs);
    if (!v.amountUzs || isNaN(amt) || amt <= 0)
        e.amountUzs = 'Укажите сумму больше 0';
    if (opts?.mode === 'create') {
        if (!opts.cbuReady) {
            e.exchangeRate = opts.cbuError?.trim() || 'Подождите загрузки курса ЦБ РУз';
        }
    }
    else {
        const rate = parseExpenseMoney(v.exchangeRate);
        if (!v.exchangeRate || isNaN(rate) || rate <= 0)
            e.exchangeRate = 'Укажите курс больше 0';
    }
    if (needsForeignUsdRate(v.amountCurrency)) {
        const fx = parseExpenseMoney(v.foreignPerUsd);
        if (!v.foreignPerUsd || isNaN(fx) || fx <= 0) {
            e.foreignPerUsd = 'Укажите, сколько единиц валюты за 1 USD (например, 90 для рубля)';
        }
    }
    if (!v.paymentMethod.trim()) {
        e.paymentMethod = 'Выберите способ оплаты';
    }
    if (v.paymentMethod === 'cash') {
        if (!v.reimbursementCardNumber.trim()) {
            e.reimbursementCardNumber = 'Укажите номер карты для возмещения';
        }
        else if (!isValidReimbursementCardNumber(v.reimbursementCardNumber)) {
            e.reimbursementCardNumber = 'Номер карты должен содержать 16 цифр';
        }
    }
    if (opts?.forSubmit && v.isReimbursable === true && v.expenseType !== 'partner_expense') {
        const s = opts.serverAttachments ?? [];
        const pd = opts.filesPaymentDoc.length + s.filter(a => a.attachmentKind === 'payment_document').length;
        const hasTypedDoc = opts.filesPaymentDoc.length > 0 || s.some(a => a.attachmentKind === 'payment_document');
        const legacyOnly = s.length > 0 && s.every(a => !a.attachmentKind);
        if (hasTypedDoc) {
            if (pd < 1)
                e.attachmentsPaymentDoc = 'Прикрепите документ для оплаты';
        }
        else if (!legacyOnly && s.length + opts.filesPaymentDoc.length < 1) {
            e.attachmentsPaymentDoc = 'Для возмещаемого расхода приложите документ для оплаты';
        }
    }
    if (opts) {
        const totalAtt = (opts.serverAttachments?.length ?? 0) + opts.filesPaymentDoc.length + opts.filesReceipt.length;
        if (totalAtt > EXPENSE_ATTACHMENT_MAX_COUNT)
            e.attachmentsPaymentDoc = EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG;
    }
    if (opts?.forSubmit && v.isReimbursable === true && v.expenseType === 'client_expense') {
        if (!v.projectId?.trim()) {
            e.projectId = 'Выберите проект';
        }
        const catCount = opts.projectExpenseCategoryCount ?? 0;
        if (v.projectId?.trim() && catCount > 0 && !v.expenseCategoryId?.trim()) {
            e.expenseCategoryId = 'Выберите категорию расхода';
        }
    }
    if (opts?.forSubmit && v.isReimbursable === true && v.expenseType === 'other' && !v.comment.trim()) {
        e.comment = 'Для типа «Прочее» укажите комментарий';
    }
    return e;
}
function appendFilesChecked(incoming: FileList | null, setList: Dispatch<SetStateAction<File[]>>, onOversize: (fileName: string) => void, occupiedOthers: number, onTooMany: () => void) {
    if (!incoming?.length)
        return;
    const added: File[] = [];
    for (const f of Array.from(incoming)) {
        if (f.size > EXPENSE_ATTACHMENT_MAX_BYTES) {
            onOversize(f.name);
            continue;
        }
        added.push(f);
    }
    if (!added.length)
        return;
    setList(prev => {
        const room = EXPENSE_ATTACHMENT_MAX_COUNT - occupiedOthers - prev.length;
        if (room <= 0) {
            onTooMany();
            return prev;
        }
        if (added.length > room)
            onTooMany();
        return [...prev, ...added.slice(0, Math.max(0, room))];
    });
}
function formatForeignFp(n: number): string {
    const x = Math.round(n * 1e6) / 1e6;
    return x.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}
export function ExpensesFormPanel({ isOpen, mode, editingRequest, onClose, onExited, onSaveDraft, onSubmit, saveDraftPending = false, submitPending = false, formActionError = null, onExpenseSnapshotUpdated, canModerate = false, onExpenseUpdated, onExpenseDeleted, emailModerationIntent = null, onEmailModerationIntentConsumed, allowPaymentReceiptUpload = false, onUploadPaymentReceipts, receiptUploadPending = false, currentUserId = null, currentUserRole = null, currentUserPosition = null, currentUserEmail = null, currentUserDisplayName = null, formScope = 'company', presetValues = null, }: Props) {
    const [values, setValues] = useState<ExpenseFormValues>(EMPTY);
    const valuesRef = useRef(values);
    valuesRef.current = values;
    const presetValuesRef = useRef(presetValues);
    presetValuesRef.current = presetValues;
    const [errors, setErrors] = useState<ExpenseFormErrors>({});
    const [partnerOptions, setPartnerOptions] = useState<UserPublic[]>([]);
    const [partnersLoad, setPartnersLoad] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
    const [partnersLoadErr, setPartnersLoadErr] = useState<string | null>(null);
    const [filesPaymentDoc, setFilesPaymentDoc] = useState<File[]>([]);
    const [filesReceipt, setFilesReceipt] = useState<File[]>([]);
    const [fileSizeHint, setFileSizeHint] = useState<string | null>(null);
    const [attachmentOpenErr, setAttachmentOpenErr] = useState<string | null>(null);
    const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
    type AttachPreviewState = {
        fileName: string;
        loading: boolean;
        error: string | null;
        model: AttachmentPreviewModel | null;
        previewObjectUrl: string | null;
        server: {
            expenseId: string;
            attId: string;
        } | null;
        localFile: File | null;
    };
    const [attachPreview, setAttachPreview] = useState<AttachPreviewState | null>(null);
    const [cbuParsed, setCbuParsed] = useState<CbuParsed | null>(null);
    const [cbuLoading, setCbuLoading] = useState(false);
    const [cbuError, setCbuError] = useState<string | null>(null);
    const [moderationBusy, setModerationBusy] = useState(false);
    const [lifecycleBusy, setLifecycleBusy] = useState(false);
    const [moderationErr, setModerationErr] = useState<string | null>(null);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [reviseOpen, setReviseOpen] = useState(false);
    const [unpayOpen, setUnpayOpen] = useState(false);
    const [unapproveOpen, setUnapproveOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [reviseComment, setReviseComment] = useState('');
    const [unpayComment, setUnpayComment] = useState('');
    const [unapproveComment, setUnapproveComment] = useState('');
    const [panelConfirm, setPanelConfirm] = useState<PanelConfirmState>(null);
    const fileInputPaymentRef = useRef<HTMLInputElement>(null);
    const fileInputReceiptRef = useRef<HTMLInputElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [expenseClientsProjects, setExpenseClientsProjects] = useState<ExpenseClientProjectsGroup[]>([]);
    const [expenseProjectClientId, setExpenseProjectClientId] = useState('');
    const [expenseProjectsLoading, setExpenseProjectsLoading] = useState(false);
    const [expenseProjectsError, setExpenseProjectsError] = useState<string | null>(null);
    const [expenseProjectCategories, setExpenseProjectCategories] = useState<ProjectExpenseCategoryRow[]>([]);
    const [expenseCategoriesLoading, setExpenseCategoriesLoading] = useState(false);
    const [expenseCategoriesError, setExpenseCategoriesError] = useState<string | null>(null);
    const [approvalRoutingMeta, setApprovalRoutingMeta] = useState<ApprovalRoutingMeta | null>(null);
    const equivUsd = useMemo(() => computeUsdEquivalent(values.amountCurrency, values.amountUzs, values.exchangeRate, values.foreignPerUsd), [values.amountCurrency, values.amountUzs, values.exchangeRate, values.foreignPerUsd]);
    const equiv = equivUsd != null ? roundMoney2(asExpenseNumber(equivUsd)).toFixed(2) : '';
    const amountUzsForRouting = useMemo(() => {
        if (values.lockedAmountUzs != null && values.lockedAmountUzs > 0)
            return roundMoney2(values.lockedAmountUzs);
        return computeAmountUzsForApi(values.amountCurrency, values.amountUzs, values.exchangeRate, values.foreignPerUsd);
    }, [values.lockedAmountUzs, values.amountCurrency, values.amountUzs, values.exchangeRate, values.foreignPerUsd]);
    const amountUzsSaveHint = useMemo(() => {
        if (mode === 'view' || values.amountCurrency === 'UZS')
            return '';
        if (!(amountUzsForRouting > 0))
            return '';
        return `К сохранению: ${amountUzsForRouting.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} UZS`;
    }, [mode, values.amountCurrency, amountUzsForRouting]);
    const viewEquivFromServer = useMemo(() => {
        const n = asExpenseNumber(editingRequest?.equivalentAmount);
        return n > 0 ? n.toFixed(2) : '';
    }, [editingRequest]);
    const equivHint = useMemo(() => {
        let line = '';
        if (values.amountCurrency === 'UZS') {
            line = 'Рассчитывается автоматически: сумма в сумах ÷ курс UZS/USD = USD';
        }
        else if (values.amountCurrency === 'USD') {
            line = 'Сумма уже в долларах США';
        }
        else {
            line = 'Пересчёт в USD по кросс-курсу через сум (курс ЦБ РУз)';
        }
        if (cbuParsed?.rateDateRu) {
            line += ` Курс ЦБ РУз на ${cbuParsed.rateDateRu} (cbu.uz).`;
        }
        return line;
    }, [values.amountCurrency, cbuParsed?.rateDateRu]);
    const showForeignRate = needsForeignUsdRate(values.amountCurrency);
    const allowExpenseBackdate = mode === 'create' && values.expenseType !== EXPENSE_TYPE_CLIENT;
    const foreignLocked = mode === 'create' &&
        cbuParsed != null &&
        !cbuError &&
        !cbuLoading &&
        showForeignRate &&
        values.foreignPerUsd.trim() !== '';
    useEffect(() => {
        if (!isOpen || mode !== 'create')
            return;
        setCbuParsed(null);
        setCbuError(null);
        setValues({
            ...EMPTY,
            expenseDate: todayIsoLocal(),
            ...(formScope === 'partner'
                ? { expenseType: 'partner_expense', isReimbursable: false }
                : formScope === 'client'
                    ? { expenseType: EXPENSE_TYPE_CLIENT }
                    : {}),
            ...(presetValuesRef.current ?? {}),
            lockedAmountUzs: presetValuesRef.current?.lockedAmountUzs ?? null,
            uzsAnchor: presetValuesRef.current?.lockedAmountUzs ?? null,
        });
        setFilesPaymentDoc([]);
        setFilesReceipt([]);
        setFileSizeHint(null);
        setErrors({});
    }, [isOpen, mode, formScope]);
    useEffect(() => {
        if (!isOpen || formScope === 'partner') {
            setApprovalRoutingMeta(null);
            return;
        }
        let cancelled = false;
        void fetchApprovalRoutingMeta()
            .then((meta) => {
                if (!cancelled)
                    setApprovalRoutingMeta(meta);
            })
            .catch(() => {
                if (!cancelled)
                    setApprovalRoutingMeta(null);
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, formScope]);
    useEffect(() => {
        if (!isOpen || (mode !== 'edit' && mode !== 'view'))
            return;
        if (!editingRequest)
            return;
        setCbuParsed(null);
        setCbuError(null);
        setCbuLoading(false);
        setValues({
            description: editingRequest.description,
            expenseDate: editingRequest.expenseDate?.slice(0, 10) ?? '',
            expenseType: editingRequest.expenseType,
            expenseSubtype: editingRequest.expenseSubtype ?? '',
            isReimbursable: editingRequest.isReimbursable,
            amountCurrency: 'UZS',
            foreignPerUsd: '',
            amountUzs: String(editingRequest.amountUzs),
            lockedAmountUzs: (() => {
                const n = asExpenseNumber(editingRequest.amountUzs);
                return n > 0 ? roundMoney2(n) : null;
            })(),
            uzsAnchor: (() => {
                const n = asExpenseNumber(editingRequest.amountUzs);
                return n > 0 ? roundMoney2(n) : null;
            })(),
            exchangeRate: String(editingRequest.exchangeRate),
            paymentMethod: editingRequest.paymentMethod ?? '',
            reimbursementCardNumber: formatReimbursementCardNumber(editingRequest.reimbursementCardNumber),
            projectId: editingRequest.projectId ?? '',
            expenseCategoryId: editingRequest.expenseCategoryId?.trim() ?? '',
            vendor: editingRequest.vendor ?? '',
            businessPurpose: editingRequest.businessPurpose ?? '',
            comment: editingRequest.comment ?? '',
            partnerUserId: editingRequest.partnerUserId != null ? String(editingRequest.partnerUserId) : '',
        });
        setFilesPaymentDoc([]);
        setFilesReceipt([]);
        setFileSizeHint(null);
        setErrors({});
    }, [isOpen, mode, editingRequest]);
    const expenseDateKey = allowExpenseBackdate
        ? (/^\d{4}-\d{2}-\d{2}$/.test(values.expenseDate.trim().slice(0, 10))
            ? values.expenseDate.trim().slice(0, 10)
            : '')
        : '';
    useEffect(() => {
        if (!isOpen || mode !== 'create') {
            setCbuLoading(false);
            return;
        }
        const iso = allowExpenseBackdate && expenseDateKey
            ? expenseDateKey
            : todayIsoLocal();
        let cancelled = false;
        setCbuLoading(true);
        setCbuError(null);
        fetchCbuParsedForDate(iso)
            .then((parsed) => {
                if (cancelled)
                    return;
                setCbuParsed(parsed);
                setCbuLoading(false);
                setValues((prev) => {
                    const er = formatExchangeRate(parsed.uzsPerUsd);
                    let fr = '';
                    if (needsForeignUsdRate(prev.amountCurrency)) {
                        const fp = foreignUnitsPerUsd(parsed, prev.amountCurrency);
                        if (fp != null && fp > 0)
                            fr = formatForeignFp(fp);
                    }
                    const rate = parseExpenseMoney(er);
                    let nextAmount = prev.amountUzs;
                    const locked = prev.lockedAmountUzs;
                    if (locked != null && locked > 0 && prev.amountCurrency !== 'UZS' && rate > 0) {
                        if (prev.amountCurrency === 'USD') {
                            nextAmount = roundMoney2(locked / rate).toFixed(2);
                        }
                        else if (needsForeignUsdRate(prev.amountCurrency)) {
                            const fp = parseExpenseMoney(fr);
                            if (fp > 0)
                                nextAmount = roundMoney2((locked / rate) * fp).toFixed(2);
                        }
                    }
                    if (
                        prev.exchangeRate === er
                        && prev.foreignPerUsd === fr
                        && prev.amountUzs === nextAmount
                    )
                        return prev;
                    return {
                        ...prev,
                        exchangeRate: er,
                        foreignPerUsd: fr,
                        amountUzs: nextAmount,
                    };
                });
            })
            .catch((err) => {
                if (cancelled)
                    return;
                setCbuParsed(null);
                setCbuLoading(false);
                setCbuError(err instanceof Error ? err.message : 'Не удалось загрузить курс ЦБ');
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, mode, allowExpenseBackdate, expenseDateKey]);
    useEffect(() => {
        if (!isOpen || values.expenseType !== 'partner_expense') {
            setPartnerOptions([]);
            setPartnersLoad('idle');
            setPartnersLoadErr(null);
            return;
        }
        let cancelled = false;
        setPartnersLoad('loading');
        setPartnersLoadErr(null);
        void listPartners()
            .then((rows) => {
                if (cancelled)
                    return;
                setPartnerOptions(rows);
                setPartnersLoad('ok');
            })
            .catch((err) => {
                if (cancelled)
                    return;
                setPartnerOptions([]);
                setPartnersLoad('error');
                setPartnersLoadErr(err instanceof Error ? err.message : 'Не удалось загрузить партнёров');
            });
        return () => { cancelled = true; };
    }, [isOpen, values.expenseType]);
    useEffect(() => {
        if (!isOpen) {
            setExpenseClientsProjects([]);
            setExpenseProjectClientId('');
            setExpenseProjectsError(null);
            setExpenseProjectsLoading(false);
            setExpenseProjectCategories([]);
            setExpenseCategoriesError(null);
            setExpenseCategoriesLoading(false);
            return;
        }
        let cancelled = false;
        setExpenseProjectsLoading(true);
        setExpenseProjectsError(null);
        void (async () => {
            try {
                const flat = await listProjectsForExpenses();
                const grouped = groupProjectsForExpenseForm(flat);
                if (!cancelled) {
                    setExpenseClientsProjects(grouped);
                    const pid = valuesRef.current.projectId.trim();
                    let nextClientId = grouped[0]?.client.id ?? '';
                    if (pid) {
                        const owner = grouped.find(g => g.projects.some(p => p.id === pid));
                        if (owner)
                            nextClientId = owner.client.id;
                    }
                    setExpenseProjectClientId(nextClientId);
                }
            }
            catch (e) {
                if (!cancelled) {
                    setExpenseClientsProjects([]);
                    setExpenseProjectClientId('');
                    setExpenseProjectsError(e instanceof Error ? e.message : 'Не удалось загрузить проекты');
                }
            }
            finally {
                if (!cancelled)
                    setExpenseProjectsLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [isOpen]);
    useEffect(() => {
        if (!isOpen)
            return;
        const pid = values.projectId.trim();
        if (!pid) {
            setExpenseProjectCategories([]);
            setExpenseCategoriesError(null);
            setExpenseCategoriesLoading(false);
            return;
        }
        let cancelled = false;
        setExpenseCategoriesLoading(true);
        setExpenseCategoriesError(null);
        void listProjectExpenseCategories(pid)
            .then((rows) => {
                if (cancelled)
                    return;
                const active = rows.filter((r) => !r.isArchived);
                setExpenseProjectCategories(active);
                setValues((prev) => {
                    const cur = prev.expenseCategoryId.trim();
                    if (!cur)
                        return prev;
                    return active.some((r) => r.id === cur) ? prev : { ...prev, expenseCategoryId: '' };
                });
            })
            .catch((e) => {
                if (!cancelled) {
                    setExpenseProjectCategories([]);
                    setExpenseCategoriesError(e instanceof Error ? e.message : 'Не удалось загрузить категории');
                }
            })
            .finally(() => {
                if (!cancelled)
                    setExpenseCategoriesLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, values.projectId]);
    useEffect(() => {
        if (!isOpen || expenseClientsProjects.length === 0)
            return;
        const pid = values.projectId.trim();
        if (!pid)
            return;
        const owner = expenseClientsProjects.find(g => g.projects.some(p => p.id === pid));
        if (!owner)
            return;
        setExpenseProjectClientId(prev => (prev === owner.client.id ? prev : owner.client.id));
    }, [isOpen, expenseClientsProjects, values.projectId]);
    useEffect(() => {
        if (!isOpen || mode !== 'create' || !cbuParsed)
            return;
        if (!needsForeignUsdRate(values.amountCurrency)) {
            setValues(prev => (prev.foreignPerUsd === '' ? prev : { ...prev, foreignPerUsd: '' }));
            return;
        }
        const fp = foreignUnitsPerUsd(cbuParsed, values.amountCurrency);
        if (fp == null || fp <= 0)
            return;
        const s = formatForeignFp(fp);
        setValues(prev => (prev.foreignPerUsd === s ? prev : { ...prev, foreignPerUsd: s }));
    }, [isOpen, mode, cbuParsed, values.amountCurrency]);
    const formAsyncBusy = saveDraftPending || submitPending || receiptUploadPending || lifecycleBusy;
    const [motionOpen, setMotionOpen] = useState(false);
    const onExitedRef = useRef(onExited);
    onExitedRef.current = onExited;
    useEffect(() => {
        if (!isOpen) {
            setMotionOpen(false);
            return;
        }
        let inner = 0;
        const outer = requestAnimationFrame(() => {
            inner = requestAnimationFrame(() => setMotionOpen(true));
        });
        return () => {
            cancelAnimationFrame(outer);
            cancelAnimationFrame(inner);
        };
    }, [isOpen]);
    useEffect(() => {
        if (isOpen || motionOpen)
            return;
        const timer = window.setTimeout(() => onExitedRef.current?.(), 340);
        return () => window.clearTimeout(timer);
    }, [isOpen, motionOpen]);
    const handlePanelTransitionEnd = useCallback((e: TransitionEvent<HTMLElement>) => {
        if (e.target !== e.currentTarget || e.propertyName !== 'transform' || isOpen)
            return;
        onExitedRef.current?.();
    }, [isOpen]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen && !formAsyncBusy)
                onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose, formAsyncBusy]);
    useEffect(() => {
        document.body.style.overflow = isOpen || motionOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [isOpen, motionOpen]);
    const set = useCallback((field: keyof Omit<ExpenseFormValues, 'isReimbursable' | 'lockedAmountUzs'>, val: string) => {
        if (field === 'expenseType' && val !== EXPENSE_TYPE_CLIENT) {
            setExpenseProjectClientId('');
        }
        setValues(prev => {
            const next: ExpenseFormValues = { ...prev, [field]: val };
            if (field === 'expenseType' && val !== 'partner_expense') {
                next.expenseSubtype = '';
                next.partnerUserId = '';
            }
            if (field === 'expenseType' && val !== EXPENSE_TYPE_CLIENT) {
                next.projectId = '';
                next.expenseCategoryId = '';
                next.vendor = '';
                next.comment = '';
            }
            if (field === 'expenseType' && val === EXPENSE_TYPE_CLIENT) {
                next.expenseDate = todayIsoLocal();
            }
            if (field === 'paymentMethod' && val !== 'cash') {
                next.reimbursementCardNumber = '';
            }
            return next;
        });
        setErrors(prev => ({
            ...prev,
            [field]: undefined,
            ...(field === 'expenseType'
                ? { expenseSubtype: undefined, partnerUserId: undefined, projectId: undefined, expenseCategoryId: undefined, comment: undefined, vendor: undefined }
                : {}),
            ...(field === 'paymentMethod'
                ? { reimbursementCardNumber: undefined }
                : {}),
        }));
    }, []);
    const handleCopyDescription = useCallback(async () => {
        const text = values.description.trim();
        if (!text) {
            showToast({ message: 'Нет описания для копирования', variant: 'warning' });
            return;
        }
        const ok = await copyTextToClipboard(text);
        showToast({
            message: ok ? 'Описание скопировано' : 'Не удалось скопировать',
            variant: ok ? 'success' : 'error',
        });
    }, [values.description]);
    const handleCopyCardNumber = useCallback(async () => {
        const digits = reimbursementCardDigits(values.reimbursementCardNumber);
        if (!digits) {
            showToast({ message: 'Нет номера карты для копирования', variant: 'warning' });
            return;
        }
        const ok = await copyTextToClipboard(digits);
        showToast({
            message: ok ? 'Номер карты скопирован' : 'Не удалось скопировать',
            variant: ok ? 'success' : 'error',
        });
    }, [values.reimbursementCardNumber]);
    const handleExpenseClientPick = useCallback((client: TimeManagerClientRow) => {
        setExpenseProjectClientId(client.id);
        setValues(prev => {
            const gid = expenseClientsProjects.find(g => g.client.id === client.id);
            const keep = gid?.projects.some(p => p.id === prev.projectId) ?? false;
            return {
                ...prev,
                vendor: client.name,
                projectId: keep ? prev.projectId : '',
                expenseCategoryId: keep ? prev.expenseCategoryId : '',
            };
        });
        setErrors(prev => ({ ...prev, projectId: undefined }));
    }, [expenseClientsProjects]);
    const handleExpenseProjectPick = useCallback((row: ExpenseProjectPickRow) => {
        setExpenseProjectClientId(row.client.id);
        setValues(prev => ({
            ...prev,
            projectId: row.project.id,
            vendor: row.client.name,
            expenseCategoryId: '',
        }));
        setErrors(prev => ({ ...prev, projectId: undefined, expenseCategoryId: undefined }));
    }, []);
    const filterExpenseProjectRows = useCallback((rows: readonly ExpenseProjectPickRow[], q: string) => {
        if (q) {
            return rows.filter(r => `${r.client.name} ${r.project.name} ${r.project.code ?? ''}`.toLowerCase().includes(q));
        }
        if (!expenseProjectClientId)
            return [...rows];
        return rows.filter(r => r.client.id === expenseProjectClientId);
    }, [expenseProjectClientId]);
    const setAmount = useCallback((raw: string) => {
        setValues(prev => {
            const next: ExpenseFormValues = { ...prev, amountUzs: raw };
            if (prev.amountCurrency === 'UZS') {
                const n = parseExpenseMoney(raw);
                next.lockedAmountUzs = Number.isFinite(n) && n > 0 ? roundMoney2(n) : null;
                next.uzsAnchor = next.lockedAmountUzs;
            }
            else {
                next.lockedAmountUzs = keptUzsForTypedAmount(raw, prev.uzsAnchor, prev.amountCurrency, prev.exchangeRate, prev.foreignPerUsd);
            }
            return next;
        });
        setErrors(prev => ({ ...prev, amountUzs: undefined }));
    }, []);
    const setCurrency = useCallback((c: ExpenseAmountCurrency) => {
        setValues(prev => {
            if (c === prev.amountCurrency) {
                return {
                    ...prev,
                    foreignPerUsd: needsForeignUsdRate(c) ? prev.foreignPerUsd : '',
                };
            }
            const rate = parseExpenseMoney(prev.exchangeRate);
            let lockedUzs = 0;
            if (prev.amountCurrency === 'UZS') {
                const n = parseExpenseMoney(prev.amountUzs);
                if (Number.isFinite(n) && n > 0)
                    lockedUzs = roundMoney2(n);
            }
            else if (prev.lockedAmountUzs != null && prev.lockedAmountUzs > 0) {
                lockedUzs = roundMoney2(prev.lockedAmountUzs);
            }
            else {
                lockedUzs = computeAmountUzsForApi(
                    prev.amountCurrency,
                    prev.amountUzs,
                    prev.exchangeRate,
                    prev.foreignPerUsd,
                );
            }
            let nextForeign = '';
            if (needsForeignUsdRate(c) && cbuParsed) {
                const fp = foreignUnitsPerUsd(cbuParsed, c);
                if (fp != null && fp > 0)
                    nextForeign = formatForeignFp(fp);
            }
            let nextAmount = prev.amountUzs;
            if (c === 'UZS') {
                nextAmount = String(lockedUzs > 0 ? lockedUzs : prev.amountUzs);
            }
            else if (c === 'USD' && rate > 0 && lockedUzs > 0) {
                nextAmount = roundMoney2(lockedUzs / rate).toFixed(2);
            }
            else if (needsForeignUsdRate(c) && rate > 0 && lockedUzs > 0) {
                const fp = parseExpenseMoney(nextForeign);
                if (fp > 0)
                    nextAmount = roundMoney2((lockedUzs / rate) * fp).toFixed(2);
            }
            return {
                ...prev,
                amountCurrency: c,
                amountUzs: nextAmount,
                foreignPerUsd: nextForeign,
                lockedAmountUzs: lockedUzs > 0 ? lockedUzs : null,
                uzsAnchor: lockedUzs > 0 ? lockedUzs : null,
            };
        });
        setErrors(prev => ({ ...prev, foreignPerUsd: undefined }));
    }, [cbuParsed]);
    const setReimb = useCallback((val: boolean) => {
        if (val === false) {
            setExpenseProjectClientId('');
        }
        setValues(prev => ({
            ...prev,
            isReimbursable: val,
            ...(val === false
                ? { projectId: '', expenseCategoryId: '', vendor: '', comment: '' }
                : {}),
        }));
        if (val === false) {
            setFilesPaymentDoc([]);
            setFilesReceipt([]);
        }
        setErrors(prev => ({
            ...prev,
            isReimbursable: undefined,
            ...(val === false
                ? {
                    projectId: undefined,
                    expenseCategoryId: undefined,
                    comment: undefined,
                    attachmentsPaymentDoc: undefined,
                    attachmentsReceipt: undefined,
                }
                : {}),
        }));
    }, []);
    const filesByKind: ExpenseFilesByKind = useMemo(() => ({ payment_document: filesPaymentDoc, payment_receipt: filesReceipt }), [filesPaymentDoc, filesReceipt]);
    const valuesForSave = useCallback((): ExpenseFormValues => {
        if (mode === 'create') {
            if (values.expenseType !== EXPENSE_TYPE_CLIENT && values.expenseDate.trim()) {
                return { ...values, expenseDate: values.expenseDate.trim().slice(0, 10) };
            }
            return { ...values, expenseDate: todayIsoLocal() };
        }
        return values;
    }, [mode, values]);
    const cbuReady = mode === 'create' && cbuParsed != null && !cbuLoading && !cbuError;
    const validateOptsBase = useMemo(() => ({
        filesPaymentDoc,
        filesReceipt,
        serverAttachments: editingRequest?.attachments,
        projectExpenseCategoryCount: expenseProjectCategories.length,
        mode,
        cbuReady,
        cbuError,
    }), [filesPaymentDoc, filesReceipt, editingRequest?.attachments, expenseProjectCategories.length, mode, cbuReady, cbuError]);
    const handleSaveDraft = useCallback(() => {
        const v = valuesForSave();
        const errs = validate(v, {
            ...validateOptsBase,
            forSubmit: false,
        });
        if (Object.keys(errs).length > 0) {
            setErrors(errs);
            setTimeout(() => {
                bodyRef.current?.querySelector('[data-err]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 50);
            return;
        }
        onSaveDraft(v, filesByKind);
    }, [
        valuesForSave,
        filesByKind,
        validateOptsBase,
        onSaveDraft,
    ]);
    const handleSubmit = useCallback(() => {
        const v = valuesForSave();
        const errs = validate(v, {
            ...validateOptsBase,
            forSubmit: true,
        });
        if (Object.keys(errs).length > 0) {
            setErrors(errs);
            setTimeout(() => {
                bodyRef.current?.querySelector('[data-err]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 50);
            return;
        }
        onSubmit(v, filesByKind);
    }, [
        valuesForSave,
        filesByKind,
        validateOptsBase,
        onSubmit,
    ]);
    const validationMessage = useMemo(() => {
        const msgs = Object.values(errors).filter((m): m is string => typeof m === 'string' && m.length > 0);
        return msgs.length > 0 ? msgs.join('. ') : null;
    }, [errors]);
    const closeAttachPreview = useCallback(() => {
        setAttachPreview(prev => {
            if (prev?.previewObjectUrl)
                URL.revokeObjectURL(prev.previewObjectUrl);
            return null;
        });
    }, []);
    useEffect(() => {
        if (!isOpen) {
            setRejectOpen(false);
            setReviseOpen(false);
            setRejectReason('');
            setReviseComment('');
            setPanelConfirm(null);
            setModerationErr(null);
            setModerationBusy(false);
            setLifecycleBusy(false);
            setAttachmentOpenErr(null);
            closeAttachPreview();
        }
    }, [isOpen, closeAttachPreview]);
    const isView = mode === 'view';
    const approvalRoutingHint = useMemo(() => {
        if (isView || values.expenseType === 'partner_expense')
            return null;
        if (!approvalRoutingMeta?.lowTierEnabled || approvalRoutingMeta.lowLimitUzs == null)
            return null;
        const limit = approvalRoutingMeta.lowLimitUzs;
        const limitLabel = limit.toLocaleString('ru-RU', { maximumFractionDigits: 0 });
        if (!(amountUzsForRouting > 0)) {
            return `До ${limitLabel} UZS включительно заявка уходит согласующим малых расходов; свыше — обычным.`;
        }
        if (amountUzsForRouting <= limit) {
            return `Сумма ≤ ${limitLabel} UZS — на согласование уйдёт согласующим малых расходов.`;
        }
        return `Сумма > ${limitLabel} UZS — на согласование уйдёт обычным согласующим.`;
    }, [isView, values.expenseType, approvalRoutingMeta, amountUzsForRouting]);
    const expenseClientsFlat = useMemo(() => expenseClientsProjects.map(g => g.client), [expenseClientsProjects]);
    const expenseProjectRowsFlat = useMemo((): ExpenseProjectPickRow[] => {
        const out: ExpenseProjectPickRow[] = [];
        for (const g of expenseClientsProjects) {
            for (const p of g.projects)
                out.push({ client: g.client, project: p });
        }
        return out;
    }, [expenseClientsProjects]);
    const selectedExpenseProjectMeta = useMemo(() => {
        const pid = values.projectId.trim();
        if (!pid)
            return null;
        for (const g of expenseClientsProjects) {
            const p = g.projects.find(x => x.id === pid);
            if (p)
                return { client: g.client, project: p };
        }
        return null;
    }, [values.projectId, expenseClientsProjects]);
    const showAdditionalSection = useMemo(() => values.expenseType === EXPENSE_TYPE_CLIENT, [values.expenseType]);
    const expenseTypeItems = useMemo(() => {
        if (formScope === 'partner')
            return EXPENSE_TYPES.filter(t => t.value === 'partner_expense');
        if (formScope === 'client')
            return EXPENSE_TYPES.filter(t => t.value === 'client_expense');
        const company = EXPENSE_TYPES.filter(t => t.value !== 'partner_expense');
        const showPrivate = canManageCompanyExpense(currentUserEmail)
            || editingRequest?.expenseType === 'company_expense';
        const withPrivate = showPrivate ? [...company, COMPANY_PRIVATE_EXPENSE_TYPE] : company;
        if (editingRequest?.expenseType === 'partner_expense')
            return [...withPrivate, ...EXPENSE_TYPES.filter(t => t.value === 'partner_expense')];
        return withPrivate;
    }, [formScope, editingRequest?.expenseType, currentUserEmail]);
    const partnerSubtypeItems = useMemo(() => [...PARTNER_EXPENSE_CATEGORIES], []);
    const partnerUserItems = useMemo(() => {
        type PartnerPick = { id: string; label: string; search: string };
        const rows: PartnerPick[] = [{ id: '', label: 'Не указан', search: 'не указан' }];
        for (const p of partnerOptions) {
            const label = p.display_name?.trim() || p.email || `User #${p.id}`;
            rows.push({
                id: String(p.id),
                label,
                search: `${label} ${p.email ?? ''} ${p.id}`.toLowerCase(),
            });
        }
        return rows;
    }, [partnerOptions]);
    const paymentMethodItems = useMemo(() => PAYMENT_METHODS.map(m => ({
        value: m.value,
        label: m.label,
        search: m.label.toLowerCase(),
    })), []);
    const currencyItems = useMemo(() => [...EXPENSE_CURRENCIES], []);
    const expenseCategoryItems = useMemo(() => [
        { id: '', name: 'Не указана', search: 'не указана' },
        ...expenseProjectCategories.map(c => ({
            id: c.id,
            name: c.name,
            search: `${c.name} ${c.id}`.toLowerCase(),
        })),
    ], [expenseProjectCategories]);
    const { showConfirm } = useAppDialog();
    const handleDeleteServerAttachment = useCallback(async (attId: string) => {
        if (!editingRequest || !onExpenseSnapshotUpdated)
            return;
        const att = editingRequest.attachments?.find(a => a.id === attId);
        const isUploader = currentUserId != null && att != null && att.uploadedByUserId === currentUserId;
        const isAuthor = currentUserId != null && currentUserId === editingRequest.createdByUserId;
        if (isView && !allowPaymentReceiptUpload && !isUploader && !isAuthor) {
            setAttachmentOpenErr('Удалить файл в этом статусе нельзя.');
            return;
        }
        const kindLabel = att?.attachmentKind === 'payment_receipt' ? 'Чек об оплате' : 'Документ для оплаты';
        const confirmed = await showConfirm({
            title: 'Удалить файл?',
            message: `${kindLabel} «${att?.fileName ?? 'файл'}» будет удалён из заявки. Вернуть его можно только повторной загрузкой.`,
            variant: 'danger',
            confirmLabel: 'Удалить',
        });
        if (!confirmed)
            return;
        const snapshot = editingRequest;
        const optimisticAtt = (snapshot.attachments ?? []).filter(a => a.id !== attId);
        setAttachmentOpenErr(null);
        setDeletingAttachmentId(attId);
        onExpenseSnapshotUpdated({
            ...snapshot,
            attachments: optimisticAtt,
            attachmentsCount: optimisticAtt.length,
        });
        try {
            const r = await deleteAttachment(snapshot.id, attId);
            onExpenseSnapshotUpdated(r);
        }
        catch (e) {
            onExpenseSnapshotUpdated(snapshot);
            setAttachmentOpenErr(e instanceof Error ? e.message : 'Не удалось удалить файл');
        }
        finally {
            setDeletingAttachmentId(null);
        }
    }, [editingRequest, isView, allowPaymentReceiptUpload, onExpenseSnapshotUpdated, currentUserId, showConfirm]);
    const openServerAttachmentPreview = useCallback(async (attId: string, fileName: string) => {
        if (!editingRequest)
            return;
        setAttachmentOpenErr(null);
        const expenseId = editingRequest.id;
        setAttachPreview(prev => {
            if (prev?.previewObjectUrl)
                URL.revokeObjectURL(prev.previewObjectUrl);
            return {
                fileName,
                loading: true,
                error: null,
                model: null,
                previewObjectUrl: null,
                server: { expenseId, attId },
                localFile: null,
            };
        });
        try {
            const { blob, contentType } = await fetchExpenseAttachmentBlob(expenseId, attId);
            const { buildAttachmentPreview } = await import('@entities/expenses/lib/buildAttachmentPreview');
            const { model, objectUrl } = await buildAttachmentPreview(blob, fileName, contentType);
            setAttachPreview(prev => prev?.server?.attId === attId && prev.server.expenseId === expenseId
                ? { ...prev, loading: false, model, previewObjectUrl: objectUrl, error: null }
                : prev);
        }
        catch (e) {
            setAttachPreview(prev => prev?.server?.attId === attId && prev.server.expenseId === expenseId
                ? {
                    ...prev,
                    loading: false,
                    error: e instanceof Error ? e.message : 'Не удалось загрузить файл',
                    model: null,
                    previewObjectUrl: null,
                }
                : prev);
        }
    }, [editingRequest]);
    const openLocalAttachmentPreview = useCallback(async (file: File) => {
        setAttachmentOpenErr(null);
        setAttachPreview(prev => {
            if (prev?.previewObjectUrl)
                URL.revokeObjectURL(prev.previewObjectUrl);
            return {
                fileName: file.name,
                loading: true,
                error: null,
                model: null,
                previewObjectUrl: null,
                server: null,
                localFile: file,
            };
        });
        try {
            const { buildAttachmentPreview } = await import('@entities/expenses/lib/buildAttachmentPreview');
            const { model, objectUrl } = await buildAttachmentPreview(file, file.name, file.type || null);
            setAttachPreview({
                fileName: file.name,
                loading: false,
                error: null,
                model,
                previewObjectUrl: objectUrl,
                server: null,
                localFile: file,
            });
        }
        catch (e) {
            setAttachPreview({
                fileName: file.name,
                loading: false,
                error: e instanceof Error ? e.message : 'Не удалось подготовить превью',
                model: null,
                previewObjectUrl: null,
                server: null,
                localFile: file,
            });
        }
    }, []);
    const openAttachmentExternal = useCallback(() => {
        if (!attachPreview)
            return;
        setAttachmentOpenErr(null);
        if (attachPreview.server) {
            void openExpenseAttachmentInNewTab(attachPreview.server.expenseId, attachPreview.server.attId).catch(err => {
                setAttachmentOpenErr(err instanceof Error ? err.message : 'Не удалось открыть файл');
            });
            return;
        }
        if (attachPreview.localFile) {
            const u = inertObjectUrl(attachPreview.localFile, attachPreview.localFile.name);
            const w = window.open(u, '_blank', 'noopener,noreferrer');
            if (!w) {
                URL.revokeObjectURL(u);
                setAttachmentOpenErr('Браузер заблокировал новую вкладку.');
            }
            else {
                window.setTimeout(() => URL.revokeObjectURL(u), 120000);
            }
            return;
        }
        if (attachPreview.previewObjectUrl) {
            const w = window.open(attachPreview.previewObjectUrl, '_blank', 'noopener,noreferrer');
            if (!w)
                setAttachmentOpenErr('Браузер заблокировал новую вкладку.');
        }
    }, [attachPreview]);
    const handleConfirmReceiptUpload = useCallback(async () => {
        if (!onUploadPaymentReceipts || filesReceipt.length === 0)
            return;
        const existing = editingRequest?.attachments?.length ?? 0;
        if (existing + filesReceipt.length > EXPENSE_ATTACHMENT_MAX_COUNT) {
            setFileSizeHint(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG);
            return;
        }
        try {
            await onUploadPaymentReceipts(filesReceipt);
            setFilesReceipt([]);
            setErrors(prev => ({ ...prev, attachmentsReceipt: undefined }));
        }
        catch {
        }
    }, [onUploadPaymentReceipts, filesReceipt, editingRequest?.attachments?.length]);
    const blockedModerationOwn = Boolean(editingRequest &&
        isModerationBlockedForOwnExpense(Boolean(canModerate), currentUserId, editingRequest));
    const isPaymentConfirmer = isExpensePaymentConfirmer(currentUserEmail, { displayName: currentUserDisplayName });
    const showOwnModerationBlockedHint = Boolean(isView &&
        editingRequest &&
        showOwnPendingModerationBlockedHint(editingRequest, Boolean(canModerate), blockedModerationOwn));
    const showModerationActions = Boolean(isView &&
        editingRequest &&
        showPendingApprovalModeration(editingRequest, Boolean(canModerate), blockedModerationOwn));
    const payActionOpts = useMemo(() => ({
        isPaymentConfirmer,
        canModerate: Boolean(canModerate),
    }), [isPaymentConfirmer, canModerate]);
    const showPayAction = Boolean(isView && editingRequest && showPayExpenseAction(editingRequest, blockedModerationOwn, payActionOpts));
    const showUnpayAction = Boolean(isView && editingRequest && showUnpayExpenseAction(editingRequest, blockedModerationOwn, payActionOpts));
    const showUnapproveAction = Boolean(isView && editingRequest && showUnapproveExpenseAction(editingRequest, Boolean(canModerate), blockedModerationOwn));
    const showLifecycleRow = Boolean(isView &&
        editingRequest &&
        showLifecycleModerationRow(editingRequest, Boolean(canModerate), blockedModerationOwn, payActionOpts));
    const showWithdrawAction = Boolean(isView && editingRequest && showWithdrawExpenseAction(editingRequest, currentUserId, currentUserRole, currentUserPosition));
    const showDeleteAction = Boolean(editingRequest && showDeleteExpenseAction(editingRequest, currentUserId, currentUserRole, currentUserPosition));
    const openApproveConfirm = useCallback(() => {
        if (!editingRequest || moderationBusy || lifecycleBusy)
            return;
        setModerationErr(null);
        setPanelConfirm({ kind: 'approve' });
    }, [editingRequest, moderationBusy, lifecycleBusy]);
    const handleRejectConfirm = useCallback(async () => {
        if (!editingRequest || moderationBusy)
            return;
        const t = rejectReason.trim();
        if (!t) {
            setModerationErr('Укажите причину отклонения');
            return;
        }
        setModerationErr(null);
        setModerationBusy(true);
        try {
            const r = await rejectExpense(editingRequest.id, t);
            setRejectOpen(false);
            setRejectReason('');
            onExpenseUpdated?.(r);
            onClose();
        }
        catch (e) {
            setModerationErr(e instanceof Error ? e.message : 'Не удалось отклонить заявку');
        }
        finally {
            setModerationBusy(false);
        }
    }, [editingRequest, moderationBusy, rejectReason, onExpenseUpdated, onClose]);
    const handleReviseConfirm = useCallback(async () => {
        if (!editingRequest || moderationBusy)
            return;
        const t = reviseComment.trim();
        if (!t) {
            setModerationErr('Укажите комментарий для автора');
            return;
        }
        setModerationErr(null);
        setModerationBusy(true);
        try {
            const r = await reviseExpense(editingRequest.id, t);
            setReviseOpen(false);
            setReviseComment('');
            onExpenseUpdated?.(r);
            onClose();
        }
        catch (e) {
            setModerationErr(e instanceof Error ? e.message : 'Не удалось вернуть заявку на доработку');
        }
        finally {
            setModerationBusy(false);
        }
    }, [editingRequest, moderationBusy, reviseComment, onExpenseUpdated, onClose]);
    const handleUnpayConfirm = useCallback(async () => {
        if (!editingRequest || lifecycleBusy)
            return;
        const t = unpayComment.trim();
        if (!t) {
            setModerationErr('Укажите причину отмены оплаты');
            return;
        }
        setModerationErr(null);
        setLifecycleBusy(true);
        try {
            const r = await unpayExpense(editingRequest.id, t);
            setUnpayOpen(false);
            setUnpayComment('');
            onExpenseUpdated?.(r);
        }
        catch (e) {
            setModerationErr(e instanceof Error ? e.message : 'Не удалось отменить оплату');
        }
        finally {
            setLifecycleBusy(false);
        }
    }, [editingRequest, lifecycleBusy, unpayComment, onExpenseUpdated]);
    const handleUnapproveConfirm = useCallback(async () => {
        if (!editingRequest || lifecycleBusy)
            return;
        const t = unapproveComment.trim();
        if (!t) {
            setModerationErr('Укажите причину снятия согласования');
            return;
        }
        setModerationErr(null);
        setLifecycleBusy(true);
        try {
            const r = await unapproveExpense(editingRequest.id, t);
            setUnapproveOpen(false);
            setUnapproveComment('');
            onExpenseUpdated?.(r);
        }
        catch (e) {
            setModerationErr(e instanceof Error ? e.message : 'Не удалось снять согласование');
        }
        finally {
            setLifecycleBusy(false);
        }
    }, [editingRequest, lifecycleBusy, unapproveComment, onExpenseUpdated]);
    const openPayConfirm = useCallback(() => {
        if (!editingRequest || lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setPanelConfirm({ kind: 'pay' });
    }, [editingRequest, lifecycleBusy, moderationBusy]);
    const openUnpayDialog = useCallback(() => {
        if (!editingRequest || lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setUnpayComment('');
        setUnpayOpen(true);
    }, [editingRequest, lifecycleBusy, moderationBusy]);
    const openUnapproveDialog = useCallback(() => {
        if (!editingRequest || lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setUnapproveComment('');
        setUnapproveOpen(true);
    }, [editingRequest, lifecycleBusy, moderationBusy]);
    const openWithdrawConfirm = useCallback(() => {
        if (!editingRequest || lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setPanelConfirm({ kind: 'withdraw' });
    }, [editingRequest, lifecycleBusy, moderationBusy]);
    const openDeleteConfirm = useCallback(() => {
        if (!editingRequest || lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setPanelConfirm({ kind: 'delete' });
    }, [editingRequest, lifecycleBusy, moderationBusy]);
    const handlePanelConfirmSubmit = useCallback(async () => {
        if (!editingRequest || !panelConfirm)
            return;
        const fail = (msg: string) => {
            setPanelConfirm(null);
            setModerationErr(msg);
        };
        if (panelConfirm.kind === 'approve') {
            if (moderationBusy)
                return;
            setModerationErr(null);
            setModerationBusy(true);
            try {
                const r = await approveExpense(editingRequest.id);
                setPanelConfirm(null);
                if (onExpenseSnapshotUpdated) {
                    onExpenseSnapshotUpdated(r);
                }
                else {
                    onExpenseUpdated?.(r);
                    onClose();
                }
            }
            catch (e) {
                fail(e instanceof Error ? e.message : 'Не удалось одобрить заявку');
            }
            finally {
                setModerationBusy(false);
            }
            return;
        }
        if (panelConfirm.kind === 'pay') {
            if (lifecycleBusy || moderationBusy)
                return;
            setModerationErr(null);
            setLifecycleBusy(true);
            try {
                const r = await payExpense(editingRequest.id);
                setPanelConfirm(null);
                onExpenseUpdated?.(r);
            }
            catch (e) {
                fail(e instanceof Error
                    ? e.message
                    : 'Не удалось отметить оплату');
            }
            finally {
                setLifecycleBusy(false);
            }
            return;
        }
        if (panelConfirm.kind === 'delete') {
            if (lifecycleBusy || moderationBusy)
                return;
            setModerationErr(null);
            setLifecycleBusy(true);
            try {
                const expenseId = editingRequest.id;
                await deleteExpense(expenseId);
                setPanelConfirm(null);
                onExpenseDeleted?.(expenseId);
                onClose();
            }
            catch (e) {
                fail(e instanceof Error ? e.message : 'Не удалось удалить заявку');
            }
            finally {
                setLifecycleBusy(false);
            }
            return;
        }
        if (lifecycleBusy || moderationBusy)
            return;
        setModerationErr(null);
        setLifecycleBusy(true);
        try {
            const r = await withdrawExpense(editingRequest.id);
            setPanelConfirm(null);
            onExpenseUpdated?.(r);
        }
        catch (e) {
            fail(e instanceof Error ? e.message : 'Не удалось отозвать заявку');
        }
        finally {
            setLifecycleBusy(false);
        }
    }, [
        panelConfirm,
        editingRequest,
        moderationBusy,
        lifecycleBusy,
        onExpenseSnapshotUpdated,
        onExpenseUpdated,
        onExpenseDeleted,
        onClose,
    ]);
    const emailIntentHandledRef = useRef<string | null>(null);
    useEffect(() => {
        if (!isOpen) {
            emailIntentHandledRef.current = null;
            return;
        }
        if (!emailModerationIntent || !editingRequest)
            return;
        const key = `${editingRequest.id}:${emailModerationIntent}`;
        if (emailIntentHandledRef.current === key)
            return;
        const blockedOwn = isModerationBlockedForOwnExpense(Boolean(canModerate), currentUserId, editingRequest);
        if (emailModerationIntent === 'pay') {
            const canConfirmPayment = showPayExpenseAction(editingRequest, blockedOwn, {
                isPaymentConfirmer: isExpensePaymentConfirmer(currentUserEmail, { displayName: currentUserDisplayName }),
                canModerate: Boolean(canModerate),
            });
            emailIntentHandledRef.current = key;
            onEmailModerationIntentConsumed?.();
            if (canConfirmPayment)
                setPanelConfirm({ kind: 'pay' });
            return;
        }
        const canEmailModerate = showPendingApprovalModeration(editingRequest, Boolean(canModerate), blockedOwn);
        if (!canEmailModerate) {
            const cannotApply = !canModerate || editingRequest.status !== 'pending_approval';
            if (cannotApply) {
                emailIntentHandledRef.current = key;
                onEmailModerationIntentConsumed?.();
            }
            return;
        }
        emailIntentHandledRef.current = key;
        onEmailModerationIntentConsumed?.();
        if (emailModerationIntent === 'reject') {
            setRejectOpen(true);
            return;
        }
        setPanelConfirm({ kind: 'approve' });
    }, [
        isOpen,
        emailModerationIntent,
        editingRequest,
        currentUserId,
        currentUserEmail,
        currentUserDisplayName,
        canModerate,
        onEmailModerationIntentConsumed,
    ]);
    const title = mode === 'create' ? 'Новая заявка' : mode === 'edit' ? 'Редактировать заявку' : 'Просмотр заявки';
    const scrollLockActive = isOpen || rejectOpen || reviseOpen || unpayOpen || unapproveOpen || Boolean(panelConfirm);
    useEffect(() => {
        if (!scrollLockActive)
            return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prev;
        };
    }, [scrollLockActive]);
    const portalLayer = (<>
        {rejectOpen && editingRequest && (<div className="exp-mod-backdrop" role="presentation">
            <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-mod-reject-title" onClick={e => e.stopPropagation()}>
                <h3 id="exp-mod-reject-title" className="exp-mod-dialog__title">Отклонить заявку</h3>
                <p className="exp-mod-dialog__sub">Заявка {editingRequest.id}. Укажите причину — автор её увидит в истории.</p>
                <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Причина отклонения" value={rejectReason} onChange={e => setRejectReason(e.target.value)} disabled={moderationBusy} />
                {moderationErr && rejectOpen && <p className="exp-mod-err" role="alert">{moderationErr}</p>}
                <div className="exp-mod-dialog__ft">
                    <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={moderationBusy} onClick={() => { setRejectOpen(false); setModerationErr(null); }}>Отмена</button>
                    <button type="button" className="exp-panel-btn exp-panel-btn--primary exp-panel-btn--danger" disabled={moderationBusy} onClick={handleRejectConfirm}>Отклонить</button>
                </div>
            </div>
        </div>)}
        {reviseOpen && editingRequest && (<div className="exp-mod-backdrop" role="presentation">
            <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-mod-revise-title" onClick={e => e.stopPropagation()}>
                <h3 id="exp-mod-revise-title" className="exp-mod-dialog__title">Вернуть на доработку</h3>
                <p className="exp-mod-dialog__sub">Заявка {editingRequest.id}. Автор сможет исправить заявку и отправить снова.</p>
                <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Что нужно исправить или дополнить" value={reviseComment} onChange={e => setReviseComment(e.target.value)} disabled={moderationBusy} />
                {moderationErr && reviseOpen && <p className="exp-mod-err" role="alert">{moderationErr}</p>}
                <div className="exp-mod-dialog__ft">
                    <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={moderationBusy} onClick={() => { setReviseOpen(false); setModerationErr(null); }}>Отмена</button>
                    <button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={moderationBusy} onClick={handleReviseConfirm}>Вернуть</button>
                </div>
            </div>
        </div>)}
        {panelConfirm && (<ExpenseConfirmDialog isOpen title={panelConfirm.kind === 'approve'
            ? 'Одобрить заявку?'
            : panelConfirm.kind === 'pay'
                ? (editingRequest && String(editingRequest.paymentMethod ?? '').toLowerCase() === 'cash'
                    ? 'Подтвердить возмещение?'
                    : 'Подтвердить оплату?')
                : panelConfirm.kind === 'delete'
                    ? 'Удалить заявку?'
                    : 'Отозвать заявку?'} message={panelConfirm.kind === 'approve' ? (<>
                        <p className="exp-mod-dialog__sub">Статус станет «Одобрено».</p>
                        {editingRequest && editingRequest.expenseType !== 'partner_expense' ? (<p className="exp-mod-dialog__sub">
                            {isEmployeePersonalFundsPayout(editingRequest)
                                ? 'После одобрения заявку нужно компенсировать сотруднику на указанную карту. Подтверждение выплаты выполняет назначенный сотрудник, статус станет «Ожидает компенсацию».'
                                : 'После одобрения заявка уйдёт на оплату (в том числе перечислением). Отметить оплату могут модераторы реестра расходов.'}
                        </p>) : null}
                    </>) : panelConfirm.kind === 'pay' ? (<p className="exp-mod-dialog__sub">
                        {editingRequest && String(editingRequest.paymentMethod ?? '').toLowerCase() === 'cash'
                            ? 'Статус станет «Возмещено». Убедитесь, что перевод на карту сотрудника выполнен.'
                            : 'Статус станет «Оплачено». Убедитесь, что банковское перечисление выполнено.'}
                    </p>) : panelConfirm.kind === 'delete' ? (<p className="exp-mod-dialog__sub">
                        Заявка {editingRequest?.id} будет удалена безвозвратно вместе с вложениями.
                    </p>) : (<p className="exp-mod-dialog__sub">Статус заявки станет «Отозвана».</p>)} confirmLabel={panelConfirm.kind === 'approve'
                        ? 'Одобрить'
                        : panelConfirm.kind === 'pay'
                            ? (editingRequest ? expensePayActionLabel(editingRequest) : 'Оплачено')
                            : panelConfirm.kind === 'delete'
                                ? 'Удалить'
                                : 'Отозвать'} confirmVariant={panelConfirm.kind === 'withdraw' || panelConfirm.kind === 'delete' ? 'danger' : 'primary'} busy={panelConfirm.kind === 'approve' ? moderationBusy : lifecycleBusy} onClose={() => {
                                    const busy = panelConfirm.kind === 'approve' ? moderationBusy : lifecycleBusy;
                                    if (!busy)
                                        setPanelConfirm(null);
                                }} onConfirm={handlePanelConfirmSubmit} />)}
        {unpayOpen && editingRequest && (<div className="exp-mod-backdrop" role="presentation">
            <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-mod-unpay-title" onClick={e => e.stopPropagation()}>
                <h3 id="exp-mod-unpay-title" className="exp-mod-dialog__title">Отменить оплату</h3>
                <p className="exp-mod-dialog__sub">Заявка {editingRequest.id} вернётся в статус «Ожидает оплаты / возмещения».</p>
                <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Причина отмены оплаты" value={unpayComment} onChange={e => setUnpayComment(e.target.value)} disabled={lifecycleBusy} />
                {moderationErr && unpayOpen && <p className="exp-mod-err" role="alert">{moderationErr}</p>}
                <div className="exp-mod-dialog__ft">
                    <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={lifecycleBusy} onClick={() => { setUnpayOpen(false); setModerationErr(null); }}>Отмена</button>
                    <button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={lifecycleBusy} onClick={() => void handleUnpayConfirm()}>Отменить оплату</button>
                </div>
            </div>
        </div>)}
        {unapproveOpen && editingRequest && (<div className="exp-mod-backdrop" role="presentation">
            <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-mod-unapprove-title" onClick={e => e.stopPropagation()}>
                <h3 id="exp-mod-unapprove-title" className="exp-mod-dialog__title">Снять согласование</h3>
                <p className="exp-mod-dialog__sub">Заявка {editingRequest.id} вернётся на согласование. Автор сможет отредактировать и отправить снова.</p>
                <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Причина снятия согласования" value={unapproveComment} onChange={e => setUnapproveComment(e.target.value)} disabled={lifecycleBusy} />
                {moderationErr && unapproveOpen && <p className="exp-mod-err" role="alert">{moderationErr}</p>}
                <div className="exp-mod-dialog__ft">
                    <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={lifecycleBusy} onClick={() => { setUnapproveOpen(false); setModerationErr(null); }}>Отмена</button>
                    <button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={lifecycleBusy} onClick={() => void handleUnapproveConfirm()}>Снять согласование</button>
                </div>
            </div>
        </div>)}
        <ExpenseAttachmentPreviewModal isOpen={attachPreview != null} fileName={attachPreview?.fileName ?? ''} loading={attachPreview?.loading ?? false} error={attachPreview?.error ?? null} model={attachPreview?.model ?? null} canOpenExternal={Boolean(attachPreview &&
            (attachPreview.server || attachPreview.localFile || attachPreview.previewObjectUrl))} onClose={closeAttachPreview} onOpenExternal={openAttachmentExternal} />
        <div
            className={`exp-panel-overlay${motionOpen ? ' exp-panel-overlay--open' : ''}`}
            aria-hidden={!motionOpen}
            onMouseDown={() => {
                if (!isOpen || !motionOpen || formAsyncBusy)
                    return;
                onClose();
            }}
        />
        <aside className={`exp-panel${motionOpen ? ' exp-panel--open' : ''}${formAsyncBusy ? ' exp-panel--async-busy' : ''}`} aria-modal aria-busy={formAsyncBusy} aria-label={editingRequest?.id ? `${title}, ${editingRequest.id}` : title} onTransitionEnd={handlePanelTransitionEnd}>

            <div className="exp-panel__hd">
                <div className="exp-panel__hd-left">
                    {isView && editingRequest && (<span className={expenseStatusBadgeClass(editingRequest)}>
                        {expenseStatusLabel(editingRequest)}
                    </span>)}
                    <h2 className="exp-panel__title">{title}</h2>
                </div>
                <button type="button" className="exp-panel__close" onClick={onClose} aria-label="Закрыть" disabled={formAsyncBusy}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                </button>
            </div>

            <div className="exp-panel__body" ref={bodyRef}>

                {(editingRequest?.status === 'rejected' || editingRequest?.status === 'revision_required')
                    && editingRequest.rejectionReason ? (
                    <section
                        className={`exp-rejection-reason${editingRequest.status === 'revision_required' ? ' exp-rejection-reason--revision' : ''}`}
                        role="note"
                        aria-label={editingRequest.status === 'revision_required' ? 'Комментарий к доработке' : 'Причина отказа'}
                    >
                        <div className="exp-rejection-reason__icon" aria-hidden>!</div>
                        <div>
                            <p className="exp-rejection-reason__title">
                                {editingRequest.status === 'revision_required' ? 'Что исправить' : 'Причина отказа'}
                            </p>
                            <p className="exp-rejection-reason__text">{editingRequest.rejectionReason}</p>
                        </div>
                    </section>
                ) : null}

                <div className="exp-form-block">
                    <p className="exp-form-block__title">Основная информация</p>

                    {editingRequest?.id ? (
                        <div className="exp-form-id">
                            <span className="exp-form-id__label">Номер заявки</span>
                            <span className="exp-form-id__value">{editingRequest.id}</span>
                        </div>
                    ) : null}

                    {editingRequest && (<div className="exp-form-field">
                        <div className="exp-form-label">Автор заявки</div>
                        <p className="exp-form-static">{formatExpenseAuthorLabel(editingRequest)}</p>
                        {editingRequest.createdBy?.position && (<p className="exp-form-static exp-form-static--muted">{editingRequest.createdBy.position}</p>)}
                        {editingRequest.createdBy?.displayName && editingRequest.createdBy?.email && (<p className="exp-form-static exp-form-static--muted">{editingRequest.createdBy.email}</p>)}
                    </div>)}

                    {editingRequest?.status === 'paid' && (<div className="exp-form-field">
                        <div className="exp-form-label">Оплату отметил(а)</div>
                        <p className="exp-form-static">{formatExpensePaidByLabel(editingRequest)}</p>
                        {editingRequest.paidBy?.email && (<p className="exp-form-static exp-form-static--muted">{editingRequest.paidBy.email}</p>)}
                    </div>)}

                    <div className={`exp-form-field${errors.expenseType ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">Тип расхода <span className="exp-form-req">*</span></label>
                        {isView ? (
                            <p className="exp-form-static">
                                {expenseTypeItems.find(t => t.value === values.expenseType)?.label || values.expenseType || '—'}
                            </p>
                        ) : (
                            <ExpenseSearchableSelect
                                portalDropdown
                                placeholder="Выберите тип"
                                emptyListText="Нет типов"
                                noMatchText="Тип не найден"
                                value={values.expenseType}
                                items={expenseTypeItems}
                                getOptionValue={t => t.value}
                                getOptionLabel={t => t.label}
                                getSearchText={t => t.label}
                                onSelect={t => set('expenseType', t.value)}
                                aria-invalid={Boolean(errors.expenseType)}
                                aria-label="Тип расхода"
                            />
                        )}
                        {errors.expenseType && <p className="exp-form-err-msg" data-err>{errors.expenseType}</p>}
                    </div>

                    {values.expenseType === 'partner_expense' && (<div className={`exp-form-field${errors.expenseSubtype ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">
                            Категория расхода партнёра <span className="exp-form-req">*</span>
                        </label>
                        {isView ? (<p className="exp-form-static">
                            {values.expenseSubtype
                                ? getPartnerExpenseSubtypeLabel(values.expenseSubtype) || values.expenseSubtype
                                : '—'}
                        </p>) : (
                            <ExpenseSearchableSelect
                                portalDropdown
                                placeholder="Выберите категорию"
                                emptyListText="Нет категорий"
                                noMatchText="Категория не найдена"
                                value={values.expenseSubtype}
                                items={partnerSubtypeItems}
                                getOptionValue={c => c.value}
                                getOptionLabel={c => c.label}
                                getSearchText={c => c.label}
                                onSelect={c => set('expenseSubtype', c.value)}
                                aria-invalid={Boolean(errors.expenseSubtype)}
                                aria-label="Категория расхода партнёра"
                            />
                        )}
                        {!isView && (<p className="exp-form-hint" style={{ marginTop: '0.35rem' }}>
                            Расход записывается сразу в статус <strong>«Одобрено»</strong> — согласование не требуется. Можно указать дату задним числом.
                        </p>)}
                        {errors.expenseSubtype && <p className="exp-form-err-msg" data-err>{errors.expenseSubtype}</p>}
                    </div>)}

                    {values.expenseType === 'partner_expense' && (<div className={`exp-form-field${errors.partnerUserId ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">Партнёр (чей расход)</label>
                        {isView ? (<p className="exp-form-static">
                            {editingRequest?.partnerUser?.displayName?.trim()
                                || editingRequest?.partnerUser?.email?.trim()
                                || '—'}
                        </p>) : (
                            <ExpenseSearchableSelect
                                portalDropdown
                                placeholder={partnersLoad === 'loading' ? 'Загрузка…' : 'Не указан'}
                                emptyListText="Партнёры не найдены"
                                noMatchText="Партнёр не найден"
                                value={values.partnerUserId}
                                items={partnerUserItems}
                                getOptionValue={p => p.id}
                                getOptionLabel={p => p.label}
                                getSearchText={p => p.search}
                                disabled={partnersLoad === 'loading'}
                                onSelect={p => set('partnerUserId', p.id)}
                                aria-invalid={Boolean(errors.partnerUserId)}
                                aria-label="Партнёр"
                            />
                        )}
                        {!isView && (<p className="exp-form-hint" style={{ marginTop: '0.35rem' }}>
                            Необязательно: укажите партнёра, за которого фиксируется расход.
                        </p>)}
                        {partnersLoad === 'error' && partnersLoadErr ? (<p className="exp-form-err-msg" role="alert">{partnersLoadErr}</p>) : null}
                        {errors.partnerUserId && <p className="exp-form-err-msg" data-err>{errors.partnerUserId}</p>}
                    </div>)}

                    <div className={`exp-form-field${errors.description ? ' exp-form-field--err' : ''}`}>
                        <div className="exp-form-label-row">
                            <label className="exp-form-label">Описание расхода <span className="exp-form-req">*</span></label>
                            <button type="button" className="exp-form-copy-btn" onClick={() => void handleCopyDescription()} disabled={!values.description.trim()} title={values.description.trim() ? 'Копировать описание' : 'Нет описания'} aria-label="Копировать описание">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                    <rect x="9" y="9" width="13" height="13" rx="2" />
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                            </button>
                        </div>
                        <textarea className="exp-form-textarea" placeholder="Например: оплата такси, покупка канцтоваров, бронь гостиницы" value={values.description} onChange={e => set('description', e.target.value)} disabled={isView} rows={3} />
                        {errors.description && <p className="exp-form-err-msg" data-err>{errors.description}</p>}
                    </div>

                    {values.expenseType === 'other' && values.isReimbursable && (<div className={`exp-form-field${errors.comment ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">
                            Комментарий к типу «Прочее» <span className="exp-form-req">*</span>
                        </label>
                        <p className="exp-form-hint" style={{ margin: '0 0 0.4rem' }}>
                            Обязателен при возмещаемом расходе. Поле отдельно от блока «Дополнительно» (он только для типа «За клиента»).
                        </p>
                        {isView ? (<p className="exp-form-static">
                            {values.comment.trim() ? values.comment : '—'}
                        </p>) : (<textarea className="exp-form-textarea" placeholder="Поясните суть расхода" value={values.comment} onChange={e => {
                            set('comment', e.target.value);
                            if (errors.comment) {
                                setErrors(prev => ({ ...prev, comment: undefined }));
                            }
                        }} rows={3} aria-invalid={Boolean(errors.comment)} />)}
                        {errors.comment && <p className="exp-form-err-msg" data-err>{errors.comment}</p>}
                    </div>)}
                </div>

                <div className="exp-form-block">
                    <p className="exp-form-block__title">Финансы</p>

                    {mode === 'create' && !allowExpenseBackdate && (<p className="exp-form-hint">
                        Дата расхода — сегодняшний день; курс UZS/USD и кросс-курсы подставляются автоматически с cbu.uz на эту дату.
                    </p>)}

                    {mode === 'create' && allowExpenseBackdate && (<div className={`exp-form-field${errors.expenseDate ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label" id="exp-form-expense-date-lbl">Дата расхода <span className="exp-form-req">*</span></label>
                        <DatePicker
                            portal
                            portalZIndex={12100}
                            editable
                            className="exp-form-datepicker"
                            buttonClassName="exp-form-input exp-form-datepicker__btn"
                            aria-labelledby="exp-form-expense-date-lbl"
                            title="Дата расхода"
                            emptyLabel="дд.мм.гггг"
                            value={values.expenseDate}
                            max={todayIsoLocal()}
                            onChange={(iso) => set('expenseDate', iso)}
                            disabled={isView}
                        />
                        <p className="exp-form-hint">Можно указать прошедшую дату; курс подставится с cbu.uz на выбранный день.</p>
                        {errors.expenseDate && <p className="exp-form-err-msg" data-err>{errors.expenseDate}</p>}
                    </div>)}

                    {mode === 'create' && cbuLoading && (<p className="exp-form-hint">Загрузка курса ЦБ РУз…</p>)}
                    {mode === 'create' && cbuParsed && !cbuLoading && (<p className="exp-form-hint">
                        {cbuParsed.source === 'market'
                            ? `Сайт ЦБ не ответил. Подставлен резервный курс USD на ${cbuParsed.rateDateRu || 'выбранную дату'}.`
                            : `Курс UZS/USD подставлен с ЦБ РУз (${cbuParsed.rateDateRu}).`}
                    </p>)}
                    {mode === 'create' && (cbuError || errors.exchangeRate) && !cbuLoading && (<p className="exp-form-err-msg" role="alert" data-err>{cbuError || errors.exchangeRate}</p>)}

                    {(mode === 'edit' || mode === 'view') && values.expenseDate && (<div className={`exp-form-field${errors.expenseDate ? ' exp-form-field--err' : ''}`}>
                        <div className="exp-form-label">Дата расхода</div>
                        <p className="exp-form-static">{fmtIsoDateRu(values.expenseDate)}</p>
                        {errors.expenseDate && <p className="exp-form-err-msg" data-err>{errors.expenseDate}</p>}
                    </div>)}

                    <div className={`exp-form-field${errors.amountUzs ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">Сумма <span className="exp-form-req">*</span></label>
                        <div className="exp-form-input-wrap">
                            <input type="number" min={0} step="any" className="exp-form-input" placeholder="0" value={values.amountUzs} onChange={e => setAmount(e.target.value)} disabled={isView} />
                            <ExpenseSearchableSelect
                                portalDropdown
                                className="exp-form-currency-searchable"
                                buttonClassName="exp-form-currency-select"
                                placeholder="Валюта"
                                value={values.amountCurrency}
                                items={currencyItems}
                                getOptionValue={c => c.value}
                                getOptionLabel={c => c.label}
                                getSearchText={c => `${c.label} ${c.value}`}
                                disabled={isView}
                                onSelect={c => setCurrency(c.value as ExpenseAmountCurrency)}
                                aria-label="Валюта суммы"
                            />
                        </div>
                        {errors.amountUzs && <p className="exp-form-err-msg" data-err>{errors.amountUzs}</p>}
                        {amountUzsSaveHint && <p className="exp-form-hint">{amountUzsSaveHint}</p>}
                        {approvalRoutingHint && <p className="exp-form-hint">{approvalRoutingHint}</p>}
                    </div>

                    {showForeignRate && (<div className={`exp-form-field${errors.foreignPerUsd ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">
                            Единиц валюты за 1 USD <span className="exp-form-req">*</span>
                        </label>
                        <div className="exp-form-input-wrap">
                            <input type="number" min={0} step="any" className="exp-form-input" placeholder="Например: 90" value={values.foreignPerUsd} onChange={e => set('foreignPerUsd', e.target.value)} disabled={isView} readOnly={!isView && foreignLocked} />
                        </div>
                        <p className="exp-form-hint">
                            {foreignLocked
                                ? 'Рассчитано по курсам ЦБ РУз (через сум к USD и к выбранной валюте)'
                                : 'Сколько единиц выбранной валюты составляет 1 USD на дату расхода'}
                        </p>
                        {errors.foreignPerUsd && <p className="exp-form-err-msg" data-err>{errors.foreignPerUsd}</p>}
                    </div>)}

                    <div className="exp-form-field">
                        <label className="exp-form-label">Эквивалентная сумма</label>
                        <div className="exp-form-input-wrap">
                            <input type="text" className="exp-form-input exp-form-input--calc" value={equiv || (isView ? viewEquivFromServer : '')} readOnly tabIndex={-1} placeholder="—" />
                            <span className="exp-form-suffix">USD</span>
                        </div>
                        <p className="exp-form-hint">{equivHint}</p>
                        {mode !== 'create' && errors.exchangeRate && <p className="exp-form-err-msg" data-err>{errors.exchangeRate}</p>}
                    </div>

                    <div className={`exp-form-field${errors.paymentMethod ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">Способ оплаты <span className="exp-form-req">*</span></label>
                        {isView ? (
                            <p className="exp-form-static">
                                {paymentMethodItems.find(m => m.value === values.paymentMethod)?.label || values.paymentMethod || '—'}
                            </p>
                        ) : (
                            <ExpenseSearchableSelect
                                portalDropdown
                                placeholder="Выберите способ оплаты"
                                emptyListText="Нет вариантов"
                                noMatchText="Не найдено"
                                value={values.paymentMethod}
                                items={paymentMethodItems}
                                getOptionValue={m => m.value}
                                getOptionLabel={m => m.label}
                                getSearchText={m => m.search}
                                onSelect={m => set('paymentMethod', m.value)}
                                aria-invalid={Boolean(errors.paymentMethod)}
                                aria-label="Способ оплаты"
                            />
                        )}
                        {errors.paymentMethod && <p className="exp-form-err-msg" data-err>{errors.paymentMethod}</p>}
                    </div>

                    {(values.paymentMethod === 'cash') && values.expenseType !== 'partner_expense' && (<div className={`exp-form-field${errors.reimbursementCardNumber ? ' exp-form-field--err' : ''}`}>
                        <div className="exp-form-label-row">
                            <label className="exp-form-label">
                                Номер карты для возмещения <span className="exp-form-req">*</span>
                            </label>
                            <button
                                type="button"
                                className="exp-form-copy-btn"
                                onClick={() => void handleCopyCardNumber()}
                                disabled={!reimbursementCardDigits(values.reimbursementCardNumber)}
                                title={reimbursementCardDigits(values.reimbursementCardNumber) ? 'Копировать номер карты' : 'Нет номера карты'}
                                aria-label="Копировать номер карты"
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                    <rect x="9" y="9" width="13" height="13" rx="2" />
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                            </button>
                        </div>
                        {isView ? (<p className="exp-form-static">
                            {formatReimbursementCardNumber(values.reimbursementCardNumber) || '—'}
                        </p>) : (<input
                            type="text"
                            className="exp-form-input"
                            inputMode="numeric"
                            autoComplete="cc-number"
                            maxLength={19}
                            placeholder="0000 0000 0000 0000"
                            value={values.reimbursementCardNumber}
                            onChange={event => set('reimbursementCardNumber', formatReimbursementCardNumber(event.target.value))}
                            aria-invalid={Boolean(errors.reimbursementCardNumber)}
                        />)}
                        {!isView && (<p className="exp-form-hint">
                            Карта сотрудника, на которую фирма вернёт личные средства. Обязательна при оплате с личной карты или наличными — независимо от возмещения клиентом.
                        </p>)}
                        {errors.reimbursementCardNumber && (<p className="exp-form-err-msg" data-err>
                            {errors.reimbursementCardNumber}
                        </p>)}
                    </div>)}

                    <div className="exp-form-field">
                        <div className="exp-form-switch-row">
                            <div className="exp-form-switch-info">
                                <span className="exp-form-label" style={{ marginBottom: 0 }}>
                                    Возмещаемый клиентом
                                </span>
                                <p className="exp-form-hint" style={{ margin: '0.25rem 0 0 0' }}>
                                    Включите, если этот расход потом компенсирует клиент. Это отдельно от выплаты сотруднику:
                                    при «Наличные/Личная карта» карту указывают всегда — даже если клиент не возмещает.
                                </p>
                            </div>
                            <button type="button" role="switch" aria-checked={values.isReimbursable === true} className={`exp-form-switch${values.isReimbursable === true ? ' exp-form-switch--on' : ''}${isView ? ' exp-form-switch--disabled' : ''}`} onClick={() => {
                                if (!isView)
                                    setReimb(values.isReimbursable !== true);
                            }}>
                                <span className="exp-form-switch__thumb" />
                            </button>
                        </div>
                    </div>
                </div>

                {showAdditionalSection && (<div className="exp-form-block">
                    <p className="exp-form-block__title">Дополнительно</p>
                    <p className="exp-form-hint" style={{ margin: '-0.35rem 0 0.75rem 0' }}>
                        Только для типа <strong>«За клиента»</strong>: привязка к клиенту и проекту из учёта времени, контрагент, комментарий
                        к заявке.
                    </p>
                    {values.isReimbursable === false && (<p className="exp-form-hint" style={{ margin: '0 0 0.75rem 0' }}>
                        Если клиент <strong>не возмещает</strong> расход, проект, контрагент и комментарий не обязательны, если не нужны для учёта.
                    </p>)}
                    {values.isReimbursable === true && (<p className="exp-form-hint" style={{ margin: '0 0 0.75rem 0' }}>
                        <strong>Проект</strong> обязателен (справочник учёта времени), потому что расход возмещает клиент. В «Контрагент / Поставщик» подставляется клиент
                        проекта. При настроенных категориях у проекта — укажите категорию расхода.
                    </p>)}

                    <div className={`exp-form-field exp-form-field--project${errors.projectId ? ' exp-form-field--err' : ''}`}>
                        {expenseProjectsError && (<p className="exp-form-err-msg" role="alert">
                            {expenseProjectsError}
                        </p>)}

                        {isView ? (<>
                            {selectedExpenseProjectMeta ? (<div className="exp-project-picker__card exp-project-picker__card--selected exp-project-picker__card--readonly" aria-label="Выбранный проект">
                                <ExpenseProjectCardBody project={selectedExpenseProjectMeta.project} />
                                <p className="exp-project-picker__client-line">{selectedExpenseProjectMeta.client.name}</p>
                            </div>) : values.projectId.trim() ? (<p className="exp-form-static">Проект не найден в справочнике (ID сохранён в заявке).</p>) : (<p className="exp-form-static exp-form-static--muted">Не указан</p>)}
                        </>) : (<>
                            {expenseProjectsLoading && (<div className="exp-project-picker__loading" role="status">
                                Загрузка проектов…
                            </div>)}
                            {!expenseProjectsLoading &&
                                !expenseProjectsError &&
                                expenseClientsProjects.length === 0 && (<p className="exp-form-hint">
                                    Нет клиентов: добавьте их в разделе «Учёт времени» → «Настройки».
                                </p>)}
                            {!expenseProjectsLoading &&
                                !expenseProjectsError &&
                                expenseClientsProjects.length > 0 && (<div className="exp-project-picker">
                                    {selectedExpenseProjectMeta &&
                                        selectedExpenseProjectMeta.client.id !== expenseProjectClientId && (<div className="exp-project-picker__banner" role="status">
                                            <span className="exp-project-picker__banner-text">
                                                Выбран проект «{selectedExpenseProjectMeta.project.name}» (
                                                {selectedExpenseProjectMeta.client.name}).
                                            </span>
                                            <button type="button" className="exp-project-picker__banner-action" onClick={() => handleExpenseClientPick(selectedExpenseProjectMeta.client)}>
                                                Выбрать этого клиента
                                            </button>
                                        </div>)}

                                    <div className="exp-project-picker__field">
                                        <label className="exp-form-label">Клиент</label>
                                        <ExpenseSearchableSelect<TimeManagerClientRow> portalDropdown disabled={expenseClientsFlat.length === 0} placeholder="Выберите клиента" emptyListText="Нет клиентов" noMatchText="Клиент не найден" value={expenseProjectClientId} items={expenseClientsFlat} getOptionValue={c => c.id} getOptionLabel={c => c.name} getSearchText={c => c.name} onSelect={handleExpenseClientPick} />
                                    </div>

                                    <p className="exp-form-hint exp-project-picker__combo-hint">
                                        Проект: при пустом поле поиска показаны проекты выбранного клиента; начните ввод — поиск по
                                        всем проектам (название, код, клиент).
                                    </p>

                                    <div className="exp-project-picker__field">
                                        <label className="exp-form-label">
                                            Проект
                                            {values.isReimbursable === true && <span className="exp-form-req"> *</span>}
                                        </label>
                                        <ExpenseSearchableSelect<ExpenseProjectPickRow> portalDropdown disabled={expenseProjectRowsFlat.length === 0} placeholder="Выберите проект" emptyListText="Нет проектов" noMatchText="Проект не найден" value={values.projectId} items={expenseProjectRowsFlat} getOptionValue={r => r.project.id} getOptionLabel={r => `${r.project.name} (${r.client.name})`} getSearchText={r => `${r.client.name} ${r.project.name} ${r.project.code ?? ''}`} filterItems={filterExpenseProjectRows} onSelect={handleExpenseProjectPick} aria-invalid={Boolean(errors.projectId)} renderOption={row => (<span className="exp-searchable__opt-rich">
                                            <ExpenseProjectCardBody project={row.project} />
                                            <span className="exp-searchable__opt-client">{row.client.name}</span>
                                        </span>)} />
                                    </div>
                                </div>)}
                        </>)}

                        {!isView &&
                            !expenseProjectsLoading &&
                            !expenseProjectsError &&
                            expenseClientsProjects.length > 0 &&
                            expenseClientsProjects.every(g => g.projects.length === 0) && (<p className="exp-form-hint" style={{ margin: '0.35rem 0 0 0' }}>
                                Нет ни одного проекта: создайте их во вкладке «Проекты» учёта времени.
                            </p>)}

                        {errors.projectId && (<p className="exp-form-err-msg" data-err>
                            {errors.projectId}
                        </p>)}
                    </div>

                    {values.expenseType !== 'partner_expense' && values.projectId.trim() !== '' && (<div className={`exp-form-field${errors.expenseCategoryId ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">
                            Категория расхода
                            {values.isReimbursable === true && expenseProjectCategories.length > 0 ? (<span className="exp-form-req"> *</span>) : null}
                        </label>
                        {isView ? (<p className="exp-form-static">
                            {values.expenseCategoryId.trim()
                                ? expenseProjectCategories.find((c) => c.id === values.expenseCategoryId)?.name ??
                                'Категория сохранена'
                                : 'Не указана'}
                        </p>) : expenseCategoriesLoading ? (<p className="exp-form-hint" role="status">
                            Загрузка категорий…
                        </p>) : expenseCategoriesError ? (<p className="exp-form-err-msg" role="alert">
                            {expenseCategoriesError}
                        </p>) : expenseProjectCategories.length === 0 ? (<p className="exp-form-hint">
                            Для этого проекта не настроены категории расходов — поле можно оставить пустым.
                        </p>) : (<ExpenseSearchableSelect
                            portalDropdown
                            placeholder="Выберите категорию…"
                            emptyListText="Нет категорий"
                            noMatchText="Категория не найдена"
                            value={values.expenseCategoryId}
                            items={expenseCategoryItems}
                            getOptionValue={c => c.id}
                            getOptionLabel={c => c.name}
                            getSearchText={c => c.search}
                            onSelect={(c) => {
                                setValues((prev) => ({ ...prev, expenseCategoryId: c.id }));
                                if (errors.expenseCategoryId) {
                                    setErrors((prev) => ({ ...prev, expenseCategoryId: undefined }));
                                }
                            }}
                            aria-invalid={Boolean(errors.expenseCategoryId)}
                            aria-label="Категория расхода"
                        />)}
                        {errors.expenseCategoryId && (<p className="exp-form-err-msg" data-err>
                            {errors.expenseCategoryId}
                        </p>)}
                    </div>)}

                    <div className="exp-form-field">
                        <label className="exp-form-label">Контрагент / Поставщик</label>
                        <input type="text" className="exp-form-input" placeholder="Подставляется из клиента проекта" value={values.vendor} onChange={e => set('vendor', e.target.value)} disabled={isView} />
                        {!isView && (<p className="exp-form-hint" style={{ margin: '0.35rem 0 0 0' }}>
                            Автоматически заполняется именем клиента при выборе клиента или проекта; при необходимости замените на
                            поставщика или контрагента по счёту.
                        </p>)}
                    </div>

                    <div className={`exp-form-field${errors.comment ? ' exp-form-field--err' : ''}`}>
                        <label className="exp-form-label">
                            Комментарий
                        </label>
                        <textarea className="exp-form-textarea" placeholder="Дополнительная информация" value={values.comment} onChange={e => {
                            set('comment', e.target.value);
                            if (errors.comment)
                                setErrors(prev => ({ ...prev, comment: undefined }));
                        }} disabled={isView} rows={3} />
                        {errors.comment && <p className="exp-form-err-msg" data-err>{errors.comment}</p>}
                    </div>
                </div>)}

                {(() => {
                    const allAtt = editingRequest?.attachments ?? [];
                    const serverPaymentDoc = allAtt.filter(a => a.attachmentKind === 'payment_document');
                    const serverReceipt = allAtt.filter(a => a.attachmentKind === 'payment_receipt');
                    const serverLegacy = allAtt.filter(a => !a.attachmentKind);
                    const showServerDelete = Boolean(onExpenseSnapshotUpdated) && (!isView || allowPaymentReceiptUpload
                        || (currentUserId != null && (editingRequest?.createdByUserId === currentUserId)));
                    const serverAttCount = allAtt.length;
                    const attachmentsAtLimit = serverAttCount + filesPaymentDoc.length + filesReceipt.length >= EXPENSE_ATTACHMENT_MAX_COUNT;
                    const pickOversize = (name: string) => { setFileSizeHint(`Файл «${name}» больше 15 МБ`); };
                    const pickTooMany = () => { setFileSizeHint(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG); };
                    const showPaymentDocSection = true;
                    const showReceiptBlock = !isView || serverReceipt.length > 0 || Boolean(allowPaymentReceiptUpload);
                    const showReceiptUploadZone = !isView || Boolean(allowPaymentReceiptUpload);
                    const showReceiptServerDelete = showServerDelete;
                    const fileIcon = (<svg className="exp-form-file-zone__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>);
                    return (<>
                        <div className="exp-form-block exp-form-block--docs">
                            <p className="exp-form-block__title">
                                Документы
                                {values.isReimbursable === true && !isView && (<span className="exp-form-docs-badge">Нужен документ для оплаты</span>)}
                            </p>
                            {!isView && (!editingRequest || editingRequest.status !== 'paid') && (<p className="exp-form-hint" style={{ margin: '-0.5rem 0 0.25rem 0' }}>
                                {values.isReimbursable === true ? (<>
                                    <strong>Документ для оплаты</strong> — загрузите сразу (до отправки и до оплаты компанией).
                                    {' '}
                                    Подтверждение оплаты (чек) — в блоке ниже; при необходимости можно прикрепить сразу или позже.
                                </>) : (<>
                                    При необходимости прикрепите <strong>документ для оплаты</strong> (счёт, накладную и т.п.) — для любой заявки, в том числе невозмещаемой.
                                    {' '}
                                    Квитанцию об оплате — в следующем блоке (по желанию сразу или после оплаты).
                                </>)}
                            </p>)}
                            {fileSizeHint && (<p className="exp-form-err-msg" role="status">{fileSizeHint}</p>)}
                            {attachmentOpenErr && (<p className="exp-form-err-msg" role="alert">{attachmentOpenErr}</p>)}

                            {showPaymentDocSection && (<div className={`exp-form-field${errors.attachmentsPaymentDoc ? ' exp-form-field--err' : ''}`}>
                                <label className="exp-form-label">Документ для оплаты</label>
                                {!isView && (<div className="exp-form-file-zone" role="button" tabIndex={attachmentsAtLimit ? -1 : 0} aria-disabled={attachmentsAtLimit} onClick={() => {
                                    if (attachmentsAtLimit) {
                                        setFileSizeHint(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG);
                                        return;
                                    }
                                    setFileSizeHint(null);
                                    fileInputPaymentRef.current?.click();
                                }} onKeyDown={e => !attachmentsAtLimit && e.key === 'Enter' && fileInputPaymentRef.current?.click()}>
                                    <input ref={fileInputPaymentRef} type="file" multiple disabled={attachmentsAtLimit} style={{ display: 'none' }} onChange={e => {
                                        appendFilesChecked(e.target.files, setFilesPaymentDoc, pickOversize, serverAttCount + filesReceipt.length, pickTooMany);
                                        setErrors(prev => ({ ...prev, attachmentsPaymentDoc: undefined }));
                                        e.target.value = '';
                                    }} />
                                    {fileIcon}
                                    <p className="exp-form-file-zone__label">{attachmentsAtLimit ? 'Достигнут лимит 10 файлов' : 'Нажмите для загрузки'}</p>
                                    <p className="exp-form-file-zone__hint">Любой формат · до 15 МБ · до 10 файлов на заявку</p>
                                </div>)}
                                {errors.attachmentsPaymentDoc && (<p className="exp-form-err-msg" data-err>{errors.attachmentsPaymentDoc}</p>)}
                                {filesPaymentDoc.length > 0 && (<ul className="exp-form-file-list">
                                    {filesPaymentDoc.map((f, i) => (<li key={`pd-${f.name}-${i}`} className="exp-form-file-item">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="exp-form-file-item__icon">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                                            <polyline points="14 2 14 8 20 8" />
                                        </svg>
                                        <span className="exp-form-file-item__name">{f.name}</span>
                                        <span className="exp-form-file-item__size">{(f.size / 1024).toFixed(0)} КБ</span>
                                        <button type="button" className="exp-form-file-item__preview" aria-label={`Просмотр «${f.name}»`} onClick={() => void openLocalAttachmentPreview(f)}>
                                            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                                                <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        </button>
                                        {!isView && (<button type="button" aria-label="Удалить" className="exp-form-file-item__del" onClick={() => setFilesPaymentDoc(prev => prev.filter((_, j) => j !== i))}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                            </svg>
                                        </button>)}
                                    </li>))}
                                </ul>)}
                                {serverPaymentDoc.length > 0 && (<ul className="exp-form-file-list">
                                    {serverPaymentDoc.map(f => (<li key={f.id} className="exp-form-file-item exp-form-file-item--server">
                                        <button type="button" className="exp-form-file-item__open" onClick={() => void openServerAttachmentPreview(f.id, f.fileName)} aria-label={`Превью «${f.fileName}»`}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="exp-form-file-item__icon">
                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                                                <polyline points="14 2 14 8 20 8" />
                                            </svg>
                                            <span className="exp-form-file-item__name">{f.fileName}</span>
                                            <span className="exp-form-file-item__size">{(f.sizeBytes / 1024).toFixed(0)} КБ</span>
                                        </button>
                                        {showServerDelete && (<button type="button" aria-label="Удалить" className="exp-form-file-item__del" disabled={deletingAttachmentId === f.id} onClick={e => { e.preventDefault(); e.stopPropagation(); void handleDeleteServerAttachment(f.id); }}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                            </svg>
                                        </button>)}
                                    </li>))}
                                </ul>)}
                            </div>)}
                        </div>

                        <div className="exp-form-block exp-form-block--docs exp-form-block--payment-confirm">
                            <p className="exp-form-block__title">Подтверждение оплаты</p>
                            {!showReceiptBlock && (<>
                                {editingRequest?.status === 'paid' ? (<p className="exp-form-static exp-form-static--muted" style={{ margin: 0 }}>
                                    Квитанция об оплате не приложена.
                                </p>) : (<p className="exp-form-static exp-form-static--muted" style={{ margin: 0 }}>
                                    Прикрепить квитанцию может автор заявки или модератор, если статус и права это допускают.
                                </p>)}
                            </>)}

                            {showReceiptBlock && (<div className={`exp-form-field${errors.attachmentsReceipt ? ' exp-form-field--err' : ''}`}>
                                <label className="exp-form-label">Квитанция об оплате</label>
                                {showReceiptUploadZone && (<>
                                    <p className="exp-form-static exp-form-static--muted" style={{ margin: '0 0 0.5rem 0' }}>
                                        Чек, скрин или выписка о факте оплаты. Можно прикрепить заранее или после статуса «Возмещено».
                                        {!isView
                                            ? ' Файлы уйдут на сервер вместе с сохранением черновика или отправкой заявки.'
                                            : ' Загрузить может автор заявки или модератор.'}
                                    </p>
                                    <div className="exp-form-file-zone" role="button" tabIndex={attachmentsAtLimit ? -1 : 0} aria-disabled={attachmentsAtLimit} onClick={() => {
                                        if (attachmentsAtLimit) {
                                            setFileSizeHint(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG);
                                            return;
                                        }
                                        setFileSizeHint(null);
                                        fileInputReceiptRef.current?.click();
                                    }} onKeyDown={e => !attachmentsAtLimit && e.key === 'Enter' && fileInputReceiptRef.current?.click()}>
                                        <input ref={fileInputReceiptRef} type="file" multiple disabled={attachmentsAtLimit} style={{ display: 'none' }} onChange={e => {
                                            appendFilesChecked(e.target.files, setFilesReceipt, pickOversize, serverAttCount + filesPaymentDoc.length, pickTooMany);
                                            setErrors(prev => ({ ...prev, attachmentsReceipt: undefined }));
                                            e.target.value = '';
                                        }} />
                                        {fileIcon}
                                        <p className="exp-form-file-zone__label">{attachmentsAtLimit ? 'Достигнут лимит 10 файлов' : 'Нажмите для загрузки'}</p>
                                        <p className="exp-form-file-zone__hint">Любой формат · до 15 МБ · до 10 файлов на заявку</p>
                                    </div>
                                </>)}
                                {errors.attachmentsReceipt && (<p className="exp-form-err-msg" data-err>{errors.attachmentsReceipt}</p>)}
                                {showReceiptUploadZone && filesReceipt.length > 0 && (<ul className="exp-form-file-list">
                                    {filesReceipt.map((f, i) => (<li key={`pr-${f.name}-${i}`} className="exp-form-file-item">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="exp-form-file-item__icon">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                                            <polyline points="14 2 14 8 20 8" />
                                        </svg>
                                        <span className="exp-form-file-item__name">{f.name}</span>
                                        <span className="exp-form-file-item__size">{(f.size / 1024).toFixed(0)} КБ</span>
                                        <button type="button" className="exp-form-file-item__preview" aria-label={`Просмотр «${f.name}»`} onClick={() => void openLocalAttachmentPreview(f)}>
                                            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                                                <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        </button>
                                        {showReceiptUploadZone && (<button type="button" aria-label="Удалить" className="exp-form-file-item__del" onClick={() => setFilesReceipt(prev => prev.filter((_, j) => j !== i))}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                            </svg>
                                        </button>)}
                                    </li>))}
                                </ul>)}
                                {serverReceipt.length > 0 && (<ul className="exp-form-file-list">
                                    {serverReceipt.map(f => (<li key={f.id} className="exp-form-file-item exp-form-file-item--server">
                                        <button type="button" className="exp-form-file-item__open" onClick={() => void openServerAttachmentPreview(f.id, f.fileName)} aria-label={`Превью «${f.fileName}»`}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="exp-form-file-item__icon">
                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                                                <polyline points="14 2 14 8 20 8" />
                                            </svg>
                                            <span className="exp-form-file-item__name">{f.fileName}</span>
                                            <span className="exp-form-file-item__size">{(f.sizeBytes / 1024).toFixed(0)} КБ</span>
                                        </button>
                                        {showReceiptServerDelete && (<button type="button" aria-label="Удалить" className="exp-form-file-item__del" disabled={deletingAttachmentId === f.id} onClick={e => { e.preventDefault(); e.stopPropagation(); void handleDeleteServerAttachment(f.id); }}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                            </svg>
                                        </button>)}
                                    </li>))}
                                </ul>)}
                            </div>)}
                        </div>

                        {serverLegacy.length > 0 && (<div className="exp-form-field">
                            <label className="exp-form-label">Ранее загруженные вложения</label>
                            <ul className="exp-form-file-list">
                                {serverLegacy.map(f => (<li key={f.id} className="exp-form-file-item exp-form-file-item--server">
                                    <button type="button" className="exp-form-file-item__open" onClick={() => void openServerAttachmentPreview(f.id, f.fileName)} aria-label={`Превью «${f.fileName}»`}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="exp-form-file-item__icon">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                                            <polyline points="14 2 14 8 20 8" />
                                        </svg>
                                        <span className="exp-form-file-item__name">{f.fileName}</span>
                                        <span className="exp-form-file-item__size">{(f.sizeBytes / 1024).toFixed(0)} КБ</span>
                                    </button>
                                    {showServerDelete && (<button type="button" aria-label="Удалить" className="exp-form-file-item__del" disabled={deletingAttachmentId === f.id} onClick={e => { e.preventDefault(); e.stopPropagation(); void handleDeleteServerAttachment(f.id); }}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                        </svg>
                                    </button>)}
                                </li>))}
                            </ul>
                        </div>)}
                    </>);
                })()}
            </div>

            {!isView ? (<div className="exp-panel__ft">
                {(formActionError || validationMessage) ? <p className="exp-panel__ft-error" role="alert">{formActionError || validationMessage}</p> : null}
                <div className="exp-panel__ft-actions">
                {showDeleteAction && (<button type="button" className="exp-panel-btn exp-panel-btn--outline exp-panel-btn--danger-outline" disabled={formAsyncBusy} onClick={openDeleteConfirm}>
                    Удалить
                </button>)}
                {values.expenseType !== 'partner_expense' ? (<button type="button" className="exp-panel-btn exp-panel-btn--outline" onClick={handleSaveDraft} disabled={formAsyncBusy || (mode === 'create' && !cbuReady)} aria-busy={saveDraftPending}>
                    {saveDraftPending ? (<>
                        <PanelBtnSpinner />
                        Сохранение…
                    </>) : ('Сохранить черновик')}
                </button>) : null}
                <button type="button" className="exp-panel-btn exp-panel-btn--primary" onClick={handleSubmit} disabled={formAsyncBusy || (mode === 'create' && !cbuReady)} aria-busy={submitPending}>
                    {submitPending ? (<>
                        <PanelBtnSpinner />
                        {values.expenseType === 'partner_expense' ? 'Запись…' : 'Отправка…'}
                    </>) : (values.expenseType === 'partner_expense' ? 'Записать расход' : 'Отправить')}
                </button>
                </div>
            </div>) : (<div className={`exp-panel__ft${showModerationActions ||
                showLifecycleRow ||
                showWithdrawAction ||
                showDeleteAction ||
                showOwnModerationBlockedHint
                ? ' exp-panel__ft--moderate'
                : ''}`}>
                {moderationErr && !rejectOpen && !reviseOpen && (<p className="exp-mod-err exp-mod-err--inline" role="alert">{moderationErr}</p>)}
                {showOwnModerationBlockedHint && (<p className="exp-panel__ft-hint" role="status">
                    Свою заявку согласовать нельзя — обратитесь к другому модератору.
                </p>)}
                {showModerationActions && (<div className="exp-panel__ft-moderate">
                    <div className="exp-panel__ft-moderate-btns">
                        <button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={moderationBusy || lifecycleBusy} onClick={openApproveConfirm}>
                            Одобрить
                        </button>
                        <button type="button" className="exp-panel-btn exp-panel-btn--outline" disabled={moderationBusy || lifecycleBusy} onClick={() => { setModerationErr(null); setReviseOpen(true); }}>
                            На доработку
                        </button>
                        <button type="button" className="exp-panel-btn exp-panel-btn--outline exp-panel-btn--danger-outline" disabled={moderationBusy || lifecycleBusy} onClick={() => { setModerationErr(null); setRejectOpen(true); }}>
                            Отклонить
                        </button>
                    </div>
                </div>)}
                {showPayAction && editingRequest?.status === 'approved' && (<p className="exp-panel__ft-hint" role="status">
                    {editingRequest.expenseType === 'partner_expense' ? (<>
                        Расход партнёра учтён без согласования. Дальнейшие действия по оплате — по внутренним правилам; ожидание
                        решения модератора не требуется.
                    </>) : String(editingRequest.paymentMethod ?? '').toLowerCase() === 'cash' ? (<>
                        Заявка одобрена и ожидает компенсацию. После перевода на карту сотрудника нажмите «Возмещено».
                    </>) : (<>
                        Заявка одобрена и ожидает оплаты. После банковского перечисления нажмите «Оплачено».
                    </>)}
                </p>)}
                {showUnpayAction && editingRequest?.status === 'paid' && (<p className="exp-panel__ft-hint" role="status">
                    Оплата уже отмечена. При ошибке можно отменить оплату и вернуть заявку в ожидание.
                </p>)}
                {showLifecycleRow && (<div className="exp-panel__ft-moderate">
                    <div className="exp-panel__ft-moderate-btns">
                        {showPayAction && editingRequest && (<button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={moderationBusy || lifecycleBusy} onClick={openPayConfirm}>
                            {expensePayActionLabel(editingRequest)}
                        </button>)}
                        {showUnapproveAction && (<button type="button" className="exp-panel-btn exp-panel-btn--outline" disabled={moderationBusy || lifecycleBusy} onClick={openUnapproveDialog}>
                            Снять согласование
                        </button>)}
                        {showUnpayAction && (<button type="button" className="exp-panel-btn exp-panel-btn--outline" disabled={moderationBusy || lifecycleBusy} onClick={openUnpayDialog}>
                            Отменить оплату
                        </button>)}
                    </div>
                </div>)}
                {!showPayAction &&
                    isView &&
                    editingRequest?.status === 'approved' &&
                    editingRequest?.expenseType !== 'partner_expense' && (<p className="exp-panel__ft-hint" role="status">
                        {isEmployeePersonalFundsPayout(editingRequest)
                            ? 'Статус «Ожидает компенсацию». Подтверждение выплаты сотруднику выполняет назначенный сотрудник.'
                            : 'Статус «Ожидает оплаты». Отметить оплату могут модераторы реестра расходов.'}
                    </p>)}
                {showWithdrawAction && (<div className="exp-panel__ft-moderate">
                    <button type="button" className="exp-panel-btn exp-panel-btn--outline exp-panel-btn--danger-outline" disabled={moderationBusy || lifecycleBusy} onClick={openWithdrawConfirm}>
                        Отозвать заявку
                    </button>
                </div>)}
                {showDeleteAction && (<div className="exp-panel__ft-moderate">
                    <button type="button" className="exp-panel-btn exp-panel-btn--outline exp-panel-btn--danger-outline" disabled={moderationBusy || lifecycleBusy} onClick={openDeleteConfirm}>
                        Удалить заявку
                    </button>
                </div>)}
                {isView &&
                    editingRequest?.status === 'approved' &&
                    editingRequest.expenseType === 'partner_expense' &&
                    !showPayAction && (<p className="exp-panel__ft-hint" role="status">
                        Расход партнёра сразу в статусе «Одобрено» — этап согласования с модератором не используется.
                    </p>)}
                {allowPaymentReceiptUpload && onUploadPaymentReceipts && filesReceipt.length > 0 && (<button type="button" className="exp-panel-btn exp-panel-btn--primary" onClick={() => void handleConfirmReceiptUpload()} disabled={receiptUploadPending || lifecycleBusy} aria-busy={receiptUploadPending}>
                    {receiptUploadPending ? (<>
                        <PanelBtnSpinner />
                        Загрузка…
                    </>) : ('Прикрепить квитанцию')}
                </button>)}
                <button type="button" className="exp-panel-btn exp-panel-btn--outline" onClick={onClose} disabled={formAsyncBusy}>
                    Закрыть
                </button>
            </div>)}
            {formAsyncBusy && (<div className="exp-panel__async-busy-layer" role="status" aria-live="polite">
                <PanelBtnSpinner className="exp-panel__async-busy-spinner" />
                <span className="exp-panel__async-busy-label">
                    {submitPending
                        ? valuesRef.current.expenseType === 'partner_expense'
                            ? 'Запись расхода…'
                            : 'Отправка заявки…'
                        : receiptUploadPending
                            ? 'Загрузка квитанции…'
                            : lifecycleBusy
                                ? 'Смена статуса…'
                                : 'Сохранение черновика…'}
                </span>
            </div>)}
        </aside>
    </>);
    return typeof document !== 'undefined' ? createPortal(portalLayer, document.body) : null;
}
