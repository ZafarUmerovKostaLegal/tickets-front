import { hasPartnerAccess, isOfficeManagerRole } from '@shared/lib/orgRoles';

const ROLES_MODERATE_CANONICAL = ['Главный администратор', 'Администратор', 'Партнер'] as const;
function normalizeExpenseRoleKey(role: string | null | undefined): string {
    return (role ?? '').trim().toLowerCase().replace(/ё/g, 'е');
}
const EXPENSE_MODERATION_ROLE_KEYS = new Set(ROLES_MODERATE_CANONICAL.map(r => normalizeExpenseRoleKey(r)));
export function canModerateExpenseRequests(role: string | null | undefined, position?: string | null): boolean {
    const rk = normalizeExpenseRoleKey(role);
    if (!rk)
        return false;
    return EXPENSE_MODERATION_ROLE_KEYS.has(rk) || hasPartnerAccess(role, position);
}
export function canViewExpensesRequestsAndReport(role: string | null | undefined, position?: string | null): boolean {
    return canModerateExpenseRequests(role, position);
}
/** Офис-менеджер видит все заявки и создаёт новые, но не выполняет действий с отправленными. */
export function isViewOnlyExpenseManager(role: string | null | undefined, position?: string | null): boolean {
    return isOfficeManagerRole(role) && !canModerateExpenseRequests(role, position);
}
export function canViewExpenseRequestsQueue(role: string | null | undefined, position?: string | null): boolean {
    return canModerateExpenseRequests(role, position) || isOfficeManagerRole(role);
}
/** «Корпоративная карта» и «Расходы партнёров»: обычному сотруднику закрыты. */
export function canViewSharedExpensePages(role: string | null | undefined, position?: string | null): boolean {
    const rk = normalizeExpenseRoleKey(role);
    return canModerateExpenseRequests(role, position) || (rk !== '' && rk !== 'сотрудник');
}
export function canAccessExpensesSection(role: string | null | undefined): boolean {
    return Boolean(role?.trim());
}
