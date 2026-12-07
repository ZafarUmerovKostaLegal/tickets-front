import { apiFetch } from '@shared/api';
import { getApiBaseUrl, upgradeUrlToPageSecurity } from '@shared/config';
import type { ArchiveListing, EmailPreview } from '../lib/previewKinds';

const BASE = '/api/v1/files';
const MONITORING_TOKEN_HEADER = 'X-Monitoring-Token';
/** /stats answers 423 until the monitoring password is entered (or the token expired / the password changed). */
export const MONITORING_LOCKED_STATUS = 423;

export type AccessLevel = 'none' | 'read' | 'edit' | 'manage';
export type AclLevel = 'read' | 'edit' | 'manage' | 'deny';
export type FileKind = 'pdf' | 'doc' | 'sheet' | 'slides' | 'email' | 'image' | 'archive' | 'text' | 'file';

export type MatterRow = {
    id: string;
    clientId: string;
    name: string;
    code: string;
    closed: boolean;
    level: AccessLevel;
    mine: boolean;
    provisioned: boolean;
    documents: number;
    favorite: boolean;
};

export type ClientRow = {
    id: string;
    name: string;
    archived: boolean;
    favorite: boolean;
    matters: MatterRow[];
};

export type RequestableMatter = {
    matterId: string;
    matterName: string;
    matterCode: string;
    clientName: string;
};

export type DirectoryStats = {
    clients: number;
    matters: number;
    archivedClients: number;
    closedMatters: number;
    visibleClients: number;
    visibleMatters: number;
};

export type ClientsResponse = {
    viewer: { userId: number; name: string; canManage: boolean; superAdmin?: boolean };
    clients: ClientRow[];
    requestable: RequestableMatter[];
    stats?: DirectoryStats;
};

export type DocumentRow = {
    id: string;
    docNumber: string;
    name: string;
    access?: DocumentAccessInfo;
    kind: FileKind;
    docType: string;
    description: string;
    version: number;
    sizeBytes: number;
    contentType: string;
    folderId: string | null;
    matterId: string;
    matterName: string;
    matterCode: string;
    clientId: string;
    clientName: string;
    createdAt: string | null;
    createdBy: string;
    updatedAt: string | null;
    updatedBy: string;
    checkedOutById: number | null;
    checkedOutBy: string | null;
    checkedOutAt: string | null;
    favorite: boolean;
    lastActivityAt?: string | null;
};

export type UploadStatus = 'created' | 'version' | 'unchanged' | 'exists' | 'duplicate';

export type UploadResponse = {
    documents: DocumentRow[];
    results?: Array<{ status: UploadStatus; document: DocumentRow }>;
};

export type DuplicateGroup = {
    reason: 'content' | 'message';
    key: string;
    documents: Array<DocumentRow & { folderPath: Array<{ id: string; name: string }> }>;
};

export type FolderRow = {
    id: string;
    parentId: string | null;
    name: string;
    documents: number;
    createdAt: string | null;
    favorite: boolean;
    access?: FolderAccessInfo;
};

export type FolderAccessLevel = 'own' | 'read' | 'edit' | 'deny';

export type DocumentAccessInfo = {
    restricted: boolean;
    entries: number;
    mine: boolean;
    level: FolderAccessLevel;
};

export type DocumentAccessMember = {
    userId: number;
    name: string;
    position: string;
    partner: boolean;
    owner: boolean;
    matterLevel: string;
    entry: FolderAccessEntry | null;
    viaFolder: FolderAccessLevel | null;
    effective: 'owner' | 'read' | 'edit' | 'deny' | 'own' | 'none';
};

export type DocumentAccessResponse = {
    document: { id: string; name: string; folderId: string | null; folderName: string; createdBy: string; createdById: number; restricted: boolean };
    matter: { id: string; name: string; code: string };
    members: DocumentAccessMember[];
};

export type SecurityDocument = {
    id: string;
    name: string;
    folderId: string | null;
    createdBy: string;
    restricted: boolean;
    entries: number;
    deny: number;
    temporary: number;
};

export type FolderAccessInfo = {
    level: FolderAccessLevel | null;
    entries: number;
    inherit: boolean;
};

