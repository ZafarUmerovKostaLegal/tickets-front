import { hasPartnerAccess, isOfficeManagerRole, normalizeOrgRoleKey } from '@shared/lib/orgRoles';

const ADMIN_KEYS = new Set(['главный администратор', 'администратор']);

export function canDeleteCorrespondence(role: string | null | undefined, position?: string | null): boolean {
    const key = normalizeOrgRoleKey(role);
    if (ADMIN_KEYS.has(key))
        return true;
    return hasPartnerAccess(role, position) || isOfficeManagerRole(role);
}
