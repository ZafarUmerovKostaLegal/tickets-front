export function normalizeOrgRoleKey(role: string | null | undefined): string {
    return (role ?? '')
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ');
}
export function isOfficeManagerRole(role: string | null | undefined): boolean {
    const k = normalizeOrgRoleKey(role);
    return k === 'офис менеджер';
}

export const MAIN_ADMIN_ROLE = 'Главный администратор';
export const IT_SPECIALIST_POSITION = 'IT specialist';

/** Должности, приравненные к партнёру по правам (ключи после normalizeOrgRoleKey). */
const PARTNER_EQUIVALENT_POSITION_KEYS = new Set([IT_SPECIALIST_POSITION].map(normalizeOrgRoleKey));

/** «Главный администратор» — полный доступ ко всем функциям приложения. */
export function isMainAdminRole(role: string | null | undefined): boolean {
    return normalizeOrgRoleKey(role) === normalizeOrgRoleKey(MAIN_ADMIN_ROLE);
}

function mentionsPartner(key: string): boolean {
    return key.includes('партнер') || key.includes('partner');
}

/** Партнёр по роли или должности; должность «IT specialist» равноправна партнёру. */
export function isPartnerOrgRole(role: string | null | undefined, position?: string | null): boolean {
    if (mentionsPartner(normalizeOrgRoleKey(role)))
        return true;
    const kp = normalizeOrgRoleKey(position);
    return mentionsPartner(kp) || PARTNER_EQUIVALENT_POSITION_KEYS.has(kp);
}

/** Доступ к партнёрским функциям: партнёр (или равноправная должность) либо главный администратор. */
export function hasPartnerAccess(role: string | null | undefined, position?: string | null): boolean {
    return isMainAdminRole(role) || isPartnerOrgRole(role, position);
}

const ADMIN_PANEL_ACCESS_ROLE_KEYS = new Set(['Главный администратор', 'Администратор'].map(normalizeOrgRoleKey));

export function canAccessAdminPanel(role: string | null | undefined, position?: string | null): boolean {
    const k = normalizeOrgRoleKey(role);
    if (ADMIN_PANEL_ACCESS_ROLE_KEYS.has(k))
        return true;
    return isPartnerOrgRole(role, position);
}

export function canAccessAdminOnlyModules(role: string | null | undefined): boolean {
    return ADMIN_PANEL_ACCESS_ROLE_KEYS.has(normalizeOrgRoleKey(role));
}

export function canAccessAttendance(role: string | null | undefined, position?: string | null): boolean {
    const k = normalizeOrgRoleKey(role);
    if (k.includes('администратор'))
        return true;
    return isPartnerOrgRole(role, position);
}
export function hasFullTicketAccessRole(role: string | null | undefined, position?: string | null): boolean {
    const k = normalizeOrgRoleKey(role);
    if (isPartnerOrgRole(role, position))
        return true;
    if (isOfficeManagerRole(role))
        return true;
    if (k.includes('it'))
        return true;
    if (k === 'администратор' || k === 'главный администратор')
        return true;
    return false;
}
export function canViewTicketCreator(role: string | null | undefined, position?: string | null): boolean {
    return hasFullTicketAccessRole(role, position);
}
