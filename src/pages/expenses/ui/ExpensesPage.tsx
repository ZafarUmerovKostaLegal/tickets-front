import { lazy, Suspense, useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef, type ReactNode, type CSSProperties, type DragEvent as ReactDragEvent } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { routes, getExpensesOpenUrl } from '@shared/config';
import { useCurrentUser, useMediaQuery } from '@shared/hooks';
import { AppBackButton, AppHomeLogo, AppPageSettings, DatePicker, Pagination } from '@shared/ui';
import type { PanelMode } from './ExpensesFormPanel';
import { ExpenseConfirmDialog } from './ExpenseConfirmDialog';
import type { ExpenseRequest, ExpenseFormValues, ExpenseFilesByKind, ExpenseType, ExpenseCreatedBy, PartnerExpenseCategory, } from '@entities/expenses/model/types';
import { EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG, EXPENSE_ATTACHMENT_MAX_COUNT } from '@entities/expenses/model/types';
import { TYPE_META, REIMBURSABLE_META, COMPANY_EXPENSE_TYPE_CODES, PARTNER_EXPENSE_CATEGORIES, getPartnerExpenseSubtypeLabel, COMPANY_PRIVATE_EXPENSE_TYPE, canManageCompanyExpense, } from '@entities/expenses/model/constants';
import { approveExpense, payExpense, deleteExpense, fetchExpenses, fetchExpenseById, uploadAttachment, rejectExpense, reviseExpense, } from '@entities/expenses/model/expensesApi';
import { saveExpenseFromForm } from '@entities/expenses/model/saveExpenseFromForm';
import {
    buildExpensesListParams,
    EXPENSES_LIST_PAGE_SIZE,
    type ExpensesUiFilterPeriod,
    type ExpensesUiSortBy,
} from '@entities/expenses/model/expensesListParams';
import {
    defaultExpensesSavedFilters,
    clearExpensesSavedFilters,
} from '@entities/expenses/model/expensesFilterStorage';
import {
    availableExpensesFilterSlots,
    loadExpensesFilterOrder,
    mergeExpensesFilterOrder,
    reorderExpensesFilterOrder,
    saveExpensesFilterOrder,
    type ExpensesFilterSlotId,
} from '@entities/expenses/model/expensesFilterOrder';
import {
    defaultExpensesCustomRange,
    EXPENSES_PERIOD_LABELS,
    EXPENSES_PERIOD_PRESET_IDS,
    expensesPeriodFilterLabel,
} from '@entities/expenses/model/expensesPeriodPresets';
import { asExpenseNumber, normalizeExpenseRequest } from '@entities/expenses/model/coerceExpense';
import { belongsInCorporateCardSection, isEmployeePersonalFundsPayout, shouldHideCorporateCardFromCompanyMainList } from '@entities/expenses/model/expensePaymentDetails';
import { listPartners, loadPublicUsersByIds, type UserPublic } from '@entities/user';
import { listColleaguesAsUsers } from '@entities/contacts';
import type { User } from '@entities/user/model/types';
import { isHiddenSystemUser } from '@shared/lib';
import { formatExpenseApprovedByLabel, formatExpenseAuthorLabel, mergeExpenseAuthorFromCache, needsAuthorEnrichment, formatPartnerUserLabel, } from '@entities/expenses/model/expenseAuthor';
import { canViewExpensesRequestsAndReport, canViewSharedExpensePages } from '@entities/expenses/model/expenseModeration';
import { hasPartnerAccess } from '@shared/lib/orgRoles';
import { useExpenseAttentionBadge } from '@entities/expenses/model/useExpensePaymentConfirmationBadge';
import {
    fetchExpenseStatusCounts,
    formatExpenseStatusCount,
    type ExpenseStatusCountMap,
} from '@entities/expenses/model/fetchExpenseStatusCounts';
import { isModerationBlockedForOwnExpense, isReceiptUploadAllowedForExpenseStatus, showOwnPendingModerationBlockedHint, resolveExpensePanelModeFor, showPayExpenseAction, showPendingApprovalModeration, showDeleteExpenseAction, } from '@entities/expenses/model/expenseStatusPolicy';
import { expensePayActionLabel, expenseStatusBadgeClass, expenseStatusLabel, expenseUiStatusFilterLabel, EXPENSE_STATUS_FILTER_OPTIONS, AWAITING_REIMBURSEMENT_STATUS_FILTER, isExpensesUiStatusFilter, type ExpensesUiStatusFilter } from '@entities/expenses/model/expenseStatusLabels';
import { isExpensePaymentConfirmer } from '@entities/expenses/model/expensePaymentConfirmer';
import { ExpensesPageBoundary } from './ExpensesPageBoundary';
import '@pages/time-tracking/ui/TimeTrackingForms.css';
import './ExpensesPage.css';

const ExpensesFormPanel = lazy(() => import('./ExpensesFormPanel').then((m) => ({ default: m.ExpensesFormPanel })));
const ExpensesReportModal = lazy(() => import('@features/expense-report').then((m) => ({ default: m.ExpensesReportModal })));
export type ExpensesPageVariant = 'default' | 'moderationQueue' | 'partner' | 'client' | 'corporateCard';
export type ExpensesPageProps = {
    variant?: ExpensesPageVariant;
};
type TableConfirmState = null | {
    kind: 'approve';
    req: ExpenseRequest;
} | {
    kind: 'pay';
    req: ExpenseRequest;
} | {
    kind: 'delete';
    req: ExpenseRequest;
};
type ActiveFilter = ExpensesFilterSlotId | null;
const FILTER_DRAG_MIME = 'application/x-expenses-filter-slot';

function authorFilterLabel(u: Pick<User, 'display_name' | 'email' | 'id'>): string {
    return u.display_name?.trim() || u.email?.trim() || `Пользователь #${u.id}`;
}