export type FolderAccessEntry = {
    level: FolderAccessLevel;
    effective: FolderAccessLevel | null;
    note: string;
    until: string | null;
    suspendedUntil: string | null;
    grantedBy: string;
    grantedAt: string | null;
};

export type FolderAccessMember = {
    userId: number;
    name: string;
    position: string;
    partner: boolean;
    matterLevel: string;
    source: 'timeTracking' | 'acl' | 'both' | 'folder';
    entry: FolderAccessEntry | null;
    inherited: { level: FolderAccessLevel; folderId: string; folderName: string } | null;
    effective: FolderAccessLevel | null;
    files?: Record<string, 'read' | 'edit'>;
    fileRules?: Record<string, FolderAccessLevel>;
};

export type FolderAccessDocument = {
    id: string;
    name: string;
    kind: FileKind;
    createdById: number;
    createdBy: string;
    restricted: boolean;
};

export type FolderAccessResponse = {
    folder: { id: string; name: string; parentId: string | null; inherit: boolean; path: Crumb[] };
    matter: { id: string; name: string; code: string };
    members: FolderAccessMember[];
    documents?: FolderAccessDocument[];
};

export type FolderAccessInput = {
    userId: number;
    userName: string;
    level: FolderAccessLevel;
    note?: string;
    until?: string | null;
    suspendedUntil?: string | null;
};

export type Crumb = { id: string; name: string };

export type MailRule = {
    id: string;
    scope: 'personal' | 'shared';
    match: string;
    subject?: string;
    matterId: string;
    matterName: string;
    matterCode: string;
    clientId: string;
    clientName: string;
    folderId: string | null;
    folderPath: string;
    enabled: boolean;
    hits: number;
    lastHitAt: string | null;
    ownerName: string;
    mine: boolean;
    canEdit: boolean;
    createdAt: string | null;
};

export type MailboxStatus = {
    email: string;
    enabled: boolean;
    since: string | null;
    filedTotal: number;
    lastRunAt: string | null;
    lastFiledAt: string | null;
    lastError: string | null;
};

export type MailRulesResponse = {
    rules: MailRule[];
    mailbox: MailboxStatus | null;
    canShare: boolean;
    serverReady: boolean;
};

export type AddinClient = {
    clientId: string;
    userId: number;
    userName: string;
    host: 'outlook' | 'word' | 'excel' | 'powerpoint' | 'unknown';
    platform: 'windows' | 'mac' | 'web' | 'ios' | 'android' | 'unknown';
    officeVersion: string;
    addinVersion: string;
    authMethod: 'token' | 'cookie' | 'sso' | 'dialog' | 'unknown';
    ssoStatus: 'ok' | 'unsupported' | 'failed' | 'consent' | 'unknown';
    ssoError: string;
    ip: string;
    firstSeen: string | null;
    lastSeen: string | null;
    online: boolean;
};

export type AddinSigninFailure = {
    id: number;
    clientId: string;
    email: string;
    host: AddinClient['host'];
    platform: AddinClient['platform'];
    officeVersion: string;
    addinVersion: string;
    error: string;
    ip: string;
    at: string | null;
};

export type AddinClientsResponse = {
    clients: AddinClient[];
    failures?: AddinSigninFailure[];
    summary: { online: number; onlineUsers: number; users: number; installs: number; ssoProblems: number; signinFailures: number };
};

export type BrowseResponse = {
    matter: { id: string; name: string; code: string; closed: boolean; level: AccessLevel; favorite: boolean };
    client: { id: string; name: string };
    folderId: string | null;
    path: Crumb[];
    folders: FolderRow[];
    documents: DocumentRow[];
};

export type VersionRow = {
    version: number;
    name: string;
    sizeBytes: number;
    comment: string;
    createdBy: string;
    createdAt: string | null;
};

export type AuditRow = {
    id: string;
    at: string | null;
    userId: number;
    userName: string;
    action: string;
    matterId: string;
    matterName: string;
    targetKind: string;
    targetId: string;
    targetName: string;
    detail: string;
};

export type DocumentDetail = {
    document: DocumentRow;
    level: AccessLevel;
    canManageAccess?: boolean;
    path: Crumb[];
    versions: VersionRow[];
    activity: AuditRow[];
};

