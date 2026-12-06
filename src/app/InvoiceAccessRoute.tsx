import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { canManageInvoices } from '@entities/time-tracking/model/timeTrackingAccess';
import { routes } from '@shared/config';
import { useCurrentUser } from '@shared/hooks';

export function InvoiceAccessRoute({ children }: { children: ReactNode }) {
    const { user, loading } = useCurrentUser();
    if (loading)
        return null;
    if (!canManageInvoices(user))
        return <Navigate to={routes.timeTracking} replace />;
    return <>{children}</>;
}
