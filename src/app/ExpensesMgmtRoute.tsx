import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { routes } from '@shared/config';
import { useCurrentUser } from '@shared/hooks';
import { canViewExpenseRequestsQueue, canViewExpensesRequestsAndReport, canViewSharedExpensePages } from '@entities/expenses/model/expenseModeration';
const SECTION_ACCESS = {
    report: canViewExpensesRequestsAndReport,
    queue: canViewExpenseRequestsQueue,
    shared: canViewSharedExpensePages,
};
type ExpensesMgmtRouteProps = {
    children: ReactNode;
    section?: keyof typeof SECTION_ACCESS;
};
export function ExpensesMgmtRoute({ children, section = 'report' }: ExpensesMgmtRouteProps) {
    const { user, loading } = useCurrentUser();
    if (loading) {
        return null;
    }
    if (!SECTION_ACCESS[section](user?.role, user?.position)) {
        return <Navigate to={routes.expenses} replace/>;
    }
    return <>{children}</>;
}
