import { isVacationManagingPartner } from '@entities/vacation';
import type { User } from '@entities/user';
import { hasPartnerAccess, isOfficeManagerRole, isPartnerOrgRole, normalizeOrgRoleKey } from '@shared/lib/orgRoles';
const VACATION_SCHEDULE_EDIT_ROLE_KEYS = new Set(['Главный администратор', 'Администратор', 'Партнер', 'Офис менеджер', 'Офис-менеджер'].map(normalizeOrgRoleKey));
function roleCanEditVacationSchedule(user: User | null | undefined): boolean {
    const k = normalizeOrgRoleKey(user?.role);
    return (k.length > 0 && VACATION_SCHEDULE_EDIT_ROLE_KEYS.has(k)) || isPartnerOrgRole(user?.role, user?.position);
}
export function canEditVacationSchedule(user: User | null | undefined): boolean {
    const fromApi = user?.permissions?.vacation_can_manage_schedule;
    if (typeof fromApi === 'boolean')
        return fromApi;
    return roleCanEditVacationSchedule(user);
}
const VACATION_ANY_LENGTH_ROLE_KEYS = new Set(['Главный администратор', 'Администратор', 'Партнер'].map(normalizeOrgRoleKey));
/** Подаёт за других без правил дробления отпуска, на любое число дней в пределах остатка. */
export function canFileVacationOfAnyLength(user: User | null | undefined): boolean {
    const k = normalizeOrgRoleKey(user?.role);
    return (k.length > 0 && VACATION_ANY_LENGTH_ROLE_KEYS.has(k)) || isPartnerOrgRole(user?.role, user?.position);
}
export function canFileVacationForAnyEmployee(user: User | null | undefined): boolean {
    return canFileVacationOfAnyLength(user) || isOfficeManagerRole(user?.role);
}
export function canImportVacationSchedule(user: User | null | undefined): boolean {
    return canEditVacationSchedule(user);
}

export function canViewVacationManualEntryDocs(user: User | null | undefined): boolean {
    return canEditVacationSchedule(user);
}

export function canDecideVacationLeaveRequests(user: User | null | undefined): boolean {
    if (hasPartnerAccess(user?.role, user?.position))
        return true;
    return isVacationManagingPartner(user?.email);
}