const SORT_LABELS: Record<ExpensesUiSortBy, string> = {
    createdAt: 'По дате создания',
    expenseDate: 'По дате расхода',
};
function fmtDate(iso: string) {
    if (!iso)
        return '—';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
}
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function expenseDateKey(raw: unknown): string {
    const s = String(raw ?? '').slice(0, 10);
    return ISO_DATE_RE.test(s) ? s : '';
}
function fmtExpenseDateCell(raw: unknown): string {
    const k = expenseDateKey(raw);
    return k ? fmtDate(k) : '—';
}
function fmtUzs(raw: unknown) {
    return asExpenseNumber(raw).toLocaleString('ru-RU');
}
function StatusBadge({ req }: {
    req: Pick<ExpenseRequest, 'status' | 'isReimbursable' | 'paymentMethod' | 'expenseType'>;
}) {
    return <span className={expenseStatusBadgeClass(req)}>{expenseStatusLabel(req)}</span>;
}
function IconDotsVertical() {
    return (<svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <circle cx="12" cy="5" r="1.85" />
        <circle cx="12" cy="12" r="1.85" />
        <circle cx="12" cy="19" r="1.85" />
    </svg>);
}
function ExpenseTableRow({ req, onOpen, canModerate, isPaymentConfirmer, currentUserId, currentUserRole, currentUserPosition = null, moderationBusyId, onApprove, onRejectClick, onReviseClick, onPay, onDeleteClick, isActionMenuOpen, onToggleActionMenu, onCloseActionMenu, partnerScope = false, isCurrent = false, }: {
    req: ExpenseRequest;
    onOpen: (r: ExpenseRequest, opts?: { mode?: 'view' | 'edit' }) => void;
    canModerate: boolean;
    isPaymentConfirmer: boolean;
    currentUserId: number | null;
    currentUserRole: string | null;
    currentUserPosition?: string | null;
    moderationBusyId: string | null;
    onApprove: (r: ExpenseRequest) => void;
    onRejectClick: (r: ExpenseRequest) => void;
    onReviseClick: (r: ExpenseRequest) => void;
    onPay: (r: ExpenseRequest) => void;
    onDeleteClick: (r: ExpenseRequest) => void;
    isActionMenuOpen: boolean;
    onToggleActionMenu: () => void;
    onCloseActionMenu: () => void;
    partnerScope?: boolean;
    isCurrent?: boolean;
}) {
    const typeLabel = TYPE_META[req.expenseType as ExpenseType]?.label ?? req.expenseType;
    const subtypeLabel = req.expenseType === 'partner_expense'
        ? getPartnerExpenseSubtypeLabel(req.expenseSubtype)
        : '';
    const partnerLabel = req.expenseType === 'partner_expense' ? formatPartnerUserLabel(req) : '';
    const typeCellTitle = [typeLabel, subtypeLabel, partnerLabel].filter(Boolean).join(' · ');
    const typeCellPrimary = partnerScope && subtypeLabel ? subtypeLabel : typeLabel;
    const typeCellSecondary = partnerScope
        ? (partnerLabel || null)
        : (partnerLabel || (subtypeLabel || null));
    const reimbLabel = req.isReimbursable
        ? REIMBURSABLE_META['reimbursable'].label
        : REIMBURSABLE_META['non_reimbursable'].label;
    const reimbKey = req.isReimbursable ? 'reimbursable' : 'non_reimbursable';
    const uzsAmt = asExpenseNumber(req.amountUzs);
    const equivUsd = asExpenseNumber(req.equivalentAmount);
    const rate = asExpenseNumber(req.exchangeRate);
    const blockedOwn = isModerationBlockedForOwnExpense(canModerate, currentUserId, req);
    const showMod = showPendingApprovalModeration(req, canModerate, blockedOwn);
    const showOwnModHint = showOwnPendingModerationBlockedHint(req, canModerate, blockedOwn);
    const showPay = showPayExpenseAction(req, blockedOwn, { isPaymentConfirmer, canModerate });
    const showDelete = showDeleteExpenseAction(req, currentUserId, currentUserRole, currentUserPosition);
    const busy = moderationBusyId === req.id;
    const canEditFromList = resolveExpensePanelModeFor(req, currentUserId, canModerate) === 'edit';
    const actionsModeration = showMod;
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuFixedStyle, setMenuFixedStyle] = useState<{
        top: number;
        left: number;
        minWidth: number;
    } | null>(null);
    useLayoutEffect(() => {
        if (!isActionMenuOpen || !triggerRef.current) {
            setMenuFixedStyle(null);
            return;
        }
        const r = triggerRef.current.getBoundingClientRect();
        const minWidth = Math.max(200, r.width);
        let left = r.right - minWidth;
        const maxLeft = typeof window !== 'undefined' ? window.innerWidth - minWidth - 8 : left;
        left = Math.max(8, Math.min(left, maxLeft));
        const top = r.bottom + 6;
        setMenuFixedStyle({ top, left, minWidth });
    }, [isActionMenuOpen]);
    useEffect(() => {
        if (!isActionMenuOpen)
            return;
        const onDoc = (e: MouseEvent) => {
            const t = e.target as Node;
            if (triggerRef.current?.contains(t) || menuRef.current?.contains(t))
                return;
            onCloseActionMenu();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                onCloseActionMenu();
        };
        const onReposition = () => {
            if (!triggerRef.current)
                return;
            const r = triggerRef.current.getBoundingClientRect();
            const minWidth = Math.max(200, r.width);
            let left = r.right - minWidth;
            const maxLeft = window.innerWidth - minWidth - 8;
            left = Math.max(8, Math.min(left, maxLeft));
            setMenuFixedStyle({ top: r.bottom + 6, left, minWidth });
        };
        document.addEventListener('mousedown', onDoc);
        window.addEventListener('keydown', onKey);
        window.addEventListener('scroll', onReposition, true);
        window.addEventListener('resize', onReposition);
        return () => {
            document.removeEventListener('mousedown', onDoc);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('scroll', onReposition, true);
            window.removeEventListener('resize', onReposition);
        };
    }, [isActionMenuOpen, onCloseActionMenu]);
    const usdTitle = equivUsd > 0 && rate > 0
        ? `Курс: ${rate.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 4 })} UZS за 1 USD`
        : undefined;
    return (<div className={`exp-table__row exp-table__row--${req.status}${isCurrent ? ' exp-table__row--current' : ''}`} role="row" aria-current={isCurrent ? 'true' : undefined} onClick={() => onOpen(req)}>
        <div className="exp-table__td exp-table__td--num" role="cell">
            <span className="exp-table__num">{req.id}</span>
        </div>
        <div className="exp-table__td exp-table__td--desc" role="cell">
            <span className="exp-table__desc">{String(req.description ?? '')}</span>
        </div>
        <div className="exp-table__td exp-table__td--author" role="cell">
            <span className="exp-table__author">{formatExpenseAuthorLabel(req)}</span>
        </div>
        <div className="exp-table__td exp-table__td--approvedby" role="cell">
            <span className="exp-table__author">{formatExpenseApprovedByLabel(req)}</span>
        </div>
        <div className="exp-table__td exp-table__td--expdate" role="cell">
            {fmtExpenseDateCell(req.expenseDate)}
        </div>
        <div className="exp-table__td exp-table__td--type" role="cell" title={typeCellTitle}>
            {typeCellPrimary}
            {typeCellSecondary ? (<span className="exp-table__partner-sub">{typeCellSecondary}</span>) : null}
        </div>
        <div className="exp-table__td exp-table__td--reimb" role="cell">
            <span className={`exp-reimb exp-reimb--${reimbKey}`}>{reimbLabel}</span>
        </div>
        <div className="exp-table__td exp-table__td--status" role="cell">
            <div className="exp-table__status-tags">
                <StatusBadge req={req} />
                {(req.status === 'rejected' || req.status === 'revision_required') && req.rejectionReason ? (
                    <span
                        className={`exp-table__status-reason${req.status === 'revision_required' ? ' exp-table__status-reason--revision' : ''}`}
                        title={req.rejectionReason}
                    >
                        <span className="exp-table__status-reason-label">
                            {req.status === 'revision_required' ? 'Что исправить:' : 'Причина:'}
                        </span>
                        {' '}
                        <span className="exp-table__status-reason-text">{req.rejectionReason}</span>
                    </span>
                ) : null}
                {req.expenseType === 'partner_expense' && !partnerScope && (<span className="exp-card__partner-pill exp-card__partner-pill--table" title="Расход партнёра · без согласования модератором">
                    Расход партнёра
                </span>)}
            </div>
        </div>
        <div className="exp-table__td exp-table__td--uzs" role="cell">
            <span className="exp-table__money-uzs">{fmtUzs(uzsAmt)}</span>
        </div>
        <div className="exp-table__td exp-table__td--usd" role="cell" title={usdTitle}>
            {equivUsd > 0 ? (<span className="exp-table__usd-one-line">
                <span className="exp-table__usd-num">
                    {equivUsd.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="exp-table__usd-suffix">USD</span>
            </span>) : (<span className="exp-table__money-empty">—</span>)}
        </div>
        <div className="exp-table__td exp-table__td--action" role="cell" onClick={e => e.stopPropagation()}>
            <div className="exp-table__action-trigger-wrap">
                <button ref={triggerRef} type="button" className={`exp-table__actions-trigger${isActionMenuOpen ? ' exp-table__actions-trigger--open' : ''}`} aria-haspopup="menu" aria-expanded={isActionMenuOpen} aria-label="Действия по заявке" disabled={busy} onClick={e => {
                    e.stopPropagation();
                    onToggleActionMenu();
                }}>
                    <IconDotsVertical />
                </button>
            </div>
            {isActionMenuOpen && menuFixedStyle && typeof document !== 'undefined' && createPortal(<div ref={menuRef} className="exp-table__actions-menu exp-table__actions-menu--portal" style={{
                position: 'fixed',
                top: menuFixedStyle.top,
                left: menuFixedStyle.left,
                minWidth: menuFixedStyle.minWidth,
                zIndex: 12040,
            }} role="menu" onClick={e => e.stopPropagation()}>
                {showOwnModHint && (<p className="exp-table__menu-hint" role="note">
                    Свою заявку согласовать нельзя — обратитесь к другому модератору.
                </p>)}
                {actionsModeration && (<>
                    <button type="button" className="exp-table__menu-item exp-table__menu-item--accent" role="menuitem" disabled={busy} onClick={() => {
                        onCloseActionMenu();
                        onApprove(req);
                    }}>
                        Одобрить
                    </button>
                    <button type="button" className="exp-table__menu-item exp-table__menu-item--danger" role="menuitem" disabled={busy} onClick={() => {
                        onCloseActionMenu();
                        onRejectClick(req);
                    }}>
                        Отклонить
                    </button>
                    <button type="button" className="exp-table__menu-item" role="menuitem" disabled={busy} onClick={() => {
                        onCloseActionMenu();
                        onReviseClick(req);
                    }}>
                        На доработку
                    </button>
                    <div className="exp-table__menu-sep" role="separator" />
                </>)}
                {showPay && (<>
                    <button type="button" className="exp-table__menu-item" role="menuitem" disabled={busy} onClick={() => {
                        onCloseActionMenu();
                        onPay(req);
                    }}>
                        {expensePayActionLabel(req)}
                    </button>
                    <div className="exp-table__menu-sep" role="separator" />
                </>)}
                <button type="button" className="exp-table__menu-item" role="menuitem" onClick={() => {
                    onCloseActionMenu();
                    onOpen(req, { mode: 'view' });
                }}>
                    Сведения
                </button>
                {canEditFromList && (<button type="button" className="exp-table__menu-item" role="menuitem" onClick={() => {
                    onCloseActionMenu();
                    onOpen(req, { mode: 'edit' });
                }}>
                    Редактировать
                </button>)}
                {showDelete && (<button type="button" className="exp-table__menu-item exp-table__menu-item--danger" role="menuitem" disabled={busy} onClick={() => {
                    onCloseActionMenu();
                    onDeleteClick(req);
                }}>
                    Удалить
                </button>)}
                <button type="button" className="exp-table__menu-item exp-table__menu-item--primary" role="menuitem" disabled={busy} onClick={() => {
                    onCloseActionMenu();
                    onOpen(req);
                }}>
                    Открыть
                </button>
            </div>, document.body)}
        </div>
    </div>);
}
function EmptyState({ hasFilters, onCreate, moderationQueue, }: {
    hasFilters: boolean;
    onCreate: () => void;
    moderationQueue?: boolean;
}) {
    if (moderationQueue) {
        return (<div className="exp-empty">
            <div className="exp-empty__icon">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="8" y="10" width="32" height="36" rx="3" />
                    <line x1="16" y1="20" x2="32" y2="20" />
                    <line x1="16" y1="27" x2="28" y2="27" />
                    <line x1="16" y1="34" x2="24" y2="34" />
                </svg>
            </div>
            {hasFilters ? (<>
                <p className="exp-empty__title">Заявок не найдено</p>
                <p className="exp-empty__desc">Попробуйте изменить поиск или фильтры</p>
            </>) : (<>
                <p className="exp-empty__title">Нет заявок на согласовании</p>
                <p className="exp-empty__desc">
                    Отправленные сотрудниками заявки появятся в этом списке. Расходы партнёра сразу в статусе «Одобрено» и
                    сюда не попадают.
                </p>
            </>)}
        </div>);
    }
    return (<div className="exp-empty">
        <div className="exp-empty__icon">
            <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="10" width="32" height="36" rx="3" />
                <line x1="16" y1="20" x2="32" y2="20" />
                <line x1="16" y1="27" x2="28" y2="27" />
                <line x1="16" y1="34" x2="24" y2="34" />
                <circle cx="38" cy="10" r="8" fill="var(--app-accent)" stroke="none" />
                <line x1="38" y1="7" x2="38" y2="13" stroke="white" strokeWidth="2" />
                <line x1="35" y1="10" x2="41" y2="10" stroke="white" strokeWidth="2" />
            </svg>
        </div>
        {hasFilters ? (<>
            <p className="exp-empty__title">Заявок не найдено</p>
            <p className="exp-empty__desc">Попробуйте изменить фильтры или поисковый запрос</p>
        </>) : (<>
            <p className="exp-empty__title">Заявок пока нет</p>
            <p className="exp-empty__desc">Создайте первую заявку на расход</p>
            <button type="button" className="exp-empty__btn" onClick={onCreate}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Создать заявку
            </button>
        </>)}
    </div>);
}
type FilterDropProps = {
    slotId: ExpensesFilterSlotId;
    label: string;
    active: boolean;
    isOpen: boolean;
    onToggle: () => void;
    children: ReactNode;
    badgeCount?: number;
    wide?: boolean;
    dragging?: boolean;
    dropTarget?: boolean;
    onDragStartSlot?: (e: ReactDragEvent, id: ExpensesFilterSlotId) => void;
    onDragOverSlot?: (e: ReactDragEvent, id: ExpensesFilterSlotId) => void;
    onDropSlot?: (e: ReactDragEvent, id: ExpensesFilterSlotId) => void;
    onDragEndSlot?: () => void;
};
function FilterDrop({
    slotId,
    label,
    active,
    isOpen,
    onToggle,
    children,
    badgeCount = 0,
    wide = false,
    dragging = false,
    dropTarget = false,
    onDragStartSlot,
    onDragOverSlot,
    onDropSlot,
    onDragEndSlot,
}: FilterDropProps) {
    return (<div
        className={`exp-filter${active ? ' exp-filter--active' : ''}${wide ? ' exp-filter--wide' : ''}${dragging ? ' exp-filter--dragging' : ''}${dropTarget ? ' exp-filter--drop-target' : ''}`}
        onMouseDown={(event) => event.stopPropagation()}
        draggable
        onDragStart={(e) => onDragStartSlot?.(e, slotId)}
        onDragOver={(e) => onDragOverSlot?.(e, slotId)}
        onDrop={(e) => onDropSlot?.(e, slotId)}
        onDragEnd={onDragEndSlot}
        title="Перетащите, чтобы изменить порядок"
    >
        <button type="button" className="exp-filter__btn" onClick={onToggle}>
            <span className="exp-filter__grip" aria-hidden>
                <svg viewBox="0 0 12 16" width="10" height="14" fill="currentColor">
                    <circle cx="3" cy="3" r="1.35" />
                    <circle cx="9" cy="3" r="1.35" />
                    <circle cx="3" cy="8" r="1.35" />
                    <circle cx="9" cy="8" r="1.35" />
                    <circle cx="3" cy="13" r="1.35" />
                    <circle cx="9" cy="13" r="1.35" />
                </svg>
            </span>
            <span className="exp-filter__btn-text">{label}</span>
            {badgeCount > 0 ? (
                <span className="app-count-badge exp-filter__btn-badge" aria-hidden>
                    {badgeCount > 99 ? '99+' : String(badgeCount)}
                </span>
            ) : null}
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <polyline points={isOpen ? '4 10 8 6 12 10' : '4 6 8 10 12 6'} />
            </svg>
        </button>
        {isOpen && <div className="exp-filter__drop" draggable={false} onDragStart={(e) => e.stopPropagation()}>{children}</div>}
    </div>);
}
function ServiceUnavailable({ message, onRetry }: {
    message: string;
    onRetry: () => void;
}) {
    const isServiceDown = /unavailable|503|недоступ/i.test(message);
    return (<div className="exp-service-err">
        <div className="exp-service-err__icon">
            <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="32" cy="32" r="28" />
                <path d="M20 26c0-6.627 5.373-12 12-12s12 5.373 12 12c0 4-2 7-5 9l-1 7H26l-1-7c-3-2-5-5-5-9z" />
                <line x1="32" y1="50" x2="32" y2="52" />
            </svg>
        </div>
        <h2 className="exp-service-err__title">
            {isServiceDown ? 'Сервис временно недоступен' : 'Не удалось загрузить данные'}
        </h2>
        <p className="exp-service-err__desc">
            {isServiceDown
                ? 'Сервис расходов сейчас не отвечает. Попробуйте обновить страницу или повторите попытку через несколько минут.'
                : message}
        </p>
        <button type="button" className="exp-service-err__btn" onClick={onRetry}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            Повторить попытку
        </button>
    </div>);
}
function SkeletonCell({ w, h = 14, style }: {
    w: string | number;
    h?: number;
    style?: CSSProperties;
}) {
    return <span className="exp-skel" style={{ width: w, height: h, ...style }} />;
}
function SkeletonTableBody({ rowCount = 10 }: {
    rowCount?: number;
}) {
    return (<div className="exp-table" aria-busy>
        <div className="exp-table__body">
            {Array.from({ length: rowCount }).map((_, i) => (<div key={i} className="exp-table__row exp-table__row--skel" aria-hidden>
                <div className="exp-table__td exp-table__td--num">
                    <SkeletonCell w={52} h={13} />
                </div>
                <div className="exp-table__td exp-table__td--desc">
                    <SkeletonCell w="92%" h={12} />
                    <SkeletonCell w="70%" h={12} />
                </div>
                <div className="exp-table__td exp-table__td--author">
                    <SkeletonCell w="88%" h={12} />
                </div>
                <div className="exp-table__td exp-table__td--approvedby">
                    <SkeletonCell w="88%" h={12} />
                </div>
                <div className="exp-table__td exp-table__td--expdate">
                    <SkeletonCell w={54} h={12} />
                </div>
                <div className="exp-table__td exp-table__td--type">
                    <SkeletonCell w="90%" h={12} />
                </div>
                <div className="exp-table__td exp-table__td--reimb">
                    <SkeletonCell w={72} h={20} style={{ borderRadius: 20 }} />
                </div>
                <div className="exp-table__td exp-table__td--status">
                    <SkeletonCell w={76} h={22} style={{ borderRadius: 20 }} />
                </div>
                <div className="exp-table__td exp-table__td--uzs">
                    <SkeletonCell w={72} h={12} style={{ marginLeft: 'auto' }} />
                </div>
                <div className="exp-table__td exp-table__td--usd">
                    <SkeletonCell w={80} h={12} style={{ marginLeft: 'auto' }} />
                </div>
                <div className="exp-table__td exp-table__td--action">
                    <SkeletonCell w={32} h={32} style={{ borderRadius: 8, marginLeft: 'auto' }} />
                </div>
            </div>))}
        </div>
    </div>);
}
function ExpensesPageInner({ variant = 'default' }: ExpensesPageProps) {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const navigate = useNavigate();
    const { expenseId: pathExpenseId } = useParams<{
        expenseId?: string;
    }>();
    const [searchParams] = useSearchParams();
    const { user, loading: currentUserLoading } = useCurrentUser();
    const canModerate = canViewExpensesRequestsAndReport(user?.role, user?.position);
    const canSeeSharedPages = canViewSharedExpensePages(user?.role, user?.position);
    const canSeeCash = hasPartnerAccess(user?.role, user?.position);
    const isPaymentConfirmer = isExpensePaymentConfirmer(user?.email, { displayName: user?.display_name });
    const { moderationCount, payCount } = useExpenseAttentionBadge(
        !currentUserLoading && (canModerate || isPaymentConfirmer),
    );
    const [isLoading, setIsLoading] = useState(true);
    const [listFetchPending, setListFetchPending] = useState(false);
    const isFirstListFetchRef = useRef(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [requests, setRequests] = useState<ExpenseRequest[]>([]);
    const [authorCache, setAuthorCache] = useState<Record<number, ExpenseCreatedBy>>({});
    const authorFetchStartedRef = useRef(new Set<number>());
    const [loadKey, setLoadKey] = useState(0);
    const [expenseTableMenuForId, setExpenseTableMenuForId] = useState<string | null>(null);
    const isModerationQueue = variant === 'moderationQueue';
    const isPartnerScope = variant === 'partner';
    const isClientScope = variant === 'client';
    const isCorporateCardScope = variant === 'corporateCard';
    const scopeMode = isPartnerScope ? 'partner' as const : (isModerationQueue ? undefined : 'company' as const);
    const filterStorageUserId = user?.id ?? null;
    const filterOwnerKey = !currentUserLoading && filterStorageUserId != null
        ? `${filterStorageUserId}:${variant}`
        : null;
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [filterStatus, setFilterStatus] = useState<ExpensesUiStatusFilter | ''>('');
    const [filterType, setFilterType] = useState<ExpenseType | ''>('');
    const [filterSubtype, setFilterSubtype] = useState<PartnerExpenseCategory | ''>('');
    const [filterPartnerUserId, setFilterPartnerUserId] = useState<number | ''>('');
    const [partnerFilterOptions, setPartnerFilterOptions] = useState<UserPublic[]>([]);
    const [filterAuthorUserId, setFilterAuthorUserId] = useState<number | ''>('');
    const [authorFilterOptions, setAuthorFilterOptions] = useState<User[]>([]);
    const [authorFilterQuery, setAuthorFilterQuery] = useState('');
    const [filterReimb, setFilterReimb] = useState<'reimbursable' | 'non_reimbursable' | ''>('');
    const [filterPeriod, setFilterPeriod] = useState<ExpensesUiFilterPeriod>('all');
    const [filterDateFrom, setFilterDateFrom] = useState('');
    const [filterDateTo, setFilterDateTo] = useState('');
    const [filterSort, setFilterSort] = useState<ExpensesUiSortBy>('createdAt');
    const [openFilter, setOpenFilter] = useState<ActiveFilter>(null);
    const [filterOrder, setFilterOrder] = useState<ExpensesFilterSlotId[]>(() =>
        availableExpensesFilterSlots({ variant, canModerate }),
    );
    const [draggingFilterId, setDraggingFilterId] = useState<ExpensesFilterSlotId | null>(null);
    const [dropTargetFilterId, setDropTargetFilterId] = useState<ExpensesFilterSlotId | null>(null);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    useEffect(() => {
        if (!isMobile)
            setMobileFiltersOpen(false);
    }, [isMobile]);
    useEffect(() => {
        if (openFilter !== 'author')
            setAuthorFilterQuery('');
    }, [openFilter]);
    useEffect(() => {
        const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 320);
        return () => window.clearTimeout(t);
    }, [search]);
    const [listTotal, setListTotal] = useState<number | null>(null);
    const [listPage, setListPage] = useState(1);
    const [hydratedFilterOwnerKey, setHydratedFilterOwnerKey] = useState<string | null>(null);
    useEffect(() => {
        if (!filterOwnerKey || filterStorageUserId == null)
            return;
        if (hydratedFilterOwnerKey === filterOwnerKey)
            return;
        const defaults = defaultExpensesSavedFilters();
        setSearch(defaults.search);
        setDebouncedSearch(defaults.search.trim());
        setFilterStatus(defaults.status);
        setFilterType(defaults.type);
        setFilterSubtype(defaults.subtype);
        setFilterPartnerUserId(defaults.partnerUserId);
        setFilterAuthorUserId(defaults.authorUserId);
        setFilterReimb(defaults.reimbursable);
        setFilterPeriod(defaults.period);
        setFilterDateFrom(defaults.dateFrom);
        setFilterDateTo(defaults.dateTo);
        setFilterSort(defaults.sortBy);
        setListPage(1);
        clearExpensesSavedFilters(filterStorageUserId, variant);
        setHydratedFilterOwnerKey(filterOwnerKey);
    }, [filterOwnerKey, filterStorageUserId, variant, hydratedFilterOwnerKey]);
    useEffect(() => {
        if (!filterOwnerKey || hydratedFilterOwnerKey !== filterOwnerKey)
            return;
        if (isModerationQueue)
            return;
        const focus = searchParams.get('focus');
        if (focus === 'pay') {
            setFilterStatus(AWAITING_REIMBURSEMENT_STATUS_FILTER);
            setListPage(1);
        }
    }, [filterOwnerKey, hydratedFilterOwnerKey, isModerationQueue, searchParams]);
    const filterDepsKey = useMemo(() => [
        debouncedSearch,
        filterStatus,
        filterType,
        filterSubtype,
        filterPartnerUserId,
        filterAuthorUserId,
        filterReimb,
        filterPeriod,
        filterDateFrom,
        filterDateTo,
        filterSort,
        isModerationQueue,
        isPartnerScope,
        scopeMode ?? '',
    ].join('\0'), [debouncedSearch, filterStatus, filterType, filterSubtype, filterPartnerUserId, filterAuthorUserId, filterReimb, filterPeriod, filterDateFrom, filterDateTo, filterSort, isModerationQueue, isPartnerScope, scopeMode]);
    const statusFacetDepsKey = useMemo(() => [
        debouncedSearch,
        filterType,
        filterSubtype,
        filterPartnerUserId,
        filterAuthorUserId,
        filterReimb,
        filterPeriod,
        filterDateFrom,
        filterDateTo,
        filterSort,
        isPartnerScope,
        isClientScope,
        scopeMode ?? '',
    ].join('\0'), [debouncedSearch, filterType, filterSubtype, filterPartnerUserId, filterAuthorUserId, filterReimb, filterPeriod, filterDateFrom, filterDateTo, filterSort, isPartnerScope, isClientScope, scopeMode]);
    const [statusCounts, setStatusCounts] = useState<ExpenseStatusCountMap>({});
    useEffect(() => {
        setExpenseTableMenuForId(null);
    }, [listPage, filterDepsKey, loadKey]);
    useEffect(() => {
        if (isModerationQueue)
            return;
        if (!filterOwnerKey || hydratedFilterOwnerKey !== filterOwnerKey)
            return;
        let cancelled = false;
        const controller = new AbortController();
        void fetchExpenseStatusCounts({
            search: debouncedSearch,
            filterType: isClientScope ? '' : filterType,
            filterSubtype,
            filterPartnerUserId,
            filterAuthorUserId: canModerate ? filterAuthorUserId : '',
            filterReimb,
            filterPeriod,
            filterDateFrom,
            filterDateTo,
            sortBy: filterSort,
            scopeMode,
            forceExpenseType: isClientScope ? 'client_expense' : undefined,
            excludeExpenseType: isCorporateCardScope ? 'client_expense' : undefined,
            forcePaymentMethod: isCorporateCardScope ? 'card' : undefined,
        }, { signal: controller.signal, getReuseWindowMs: 0 })
            .then((next) => {
                if (!cancelled)
                    setStatusCounts(next);
            })
            .catch((err) => {
                if (cancelled || (err instanceof Error && err.name === 'AbortError'))
                    return;
                if (!cancelled)
                    setStatusCounts({});
            });
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [
        statusFacetDepsKey,
        loadKey,
        filterOwnerKey,
        hydratedFilterOwnerKey,
        isModerationQueue,
        isClientScope,
        isCorporateCardScope,
        canModerate,
        debouncedSearch,
        filterType,
        filterSubtype,
        filterPartnerUserId,
        filterAuthorUserId,
        filterReimb,
        filterPeriod,
        filterDateFrom,
        filterDateTo,
        filterSort,
        scopeMode,
    ]);
    useEffect(() => {
        if (!isPartnerScope)
            return;
        let cancelled = false;
        void listPartners()
            .then((rows) => {
                if (!cancelled)
                    setPartnerFilterOptions(Array.isArray(rows) ? rows : []);
            })
            .catch(() => {
                if (!cancelled)
                    setPartnerFilterOptions([]);
            });
        return () => {
            cancelled = true;
        };
    }, [isPartnerScope]);
    useEffect(() => {
        if (!canModerate)
            return;
        let cancelled = false;
        void listColleaguesAsUsers()
            .then((rows) => {
                if (cancelled)
                    return;
                setAuthorFilterOptions(
                    (Array.isArray(rows) ? rows : []).filter((u) => !isHiddenSystemUser(u) && !u.is_blocked && !u.is_archived),
                );
            })
            .catch(() => {
                if (!cancelled)
                    setAuthorFilterOptions([]);
            });
        return () => {
            cancelled = true;
        };
    }, [canModerate]);
    const filterDepsKeyRef = useRef<string | null>(null);
    useLayoutEffect(() => {
        if (filterDepsKeyRef.current === null) {
            filterDepsKeyRef.current = filterDepsKey;
            return;
        }
        if (filterDepsKeyRef.current !== filterDepsKey) {
            filterDepsKeyRef.current = filterDepsKey;
            setListPage(1);
        }
    }, [filterDepsKey]);
    const listPageScrollRef = useRef(true);
    useEffect(() => {
        if (listPageScrollRef.current) {
            listPageScrollRef.current = false;
            return;
        }
        const content = document.querySelector<HTMLElement>('.expenses-page__content');
        const main = document.querySelector<HTMLElement>('.expenses-page__main');
        const behavior: ScrollBehavior = 'smooth';
        content?.scrollTo({ top: 0, left: 0, behavior });
        main?.scrollTo({ top: 0, left: 0, behavior });
        if (window.scrollY > 0)
            window.scrollTo({ top: 0, left: 0, behavior });
    }, [listPage]);
    useEffect(() => {
        if (!filterOwnerKey || hydratedFilterOwnerKey !== filterOwnerKey)
            return;
        let cancelled = false;
        const controller = new AbortController();
        setLoadError(null);
        if (isFirstListFetchRef.current)
            setIsLoading(true);
        setListFetchPending(true);
        const params = buildExpensesListParams({
            isModerationQueue,
            search: debouncedSearch,
            filterStatus,
            filterType: isClientScope ? '' : filterType,
            filterSubtype,
            filterPartnerUserId,
            filterAuthorUserId: canModerate ? filterAuthorUserId : '',
            filterReimb,
            filterPeriod,
            filterDateFrom,
            filterDateTo,
            sortBy: filterSort,
            page: listPage,
            pageSize: EXPENSES_LIST_PAGE_SIZE,
            scopeMode,
            forceExpenseType: isClientScope ? 'client_expense' : undefined,
            excludeExpenseType: isCorporateCardScope ? 'client_expense' : undefined,
            forcePaymentMethod: isCorporateCardScope ? 'card' : undefined,
        });
        fetchExpenses(params, { signal: controller.signal, getReuseWindowMs: 0 })
            .then(data => {
                if (cancelled)
                    return;
                const nextTotal = typeof data.total === 'number' ? data.total : 0;
                const lastAvailablePage = Math.max(1, Math.ceil(nextTotal / EXPENSES_LIST_PAGE_SIZE));
                if (listPage > lastAvailablePage) {
                    setListPage(lastAvailablePage);
                    return;
                }
                isFirstListFetchRef.current = false;
                setRequests(Array.isArray(data.items) ? data.items : []);
                setListTotal(typeof data.total === 'number' ? data.total : null);
                setIsLoading(false);
                setListFetchPending(false);
            })
            .catch(err => {
                if (cancelled || (err instanceof Error && err.name === 'AbortError'))
                    return;
                setListTotal(null);
                setLoadError(err instanceof Error ? err.message : 'Ошибка загрузки данных');
                isFirstListFetchRef.current = false;
                setIsLoading(false);
                setListFetchPending(false);
            });
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [
        loadKey,
        listPage,
        isModerationQueue,
        isPartnerScope,
        isClientScope,
        isCorporateCardScope,
        scopeMode,
        debouncedSearch,
        filterStatus,
        filterType,
        filterSubtype,
        filterPartnerUserId,
        filterAuthorUserId,
        canModerate,
        filterReimb,
        filterPeriod,
        filterDateFrom,
        filterDateTo,
        filterSort,
        filterOwnerKey,
        hydratedFilterOwnerKey,
    ]);
    useEffect(() => {
        if (isModerationQueue)
            setFilterStatus('');
    }, [isModerationQueue]);
    useEffect(() => {
        if (!isModerationQueue && filterStatus && !isExpensesUiStatusFilter(filterStatus)) {
            setFilterStatus('');
        }
    }, [isModerationQueue, filterStatus]);
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const [panelMounted, setPanelMounted] = useState(false);
    const isPanelOpenRef = useRef(false);
    isPanelOpenRef.current = isPanelOpen;
    const [highlightedRequestId, setHighlightedRequestId] = useState<string | null>(null);
    const [panelMode, setPanelMode] = useState<PanelMode>('create');
    const [editingReq, setEditingReq] = useState<ExpenseRequest | null>(null);
    const [panelSavePending, setPanelSavePending] = useState(false);
    const [panelSubmitPending, setPanelSubmitPending] = useState(false);
    const [receiptUploadPending, setReceiptUploadPending] = useState(false);
    const panelFormActionRef = useRef<'idle' | 'save' | 'submit'>('idle');
    const panelDataGenRef = useRef(0);
    const [emailModerationIntent, setEmailModerationIntent] = useState<'approve' | 'reject' | 'pay' | null>(null);
    const openedExpensePathRef = useRef<string | null>(null);
    useEffect(() => {
        if (isPanelOpen)
            setPanelMounted(true);
    }, [isPanelOpen]);
    useEffect(() => {
        if (!isPanelOpen) {
            panelFormActionRef.current = 'idle';
            setPanelSavePending(false);
            setPanelSubmitPending(false);
            setReceiptUploadPending(false);
        }
    }, [isPanelOpen]);
    useEffect(() => {
        const candidates: ExpenseRequest[] = [];
        if (Array.isArray(requests))
            candidates.push(...requests);
        if (editingReq)
            candidates.push(editingReq);
        if (candidates.length === 0)
            return;
        const pending: number[] = [];
        for (const r of candidates) {
            if (r == null || typeof r !== 'object')
                continue;
            try {
                const n = normalizeExpenseRequest(r as ExpenseRequest);
                if (!needsAuthorEnrichment(n)) {
                    const approvedId = n.approvedByUserId ?? null;
                    const approvedKnown = approvedId != null
                        && (
                            n.approvedBy?.displayName?.trim()
                            || n.approvedBy?.email?.trim()
                        );
                    if (approvedId != null && approvedId > 0 && !approvedKnown && !authorFetchStartedRef.current.has(approvedId)) {
                        authorFetchStartedRef.current.add(approvedId);
                        pending.push(approvedId);
                    }
                    continue;
                }
                const id = n.createdByUserId;
                if (!authorFetchStartedRef.current.has(id)) {
                    authorFetchStartedRef.current.add(id);
                    pending.push(id);
                }
                const approvedId = n.approvedByUserId ?? null;
                const approvedKnown = approvedId != null
                    && (
                        n.approvedBy?.displayName?.trim()
                        || n.approvedBy?.email?.trim()
                    );
                if (approvedId != null && approvedId > 0 && !approvedKnown && !authorFetchStartedRef.current.has(approvedId)) {
                    authorFetchStartedRef.current.add(approvedId);
                    pending.push(approvedId);
                }
            }
            catch {
            }
        }
        if (pending.length === 0)
            return;
        let cancelled = false;
        void loadPublicUsersByIds(pending).then((loaded) => {
            if (cancelled)
                return;
            const next: Record<number, ExpenseCreatedBy> = {};
            for (const id of pending) {
                const user = loaded.get(id);
                if (!user) {
                    authorFetchStartedRef.current.delete(id);
                    continue;
                }
                next[id] = {
                    id: user.id,
                    displayName: user.display_name,
                    email: user.email,
                    picture: user.picture,
                    position: user.position,
                };
            }
            if (Object.keys(next).length > 0) {
                setAuthorCache(prev => ({ ...prev, ...next }));
            }
        });
        return () => { cancelled = true; };
    }, [requests, editingReq]);
    const [isReportOpen, setIsReportOpen] = useState(false);
    const [tableModerationBusyId, setTableModerationBusyId] = useState<string | null>(null);
    const [tableReject, setTableReject] = useState<ExpenseRequest | null>(null);
    const [tableRevise, setTableRevise] = useState<ExpenseRequest | null>(null);
    const [tableRejectReason, setTableRejectReason] = useState('');
    const [tableReviseComment, setTableReviseComment] = useState('');
    const [tableModErr, setTableModErr] = useState<string | null>(null);
    const [tableConfirm, setTableConfirm] = useState<TableConfirmState>(null);
    useEffect(() => {
        if (!openFilter)
            return;
        const handler = () => setOpenFilter(null);
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [openFilter]);
    const availableFilterSlots = useMemo(
        () => availableExpensesFilterSlots({ variant, canModerate }),
        [variant, canModerate],
    );
    useEffect(() => {
        if (filterStorageUserId == null) {
            setFilterOrder(availableFilterSlots);
            return;
        }
        const saved = loadExpensesFilterOrder(filterStorageUserId, variant);
        setFilterOrder(mergeExpensesFilterOrder(saved, availableFilterSlots));
    }, [filterStorageUserId, variant, availableFilterSlots]);
    const persistFilterOrder = useCallback((order: ExpensesFilterSlotId[]) => {
        if (filterStorageUserId != null)
            saveExpensesFilterOrder(filterStorageUserId, variant, order);
    }, [filterStorageUserId, variant]);
    const handleFilterDragStart = useCallback((e: ReactDragEvent, id: ExpensesFilterSlotId) => {
        setOpenFilter(null);
        setDraggingFilterId(id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(FILTER_DRAG_MIME, id);
        e.dataTransfer.setData('text/plain', id);
    }, []);
    const handleFilterDragEnd = useCallback(() => {
        setDraggingFilterId(null);
        setDropTargetFilterId(null);
    }, []);
    const handleFilterDragOver = useCallback((e: ReactDragEvent, id: ExpensesFilterSlotId) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDropTargetFilterId(id);
    }, []);
    const handleFilterDrop = useCallback((e: ReactDragEvent, targetId: ExpensesFilterSlotId) => {
        e.preventDefault();
        const raw = (e.dataTransfer.getData(FILTER_DRAG_MIME) || e.dataTransfer.getData('text/plain') || draggingFilterId) as ExpensesFilterSlotId | null;
        if (!raw || raw === targetId) {
            handleFilterDragEnd();
            return;
        }
        setFilterOrder((prev) => {
            const next = reorderExpensesFilterOrder(prev, raw, targetId);
            persistFilterOrder(next);
            return next;
        });
        handleFilterDragEnd();
    }, [draggingFilterId, handleFilterDragEnd, persistFilterOrder]);
    const toggleFilter = useCallback((f: ActiveFilter) => {
        setOpenFilter(prev => prev === f ? null : f);
    }, []);
    const filterDragProps = useMemo(() => ({
        onDragStartSlot: handleFilterDragStart,
        onDragOverSlot: handleFilterDragOver,
        onDropSlot: handleFilterDrop,
        onDragEndSlot: handleFilterDragEnd,
    }), [handleFilterDragStart, handleFilterDragOver, handleFilterDrop, handleFilterDragEnd]);
    const handleCreate = useCallback(() => {
        setEditingReq(null);
        setPanelMode('create');
        setIsPanelOpen(true);
    }, []);
    const handleOpenReq = useCallback((req: ExpenseRequest, opts?: { mode?: 'view' | 'edit' }) => {
        setExpenseTableMenuForId(null);
        setHighlightedRequestId(req.id);
        const auto = resolveExpensePanelModeFor(req, user?.id, canModerate);
        const mode = opts?.mode ?? auto;
        const gen = ++panelDataGenRef.current;
        if (mode === 'edit' && req.reimbursementCardNumber === undefined) {
            fetchExpenseById(req.id)
                .then(full => {
                    if (panelDataGenRef.current !== gen)
                        return;
                    setEditingReq(full);
                    setPanelMode(mode);
                    setIsPanelOpen(true);
                })
                .catch(() => {
                    if (panelDataGenRef.current !== gen)
                        return;
                    setEditingReq(req);
                    setPanelMode(mode);
                    setIsPanelOpen(true);
                });
            return;
        }
        setEditingReq(req);
        setPanelMode(mode);
        setIsPanelOpen(true);
        if (mode === 'view') {
            fetchExpenseById(req.id)
                .then(full => {
                    if (panelDataGenRef.current !== gen)
                        return;
                    setEditingReq(prev => (prev?.id === full.id ? full : prev));
                })
                .catch(() => { });
        }
    }, [user?.id, canModerate]);
    useEffect(() => {
        if (!pathExpenseId) {
            openedExpensePathRef.current = null;
        }
    }, [pathExpenseId]);
    useEffect(() => {
        if (!pathExpenseId || isLoading)
            return;
        if (openedExpensePathRef.current === pathExpenseId)
            return;
        let cancelled = false;
        const intentRaw = searchParams.get('intent');
        const intentParsed = intentRaw === 'approve' || intentRaw === 'reject' || intentRaw === 'pay' ? intentRaw : null;
        const stripSearch = searchParams.toString().length > 0;
        (async () => {
            try {
                const req = await fetchExpenseById(pathExpenseId);
                if (cancelled)
                    return;
                openedExpensePathRef.current = pathExpenseId;
                const intentMatchesStatus = intentParsed === 'pay'
                    ? req.status === 'approved'
                    : req.status === 'pending_approval';
                if (intentParsed && intentMatchesStatus) {
                    const blockedOwn = isModerationBlockedForOwnExpense(canModerate, user?.id, req);
                    const allowIntent = intentParsed === 'pay'
                        ? showPayExpenseAction(req, blockedOwn, { isPaymentConfirmer, canModerate })
                        : canModerate;
                    if (allowIntent)
                        setEmailModerationIntent(intentParsed);
                    else
                        setEmailModerationIntent(null);
                }
                else {
                    setEmailModerationIntent(null);
                }
                handleOpenReq(req);
                if (stripSearch) {
                    navigate({ pathname: getExpensesOpenUrl(pathExpenseId), search: '' }, { replace: true });
                }
            }
            catch {
                if (!cancelled) {
                    setActionError('Не удалось открыть заявку по ссылке');
                    navigate(routes.expenses, { replace: true });
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [pathExpenseId, isLoading, searchParams, navigate, handleOpenReq, canModerate, isPaymentConfirmer, user?.id]);
    const handleClosePanel = useCallback(() => {
        setIsPanelOpen(false);
        setEmailModerationIntent(null);
    }, []);
    const applyModerationToList = useCallback((r: ExpenseRequest) => {
        setRequests(prev => {
            if (isModerationQueue && r.status !== 'pending_approval') {
                return prev.filter(x => x.id !== r.id);
            }
            return prev.map(x => (x.id === r.id ? r : x));
        });
        setEditingReq(prev => (prev?.id === r.id ? r : prev));
        setLoadKey(k => k + 1);
    }, [isModerationQueue]);
    const handleExpenseUpdated = useCallback((r: ExpenseRequest) => {
        applyModerationToList(r);
        setIsPanelOpen(false);
    }, [applyModerationToList]);
    const handleTableApprove = useCallback((req: ExpenseRequest) => {
        if (tableModerationBusyId)
            return;
        setTableConfirm({ kind: 'approve', req });
    }, [tableModerationBusyId]);
    const handleTablePay = useCallback((req: ExpenseRequest) => {
        if (tableModerationBusyId)
            return;
        setTableConfirm({ kind: 'pay', req });
    }, [tableModerationBusyId]);
    const handleTableDeleteClick = useCallback((req: ExpenseRequest) => {
        if (tableModerationBusyId)
            return;
        setTableConfirm({ kind: 'delete', req });
    }, [tableModerationBusyId]);
    const handleExpenseDeleted = useCallback((id: string) => {
        setRequests(prev => prev.filter(x => x.id !== id));
        setEditingReq(prev => (prev?.id === id ? null : prev));
        setHighlightedRequestId(prev => (prev === id ? null : prev));
        setIsPanelOpen(false);
        setExpenseTableMenuForId(null);
        setLoadKey(k => k + 1);
    }, []);
    const runTableConfirm = useCallback(async () => {
        if (!tableConfirm || tableModerationBusyId)
            return;
        const { req } = tableConfirm;
        setTableModerationBusyId(req.id);
        setActionError(null);
        try {
            let r: ExpenseRequest;
            if (tableConfirm.kind === 'approve') {
                r = await approveExpense(req.id);
            }
            else if (tableConfirm.kind === 'pay') {
                r = await payExpense(req.id);
            }
            else {
                await deleteExpense(req.id);
                handleExpenseDeleted(req.id);
                setTableConfirm(null);
                return;
            }
            applyModerationToList(r);
            setTableConfirm(null);
        }
        catch (e) {
            const fallback = tableConfirm.kind === 'approve'
                ? 'Не удалось одобрить заявку'
                : tableConfirm.kind === 'pay'
                    ? 'Не удалось отметить оплату'
                    : 'Не удалось удалить заявку';
            setActionError(e instanceof Error ? e.message : fallback);
            setTableConfirm(null);
        }
        finally {
            setTableModerationBusyId(null);
        }
    }, [tableConfirm, tableModerationBusyId, applyModerationToList, handleExpenseDeleted]);
    const openTableReject = useCallback((req: ExpenseRequest) => {
        setTableReject(req);
        setTableRejectReason('');
        setTableModErr(null);
    }, []);
    const openTableRevise = useCallback((req: ExpenseRequest) => {
        setTableRevise(req);
        setTableReviseComment('');
        setTableModErr(null);
    }, []);
    const confirmTableReject = useCallback(async () => {
        if (!tableReject || tableModerationBusyId)
            return;
        const t = tableRejectReason.trim();
        if (!t) {
            setTableModErr('Укажите причину отклонения');
            return;
        }
        setTableModerationBusyId(tableReject.id);
        setTableModErr(null);
        try {
            const r = await rejectExpense(tableReject.id, t);
            applyModerationToList(r);
            setTableReject(null);
            setTableRejectReason('');
        }
        catch (e) {
            setTableModErr(e instanceof Error ? e.message : 'Не удалось отклонить заявку');
        }
        finally {
            setTableModerationBusyId(null);
        }
    }, [tableReject, tableRejectReason, tableModerationBusyId, applyModerationToList]);
    const confirmTableRevise = useCallback(async () => {
        if (!tableRevise || tableModerationBusyId)
            return;
        const t = tableReviseComment.trim();
        if (!t) {
            setTableModErr('Укажите комментарий для автора');
            return;
        }
        setTableModerationBusyId(tableRevise.id);
        setTableModErr(null);
        try {
            const r = await reviseExpense(tableRevise.id, t);
            applyModerationToList(r);
            setTableRevise(null);
            setTableReviseComment('');
        }
        catch (e) {
            setTableModErr(e instanceof Error ? e.message : 'Не удалось вернуть заявку на доработку');
        }
        finally {
            setTableModerationBusyId(null);
        }
    }, [tableRevise, tableReviseComment, tableModerationBusyId, applyModerationToList]);
    const tableModBusy = tableModerationBusyId !== null;
    const tableOverlayOpen = Boolean(tableReject || tableRevise || tableConfirm);
    useEffect(() => {
        if (!tableOverlayOpen)
            return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prev;
        };
    }, [tableOverlayOpen]);
    const handleSaveDraft = useCallback(async (values: ExpenseFormValues, filesByKind: ExpenseFilesByKind) => {
        if (panelFormActionRef.current !== 'idle')
            return;
        panelFormActionRef.current = 'save';
        setPanelSavePending(true);
        setActionError(null);
        try {
            await saveExpenseFromForm({
                values,
                files: filesByKind,
                expenseId: editingReq?.id ?? null,
                submit: false,
            });
            setListPage(1);
            setLoadKey(k => k + 1);
            setIsPanelOpen(false);
        }
        catch (err) {
            setActionError(err instanceof Error ? err.message : 'Ошибка при сохранении');
        }
        finally {
            panelFormActionRef.current = 'idle';
            setPanelSavePending(false);
        }
    }, [editingReq]);
    const handleSubmit = useCallback(async (values: ExpenseFormValues, filesByKind: ExpenseFilesByKind) => {
        if (panelFormActionRef.current !== 'idle')
            return;
        panelFormActionRef.current = 'submit';
        setPanelSubmitPending(true);
        setActionError(null);
        try {
            await saveExpenseFromForm({
                values,
                files: filesByKind,
                expenseId: editingReq?.id ?? null,
                submit: true,
            });
            setListPage(1);
            setLoadKey(k => k + 1);
            setIsPanelOpen(false);
        }
        catch (err) {
            setActionError(err instanceof Error ? err.message : 'Ошибка при отправке');
        }
        finally {
            panelFormActionRef.current = 'idle';
            setPanelSubmitPending(false);
        }
    }, [editingReq]);
    const resetFilters = useCallback(() => {
        setFilterStatus('');
        setFilterType('');
        setFilterSubtype('');
        setFilterPartnerUserId('');
        setFilterAuthorUserId('');
        setFilterReimb('');
        setFilterPeriod('all');
        setFilterDateFrom('');
        setFilterDateTo('');
        setFilterSort('createdAt');
        setSearch('');
    }, []);
    const selectCustomPeriod = useCallback(() => {
        setFilterPeriod('custom');
        setFilterDateFrom((prev) => {
            if (prev.trim())
                return prev;
            return defaultExpensesCustomRange().dateFrom;
        });
        setFilterDateTo((prev) => {
            if (prev.trim())
                return prev;
            return defaultExpensesCustomRange().dateTo;
        });
        setOpenFilter(null);
    }, []);
    const requestsForUi = useMemo(() => {
        if (!Array.isArray(requests))
            return [];
        return requests
            .filter((r): r is ExpenseRequest => r != null && typeof r === 'object')
            .map(r => {
                try {
                    const n = normalizeExpenseRequest(r);
                    const withAuthor = mergeExpenseAuthorFromCache(n, authorCache);
                    const approvedId = withAuthor.approvedByUserId ?? null;
                    const approvedCached = approvedId != null ? authorCache[approvedId] : undefined;
                    if (approvedCached && !(withAuthor.approvedBy?.displayName?.trim() || withAuthor.approvedBy?.email?.trim())) {
                        return {
                            ...withAuthor,
                            approvedBy: {
                                id: approvedId ?? approvedCached.id,
                                displayName: approvedCached.displayName ?? null,
                                email: approvedCached.email ?? null,
                                picture: approvedCached.picture ?? null,
                                position: approvedCached.position ?? null,
                            },
                        };
                    }
                    return withAuthor;
                }
                catch {
                    return null;
                }
            })
            .filter((r): r is ExpenseRequest => r !== null)
            .filter((r) => {
                if (variant === 'default')
                    return !canSeeSharedPages || !shouldHideCorporateCardFromCompanyMainList(r);
                if (variant === 'corporateCard')
                    return belongsInCorporateCardSection(r);
                return true;
            });
    }, [requests, authorCache, variant, canSeeSharedPages]);
    const editingRequestForPanel = useMemo(() => {
        if (!editingReq)
            return null;
        try {
            return mergeExpenseAuthorFromCache(normalizeExpenseRequest(editingReq), authorCache);
        }
        catch {
            return mergeExpenseAuthorFromCache(editingReq, authorCache);
        }
    }, [editingReq, authorCache]);
    const allowPaymentReceiptUpload = useMemo(() => {
        if (!editingReq || user == null)
            return false;
        if (!isReceiptUploadAllowedForExpenseStatus(editingReq.status))
            return false;
        if (user.id === editingReq.createdByUserId)
            return true;
        if (!canModerate)
            return false;
        return !isModerationBlockedForOwnExpense(canModerate, user.id, editingReq);
    }, [editingReq, user, canModerate]);
    const handleUploadPaymentReceipts = useCallback(async (files: File[]) => {
        if (!editingReq || files.length === 0)
            return;
        const existing = editingReq.attachments?.length ?? editingReq.attachmentsCount ?? 0;
        if (existing + files.length > EXPENSE_ATTACHMENT_MAX_COUNT) {
            setActionError(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG);
            throw new Error(EXPENSE_ATTACHMENT_COUNT_LIMIT_MSG);
        }
        setReceiptUploadPending(true);
        setActionError(null);
        try {
            let last = editingReq;
            for (const file of files) {
                last = await uploadAttachment(last.id, file, 'payment_receipt');
            }
            setEditingReq(last);
            setRequests(prev => prev.map(r => (r.id === last.id ? last : r)));
        }
        catch (err) {
            setActionError(err instanceof Error ? err.message : 'Не удалось загрузить квитанцию');
            throw err;
        }
        finally {
            setReceiptUploadPending(false);
        }
    }, [editingReq]);
    const filtered = requestsForUi;
    const hasFilters = isModerationQueue
        ? !!(filterAuthorUserId || filterType || filterReimb || filterPeriod !== 'all' || filterSort !== 'createdAt' || search)
        : isPartnerScope
            ? !!(filterStatus || filterSubtype || filterPartnerUserId || filterAuthorUserId || filterReimb || filterPeriod !== 'all' || filterSort !== 'createdAt' || search)
            : isClientScope
                ? !!(filterStatus || filterAuthorUserId || filterReimb || filterPeriod !== 'all' || filterSort !== 'createdAt' || search)
                : isCorporateCardScope
                    ? !!(filterStatus || filterType || filterAuthorUserId || filterReimb || filterPeriod !== 'all' || filterSort !== 'createdAt' || search)
                    : !!(filterStatus || filterType || filterAuthorUserId || filterReimb || filterPeriod !== 'all' || filterSort !== 'createdAt' || search);
    const activeFilterChipCount = useMemo(() => {
        let n = 0;
        if (!isModerationQueue && filterStatus)
            n++;
        if (isPartnerScope) {
            if (filterSubtype)
                n++;
            if (filterPartnerUserId)
                n++;
        }
        else if (!isClientScope && filterType) {
            n++;
        }
        if (canModerate && filterAuthorUserId)
            n++;
        if (filterReimb)
            n++;
        if (filterPeriod !== 'all')
            n++;
        if (filterSort !== 'createdAt')
            n++;
        return n;
    }, [isModerationQueue, isPartnerScope, isClientScope, canModerate, filterStatus, filterType, filterSubtype, filterPartnerUserId, filterAuthorUserId, filterReimb, filterPeriod, filterSort]);
    const periodFilterLabel = useMemo(
        () => expensesPeriodFilterLabel(filterPeriod, filterDateFrom, filterDateTo),
        [filterPeriod, filterDateFrom, filterDateTo],
    );
    const statuses = EXPENSE_STATUS_FILTER_OPTIONS;
    const types: ExpenseType[] = [
        ...COMPANY_EXPENSE_TYPE_CODES,
        ...(hasPartnerAccess(user?.role, user?.position) || canManageCompanyExpense(user?.email)
            ? [COMPANY_PRIVATE_EXPENSE_TYPE.value]
            : []),
    ];
    const partnerFilterLabel = useMemo(() => {
        if (!filterPartnerUserId)
            return 'Партнёр';
        const p = partnerFilterOptions.find(x => x.id === filterPartnerUserId);
        return p?.display_name?.trim() || p?.email || `Партнёр #${filterPartnerUserId}`;
    }, [filterPartnerUserId, partnerFilterOptions]);
    const authorFilterChipLabel = useMemo(() => {
        if (!filterAuthorUserId)
            return 'Автор';
        const u = authorFilterOptions.find(x => x.id === filterAuthorUserId);
        if (u)
            return authorFilterLabel(u);
        return `Автор #${filterAuthorUserId}`;
    }, [filterAuthorUserId, authorFilterOptions]);
    const filteredAuthorOptions = useMemo(() => {
        const q = authorFilterQuery.trim().toLowerCase();
        if (!q)
            return authorFilterOptions;
        return authorFilterOptions.filter((u) => {
            const hay = [u.display_name, u.email, String(u.id)].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(q);
        });
    }, [authorFilterOptions, authorFilterQuery]);
    const renderFilterSlot = (slotId: ExpensesFilterSlotId) => {
        const drag = {
            ...filterDragProps,
            dragging: draggingFilterId === slotId,
            dropTarget: dropTargetFilterId === slotId && draggingFilterId !== slotId,
        };
        switch (slotId) {
            case 'status': {
                const allCountLabel = isPaymentConfirmer
                    ? formatExpenseStatusCount(statusCounts[AWAITING_REIMBURSEMENT_STATUS_FILTER] ?? payCount)
                    : formatExpenseStatusCount(statusCounts.all);
                const pendingCount = statusCounts.pending_approval ?? moderationCount;
                const statusChipBadge = filterStatus
                    ? (statusCounts[filterStatus] ?? 0)
                    : (isPaymentConfirmer ? payCount : (canModerate ? pendingCount : 0));
                return (<FilterDrop key={slotId} slotId={slotId} label={filterStatus ? expenseUiStatusFilterLabel(filterStatus) : 'Статус'} active={!!filterStatus} isOpen={openFilter === 'status'} onToggle={() => toggleFilter('status')} badgeCount={statusChipBadge} {...drag}>
                    <button className={`exp-filter__opt${!filterStatus ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterStatus(''); setOpenFilter(null); }}>
                        <span className="exp-filter__opt-label">Все статусы</span>
                        {allCountLabel ? (
                            <span className="app-count-badge exp-filter__opt-badge" aria-label={`Всего ${allCountLabel}`}>
                                {allCountLabel}
                            </span>
                        ) : null}
                    </button>
                    {statuses.map(s => {
                        const countForOption = isPaymentConfirmer && s.value !== AWAITING_REIMBURSEMENT_STATUS_FILTER
                            ? undefined
                            : statusCounts[s.value];
                        const countLabel = formatExpenseStatusCount(countForOption);
                        return (<button key={s.value} className={`exp-filter__opt${filterStatus === s.value ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterStatus(s.value); setOpenFilter(null); }}>
                            <span className={`exp-filter__dot exp-filter__dot--${s.value}`} />
                            <span className="exp-filter__opt-label">{s.label}</span>
                            {countLabel ? (
                                <span className="app-count-badge exp-filter__opt-badge" aria-label={`${s.label}: ${countLabel}`}>
                                    {countLabel}
                                </span>
                            ) : null}
                        </button>);
                    })}
                </FilterDrop>);
            }
            case 'type':
                return (<FilterDrop key={slotId} slotId={slotId} label={filterType ? TYPE_META[filterType].label : 'Тип расхода'} active={!!filterType} isOpen={openFilter === 'type'} onToggle={() => toggleFilter('type')} {...drag}>
                    <button className={`exp-filter__opt${!filterType ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterType(''); setOpenFilter(null); }}>
                        Все типы
                    </button>
                    {types.map(t => (<button key={t} className={`exp-filter__opt${filterType === t ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterType(t); setOpenFilter(null); }}>
                        {TYPE_META[t].label}
                    </button>))}
                </FilterDrop>);
            case 'subtype':
                return (<FilterDrop key={slotId} slotId={slotId} label={filterSubtype ? getPartnerExpenseSubtypeLabel(filterSubtype) : 'Категория'} active={!!filterSubtype} isOpen={openFilter === 'subtype'} onToggle={() => toggleFilter('subtype')} {...drag}>
                    <button className={`exp-filter__opt${!filterSubtype ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterSubtype(''); setOpenFilter(null); }}>
                        Все категории
                    </button>
                    {PARTNER_EXPENSE_CATEGORIES.map(c => (<button key={c.value} className={`exp-filter__opt${filterSubtype === c.value ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterSubtype(c.value); setOpenFilter(null); }}>
                        {c.label}
                    </button>))}
                </FilterDrop>);
            case 'partner':
                return (<FilterDrop key={slotId} slotId={slotId} label={partnerFilterLabel} active={!!filterPartnerUserId} isOpen={openFilter === 'partner'} onToggle={() => toggleFilter('partner')} {...drag}>
                    <button className={`exp-filter__opt${!filterPartnerUserId ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterPartnerUserId(''); setOpenFilter(null); }}>
                        Все партнёры
                    </button>
                    {partnerFilterOptions.map(p => (<button key={p.id} className={`exp-filter__opt${filterPartnerUserId === p.id ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterPartnerUserId(p.id); setOpenFilter(null); }}>
                        {p.display_name?.trim() || p.email || `#${p.id}`}
                    </button>))}
                </FilterDrop>);
            case 'author':
                return (<FilterDrop key={slotId} slotId={slotId} label={authorFilterChipLabel} active={!!filterAuthorUserId} isOpen={openFilter === 'author'} onToggle={() => toggleFilter('author')} wide {...drag}>
                    <div className="exp-filter__author-search" onClick={(e) => e.stopPropagation()}>
                        <input
                            type="search"
                            className="exp-filter__author-search-input"
                            placeholder="Поиск автора…"
                            value={authorFilterQuery}
                            onChange={(e) => setAuthorFilterQuery(e.target.value)}
                            aria-label="Поиск автора"
                        />
                    </div>
                    <div className="exp-filter__author-list">
                        <button type="button" className={`exp-filter__opt${!filterAuthorUserId ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterAuthorUserId(''); setOpenFilter(null); }}>
                            Все авторы
                        </button>
                        {filteredAuthorOptions.map(u => (<button key={u.id} type="button" className={`exp-filter__opt${filterAuthorUserId === u.id ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterAuthorUserId(u.id); setOpenFilter(null); }}>
                            <span className="exp-filter__opt-label">{authorFilterLabel(u)}</span>
                        </button>))}
                        {filteredAuthorOptions.length === 0 && (<p className="exp-filter__empty" role="status">Никого не найдено</p>)}
                    </div>
                </FilterDrop>);
            case 'reimbursable':
                return (<FilterDrop key={slotId} slotId={slotId} label={filterReimb ? REIMBURSABLE_META[filterReimb].label : 'Возмещение'} active={!!filterReimb} isOpen={openFilter === 'reimbursable'} onToggle={() => toggleFilter('reimbursable')} {...drag}>
                    <button className={`exp-filter__opt${!filterReimb ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterReimb(''); setOpenFilter(null); }}>
                        Любое
                    </button>
                    <button className={`exp-filter__opt${filterReimb === 'reimbursable' ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterReimb('reimbursable'); setOpenFilter(null); }}>
                        {REIMBURSABLE_META.reimbursable.label}
                    </button>
                    <button className={`exp-filter__opt${filterReimb === 'non_reimbursable' ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterReimb('non_reimbursable'); setOpenFilter(null); }}>
                        {REIMBURSABLE_META.non_reimbursable.label}
                    </button>
                </FilterDrop>);
            case 'period':
                return (<FilterDrop key={slotId} slotId={slotId} label={periodFilterLabel} active={filterPeriod !== 'all'} isOpen={openFilter === 'period'} onToggle={() => toggleFilter('period')} {...drag}>
                    <button className={`exp-filter__opt${filterPeriod === 'all' ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterPeriod('all'); setOpenFilter(null); }}>
                        {EXPENSES_PERIOD_LABELS.all}
                    </button>
                    {EXPENSES_PERIOD_PRESET_IDS.map(p => (<button key={p} className={`exp-filter__opt${filterPeriod === p ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterPeriod(p); setOpenFilter(null); }}>
                        {EXPENSES_PERIOD_LABELS[p]}
                    </button>))}
                    <div className="exp-filter__sep" role="separator" />
                    <button className={`exp-filter__opt${filterPeriod === 'custom' ? ' exp-filter__opt--on' : ''}`} onClick={selectCustomPeriod}>
                        {EXPENSES_PERIOD_LABELS.custom}
                    </button>
                </FilterDrop>);
            case 'sort':
                return (<FilterDrop key={slotId} slotId={slotId} label={SORT_LABELS[filterSort]} active={filterSort !== 'createdAt'} isOpen={openFilter === 'sort'} onToggle={() => toggleFilter('sort')} {...drag}>
                    {(Object.keys(SORT_LABELS) as ExpensesUiSortBy[]).map(sort => (<button key={sort} className={`exp-filter__opt${filterSort === sort ? ' exp-filter__opt--on' : ''}`} onClick={() => { setFilterSort(sort); setOpenFilter(null); }}>
                        {SORT_LABELS[sort]}
                    </button>))}
                </FilterDrop>);
            default:
                return null;
        }
    };
    return (<div className="expenses-page">
        <main className="expenses-page__main">
            <header className="expenses-page__header">
                <div className="expenses-page__header-inner">
                    <div className="expenses-page__header-start">
                        <AppBackButton className="app-back-btn" />
                        <AppHomeLogo withSeparator />
                        <div className="expenses-page__header-titles">
                            <h1 className="expenses-page__title">
                                {isModerationQueue
                                    ? 'Заявки на согласование'
                                    : isPartnerScope
                                        ? 'Расходы партнёров'
                                        : isClientScope
                                            ? 'Расходы за клиентов'
                                            : isCorporateCardScope
                                                ? 'Корпоративная карта'
                                                : 'Расходы компании'}
                            </h1>
                            <div className="exp-header-queue-wrap">
                                {!isPartnerScope && (<>
                                    {canSeeSharedPages && !isCorporateCardScope && (
                                    <NavLink to={routes.expensesCorporateCard} className="exp-queue-nav">
                                        Корпоративная карта
                                    </NavLink>
                                    )}
                                    {isCorporateCardScope && (
                                    <NavLink to={routes.expenses} className="exp-queue-nav">
                                        Расходы компании
                                    </NavLink>
                                    )}
                                    {canModerate && (
                                    <NavLink to={routes.expensesReport} className="exp-queue-nav">
                                        Аналитика
                                    </NavLink>
                                    )}
                                    {canSeeSharedPages && (
                                    <NavLink to={routes.expensesPartners} className="exp-queue-nav">
                                        Расходы партнёров
                                    </NavLink>
                                    )}
                                    {canSeeCash && (
                                    <NavLink to={routes.expensesCash} className="exp-queue-nav">
                                        Касса
                                    </NavLink>
                                    )}
                                </>)}
                                {isPartnerScope && (<>
                                    <NavLink to={routes.expenses} className="exp-queue-nav">
                                        Расходы компании
                                    </NavLink>
                                    <NavLink to={routes.expensesCorporateCard} className="exp-queue-nav">
                                        Корпоративная карта
                                    </NavLink>
                                    {canModerate && (
                                    <NavLink to={routes.expensesReport} className="exp-queue-nav">
                                        Аналитика
                                    </NavLink>
                                    )}
                                    {canModerate && (
                                    <NavLink to={routes.expensesPartnersReport} className="exp-queue-nav">
                                        Отчёт
                                    </NavLink>
                                    )}
                                    {canSeeCash && (
                                    <NavLink to={routes.expensesCash} className="exp-queue-nav">
                                        Касса
                                    </NavLink>
                                    )}
                                </>)}
                            </div>
                        </div>
                    </div>
                    <div className="app-page-header-end">
                        <AppPageSettings />
                    </div>
                </div>
            </header>

            <div className="expenses-page__content">
                {actionError && (<div className="exp-error-banner" role="alert">
                    <span>{actionError}</span>
                    <button type="button" className="exp-error-banner__close" onClick={() => setActionError(null)} aria-label="Закрыть">✕</button>
                </div>)}


                <div className={`tt-settings__actions-row tt-settings__actions-row--clients exp-tt-toolbar${isLoading || listFetchPending ? ' exp-tt-toolbar--loading' : ''}`}>
                    <div className="tt-settings__toolbar-left tt-settings__toolbar-left--inline">
                        <button type="button" className="tt-settings__btn tt-settings__btn--primary" onClick={handleCreate}>
                            {isPartnerScope ? '+ Записать расход' : '+ Создать заявку'}
                        </button>
                        {canModerate && !isClientScope && (<button type="button" className="tt-settings__btn tt-settings__btn--outline" onClick={() => {
                            if (isPartnerScope) {
                                navigate(routes.expensesPartnersReport);
                                return;
                            }
                            setIsReportOpen(true);
                        }} title="Создать отчёт Excel" aria-label="Создать отчёт Excel">
                            Отчёт Excel
                        </button>)}
                    </div>
                    <div className="tt-settings__actions-end">
                        <div className="tt-settings__search-wrap">
                            <span className="tt-settings__search-icon" aria-hidden>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                                    <circle cx="11" cy="11" r="8" />
                                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                </svg>
                            </span>
                            <input type="search" className="tt-settings__search" placeholder="По описанию, номеру заявки или автору" value={search} onChange={e => setSearch(e.target.value)} aria-label="Поиск по заявкам" />
                        </div>
                        {isMobile && (<button type="button" className={`exp-filters-toggle${activeFilterChipCount > 0 ? ' exp-filters-toggle--active' : ''}`} aria-expanded={mobileFiltersOpen} onClick={() => {
                            setMobileFiltersOpen(v => {
                                const next = !v;
                                if (!next)
                                    setOpenFilter(null);
                                return next;
                            });
                        }}>
                            <svg className="exp-filters-toggle__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                            </svg>
                            <span>Фильтры</span>
                            {activeFilterChipCount > 0 && (<span className="exp-filters-toggle__badge" aria-hidden>
                                {activeFilterChipCount}
                            </span>)}
                        </button>)}
                    </div>
                </div>

                <div className="exp-tt-filters-outer" onMouseDown={e => e.stopPropagation()}>
                    <div className={`exp-filters${isMobile && !mobileFiltersOpen ? ' exp-filters--mobile-collapsed' : ''}${draggingFilterId ? ' exp-filters--reordering' : ''}`} aria-label="Фильтры (можно перетаскивать)">
                        {filterOrder.map((slotId) => renderFilterSlot(slotId))}
                        {hasFilters && (<button type="button" className="exp-filters-reset" onClick={resetFilters}>
                            Сбросить
                        </button>)}
                    </div>

                    {filterPeriod === 'custom' && (<div className="exp-filters-custom-range" aria-label="Свой период">
                        <span className="exp-filters-custom-range__label">Период:</span>
                        <div className="exp-filters-custom-range__field">
                            <span className="exp-filters-custom-range__field-label">С</span>
                            <DatePicker
                                value={filterDateFrom}
                                max={filterDateTo || undefined}
                                onChange={(iso) => {
                                    setFilterDateFrom(iso);
                                    if (filterDateTo && iso > filterDateTo)
                                        setFilterDateTo(iso);
                                    setFilterPeriod('custom');
                                }}
                                portal
                                buttonClassName="exp-filters-custom-range__picker"
                            />
                        </div>
                        <div className="exp-filters-custom-range__field">
                            <span className="exp-filters-custom-range__field-label">По</span>
                            <DatePicker
                                value={filterDateTo}
                                min={filterDateFrom || undefined}
                                onChange={(iso) => {
                                    setFilterDateTo(iso);
                                    if (filterDateFrom && iso < filterDateFrom)
                                        setFilterDateFrom(iso);
                                    setFilterPeriod('custom');
                                }}
                                portal
                                buttonClassName="exp-filters-custom-range__picker"
                            />
                        </div>
                    </div>)}
                </div>


                {isLoading ? (<SkeletonTableBody rowCount={10} />) : loadError ? (<ServiceUnavailable message={loadError} onRetry={() => setLoadKey(k => k + 1)} />) : (<>
                    {filtered.length === 0 ? (<EmptyState hasFilters={hasFilters} onCreate={handleCreate} moderationQueue={isModerationQueue} />) : (<>
                        <div className="exp-table" role="region" aria-label="Список заявок на расход">
                            <div className="exp-table__body">
                                <div className="exp-table__row exp-table__row--head" role="row">
                                    <div className="exp-table__th exp-table__th--num" role="columnheader">
                                        №
                                    </div>
                                    <div className="exp-table__th exp-table__th--desc" role="columnheader">
                                        Описание
                                    </div>
                                    <div className="exp-table__th exp-table__th--author" role="columnheader">
                                        Автор
                                    </div>
                                    <div className="exp-table__th exp-table__th--approvedby" role="columnheader">
                                        Одобрил
                                    </div>
                                    <div className="exp-table__th exp-table__th--expdate" role="columnheader">
                                        Дата расхода
                                    </div>
                                    <div className="exp-table__th exp-table__th--type" role="columnheader">
                                        {isPartnerScope ? 'Категория' : 'Тип'}
                                    </div>
                                    <div className="exp-table__th exp-table__th--reimb" role="columnheader">
                                        Возмещение
                                    </div>
                                    <div className="exp-table__th exp-table__th--status" role="columnheader">
                                        Статус
                                    </div>
                                    <div className="exp-table__th exp-table__th--uzs" role="columnheader">
                                        Сумма, UZS
                                    </div>
                                    <div className="exp-table__th exp-table__th--usd exp-table__th--rate" role="columnheader">
                                        Эквивалент, USD
                                    </div>
                                    <div className="exp-table__th exp-table__th--action" role="columnheader">
                                        <span className="exp-table__sr-only">Действия</span>
                                    </div>
                                </div>
                                {filtered.map(r => (<ExpenseTableRow key={r.id} req={r} onOpen={handleOpenReq} canModerate={canModerate} isPaymentConfirmer={isPaymentConfirmer} currentUserId={user?.id ?? null} currentUserRole={user?.role ?? null} currentUserPosition={user?.position ?? null} moderationBusyId={tableModerationBusyId} onApprove={handleTableApprove} onRejectClick={openTableReject} onReviseClick={openTableRevise} onPay={handleTablePay} onDeleteClick={handleTableDeleteClick} isActionMenuOpen={expenseTableMenuForId === r.id} onToggleActionMenu={() => setExpenseTableMenuForId(prev => prev === r.id ? null : r.id)} onCloseActionMenu={() => setExpenseTableMenuForId(null)} partnerScope={isPartnerScope} isCurrent={highlightedRequestId === r.id} />))}
                            </div>
                        </div>
                        {listTotal != null && listTotal > 0 ? (<Pagination className="exp-cards-pager" page={listPage} totalCount={listTotal} pageSize={EXPENSES_LIST_PAGE_SIZE} onPageChange={setListPage} loading={listFetchPending} />) : null}
                    </>)}
                </>)}
            </div>
        </main>

        {tableOverlayOpen &&
            typeof document !== 'undefined' &&
            createPortal(<>
                {tableReject && (<div className="exp-mod-backdrop" role="presentation">
                    <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-table-reject-title" onClick={e => e.stopPropagation()}>
                        <h3 id="exp-table-reject-title" className="exp-mod-dialog__title">Отклонить заявку</h3>
                        <p className="exp-mod-dialog__sub">Заявка {tableReject.id}. Укажите причину — автор её увидит в истории.</p>
                        <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Причина отклонения" value={tableRejectReason} onChange={e => setTableRejectReason(e.target.value)} disabled={tableModBusy} />
                        {tableModErr && <p className="exp-mod-err" role="alert">{tableModErr}</p>}
                        <div className="exp-mod-dialog__ft">
                            <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={tableModBusy} onClick={() => { setTableReject(null); setTableModErr(null); }}>Отмена</button>
                            <button type="button" className="exp-panel-btn exp-panel-btn--primary exp-panel-btn--danger" disabled={tableModBusy} onClick={confirmTableReject}>Отклонить</button>
                        </div>
                    </div>
                </div>)}
                {tableRevise && (<div className="exp-mod-backdrop" role="presentation">
                    <div className="exp-mod-dialog" role="dialog" aria-modal aria-labelledby="exp-table-revise-title" onClick={e => e.stopPropagation()}>
                        <h3 id="exp-table-revise-title" className="exp-mod-dialog__title">Вернуть на доработку</h3>
                        <p className="exp-mod-dialog__sub">Заявка {tableRevise.id}. Автор сможет исправить заявку и отправить снова.</p>
                        <textarea className="exp-mod-dialog__textarea" rows={4} placeholder="Что нужно исправить или дополнить" value={tableReviseComment} onChange={e => setTableReviseComment(e.target.value)} disabled={tableModBusy} />
                        {tableModErr && <p className="exp-mod-err" role="alert">{tableModErr}</p>}
                        <div className="exp-mod-dialog__ft">
                            <button type="button" className="exp-panel-btn exp-panel-btn--ghost" disabled={tableModBusy} onClick={() => { setTableRevise(null); setTableModErr(null); }}>Отмена</button>
                            <button type="button" className="exp-panel-btn exp-panel-btn--primary" disabled={tableModBusy} onClick={confirmTableRevise}>Вернуть</button>
                        </div>
                    </div>
                </div>)}
                {tableConfirm && (<ExpenseConfirmDialog isOpen title={tableConfirm.kind === 'approve'
                    ? 'Одобрить заявку?'
                    : tableConfirm.kind === 'pay'
                        ? 'Подтвердить возмещение?'
                        : 'Удалить заявку?'} message={tableConfirm.kind === 'approve' ? (<>
                                <p className="exp-mod-dialog__sub">Статус станет «Одобрено».</p>
                                {tableConfirm.req.expenseType !== 'partner_expense' ? (<p className="exp-mod-dialog__sub">
                                    {isEmployeePersonalFundsPayout(tableConfirm.req)
                                        ? 'После одобрения заявку нужно компенсировать сотруднику на указанную карту. Подтверждение выплаты выполняет назначенный сотрудник, статус станет «Ожидает компенсацию».'
                                        : 'После одобрения заявка уйдёт на оплату (в том числе перечислением). Отметить оплату могут модераторы реестра расходов.'}
                                </p>) : null}
                            </>) : tableConfirm.kind === 'pay' ? (<p className="exp-mod-dialog__sub">
                                Статус станет «Возмещено». Убедитесь, что перевод на карту сотрудника выполнен.
                            </p>) : (<p className="exp-mod-dialog__sub">
                                Заявка {tableConfirm.req.id} будет удалена безвозвратно вместе с вложениями.
                            </p>)} confirmLabel={tableConfirm.kind === 'approve'
                                ? 'Одобрить'
                                : tableConfirm.kind === 'pay'
                                    ? expensePayActionLabel(tableConfirm.req)
                                    : 'Удалить'} confirmVariant={tableConfirm.kind === 'delete' ? 'danger' : 'primary'} busy={tableModBusy} onClose={() => {
                                            if (!tableModBusy)
                                                setTableConfirm(null);
                                        }} onConfirm={runTableConfirm} />)}
            </>, document.body)}

        {panelMounted && (<Suspense fallback={null}><ExpensesFormPanel isOpen={isPanelOpen} onExited={() => {
            if (!isPanelOpenRef.current)
                setPanelMounted(false);
        }} mode={panelMode} editingRequest={editingRequestForPanel} onClose={handleClosePanel} onSaveDraft={handleSaveDraft} onSubmit={handleSubmit} saveDraftPending={panelSavePending} submitPending={panelSubmitPending} formActionError={actionError} onExpenseSnapshotUpdated={r => {
            panelDataGenRef.current += 1;
            setEditingReq(r);
            setRequests(prev => prev.map(x => (x.id === r.id ? r : x)));
        }} canModerate={canModerate} onExpenseUpdated={handleExpenseUpdated} onExpenseDeleted={handleExpenseDeleted} emailModerationIntent={emailModerationIntent} onEmailModerationIntentConsumed={() => setEmailModerationIntent(null)} allowPaymentReceiptUpload={allowPaymentReceiptUpload} onUploadPaymentReceipts={handleUploadPaymentReceipts} receiptUploadPending={receiptUploadPending} currentUserId={user?.id ?? null} currentUserRole={user?.role ?? null} currentUserPosition={user?.position ?? null} currentUserEmail={user?.email ?? null} currentUserDisplayName={user?.display_name ?? null} formScope={isPartnerScope ? 'partner' : isClientScope ? 'client' : 'company'} /></Suspense>)}

        {canModerate && isReportOpen && !isPartnerScope && !isClientScope && (<Suspense fallback={null}><ExpensesReportModal isOpen requests={requestsForUi} onClose={() => setIsReportOpen(false)} /></Suspense>)}
    </div>);
}

export function ExpensesPage(props: ExpensesPageProps) {
    return (<ExpensesPageBoundary>
        <ExpensesPageInner {...props} />
    </ExpensesPageBoundary>);
}