export type FavoritesResponse = {
    matters: Array<{ id: string; name: string; code: string; clientId: string; clientName: string; level: AccessLevel }>;
    folders: Array<{ id: string; name: string; matterId: string; matterName: string }>;
    documents: DocumentRow[];
};

export type TrashItem = {
    kind: 'folder' | 'document';
    id: string;
    name: string;
    matterId: string;
    matterName: string;
    clientName: string;
    deletedAt: string | null;
    deletedBy: string;
    canPurge: boolean;
    documents?: number;
    fileKind?: FileKind;
    sizeBytes?: number;
    storedBytes?: number;
    purgedAt?: string | null;
};

export type AccessRequest = {
    id: string;
    matterId: string;
    matterName: string;
    clientName: string;
    userId: number;
    userName: string;
    level: AccessLevel;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
    decidedBy: string;
    decidedAt: string | null;
    createdAt: string | null;
};

export type SecurityMember = {
    userId: number;
    name: string;
    position: string;
    source: 'timeTracking' | 'acl' | 'both';
    level: AclLevel;
    until?: string | null;
    suspendedUntil?: string | null;
    effective?: AclLevel | 'none';
    partner?: boolean;
};

export type SecurityFolder = {
    id: string;
    parentId: string | null;
    name: string;
    documents: number;
    inherit: boolean;
    entries: number;
    deny: number;
    temporary: number;
};

export type SecurityResponse = {
    matter: { id: string; name: string; code: string; clientName: string; closed?: boolean };
    effective: SecurityMember[];
    acl: Array<{
        userId: number;
        userName: string;
        level: AclLevel;
        note: string;
        grantedBy: string;
        grantedAt: string | null;
        until?: string | null;
        suspendedUntil?: string | null;
    }>;
    folders?: SecurityFolder[];
    documents?: SecurityDocument[];
    pendingRequests?: number;
};

export type SecuritySummary = {
    rules: number;
    walls: number;
    temporary: number;
    suspended: number;
    folderRules: number;
    folders: number;
    documents?: number;
    pending: number;
};

export type MatrixResponse = {
    client: { id: string; name: string };
    matters: Array<{ id: string; name: string; code: string; closed: boolean }>;
    users: Array<{ userId: number; name: string; position: string }>;
    cells: Record<string, AclLevel>;
    explicit: string[];
};

export type MatrixRule = {
    level: FolderAccessLevel;
    effective: FolderAccessLevel | null;
    until: string | null;
    suspendedUntil: string | null;
};

export type MatterAccessMatrix = {
    matter: { id: string; name: string; code: string; closed: boolean };
    folders: Array<{ id: string; parentId: string | null; name: string; inherit: boolean }>;
    documents: Array<{ id: string; folderId: string | null; name: string; kind: FileKind; createdById: number; createdBy: string; restricted: boolean }>;
    truncated: boolean;
    people: Array<{ userId: number; name: string; position: string; partner: boolean; matterLevel: string; source: string }>;
    folderRules: Record<string, MatrixRule>;
    folderCells: Record<string, 'own' | 'read' | 'edit' | 'deny'>;
    fileRules: Record<string, MatrixRule>;
};

export type StatsResponse = {
    documents: number;
    storedBytes: number;
    versions: number;
    checkedOut: number;
    inTrash: number;
    trashBytes?: number;
    pendingRequests: number;
    uploadsWeek: number;
    downloadsDay: number;
    deniedDay: number;
    activeUsers: Array<{ userId: number; name: string; events: number }>;
    activeMatters: Array<{ matterId: string; name: string; events: number }>;
    topDownloaders: Array<{ userId: number; name: string; downloads: number }>;
    recentDenied: AuditRow[];
    uniqueBytes?: number;
    disk?: {
        totalBytes: number;
        usedBytes: number;
        freeBytes: number;
        reserveBytes: number;
        usedPercent: number;
        level: 'ok' | 'warning' | 'critical';
        warnPercent: number;
        criticalPercent: number;
    };
    tree?: {
        root: string;
        matters: number;
        files: number;
        pending: number;
        errors: number;
        lastError: string;
        lastSyncAt: string | null;
        lastFullSyncAt: string | null;
    };
};

export class FilesApiError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'FilesApiError';
        this.status = status;
    }
}

