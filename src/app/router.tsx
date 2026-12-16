import { type ReactNode, lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { routes } from '@shared/config';
import { ProtectedRoute } from '@app/ProtectedRoute';
import { GuestOnlyRoute } from '@app/GuestOnlyRoute';
import { PageTransition } from '@app/PageTransition';
import { DocumentTitle } from '@app/ui/DocumentTitle';
import { TimeTrackingRoute } from '@app/TimeTrackingRoute';
import { ExpensesAccessRoute } from '@app/ExpensesAccessRoute';
import { AttendanceAccessRoute } from '@app/AttendanceAccessRoute';
import { AccountingAccessRoute } from '@app/AccountingAccessRoute';
import { InvoiceAccessRoute } from '@app/InvoiceAccessRoute';
import { ItSecurityAccessRoute } from '@app/ItSecurityAccessRoute';
import { LegalHubAccessRoute } from '@app/LegalHubAccessRoute';
import { AdminOnlyModuleRoute } from '@app/AdminOnlyModuleRoute';
import { ExpensesMgmtRoute } from '@app/ExpensesMgmtRoute';
import { ExpensesNestedLayout } from '@app/ExpensesNestedLayout';
import { ExpensesErrorFallback } from '@pages/expenses/ui/ExpensesErrorFallback';
import { AppRouteError } from '@app/ui/AppRouteError';
import { DesktopOnlyRoute } from '@app/DesktopOnlyRoute';
import { EnsureContactsI18n, EnsureFileManagerI18n, EnsureTimeTrackingI18n, EnsureTodoI18n } from '@shared/i18n';


function routerBasename(): string | undefined {
    const b = import.meta.env.BASE_URL;
    if (b == null || b === '' || b === '/' || b === './')
        return undefined;
    const t = String(b).replace(/\/$/, '');
    if (t === '' || t === '.')
        return undefined;
    return t.startsWith('/') ? t : `/${t}`;
}

const LoginPage = lazy(() => import('@pages/login').then(m => ({ default: m.LoginPage })));
const AuthCallbackPage = lazy(() => import('@pages/auth-callback').then(m => ({ default: m.AuthCallbackPage })));
const HomePage = lazy(() => import('@pages/home').then(m => ({ default: m.HomePage })));
const TicketsPage = lazy(() => import('@pages/tickets').then(m => ({ default: m.TicketsPage })));
const AdminPage = lazy(() => import('@pages/admin').then(m => ({ default: m.AdminPage })));
const AttendancePage = lazy(() => import('@pages/attendance').then(m => ({ default: m.AttendancePage })));
const VacationSchedulePage = lazy(() => import('@pages/vacation-schedule').then(m => ({ default: m.VacationSchedulePage })));
const CallSchedulePage = lazy(() => import('@pages/call-schedule').then(m => ({ default: m.CallSchedulePage })));
const CorrespondencePage = lazy(() => import('@pages/correspondence').then(m => ({ default: m.CorrespondencePage })));
const OutgoingLetterCreatePage = lazy(() => import('@pages/correspondence/ui/OutgoingLetterCreatePage').then(m => ({ default: m.OutgoingLetterCreatePage })));
const OutgoingLetterPreviewPage = lazy(() => import('@pages/correspondence/ui/OutgoingLetterPreviewPage').then(m => ({ default: m.OutgoingLetterPreviewPage })));
const AccountingPage = lazy(() => import('@pages/accounting').then(m => ({ default: m.AccountingPage })));
const HrPage = lazy(() => import('@pages/hr').then(m => ({ default: m.HrPage })));
const InventoryPage = lazy(() => import('@pages/inventory').then(m => ({ default: m.InventoryPage })));
const InventoryQrSheetPage = lazy(() => import('@pages/inventory/ui/InventoryQrSheetPage').then(m => ({ default: m.InventoryQrSheetPage })));
const InventoryTagPage = lazy(() => import('@pages/inventory/ui/InventoryTagPage').then(m => ({ default: m.InventoryTagPage })));
const ProjectDetailPage = lazy(() => import('@pages/project-detail').then(m => ({ default: m.ProjectDetailPage })));
const TimeTrackingNewProjectPage = lazy(() => import('@pages/time-tracking/ui/TimeTrackingNewProjectPage').then(m => ({ default: m.TimeTrackingNewProjectPage })));
const InvoiceCreatePage = lazy(() => import('@pages/time-tracking/ui/InvoiceCreatePage').then(m => ({ default: m.InvoiceCreatePage })));
const InvoiceDetailPage = lazy(() => import('@pages/time-tracking/ui/InvoiceDetailPage').then(m => ({ default: m.InvoiceDetailPage })));
const TicketDetailPage = lazy(() => import('@pages/ticket-detail').then(m => ({ default: m.TicketDetailPage })));
const UserEditPage = lazy(() => import('@pages/user-edit').then(m => ({ default: m.UserEditPage })));
const TodoPage = lazy(() => import('@pages/todo').then(m => ({ default: m.TodoPage })));
const RulesPage = lazy(() => import('@pages/rules').then(m => ({ default: m.RulesPage })));
const HelpPage = lazy(() => import('@pages/help').then(m => ({ default: m.HelpPage })));
const FaqPage = lazy(() => import('@pages/faq').then(m => ({ default: m.FaqPage })));
const OutlookPairPage = lazy(() => import('@pages/outlook-pair').then(m => ({ default: m.OutlookPairPage })));
const KostaDailyPage = lazy(() => import('@pages/kosta-daily').then(m => ({ default: m.KostaDailyPage })));
const ContactsPage = lazy(() => import('@pages/contacts').then(m => ({ default: m.ContactsPage })));
const InternalCommunicationPage = lazy(() => import('@pages/internal-communication').then(m => ({ default: m.InternalCommunicationPage })));
const ItSecurityPage = lazy(() => import('@pages/it-security').then(m => ({ default: m.ItSecurityPage })));
const LegalHubPage = lazy(() => import('@pages/legal-hub').then(m => ({ default: m.LegalHubPage })));
const FileManagerPage = lazy(() => import('@pages/file-manager').then(m => ({ default: m.FileManagerPage })));
const DmsExplorerPage = lazy(() => import('@pages/dms-explorer').then(m => ({ default: m.DmsExplorerPage })));
const ExpensesPage = lazy(() => import('@pages/expenses/ui/ExpensesPage').then(m => ({ default: m.ExpensesPage })));
const ExpensesRequestsPage = lazy(() => import('@pages/expenses/ui/ExpensesRequestsPage').then(m => ({ default: m.ExpensesRequestsPage })));
const ExpensesReportPage = lazy(() => import('@pages/expenses/ui/ExpensesReportPage').then(m => ({ default: m.ExpensesReportPage })));
const ClientExpensesPage = lazy(() => import('@pages/expenses/ui/ClientExpensesPage').then(m => ({ default: m.ClientExpensesPage })));
const PartnerExpensesPage = lazy(() => import('@pages/expenses/ui/PartnerExpensesPage').then(m => ({ default: m.PartnerExpensesPage })));
const PartnerExpensesReportPage = lazy(() => import('@pages/expenses/ui/PartnerExpensesReportPage').then(m => ({ default: m.PartnerExpensesReportPage })));
const ExpensesCashPage = lazy(() => import('@pages/expenses/ui/ExpensesCashPage').then(m => ({ default: m.ExpensesCashPage })));
const CorporateCardExpensesPage = lazy(() => import('@pages/expenses/ui/CorporateCardExpensesPage').then(m => ({ default: m.CorporateCardExpensesPage })));
const InvoicePreviewRouteLazy = lazy(() => import('@app/InvoicePreviewRoute').then(m => ({ default: m.InvoicePreviewRoute })));
const ReportPreviewRouteLazy = lazy(() => import('@app/ReportPreviewRoute').then(m => ({ default: m.ReportPreviewRoute })));

function LazyFallback() {
    return (<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', minHeight: '60vh' }}>
      <div className="app-splash__progress-wrap" style={{ opacity: 0.5 }}>
        <svg className="app-splash__progress-ring" viewBox="0 0 36 36" width={36} height={36}>
          <circle className="app-splash__progress-bg" cx="18" cy="18" r="15.9"/>
          <circle className="app-splash__progress-fill" cx="18" cy="18" r="15.9" strokeDasharray="30 100" transform="rotate(-90 18 18)"/>
        </svg>
      </div>
    </div>);
}
function withGuest(children: ReactNode) {
    return (<PageTransition>
      <GuestOnlyRoute>
        <Suspense fallback={<LazyFallback />}>{children}</Suspense>
      </GuestOnlyRoute>
    </PageTransition>);
}
function withProtected(children: ReactNode, adminOnly = false) {
    return (<PageTransition>
      <ProtectedRoute adminOnly={adminOnly}>
        <Suspense fallback={<LazyFallback />}>{children}</Suspense>
      </ProtectedRoute>
    </PageTransition>);
}
function AppShellOutlet() {
    return (<>
      <DocumentTitle />
      <Outlet />
    </>);
}
const router = createBrowserRouter([
    {
        element: <AppShellOutlet />,
        errorElement: <AppRouteError />,
        children: [
            { path: routes.login, element: withGuest(<LoginPage />) },
            { path: routes.authCallback, element: <Suspense fallback={<LazyFallback />}><AuthCallbackPage /></Suspense> },
            { path: routes.home, element: withProtected(<HomePage />) },
            { path: routes.kostaLegalAi, element: withProtected(<HomePage />) },
            { path: routes.legalHub, element: withProtected(<LegalHubAccessRoute><LegalHubPage /></LegalHubAccessRoute>) },
            { path: routes.legalHubMemberStats, element: withProtected(<LegalHubAccessRoute><LegalHubPage /></LegalHubAccessRoute>) },
            { path: routes.legalHubMemberReports, element: withProtected(<LegalHubAccessRoute><LegalHubPage /></LegalHubAccessRoute>) },
            { path: routes.legalHubMember, element: withProtected(<LegalHubAccessRoute><LegalHubPage /></LegalHubAccessRoute>) },
            { path: routes.dmsExplorer, element: withProtected(<DesktopOnlyRoute><EnsureFileManagerI18n fallback={<LazyFallback />}><DmsExplorerPage /></EnsureFileManagerI18n></DesktopOnlyRoute>) },
            { path: routes.fileManager, element: withProtected(<EnsureFileManagerI18n fallback={<LazyFallback />}><FileManagerPage /></EnsureFileManagerI18n>) },
            { path: routes.tickets, element: withProtected(<TicketsPage />) },
            { path: routes.ticketDetail, element: withProtected(<TicketDetailPage />) },
            { path: routes.attendance, element: withProtected(<AttendanceAccessRoute>
                    <AttendancePage />
                  </AttendanceAccessRoute>) },
            { path: routes.vacationSchedule, element: withProtected(<VacationSchedulePage />) },
            { path: routes.callSchedule, element: withProtected(<CallSchedulePage />) },
            { path: routes.correspondence, element: withProtected(<CorrespondencePage />) },
            { path: routes.correspondenceOutgoingCreate, element: withProtected(<OutgoingLetterCreatePage />) },
            { path: routes.correspondenceOutgoingPreview, element: withProtected(<OutgoingLetterPreviewPage />) },
            { path: routes.accounting, element: withProtected(<AccountingAccessRoute>
                    <EnsureTimeTrackingI18n fallback={<LazyFallback />}>
                      <AccountingPage />
                    </EnsureTimeTrackingI18n>
                  </AccountingAccessRoute>) },
            { path: routes.hr, element: withProtected(<AccountingAccessRoute>
                    <HrPage />
                  </AccountingAccessRoute>) },
            { path: routes.inventory, element: withProtected(<InventoryPage />) },
            { path: routes.inventoryQrSheet, element: withProtected(<InventoryQrSheetPage />) },
            { path: routes.inventoryTag, element: withProtected(<InventoryTagPage />) },
            { path: routes.timeTracking, element: withProtected(<TimeTrackingRoute />) },
            { path: routes.timeTrackingNewProject, element: withProtected(<EnsureTimeTrackingI18n fallback={<LazyFallback />}><TimeTrackingNewProjectPage /></EnsureTimeTrackingI18n>) },
            { path: routes.timeTrackingReportPreview, element: withProtected(<ReportPreviewRouteLazy />) },
            { path: routes.timeTrackingInvoicePreview, element: withProtected(<InvoiceAccessRoute><InvoicePreviewRouteLazy /></InvoiceAccessRoute>) },
            { path: routes.timeTrackingInvoiceCreate, element: withProtected(<InvoiceAccessRoute><EnsureTimeTrackingI18n fallback={<LazyFallback />}><InvoiceCreatePage /></EnsureTimeTrackingI18n></InvoiceAccessRoute>) },
            { path: routes.timeTrackingInvoiceDetail, element: withProtected(<InvoiceAccessRoute><EnsureTimeTrackingI18n fallback={<LazyFallback />}><InvoiceDetailPage /></EnsureTimeTrackingI18n></InvoiceAccessRoute>) },
            { path: routes.projectDetail, element: withProtected(<EnsureTimeTrackingI18n fallback={<LazyFallback />}><ProjectDetailPage /></EnsureTimeTrackingI18n>) },
            {
                path: routes.expenses,
                errorElement: <ExpensesErrorFallback />,
                element: withProtected(<ExpensesAccessRoute>
            <ExpensesNestedLayout />
          </ExpensesAccessRoute>),
                children: [
                    { index: true, element: <Suspense fallback={<LazyFallback />}><ExpensesPage /></Suspense> },
                    {
                        path: 'requests',
                        element: (<ExpensesMgmtRoute section="queue">
                <Suspense fallback={<LazyFallback />}><ExpensesRequestsPage /></Suspense>
              </ExpensesMgmtRoute>),
                    },
                    {
                        path: 'report',
                        element: (<ExpensesMgmtRoute>
                <Suspense fallback={<LazyFallback />}><ExpensesReportPage /></Suspense>
              </ExpensesMgmtRoute>),
                    },
                    {
                        path: 'clients',
                        element: <Suspense fallback={<LazyFallback />}><ClientExpensesPage /></Suspense>,
                    },
                    {
                        path: 'partners',
                        element: (<ExpensesMgmtRoute section="shared">
                <Suspense fallback={<LazyFallback />}><PartnerExpensesPage /></Suspense>
              </ExpensesMgmtRoute>),
                    },
                    {
                        path: 'cash',
                        element: <Suspense fallback={<LazyFallback />}><ExpensesCashPage /></Suspense>,
                    },
                    {
                        path: 'corporate-card',
                        element: (<ExpensesMgmtRoute section="shared">
                <Suspense fallback={<LazyFallback />}><CorporateCardExpensesPage /></Suspense>
              </ExpensesMgmtRoute>),
                    },
                    {
                        path: 'partners/report',
                        element: (<ExpensesMgmtRoute>
                <Suspense fallback={<LazyFallback />}><PartnerExpensesReportPage /></Suspense>
              </ExpensesMgmtRoute>),
                    },
                    { path: ':expenseId', element: <Suspense fallback={<LazyFallback />}><ExpensesPage /></Suspense> },
                ],
            },
            { path: routes.todo, element: withProtected(<EnsureTodoI18n fallback={<LazyFallback />}><TodoPage /></EnsureTodoI18n>) },
            { path: routes.rules, element: withProtected(<RulesPage />) },
            { path: routes.help, element: withProtected(<HelpPage />) },
            { path: routes.faq, element: withProtected(<FaqPage />) },
            { path: routes.outlookPair, element: withProtected(<OutlookPairPage />) },
            { path: routes.kostaDaily, element: withProtected(<KostaDailyPage />) },
            { path: routes.contacts, element: withProtected(<AdminOnlyModuleRoute>
                    <EnsureContactsI18n fallback={<LazyFallback />}><ContactsPage /></EnsureContactsI18n>
                  </AdminOnlyModuleRoute>) },
            { path: routes.internalCommunication, element: withProtected(<InternalCommunicationPage />) },
            { path: routes.itSecurity, element: withProtected(<ItSecurityAccessRoute>
                    <ItSecurityPage />
                  </ItSecurityAccessRoute>) },
            { path: routes.admin, element: withProtected(<AdminPage />, true) },
            { path: routes.userEdit, element: withProtected(<UserEditPage />, true) },
            { path: '*', element: <Navigate to={routes.home} replace/> },
        ],
    },
], (() => {
    const b = routerBasename();
    return b ? { basename: b } : {};
})());
export function AppRouter() {
    return <RouterProvider router={router}/>;
}

export { router };
