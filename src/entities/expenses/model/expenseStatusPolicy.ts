import { canAccessAdminOnlyModules } from '@shared/lib/orgRoles';
import { canModerateExpenseRequests, isViewOnlyExpenseManager } from './expenseModeration';
import { isEmployeePersonalFundsPayout } from './expensePaymentDetails';
import type { ExpenseRequest, ExpenseStatus } from './types';

export type ExpensePayActionOpts = {
    isPaymentConfirmer?: boolean;
    canModerate?: boolean;
};

export function canConfirmExpensePayout(
    expense: ExpenseRequest,
    opts?: ExpensePayActionOpts,
): boolean {
    if (isEmployeePersonalFundsPayout(expense))
        return Boolean(opts?.isPaymentConfirmer || opts?.canModerate);
    return Boolean(opts?.canModerate);
}

export function resolveExpensePanelMode(status: ExpenseStatus): 'edit' | 'view' {
    return status === 'draft' || status === 'revision_required' ? 'edit' : 'view';
}
/** Черновик и заявку на доработке правят автор и модератор, остальные их только смотрят. */
export function resolveExpensePanelModeFor(
    expense: ExpenseRequest,
    currentUserId: number | null | undefined,
    canModerate: boolean,
): 'edit' | 'view' {
    if (!canModerate && !isExpenseAuthor(currentUserId, expense))
        return 'view';
    return resolveExpensePanelMode(expense.status);
}
const RECEIPT_UPLOAD_ALLOWED_STATUSES: ReadonlySet<ExpenseStatus> = new Set([
    'pending_approval',
    'approved',
    'paid',
    'not_reimbursable',
]);
export function isReceiptUploadAllowedForExpenseStatus(status: ExpenseStatus): boolean {
    return RECEIPT_UPLOAD_ALLOWED_STATUSES.has(status);
}
export function isExpenseAuthor(currentUserId: number | null | undefined, expense: ExpenseRequest): boolean {
    if (currentUserId == null)
        return false;
    const authorId = expense.createdByUserId || expense.createdBy?.id;
    if (authorId == null)
        return false;
    return currentUserId === authorId;
}
export function isModerationBlockedForOwnExpense(canModerate: boolean, currentUserId: number | null | undefined, expense: ExpenseRequest): boolean {
    if (!canModerate)
        return false;
    return isExpenseAuthor(currentUserId, expense);
}
export function showPendingApprovalModeration(expense: ExpenseRequest, canModerate: boolean, blockedForOwn: boolean): boolean {
    return expense.status === 'pending_approval' && canModerate && !blockedForOwn;
}
export function showOwnPendingModerationBlockedHint(expense: ExpenseRequest, canModerate: boolean, blockedForOwn: boolean): boolean {
    if (expense.expenseType === 'partner_expense')
        return false;
    return expense.status === 'pending_approval' && canModerate && blockedForOwn;
}

export function showPayExpenseAction(
    expense: ExpenseRequest,
    blockedForOwn: boolean,
    opts?: ExpensePayActionOpts,
): boolean {
    if (blockedForOwn)
        return false;
    if (expense.status !== 'approved')
        return false;
    return canConfirmExpensePayout(expense, opts);
}

export function showUnpayExpenseAction(
    expense: ExpenseRequest,
    blockedForOwn: boolean,
    opts?: ExpensePayActionOpts,
): boolean {
    if (blockedForOwn)
        return false;
    if (expense.status !== 'paid')
        return false;
    return canConfirmExpensePayout(expense, opts);
}

export function showUnapproveExpenseAction(
    expense: ExpenseRequest,
    canModerate: boolean,
    blockedForOwn: boolean,
): boolean {
    if (blockedForOwn || !canModerate)
        return false;
    return expense.status === 'approved';
}

export type CloseExpenseUi = {
    label: string;
    confirmMessage: string;
};
export function getCloseExpenseUi(_expense: ExpenseRequest, _blockedForOwn: boolean): CloseExpenseUi | null {
    return null;
}
const WITHDRAW_FORBIDDEN: ReadonlySet<ExpenseStatus> = new Set([
    'paid',
    'closed',
    'rejected',
    'withdrawn',
]);
export function showWithdrawExpenseAction(expense: ExpenseRequest, currentUserId: number | null | undefined, role?: string | null, position?: string | null): boolean {
    if (isViewOnlyExpenseManager(role, position))
        return false;
    if (!isExpenseAuthor(currentUserId, expense))
        return false;
    return !WITHDRAW_FORBIDDEN.has(expense.status);
}
const DELETE_AUTHOR_STATUSES: ReadonlySet<ExpenseStatus> = new Set([
    'draft',
    'revision_required',
    'pending_approval',
    'withdrawn',
    'rejected',
]);
const DELETE_MODERATOR_FORBIDDEN: ReadonlySet<ExpenseStatus> = new Set([
    'paid',
    'closed',
]);
export function showDeleteExpenseAction(expense: ExpenseRequest, currentUserId: number | null | undefined, role: string | null | undefined, position?: string | null): boolean {
    if (canAccessAdminOnlyModules(role))
        return true;
    if (canModerateExpenseRequests(role, position))
        return !DELETE_MODERATOR_FORBIDDEN.has(expense.status);
    if (!isExpenseAuthor(currentUserId, expense))
        return false;
    if (isViewOnlyExpenseManager(role, position))
        return expense.status === 'draft';
    return DELETE_AUTHOR_STATUSES.has(expense.status);
}
export function showLifecycleModerationRow(
    expense: ExpenseRequest,
    canModerate: boolean,
    blockedForOwn: boolean,
    opts?: ExpensePayActionOpts,
): boolean {
    if (blockedForOwn)
        return false;
    return (
        showPayExpenseAction(expense, false, opts)
        || showUnpayExpenseAction(expense, false, opts)
        || showUnapproveExpenseAction(expense, canModerate, false)
    );
}