async function fail(response: Response): Promise<never> {
    let message = `HTTP ${response.status}`;
    try {
        const body = await response.json() as { detail?: unknown };
        if (typeof body.detail === 'string' && body.detail.trim())
            message = body.detail;
    }
    catch {
    }
    throw new FilesApiError(response.status, message);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await apiFetch(`${BASE}${path}`, init);
    if (!response.ok)
        await fail(response);
    return await response.json() as T;
}

function json(method: string, body: unknown): RequestInit {
    return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function query(params: Record<string, string | number | boolean | null | undefined>): string {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === null || value === undefined || value === '' || value === false)
            continue;
        qs.set(key, String(value));
    }
    const text = qs.toString();
    return text ? `?${text}` : '';
}

export const filesApi = {
    clients: () => request<ClientsResponse>('/clients'),
    browse: (matterId: string, folderId: string | null) =>
        request<BrowseResponse>(`/matters/${encodeURIComponent(matterId)}/browse${query({ folderId })}`),
    createFolder: (matterId: string, name: string, parentId: string | null) =>
        request<{ id: string }>(`/matters/${encodeURIComponent(matterId)}/folders`, json('POST', { name, parentId })),
    updateFolder: (folderId: string, patch: { name?: string; parentId?: string; moveToRoot?: boolean }) =>
        request<{ id: string }>(`/folders/${encodeURIComponent(folderId)}`, json('PATCH', patch)),
    deleteFolder: (folderId: string) => request<{ ok: true }>(`/folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' }),
    organizeMail: (matterId: string, folderId: string) =>
        request<{ moved: number; folders: string[]; subjects: number }>(`/matters/${encodeURIComponent(matterId)}/mail/organize`, json('POST', { folderId })),
    upload: (matterId: string, folderId: string | null, files: File[], comment = '', options: { allowDuplicate?: boolean } = {}) => {
        const body = new FormData();
        for (const file of files)
            body.append('files', file);
        if (folderId)
            body.append('folderId', folderId);
        if (comment)
            body.append('comment', comment);
        if (options.allowDuplicate)
            body.append('allowDuplicate', 'true');
        return request<UploadResponse>(`/matters/${encodeURIComponent(matterId)}/documents`, { method: 'POST', body });
    },
    duplicates: (matterId: string) =>
        request<{ groups: DuplicateGroup[]; total: number }>(`/matters/${encodeURIComponent(matterId)}/duplicates`),
    document: (documentId: string) => request<DocumentDetail>(`/documents/${encodeURIComponent(documentId)}`),
    updateDocument: (documentId: string, patch: { name?: string; docType?: string; description?: string; folderId?: string; moveToRoot?: boolean }) =>
        request<{ document: DocumentRow }>(`/documents/${encodeURIComponent(documentId)}`, json('PATCH', patch)),
    checkout: (documentId: string) =>
        request<{ document: DocumentRow }>(`/documents/${encodeURIComponent(documentId)}/checkout`, { method: 'POST' }),
    checkin: (documentId: string, file: File | null, comment: string) => {
        const body = new FormData();
        if (file)
            body.append('file', file);
        body.append('comment', comment);
        return request<{ document: DocumentRow }>(`/documents/${encodeURIComponent(documentId)}/checkin`, { method: 'POST', body });
    },
    discardCheckout: (documentId: string) =>
        request<{ document: DocumentRow }>(`/documents/${encodeURIComponent(documentId)}/discard-checkout`, { method: 'POST' }),
    restoreVersion: (documentId: string, version: number) =>
        request<{ document: DocumentRow }>(`/documents/${encodeURIComponent(documentId)}/versions/${version}/restore`, { method: 'POST' }),
    deleteDocument: (documentId: string) =>
        request<{ ok: true }>(`/documents/${encodeURIComponent(documentId)}`, { method: 'DELETE' }),
    contentBlob: async (documentId: string, options: { version?: number; inline?: boolean } = {}) => {
        const response = await apiFetch(`${BASE}/documents/${encodeURIComponent(documentId)}/content${query({ version: options.version, inline: options.inline })}`);
        if (!response.ok)
            await fail(response);
        return await response.blob();
    },
    link: async (documentId: string, options: { version?: number; inline?: boolean; entry?: number } = {}) => {
        const body = await request<{ url: string }>(`/documents/${encodeURIComponent(documentId)}/link${query({ version: options.version, inline: options.inline, entry: options.entry })}`, { method: 'POST' });
        return upgradeUrlToPageSecurity(`${getApiBaseUrl()}${body.url}`);
    },
    headBlob: async (documentId: string, bytes: number, version?: number) => {
        const response = await apiFetch(`${BASE}/documents/${encodeURIComponent(documentId)}/content${query({ version, inline: true })}`, { headers: { Range: `bytes=0-${bytes - 1}` }, skipGetDedupe: true });
        if (!response.ok)
            await fail(response);
        return (await response.blob()).slice(0, bytes);
    },
    archive: (documentId: string, version?: number) =>
        request<ArchiveListing>(`/documents/${encodeURIComponent(documentId)}/archive${query({ version })}`),
    archiveEntryBlob: async (documentId: string, index: number, version?: number) => {
        const response = await apiFetch(`${BASE}/documents/${encodeURIComponent(documentId)}/archive/${index}${query({ version, inline: true })}`);
        if (!response.ok)
            await fail(response);
        return await response.blob();
    },
    email: (documentId: string, version?: number) =>
        request<EmailPreview>(`/documents/${encodeURIComponent(documentId)}/email${query({ version })}`),
    saveEmailAttachment: (documentId: string, index: number, folderId?: string | null) =>
        request<{ status: UploadStatus | 'exists'; document: DocumentRow; folderId: string | null; folderPath?: string; savedBy?: string; visible?: boolean }>(
            `/documents/${encodeURIComponent(documentId)}/email/${index}/save`,
            json('POST', folderId === undefined ? {} : { folderId }),
        ),
    emailAttachmentBlob: async (documentId: string, index: number, version?: number) => {
        const response = await apiFetch(`${BASE}/documents/${encodeURIComponent(documentId)}/email/${index}${query({ version })}`);
        if (!response.ok)
            await fail(response);
        return await response.blob();
    },
    recent: () => request<{ documents: DocumentRow[] }>('/recent'),
    search: (params: { q?: string; clientId?: string; matterId?: string; kind?: string }) =>
        request<{ documents: DocumentRow[]; total: number }>(`/search${query(params)}`),
    favorites: () => request<FavoritesResponse>('/favorites'),
    addFavorite: (kind: 'client' | 'matter' | 'folder' | 'document', targetId: string, matterId = '') =>
        request<{ ok: true }>('/favorites', json('PUT', { kind, targetId, matterId })),
    removeFavorite: (kind: string, targetId: string) =>
        request<{ ok: true }>(`/favorites/${encodeURIComponent(kind)}/${encodeURIComponent(targetId)}`, { method: 'DELETE' }),
    trash: (archived = false) => request<{ items: TrashItem[] }>(archived ? '/trash?archived=true' : '/trash'),
    restoreTrash: (kind: string, id: string) =>
        request<{ ok: true }>(`/trash/${kind}/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
    eraseTrash: (kind: string, id: string) =>
        request<{ ok: true; documents: number; folders: number; bytes: number; diskBytes: number }>(`/trash/${kind}/${encodeURIComponent(id)}/erase`, { method: 'DELETE' }),
    purgeTrash: (kind: string, id: string) =>
        request<{ ok: true }>(`/trash/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    security: (matterId: string) => request<SecurityResponse>(`/matters/${encodeURIComponent(matterId)}/security`),
    securityOverview: () => request<{ matters: Record<string, SecuritySummary> }>('/security/overview'),
    setAcl: (matterId: string, body: {
        userId: number;
        userName: string;
        level: AclLevel;
        note?: string;
        until?: string | null;
        suspendedUntil?: string | null;
    }) =>
        request<unknown>(`/matters/${encodeURIComponent(matterId)}/security`, json('PUT', body)),
    removeAcl: (matterId: string, userId: number) =>
        request<unknown>(`/matters/${encodeURIComponent(matterId)}/security/${userId}`, { method: 'DELETE' }),
    folderAccess: (folderId: string) => request<FolderAccessResponse>(`/folders/${encodeURIComponent(folderId)}/access`),
    setFolderAccess: (folderId: string, body: FolderAccessInput) =>
        request<{ entry: FolderAccessEntry }>(`/folders/${encodeURIComponent(folderId)}/access`, json('PUT', body)),
    removeFolderAccess: (folderId: string, userId: number) =>
        request<unknown>(`/folders/${encodeURIComponent(folderId)}/access/${userId}`, { method: 'DELETE' }),
    documentAccess: (documentId: string) => request<DocumentAccessResponse>(`/documents/${encodeURIComponent(documentId)}/access`),
    setDocumentAccess: (documentId: string, body: FolderAccessInput) =>
        request<{ entry: FolderAccessEntry }>(`/documents/${encodeURIComponent(documentId)}/access`, json('PUT', body)),
    removeDocumentAccess: (documentId: string, userId: number) =>
        request<unknown>(`/documents/${encodeURIComponent(documentId)}/access/${userId}`, { method: 'DELETE' }),
    setDocumentRestricted: (documentId: string, restricted: boolean) =>
        request<{ restricted: boolean }>(`/documents/${encodeURIComponent(documentId)}/restricted`, json('PUT', { restricted })),
    setFolderInherit: (folderId: string, inherit: boolean) =>
        request<{ inherit: boolean }>(`/folders/${encodeURIComponent(folderId)}/inherit`, json('PUT', { inherit })),
    matrix: (clientId: string) => request<MatrixResponse>(`/matrix${query({ clientId })}`),
    matterAccessMatrix: (matterId: string) => request<MatterAccessMatrix>(`/matters/${encodeURIComponent(matterId)}/access-matrix`),
    requests: (status: 'pending' | 'all') => request<{ requests: AccessRequest[] }>(`/access-requests${query({ status })}`),
    createRequest: (body: { matterId: string; level: 'read' | 'edit'; reason: string }) =>
        request<{ request: AccessRequest }>('/access-requests', json('POST', body)),
    decideRequest: (id: string, approve: boolean, level?: string) =>
        request<{ request: AccessRequest }>(`/access-requests/${encodeURIComponent(id)}/decision`, json('POST', { approve, level })),
    audit: (params: { matterId?: string; userId?: number; action?: string; q?: string; limit?: number; offset?: number }) =>
        request<{ items: AuditRow[]; total: number }>(`/audit${query(params)}`),
    unlockMonitoring: (password: string) =>
        request<{ token: string; expiresAt: number }>('/stats/unlock', json('POST', { password })),
    stats: (monitoringToken: string) =>
        request<StatsResponse>('/stats', { headers: { [MONITORING_TOKEN_HEADER]: monitoringToken } }),
    rebuildTree: (monitoringToken: string) =>
        request<{ matters: number; files: number }>('/stats/tree/rebuild', { method: 'POST', headers: { [MONITORING_TOKEN_HEADER]: monitoringToken } }),
    mailRules: () => request<MailRulesResponse>('/mail/rules'),
    createMailRule: (body: { match: string; subject?: string; matterId: string; folderId?: string | null; scope: 'personal' | 'shared' }) =>
        request<{ rule: MailRule }>('/mail/rules', json('POST', body)),
    updateMailRule: (id: string, patch: { enabled?: boolean; match?: string; subject?: string; matterId?: string; folderId?: string | null; clearFolder?: boolean }) =>
        request<{ rule: MailRule }>(`/mail/rules/${encodeURIComponent(id)}`, json('PATCH', patch)),
    deleteMailRule: (id: string) => request<{ ok: true }>(`/mail/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    setAutofile: (enabled: boolean) => request<{ mailbox: MailboxStatus | null }>('/mail/autofile', json('PUT', { enabled })),
    addinClients: (days = 30) => request<AddinClientsResponse>(`/admin/addin-clients?days=${days}`),
    template: () => request<{ folders: string[]; canEdit: boolean }>('/settings/template'),
    saveTemplate: (folders: string[]) => request<{ folders: string[] }>('/settings/template', json('PUT', { folders })),
    resetTemplate: () => request<{ folders: string[] }>('/settings/template', { method: 'DELETE' }),
};

export function errorText(error: unknown, fallback: string): string {
    if (error instanceof FilesApiError)
        return error.message;
    return fallback;
}
