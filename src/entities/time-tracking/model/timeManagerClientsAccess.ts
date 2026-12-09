import { hasPartnerAccess } from '@shared/lib/orgRoles';

const MANAGE_ROLES = ['Главный администратор', 'Администратор', 'Партнер'] as const;
function normalizeRoleKey(role: string): string {
    return role.trim().toLowerCase().replace(/ё/g, 'е');
}
const MANAGE_ROLE_KEYS = new Set(MANAGE_ROLES.map((r) => normalizeRoleKey(r)));
export function canManageTimeManagerClients(role: string | null | undefined, position?: string | null): boolean {
    const rk = normalizeRoleKey(role ?? '');
    if (!rk)
        return false;
    return MANAGE_ROLE_KEYS.has(rk) || hasPartnerAccess(role, position);
}
export function canManageUserProjectAccess(appRole: string | null | undefined, timeTrackingRole: 'user' | 'manager' | null | undefined, position?: string | null): boolean {
    if (canManageTimeManagerClients(appRole, position))
        return true;
    return timeTrackingRole === 'manager';
}
