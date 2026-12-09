import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useCurrentUser } from '@shared/hooks';
import { isMainAdminRole } from '@shared/lib/orgRoles';
import { KNOWN_ROLES, ROLE_META, TT_ROLE_OPTIONS } from './constants';
import type { AdminContextValue } from './AdminContext.types';
import { useAdminUsers } from './hooks/useAdminUsers';
import { useAdminDropdowns } from './hooks/useAdminDropdowns';
import { useAdminTickets } from './hooks/useAdminTickets';
import { useAdminAttendance } from './hooks/useAdminAttendance';
const AdminContext = createContext<AdminContextValue | null>(null);
export function useAdmin() {
    const ctx = useContext(AdminContext);
    if (!ctx)
        throw new Error('useAdmin must be used within AdminProvider');
    return ctx;
}
type AdminProviderProps = {
    children: ReactNode;
};
export function AdminProvider({ children }: AdminProviderProps) {
    const dropdowns = useAdminDropdowns();
    const { closePosDropdown, ...dropdownsValue } = dropdowns;
    const users = useAdminUsers(closePosDropdown);
    const tickets = useAdminTickets();
    const attendance = useAdminAttendance();
    const { user: currentUser } = useCurrentUser();
    // Назначать «Главного администратора» может только главный администратор (так же проверяет бэкенд).
    const canAssignMainAdmin = isMainAdminRole(currentUser?.role);
    const assignableRoles = useMemo(() => (canAssignMainAdmin ? KNOWN_ROLES : KNOWN_ROLES.filter((r) => !isMainAdminRole(r))), [canAssignMainAdmin]);
    const value: AdminContextValue = useMemo(() => ({
        ...users,
        ...dropdownsValue,
        ...tickets,
        ...attendance,
        KNOWN_ROLES: assignableRoles,
        ROLE_META,
        TT_ROLE_OPTIONS,
        TT_POSITIONS: users.positions,
    }), [users, dropdownsValue, tickets, attendance, assignableRoles]);
    return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
