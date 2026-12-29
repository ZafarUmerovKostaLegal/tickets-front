export const routes = {
    login: '/',
    home: '/home',
    tickets: '/tickets',
    authCallback: '/auth/callback',
    ticketDetail: '/ticket/:uuid',
    attendance: '/attendance',
    vacationSchedule: '/vacation-schedule',
    inventory: '/inventory',
    inventoryQrSheet: '/inventory/qr',
    inventoryTag: '/inventory/tag/:code',
    timeTracking: '/time-tracking',
    timeTrackingNewProject: '/time-tracking/projects/new',
    timeTrackingReportPreview: '/time-tracking/reports/preview',
    timeTrackingInvoicePreview: '/time-tracking/invoices/preview',
    timeTrackingInvoiceCreate: '/time-tracking/invoices/new',
    timeTrackingInvoiceDetail: '/time-tracking/invoices/:invoiceId',
    todo: '/todo',
    admin: '/admin',
    userEdit: '/admin/user/:id',
    projectDetail: '/time-tracking/project/:id',
    timesheet: '/timesheet',
    expenses: '/expenses',
    expensesRequests: '/expenses/requests',
    expensesReport: '/expenses/report',
    expensesClients: '/expenses/clients',
    expensesPartners: '/expenses/partners',
    expensesCash: '/expenses/cash',
    expensesCorporateCard: '/expenses/corporate-card',
    expensesPartnersReport: '/expenses/partners/report',
    rules: '/rules',
    faq: '/faq',
    help: '/help',
    outlookPair: '/outlook-pair',
    callSchedule: '/call-schedule',
    correspondence: '/correspondence',
    correspondenceOutgoingCreate: '/correspondence/outgoing/new',
    correspondenceOutgoingPreview: '/correspondence/outgoing/preview',
    accounting: '/accounting',
    hr: '/hr',
    kostaLegalAi: '/kosta-legal-ai',
    legalHub: '/legal-hub',
    fileManager: '/files',
    dmsExplorer: '/files/explorer',
    legalHubMember: '/legal-hub/member/:memberId',
    legalHubMemberReports: '/legal-hub/member/:memberId/reports',
    legalHubMemberStats: '/legal-hub/member/:memberId/stats',
    kostaDaily: '/kosta-daily',
    contacts: '/contacts',
    internalCommunication: '/internal-communication',
    itSecurity: '/it-security',
} as const;
export function getLegalHubMemberUrl(memberId: number): string {
    return `/legal-hub/member/${memberId}`;
}
export function getLegalHubMemberReportsUrl(memberId: number): string {
    return `/legal-hub/member/${memberId}/reports`;
}
export function getLegalHubMemberStatsUrl(memberId: number): string {
    return `/legal-hub/member/${memberId}/stats`;
}
export function getTicketDetailUrl(uuid: string): string {
    return `/ticket/${uuid}`;
}
export function getUserEditUrl(id: number): string {
    return `/admin/user/${id}`;
}
export function getProjectDetailUrl(projectId: string, clientId?: string): string {
    const base = `/time-tracking/project/${encodeURIComponent(projectId)}`;
    return clientId ? `${base}?client=${encodeURIComponent(clientId)}` : base;
}
export function getTimeTrackingNewProjectUrl(clientId?: string | null): string {
    const base = routes.timeTrackingNewProject;
    if (clientId != null && String(clientId).trim() !== '')
        return `${base}?client=${encodeURIComponent(String(clientId).trim())}`;
    return base;
}
export function getExpensesOpenUrl(expenseId: string): string {
    return `/expenses/${encodeURIComponent(expenseId)}`;
}
export function getInvoiceCreateUrl(opts?: { resume?: boolean }): string {
    const base = routes.timeTrackingInvoiceCreate;
    if (opts?.resume)
        return `${base}?resume=1`;
    return base;
}
export function getProjectInvoiceCreateUrl(opts: { clientId: string; projectId: string; dateFrom: string; dateTo: string }): string {
    const params = new URLSearchParams({
        client: opts.clientId,
        project: opts.projectId,
        from: opts.dateFrom.slice(0, 10),
        to: opts.dateTo.slice(0, 10),
    });
    return `${routes.timeTrackingInvoiceCreate}?${params}`;
}
export function getInvoiceDetailUrl(invoiceId: string, opts?: { variant?: 'accounting' }): string {
    const base = `/time-tracking/invoices/${encodeURIComponent(invoiceId)}`;
    if (opts?.variant === 'accounting')
        return `${base}?variant=accounting`;
    return base;
}
export function getInvoicesListUrl(opts?: { variant?: 'accounting' }): string {
    if (opts?.variant === 'accounting')
        return routes.accounting;
    return `${routes.timeTracking}?tab=invoices`;
}

export function getCorrespondenceOutgoingUrl(): string {
    return `${routes.correspondence}?tab=outgoing`;
}
