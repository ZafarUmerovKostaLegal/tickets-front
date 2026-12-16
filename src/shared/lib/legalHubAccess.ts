import { isMeetingRoomAccount } from './meetingRoomAccounts';
import { hasPartnerAccess, isOfficeManagerRole } from './orgRoles';

function emailLocalPart(email: string | null | undefined): string {
    const normalized = (email ?? '').trim().toLowerCase();
    if (!normalized)
        return '';
    const at = normalized.indexOf('@');
    return at === -1 ? normalized : normalized.slice(0, at);
}

export function canAccessLegalHub(user: { email?: string | null; role?: string | null; position?: string | null } | null | undefined): boolean {
    if (user == null || isMeetingRoomAccount(user))
        return false;
    if (isOfficeManagerRole(user.role) && !hasPartnerAccess(user.role, user.position))
        return false;
    return emailLocalPart(user.email).length > 0;
}
