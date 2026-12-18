import { addTransitionType, startTransition, useCallback, useEffect, useMemo, useRef, useState, ViewTransition, type ComponentType, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AppBackButton, NAV_TRANSITION_TYPE, SearchableSelect } from '@shared/ui';
import { useI18n } from '@shared/i18n';
import type { TranslationKey } from '@shared/i18n/translate';
import { matchesSearch, searchVariants } from '@shared/lib/keyboardLayout';
import { LegalHubMemberTasks } from './LegalHubMemberTasks';
import { LegalHubMyTasks, type MineTask } from './LegalHubMyTasks';
import { LegalHubTeamBoard, LegalHubUtilRail } from './LegalHubTeamBoard';
import { LegalHubMockProvider } from './legalHubMock';
import { HUB_TASKS, MOCK_DONE_IDS, tasksForMember } from './legalHubTasks';
import { LegalHubProjectMap } from './LegalHubProjectMap';
import { dayDelta, HeadActionsContext, legalHubSectionUrl, type LegalHubNavId } from './legalHubShared';
import { LegalHubChromeProvider } from './legalHubChrome';
import { LegalHubViewProvider, useLegalHubView } from './legalHubView';
import { folderSwatchClass, LegalHubProjectSettings } from './LegalHubProjectSettings';
import { fetchLegalHubBoard, saveLegalHubFolders } from './legalHubBoardApi';
import { mineTaskFromApi, listLegalHubTasks } from './legalHubTaskApi';
import { useLegalHubLive, useLegalHubLiveRefresh } from './legalHubLive';
import {
    buildSidebarEntries,
    clientGroupKey,
    EMPTY_PROJECT_DISPLAY,
    groupProjects,
    loadProjectDisplay,
    orderClientNames,
    reorderProjectDisplay,
    type ProjectDisplaySettings,
    type ProjectFolder,
} from './legalHubProjectDisplay';
import './LegalHubPage.css';
import './LegalHubTeamwork.css';
import { LegalHubDailyActivity } from './LegalHubDailyActivity';
import { LEGAL_HUB_ASSOCIATE_RANK } from './legalHubRank';
import './LegalHubBoard.css';
import './LegalHubSidebar.css';


const MINE_ITEMS: { id: 'myTasks' | 'reviewQueue'; labelKey: TranslationKey; icon: ComponentType }[] = [
    { id: 'myTasks', labelKey: 'legalHub.myTasks', icon: IconTasks },
    { id: 'reviewQueue', labelKey: 'legalHub.sideReview', icon: IconShield },
];

const DUO = { fill: 'currentColor', fillOpacity: 0.16, stroke: 'none' } as const;

function Svg({ children, width = 1.9 }: { children: ReactNode; width?: number }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {children}
        </svg>
    );
}

function IconTasks() {
    return (
        <Svg>
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" {...DUO} />
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
            <path d="m7.5 9 1.6 1.6L12 7.8" />
            <path d="M14.5 9.5h2.5" />
            <path d="m7.5 15 1.6 1.6L12 13.8" />
            <path d="M14.5 15.5h2.5" />
        </Svg>
    );
}

function IconShield() {
    return (
        <Svg>
            <circle cx="10.5" cy="10.5" r="6.5" {...DUO} />
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m20.5 20.5-5.2-5.2" />
            <path d="m7.8 10.6 1.8 1.8 3.4-3.6" />
        </Svg>
    );
}

function IconTeam() {
    return (
        <Svg>
            <circle cx="9" cy="8" r="3.2" {...DUO} />
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5" {...DUO} />
            <path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5" />
            <path d="M15.5 5.2a3 3 0 0 1 0 5.6" />
            <path d="M17.5 14.8c1.9.6 3.1 2.2 3.5 4.7" />
        </Svg>
    );
}

function IconMap() {
    return (
        <Svg>
            <circle cx="12" cy="12" r="8.5" {...DUO} />
            <circle cx="12" cy="12" r="8.5" />
            <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1Z" fill="currentColor" fillOpacity={0.35} />
            <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1Z" />
            <path d="M12 3.5v1.6M12 18.9v1.6M3.5 12h1.6M18.9 12h1.6" />
        </Svg>
    );
}

function IconDaily() {
    return (
        <Svg>
            <rect x="3.5" y="5" width="17" height="15" rx="2.5" {...DUO} />
            <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
            <path d="M3.5 9.5h17M8 3v4M16 3v4M8 13.5h3M8 16.5h6" />
        </Svg>
    );
}

function IconLock() {
    return (
        <Svg>
            <rect x="4.5" y="10.5" width="15" height="10" rx="3" {...DUO} />
            <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
            <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
            <path d="M12 14.5v2" />
        </Svg>
    );
}

function IconSliders() {
    return (
        <Svg>
            <path d="M5 4v4M5 12v8M12 4v10M12 18v2M19 4v2M19 10v10" />
            <circle cx="5" cy="10" r="2.2" {...DUO} />
            <circle cx="5" cy="10" r="2.2" />
            <circle cx="12" cy="16" r="2.2" {...DUO} />
            <circle cx="12" cy="16" r="2.2" />
            <circle cx="19" cy="8" r="2.2" {...DUO} />
            <circle cx="19" cy="8" r="2.2" />
        </Svg>
    );
}

function IconChevron({ open }: { open: boolean }) {
    return (
        <svg className={open ? 'is-open' : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
        </svg>
    );
}

function IconSearch() {
    return (
        <Svg width={2}>
            <circle cx="10.8" cy="10.8" r="6.3" {...DUO} />
            <circle cx="10.8" cy="10.8" r="6.3" />
            <path d="m20 20-4.6-4.6" />
        </Svg>
    );
}

function IconUtil() {
    return (
        <Svg>
            <path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5H12Z" {...DUO} />
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 3.5V12h8.5" />
        </Svg>
    );
}

function IconMenu() {
    return (
        <Svg width={2}>
            <path d="M4 7h16" />
            <path d="M4 12h10" />
            <path d="M4 17h16" />
        </Svg>
    );
}

function IconCollapse({ collapsed }: { collapsed: boolean }) {
    return (
        <Svg>
            <rect x="3.5" y="4" width="17" height="16" rx="3.5" />
            <path d="M9 4v16" />
            <path d="M3.5 7.5A3.5 3.5 0 0 1 7 4h2v16H7a3.5 3.5 0 0 1-3.5-3.5Z" {...DUO} />
            {collapsed ? <path d="m13.5 9.5 2.5 2.5-2.5 2.5" /> : <path d="m16 9.5-2.5 2.5 2.5 2.5" />}
        </Svg>
    );
}

function IconPin({ docked }: { docked: boolean }) {
    return (
        <Svg>
            <path d="M14.5 3.5 20.5 9.5" />
            <path d="m15.8 4.8-4.6 4.1-3.7.4-1.2 1.2 7.2 7.2 1.2-1.2.4-3.7 4.1-4.6" fill="currentColor" fillOpacity={docked ? 0.9 : 0.16} />
            <path d="m15.8 4.8-4.6 4.1-3.7.4-1.2 1.2 7.2 7.2 1.2-1.2.4-3.7 4.1-4.6" />
            <path d="m9.6 14.4-5.6 5.6" />
        </Svg>
    );
}

const SIDEBAR_COLLAPSED_KEY = 'lh-sidebar-collapsed';
const TASKS_REFRESH_MS = 60_000;
const TASKS_RECONCILE_MS = 1_200;
const SIDEBAR_DOCKED_KEY = 'lh-sidebar-docked';
const SIDE_PIN_KEY = 'lh-sidebar-pin-top';

function readDocked(): boolean {
    try {
        return localStorage.getItem(SIDEBAR_DOCKED_KEY) === '1';
    }
    catch {
        return false;
    }
}

function clampPinTop(top: number, height = window.innerHeight): number {
    return Math.min(Math.max(top, 36), Math.max(36, height - 36));
}

function readPinTop(): number {
    const fallback = window.innerHeight / 2;
    try {
        const raw = Number(localStorage.getItem(SIDE_PIN_KEY));
        if (Number.isFinite(raw))
            return clampPinTop(raw);
    }
    catch {
    }
    return fallback;
}

const SECTION_HINT: Record<LegalHubNavId, TranslationKey> = {
    myTasks: 'legalHub.myTasksHint',
    reviewQueue: 'legalHub.queueHint',
    projects: 'legalHub.projectsHint',
    allTeam: 'legalHub.teamHint',
    daily: 'legalHub.dailyHint',
};

function parseSection(value: unknown): LegalHubNavId | null {
    if (value === 'myTasks' || value === 'reviewQueue' || value === 'projects' || value === 'allTeam' || value === 'daily')
        return value;
    return null;
}

function sectionFromState(state: unknown): LegalHubNavId | null {
    if (state == null || typeof state !== 'object' || !('section' in state))
        return null;
    return parseSection((state as { section?: unknown }).section);
}

function LegalHubPageBody() {
    const { t } = useI18n();
    const { people, memberIds, projects, userId, viewAs, setViewAsId, me } = useLegalHubView();
    const canSeeDaily = me != null && me.rank <= LEGAL_HUB_ASSOCIATE_RANK;
    const actorId = viewAs?.id ?? userId;
    const canOpenProject = useCallback((id: string) => {
        const project = projects.find((row) => row.id === id);
        return project != null && actorId != null && project.accessIds.includes(actorId);
    }, [actorId, projects]);
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { memberId: memberIdParam } = useParams();
    const memberId = memberIdParam != null && /^\d+$/.test(memberIdParam) ? Number(memberIdParam) : null;
    const onMemberPage = memberIdParam != null;
    const section: LegalHubNavId = parseSection(searchParams.get('view')) ?? sectionFromState(location.state) ?? 'myTasks';
    const projectParam = searchParams.get('project');
    const requestedProject = section === 'projects' && projectParam
        ? projects.find((project) => project.id === projectParam) ?? null
        : null;
    const openProject = requestedProject != null && canOpenProject(requestedProject.id) ? requestedProject : null;
    const openProjectId = openProject?.id ?? null;
    const [teamView, setTeamView] = useState<'cards' | 'details'>('cards');
    const [hubTasks, setHubTasks] = useState<MineTask[]>([]);
    const [tasksLoading, setTasksLoading] = useState(true);
    const loadTasks = useRef<() => void>(() => {});
    useEffect(() => {
        let cancelled = false;
        let inFlight = false;
        let again = false;
        const load = () => {
            if (inFlight) {
                again = true;
                return;
            }
            inFlight = true;
            void listLegalHubTasks().then((items) => {
                if (!cancelled && items)
                    setHubTasks(items);
            }).finally(() => {
                inFlight = false;
                if (!cancelled)
                    setTasksLoading(false);
                if (again && !cancelled) {
                    again = false;
                    load();
                }
            });
        };
        loadTasks.current = load;
        load();
        const refresh = () => {
            if (document.visibilityState === 'visible')
                load();
        };
        const timer = window.setInterval(refresh, TASKS_REFRESH_MS);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            cancelled = true;
            loadTasks.current = () => {};
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    useLegalHubLive((event) => {
        if (event.topic !== 'legal_hub')
            return;
        if (event.change === 'removed') {
            setHubTasks((current) => current.filter((task) => task.id !== event.taskId));
            return;
        }
        const fresh = event.item ? mineTaskFromApi(event.item as Parameters<typeof mineTaskFromApi>[0]) : null;
        if (fresh) {
            setHubTasks((current) => {
                const index = current.findIndex((task) => task.id === fresh.id);
                if (index < 0)
                    return [fresh, ...current];
                const next = current.slice();
                next[index] = { ...current[index], ...fresh };
                return next;
            });
        }
    });
    useLegalHubLiveRefresh(() => loadTasks.current(), TASKS_RECONCILE_MS, (event) => event.topic === 'resync' || (event.change !== 'removed' && !event.item));
    const [projectDisplay, setProjectDisplay] = useState<ProjectDisplaySettings>(EMPTY_PROJECT_DISPLAY);
    const [displayOpen, setDisplayOpen] = useState(false);
    const displayPhase = useRef<'boot' | 'ready'>('boot');
    const savedFolders = useRef('');
    const pendingFolders = useRef<(() => void) | null>(null);
    const [query, setQuery] = useState('');
    const [projectQuery, setProjectQuery] = useState('');
    const [openClients, setOpenClients] = useState<Set<string>>(() => new Set());
    const [sideMenu, setSideMenu] = useState<
        | { kind: 'client'; x: number; y: number; name: string; archived: boolean }
        | { kind: 'project'; x: number; y: number; id: string; name: string; archived: boolean }
        | null
    >(null);
    const sideDrag = useRef<{ parent: string; key: string } | null>(null);
    const [sideDrop, setSideDrop] = useState<string | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [sideDocked, setSideDocked] = useState(readDocked);
    const [sidePinned, setSidePinned] = useState(readDocked);
    const [pinTop, setPinTop] = useState(readPinTop);
    const [pinDragging, setPinDragging] = useState(false);
    const pinTopLive = useRef(pinTop);
    const pinDrag = useRef<{ y: number; top: number } | null>(null);
    const pinMoved = useRef(false);
    const [utilOpen, setUtilOpen] = useState(false);
    const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
    const [sideCollapsed, setSideCollapsed] = useState(() => {
        try {
            return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
        }
        catch {
            return false;
        }
    });
    const changeTeamView = useCallback((next: 'cards' | 'details') => {
        setTeamView(next);
        if (next === 'details')
            setUtilOpen(false);
    }, []);
    const toggleSide = useCallback(() => {
        setSideCollapsed((collapsed) => {
            const next = !collapsed;
            try {
                localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
            }
            catch {
            }
            return next;
        });
    }, []);
    const navSection: LegalHubNavId = onMemberPage ? 'allTeam' : section;
    const sectionTitle: TranslationKey = navSection === 'reviewQueue'
        ? 'legalHub.reviewQueue'
        : navSection === 'projects'
            ? 'legalHub.projects'
            : navSection === 'allTeam'
                ? 'legalHub.allTeam'
                : navSection === 'daily'
                    ? 'legalHub.daily'
                : 'legalHub.myTasks';
    const viewedTasks = useMemo(
        () => (viewAs == null ? null : tasksForMember(viewAs.id, memberIds)),
        [viewAs, memberIds],
    );
    const boardTasks = viewedTasks ?? HUB_TASKS;
    const openTasks = useMemo(
        () => boardTasks.filter((task) => !MOCK_DONE_IDS.includes(task.id)),
        [boardTasks],
    );
    useEffect(() => {
        let cancelled = false;
        displayPhase.current = 'boot';
        const local = loadProjectDisplay(userId);
        setProjectDisplay(local);
        void (async () => {
            const remote = await fetchLegalHubBoard();
            if (cancelled)
                return;
            if (remote != null && userId != null) {
                const serverEmpty = !remote.folders.hideLocked && remote.folders.folders.length === 0 && remote.folders.sidebarOrder.length === 0 && remote.folders.archivedClients.length === 0 && remote.folders.archivedProjects.length === 0;
                const localHas = local.hideLocked || local.folders.length > 0 || local.sidebarOrder.length > 0 || local.archivedClients.length > 0 || local.archivedProjects.length > 0;
                const localJson = JSON.stringify(local);
                if (serverEmpty && localHas) {
                    savedFolders.current = localJson;
                    void saveLegalHubFolders(userId, local);
                }
                else {
                    savedFolders.current = JSON.stringify(remote.folders);
                    setProjectDisplay((current) => JSON.stringify(current) === localJson ? remote.folders : current);
                }
            }
            displayPhase.current = 'ready';
        })();
        return () => {
            cancelled = true;
        };
    }, [userId]);
    useEffect(() => {
        if (displayPhase.current !== 'ready' || userId == null)
            return undefined;
        const json = JSON.stringify(projectDisplay);
        if (json === savedFolders.current)
            return undefined;
        pendingFolders.current = () => {
            pendingFolders.current = null;
            if (savedFolders.current === json)
                return;
            savedFolders.current = json;
            void saveLegalHubFolders(userId, projectDisplay);
        };
        const handle = window.setTimeout(() => pendingFolders.current?.(), 400);
        return () => window.clearTimeout(handle);
    }, [projectDisplay, userId]);
    useEffect(() => () => pendingFolders.current?.(), []);
    const visibleProjects = useMemo(() => {
        const needle = projectQuery.trim().toLowerCase();
        const rows = projectDisplay.hideLocked ? projects.filter((project) => canOpenProject(project.id)) : projects;
        if (!needle)
            return rows;
        const terms = searchVariants(needle);
        return rows.filter((project) => matchesSearch(`${project.name} ${project.client}`, terms));
    }, [canOpenProject, projectDisplay.hideLocked, projectQuery, projects]);
    const projectGroups = useMemo(
        () => groupProjects(visibleProjects, projectDisplay.folders),
        [projectDisplay.folders, visibleProjects],
    );
    const archivedNames = useMemo(
        () => new Set(projectDisplay.archivedClients.map((name) => name.trim().toLowerCase())),
        [projectDisplay.archivedClients],
    );
    const archivedProjectIds = useMemo(
        () => new Set(projectDisplay.archivedProjects),
        [projectDisplay.archivedProjects],
    );
    const isProjectArchived = useCallback((project: { id: string; client: string }) => {
        return archivedProjectIds.has(project.id) || archivedNames.has(project.client.trim().toLowerCase());
    }, [archivedNames, archivedProjectIds]);
    const activeProjects = useMemo(
        () => visibleProjects.filter((project) => !isProjectArchived(project)),
        [isProjectArchived, visibleProjects],
    );
    const archivedProjects = useMemo(
        () => visibleProjects.filter((project) => isProjectArchived(project)),
        [isProjectArchived, visibleProjects],
    );
    const sidebarEntries = useMemo(
        () => buildSidebarEntries(activeProjects, projectDisplay),
        [activeProjects, projectDisplay],
    );
    const reorderSidebar = useCallback((parent: string, fromKey: string, toKey: string) => {
        setProjectDisplay((current) => reorderProjectDisplay(current, activeProjects, parent, fromKey, toKey));
    }, [activeProjects]);
    const toggleClient = useCallback((key: string) => {
        setOpenClients((current) => {
            const next = new Set(current);
            if (next.has(key))
                next.delete(key);
            else
                next.add(key);
            return next;
        });
    }, []);
    const setClientArchived = useCallback((name: string, archived: boolean) => {
        const key = name.trim().toLowerCase();
        setProjectDisplay((current) => ({
            ...current,
            archivedClients: archived
                ? [...current.archivedClients.filter((item) => item.trim().toLowerCase() !== key), name.trim()]
                : current.archivedClients.filter((item) => item.trim().toLowerCase() !== key),
        }));
        setSideMenu(null);
    }, []);
    const setProjectArchived = useCallback((id: string, archived: boolean) => {
        setProjectDisplay((current) => {
            const project = projects.find((row) => row.id === id);
            if (!archived && project != null) {
                const clientKey = project.client.trim().toLowerCase();
                const clientArchived = current.archivedClients.some((name) => name.trim().toLowerCase() === clientKey);
                if (clientArchived) {
                    const siblings = projects
                        .filter((row) => row.client.trim().toLowerCase() === clientKey && row.id !== id)
                        .map((row) => row.id);
                    return {
                        ...current,
                        archivedClients: current.archivedClients.filter((name) => name.trim().toLowerCase() !== clientKey),
                        archivedProjects: [...new Set([
                            ...current.archivedProjects.filter((item) => item !== id),
                            ...siblings,
                        ])],
                    };
                }
            }
            return {
                ...current,
                archivedProjects: archived
                    ? [...current.archivedProjects.filter((item) => item !== id), id]
                    : current.archivedProjects.filter((item) => item !== id),
            };
        });
        setSideMenu(null);
    }, [projects]);
    const persistDocked = useCallback((next: boolean) => {
        setSideDocked(next);
        try {
            localStorage.setItem(SIDEBAR_DOCKED_KEY, next ? '1' : '0');
        }
        catch {
        }
    }, []);
    useEffect(() => {
        if (sideMenu == null)
            return undefined;
        const close = () => setSideMenu(null);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape')
                setSideMenu(null);
        };
        window.addEventListener('mousedown', close);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', close);
            window.removeEventListener('keydown', onKey);
        };
    }, [sideMenu]);
    const toggleFolder = useCallback((folder: ProjectFolder) => {
        setProjectDisplay((current) => ({
            ...current,
            folders: current.folders.map((item) => item.id === folder.id ? { ...item, collapsed: !item.collapsed } : item),
        }));
    }, []);
    const lateCount = openTasks.filter((task) => dayDelta(task.clientOn) < 0).length;
    const reviewCount = boardTasks.filter((task) => task.status === 'associate' || task.status === 'partner' || task.status === 'changes').length;
    const memberOptions = useMemo(
        () => [
            { id: '', name: t('legalHub.viewAsMe'), code: '' },
            ...people.map((person) => ({
                id: String(person.id),
                name: person.position ? `${person.name} · ${person.position}` : person.name,
                code: person.code,
            })),
        ],
        [people, t],
    );
    const showUtil = section === 'allTeam' && teamView === 'cards' && !onMemberPage;
    const choosePerson = useCallback((raw: string) => {
        const next = raw === '' ? null : Number(raw);
        setViewAsId(next != null && Number.isFinite(next) ? next : null);
        if (!onMemberPage)
            return;
        navigate(legalHubSectionUrl('myTasks'));
    }, [navigate, onMemberPage, setViewAsId]);

    const dismissSide = useCallback(() => {
        setMenuOpen(false);
        if (!sideDocked)
            setSidePinned(false);
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest('.lh-side-dock'))
            active.blur();
    }, [sideDocked]);
    const sideOpen = sideDocked || sidePinned;
    const toggleSidePin = useCallback(() => {
        if (sideDocked) {
            persistDocked(false);
            setSidePinned(false);
            return;
        }
        setSidePinned((pinned) => !pinned);
    }, [persistDocked, sideDocked]);
    const toggleSideDock = useCallback(() => {
        const next = !sideDocked;
        persistDocked(next);
        if (next)
            setSidePinned(true);
    }, [persistDocked, sideDocked]);
    useEffect(() => {
        const onResize = () => setPinTop((top) => clampPinTop(top));
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    const closeMenu = useCallback(() => setMenuOpen(false), []);
    const openMenu = useCallback(() => {
        setUtilOpen(false);
        setMenuOpen((open) => !open);
    }, []);
    const openSection = useCallback((id: LegalHubNavId) => {
        dismissSide();
        if (onMemberPage) {
            navigate(legalHubSectionUrl(id));
            return;
        }
        if (id === section && openProjectId == null)
            return;
        startTransition(() => {
            addTransitionType(NAV_TRANSITION_TYPE);
            navigate(legalHubSectionUrl(id));
        });
    }, [dismissSide, navigate, onMemberPage, openProjectId, section]);
    const openMatter = useCallback((id: string) => {
        if (!canOpenProject(id))
            return;
        dismissSide();
        const projectId = encodeURIComponent(id);
        if (onMemberPage) {
            navigate(`${legalHubSectionUrl('projects')}&project=${projectId}`);
            return;
        }
        const next = new URLSearchParams(searchParams);
        next.set('view', 'projects');
        next.set('project', id);
        startTransition(() => {
            addTransitionType(NAV_TRANSITION_TYPE);
            setSearchParams(next);
        });
    }, [canOpenProject, dismissSide, navigate, onMemberPage, searchParams, setSearchParams]);
    const closeProject = useCallback(() => {
        const next = new URLSearchParams(searchParams);
        next.set('view', 'projects');
        next.delete('project');
        setSearchParams(next);
    }, [searchParams, setSearchParams]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMenuOpen(false);
                setUtilOpen(false);
                return;
            }
            if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey)
                return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable
                    || target.tagName === 'INPUT'
                    || target.tagName === 'TEXTAREA'
                    || target.tagName === 'SELECT')
            )
                return;
            event.preventDefault();
            document.querySelector<HTMLInputElement>('.lh-top__search-input')?.focus();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <div className={`lh-page${menuOpen ? ' lh-page--menu-open' : ''}${sideCollapsed ? ' lh-page--side-collapsed' : ''}${sideOpen ? ' lh-page--side-open' : ''}`}>
            {menuOpen ? (
                <button
                    type="button"
                    className="lh-page__backdrop"
                    aria-label={t('legalHub.closeMenu')}
                    onClick={closeMenu}
                />
            ) : null}
            {createPortal(
                <>
                    <button
                        type="button"
                        className={`lh-side-pin${sideOpen ? ' is-open' : ''}${sideCollapsed ? ' is-collapsed' : ''}${sideDocked ? ' is-docked' : ''}${pinDragging ? ' is-dragging' : ''}`}
                        style={{ top: pinTop }}
                        aria-expanded={sideOpen}
                        aria-label={sideDocked ? t('legalHub.unpinSidebar') : sideOpen ? t('legalHub.closeMenu') : t('legalHub.openMenu')}
                        title={sideDocked ? t('legalHub.unpinSidebar') : sideOpen ? t('legalHub.closeMenu') : t('legalHub.openMenu')}
                        onPointerDown={(event) => {
                            if (event.button !== 0)
                                return;
                            event.currentTarget.setPointerCapture(event.pointerId);
                            pinDrag.current = { y: event.clientY, top: pinTop };
                            pinMoved.current = false;
                            setPinDragging(true);
                        }}
                        onPointerMove={(event) => {
                            const drag = pinDrag.current;
                            if (drag == null)
                                return;
                            const next = clampPinTop(drag.top + (event.clientY - drag.y));
                            if (Math.abs(event.clientY - drag.y) > 4)
                                pinMoved.current = true;
                            pinTopLive.current = next;
                            setPinTop(next);
                        }}
                        onPointerUp={() => {
                            if (pinDrag.current == null)
                                return;
                            pinDrag.current = null;
                            setPinDragging(false);
                            if (!pinMoved.current)
                                return;
                            try {
                                localStorage.setItem(SIDE_PIN_KEY, String(pinTopLive.current));
                            }
                            catch {
                            }
                            window.setTimeout(() => {
                                pinMoved.current = false;
                            }, 0);
                        }}
                        onPointerCancel={() => {
                            pinDrag.current = null;
                            setPinDragging(false);
                        }}
                        onClick={() => {
                            if (pinMoved.current) {
                                pinMoved.current = false;
                                return;
                            }
                            toggleSidePin();
                        }}
                    >
                        <IconCollapse collapsed={!sideOpen} />
                    </button>
                    <div
                        className={`lh-side-dock${sideCollapsed ? ' is-collapsed' : ''}${menuOpen ? ' is-menu' : ''}${sideOpen ? ' is-open' : ''}`}
                        onClickCapture={(event) => {
                            const target = event.target;
                            if (!(target instanceof Element))
                                return;
                            if (target.closest('input, textarea, [data-side-keep]'))
                                return;
                            if (target.closest('button, a'))
                                dismissSide();
                        }}
                    >
                        <aside className="lh-side" aria-label={t('legalHub.navAria')}>
                            <div className="lh-side__head">
                                <span data-side-keep="">
                                    <AppBackButton iconOnly className="lh-side__back" />
                                </span>
                                <span className="lh-side__brand">
                                    <b>{t('nav.legalHub')}</b>
                                    <small>Kosta Legal</small>
                                </span>
                            </div>
                            <nav className="lh-side__nav">
                                <div>
                                    <p className="lh-side__section">{t('legalHub.sideMine')}</p>
                                    <ul className="lh-side__list">
                                        {MINE_ITEMS.map((item) => {
                                            const Icon = item.icon;
                                            const selected = item.id === navSection && openProjectId == null;
                                            const count = item.id === 'myTasks' ? lateCount : reviewCount;
                                            const hot = item.id === 'myTasks' && lateCount > 0;
                                            const showCount = count > 0;
                                            const label = t(item.labelKey);
                                            const lateLabel = hot ? t('legalHub.boardLate').replace('{count}', String(lateCount)) : '';
                                            return (
                                                <li key={item.id}>
                                                    <button
                                                        type="button"
                                                        className={`lh-side__item${selected ? ' lh-side__item--active' : ''}`}
                                                        aria-current={selected ? 'page' : undefined}
                                                        aria-label={lateLabel ? `${label}, ${lateLabel}` : undefined}
                                                        onClick={() => openSection(item.id)}
                                                    >
                                                        <span className="lh-side__item-icon lh-side__tile" aria-hidden>
                                                            <Icon />
                                                            {showCount ? <i className={`lh-side__dot${hot ? ' lh-side__dot--hot' : ''}`} /> : null}
                                                        </span>
                                                        <span className="lh-side__item-label">{label}</span>
                                                        {showCount ? (
                                                            <span className={`lh-side__badge${hot ? ' lh-side__badge--hot' : ''}${item.id === 'reviewQueue' ? ' lh-side__badge--review' : ''}`} title={lateLabel || undefined} aria-hidden>{count}</span>
                                                        ) : null}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                                <div>
                                    <p className="lh-side__section">{t('legalHub.sideTeam')}</p>
                                    <ul className="lh-side__list">
                                        <li>
                                            <button
                                                type="button"
                                                className={`lh-side__item${navSection === 'projects' && openProjectId == null ? ' lh-side__item--active' : ''}`}
                                                aria-current={navSection === 'projects' && openProjectId == null ? 'page' : undefined}
                                                onClick={() => openSection('projects')}
                                            >
                                                <span className="lh-side__item-icon lh-side__tile" aria-hidden>
                                                    <IconMap />
                                                </span>
                                                <span className="lh-side__item-label">{t('legalHub.projects')}</span>
                                            </button>
                                        </li>
                                        <li>
                                            <button
                                                type="button"
                                                className={`lh-side__item${navSection === 'allTeam' ? ' lh-side__item--active' : ''}`}
                                                aria-current={navSection === 'allTeam' ? 'page' : undefined}
                                                onClick={() => openSection('allTeam')}
                                            >
                                                <span className="lh-side__item-icon lh-side__tile" aria-hidden>
                                                    <IconTeam />
                                                </span>
                                                <span className="lh-side__item-label">{t('legalHub.allTeam')}</span>
                                            </button>
                                        </li>
                                        {canSeeDaily ? (
                                            <li>
                                                <button
                                                    type="button"
                                                    className={`lh-side__item${navSection === 'daily' ? ' lh-side__item--active' : ''}`}
                                                    aria-current={navSection === 'daily' ? 'page' : undefined}
                                                    onClick={() => openSection('daily')}
                                                >
                                                    <span className="lh-side__item-icon lh-side__tile" aria-hidden>
                                                        <IconDaily />
                                                    </span>
                                                    <span className="lh-side__item-label">{t('legalHub.daily')}</span>
                                                </button>
                                            </li>
                                        ) : null}
                                    </ul>
                                </div>
                                <div>
                                    <p className="lh-side__section">{t('legalHub.sideMatters')}</p>
                                    <div className="lh-side__tools">
                                        <label className="lh-side__find">
                                            <span className="lh-side__find-icon" aria-hidden>
                                                <IconSearch />
                                            </span>
                                            <input
                                                type="search"
                                                className="lh-side__find-input"
                                                value={projectQuery}
                                                placeholder={t('legalHub.projectSearch')}
                                                aria-label={t('legalHub.projectSearch')}
                                                onChange={(event) => setProjectQuery(event.target.value)}
                                            />
                                        </label>
                                        <button
                                            type="button"
                                            className={`lh-side__settings${displayOpen ? ' is-on' : ''}`}
                                            aria-label={t('legalHub.projectDisplay')}
                                            aria-expanded={displayOpen}
                                            title={t('legalHub.projectDisplay')}
                                            onClick={() => {
                                                dismissSide();
                                                setDisplayOpen(true);
                                            }}
                                        >
                                            <IconSliders />
                                        </button>
                                    </div>
                                    <ul className="lh-side__list">
                                        {visibleProjects.length === 0 && projectQuery.trim() ? (
                                            <li className="lh-side__find-empty">{t('legalHub.projectSearchEmpty')}</li>
                                        ) : null}
                                        {sidebarEntries.map((entry) => {
                                            const searching = projectQuery.trim().length > 0;
                                            if (entry.type === 'folder') {
                                                const folder = entry.folder;
                                                if (searching && entry.projects.length === 0)
                                                    return null;
                                                const folded = folder.collapsed && !searching;
                                                const itemKey = `folder:${folder.id}`;
                                                return (
                                                    <li key={itemKey} className="lh-side__folder">
                                                        <SideDragRow
                                                            parent="root"
                                                            itemKey={itemKey}
                                                            searching={searching}
                                                            dropKey={sideDrop}
                                                            drag={sideDrag}
                                                            onOver={setSideDrop}
                                                            onEnd={() => {
                                                                sideDrag.current = null;
                                                                setSideDrop(null);
                                                            }}
                                                            onReorder={reorderSidebar}
                                                        >
                                                            <button
                                                                type="button"
                                                                className="lh-side__folder-head"
                                                                data-side-keep=""
                                                                aria-expanded={!folded}
                                                                onClick={() => toggleFolder(folder)}
                                                            >
                                                                <span className={folderSwatchClass(folder.color)} aria-hidden />
                                                                <span className="lh-side__folder-name">{folder.name.trim() || t('legalHub.projectFolderNew')}</span>
                                                                <em className="lh-side__folder-count">{entry.projects.length}</em>
                                                            </button>
                                                        </SideDragRow>
                                                        {folded ? null : (
                                                            <ul className="lh-side__list">
                                                                <ClientGroups
                                                                    projects={entry.projects}
                                                                    parent={folder.id}
                                                                    order={folder.clientOrder}
                                                                    searching={searching}
                                                                    open={openClients}
                                                                    dropKey={sideDrop}
                                                                    drag={sideDrag}
                                                                    onOver={setSideDrop}
                                                                    onEnd={() => {
                                                                        sideDrag.current = null;
                                                                        setSideDrop(null);
                                                                    }}
                                                                    onToggle={toggleClient}
                                                                    onReorder={reorderSidebar}
                                                                    onMenu={(menu) => setSideMenu({ kind: 'client', ...menu })}
                                                                    onProjectMenu={(menu) => setSideMenu({ kind: 'project', ...menu })}
                                                                    openProjectId={openProjectId}
                                                                    canOpen={canOpenProject}
                                                                    lockedLabel={t('legalHub.projectLocked')}
                                                                    onOpen={openMatter}
                                                                />
                                                            </ul>
                                                        )}
                                                    </li>
                                                );
                                            }
                                            return (
                                                <ClientGroups
                                                    key={clientGroupKey(entry.client)}
                                                    projects={entry.projects}
                                                    parent="root"
                                                    order={[entry.client]}
                                                    searching={projectQuery.trim().length > 0}
                                                    open={openClients}
                                                    dropKey={sideDrop}
                                                    drag={sideDrag}
                                                    onOver={setSideDrop}
                                                    onEnd={() => {
                                                        sideDrag.current = null;
                                                        setSideDrop(null);
                                                    }}
                                                    onToggle={toggleClient}
                                                    onReorder={reorderSidebar}
                                                    onMenu={(menu) => setSideMenu({ kind: 'client', ...menu })}
                                                    onProjectMenu={(menu) => setSideMenu({ kind: 'project', ...menu })}
                                                    openProjectId={openProjectId}
                                                    canOpen={canOpenProject}
                                                    lockedLabel={t('legalHub.projectLocked')}
                                                    onOpen={openMatter}
                                                />
                                            );
                                        })}
                                        <li className="lh-side__folder lh-side__archive">
                                            <button
                                                type="button"
                                                className="lh-side__folder-head"
                                                data-side-keep=""
                                                aria-expanded={openClients.has('archive') || projectQuery.trim().length > 0}
                                                onClick={() => toggleClient('archive')}
                                            >
                                                <span className="lh-side__sw lh-side__sw--ink" aria-hidden />
                                                <span className="lh-side__folder-name">{t('legalHub.archive')}</span>
                                                <em className="lh-side__folder-count">{archivedProjects.length}</em>
                                            </button>
                                            {openClients.has('archive') || projectQuery.trim().length > 0 ? (
                                                <ul className="lh-side__list">
                                                    <ClientGroups
                                                        projects={archivedProjects}
                                                        parent="archive"
                                                        order={projectDisplay.archivedClients}
                                                        searching={projectQuery.trim().length > 0}
                                                        open={openClients}
                                                        dropKey={sideDrop}
                                                        drag={sideDrag}
                                                        onOver={setSideDrop}
                                                        onEnd={() => {
                                                            sideDrag.current = null;
                                                            setSideDrop(null);
                                                        }}
                                                        onToggle={toggleClient}
                                                        onReorder={reorderSidebar}
                                                        onMenu={(menu) => setSideMenu({ kind: 'client', ...menu })}
                                                        onProjectMenu={(menu) => setSideMenu({ kind: 'project', ...menu })}
                                                        archived
                                                        reorderable={false}
                                                        openProjectId={openProjectId}
                                                        canOpen={canOpenProject}
                                                        lockedLabel={t('legalHub.projectLocked')}
                                                        onOpen={openMatter}
                                                    />
                                                </ul>
                                            ) : null}
                                        </li>
                                    </ul>
                                </div>
                            </nav>
                            <div className="lh-side__foot">
                                <button
                                    type="button"
                                    className={`lh-side__collapse${sideDocked ? ' is-docked' : ''}`}
                                    data-side-keep=""
                                    aria-pressed={sideDocked}
                                    aria-label={sideDocked ? t('legalHub.unpinSidebar') : t('legalHub.pinSidebar')}
                                    title={sideDocked ? t('legalHub.unpinSidebar') : t('legalHub.pinSidebar')}
                                    onClick={toggleSideDock}
                                >
                                    <IconPin docked={sideDocked} />
                                    <span className="lh-side__collapse-label">
                                        {sideDocked ? t('legalHub.unpinSidebar') : t('legalHub.pinSidebar')}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    className="lh-side__collapse"
                                    data-side-keep=""
                                    aria-expanded={!sideCollapsed}
                                    aria-label={sideCollapsed ? t('legalHub.expandSidebar') : t('legalHub.collapseSidebar')}
                                    title={sideCollapsed ? t('legalHub.expandSidebar') : t('legalHub.collapseSidebar')}
                                    onClick={toggleSide}
                                >
                                    <IconCollapse collapsed={sideCollapsed} />
                                    <span className="lh-side__collapse-label">
                                        {sideCollapsed ? t('legalHub.expandSidebar') : t('legalHub.collapseSidebar')}
                                    </span>
                                </button>
                            </div>
                        </aside>
                    </div>
                </>,
                document.body,
            )}
            <div className="lh-page__main">
                <header className="lh-top">
                    <button
                        type="button"
                        className="lh-top__menu"
                        aria-label={menuOpen ? t('legalHub.closeMenu') : t('legalHub.openMenu')}
                        aria-expanded={menuOpen}
                        onClick={openMenu}
                    >
                        <IconMenu />
                    </button>
                    <label className="lh-top__search">
                        <span className="lh-top__search-icon" aria-hidden>
                            <IconSearch />
                        </span>
                        <input
                            type="search"
                            className="lh-top__search-input"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={t('legalHub.searchPlaceholder')}
                            aria-label={t('legalHub.searchPlaceholder')}
                            autoComplete="off"
                            spellCheck={false}
                        />
                        {query ? (
                            <button type="button" className="lh-top__search-clear" aria-label={t('legalHub.taskFilterReset')} onClick={() => setQuery('')}>
                                ×
                            </button>
                        ) : (
                            <kbd className="lh-top__search-kbd" aria-hidden>/</kbd>
                        )}
                    </label>
                    {people.length > 0 || showUtil ? (
                        <div className="lh-top__actions">
                            {people.length > 0 ? (
                                <>
                                    <span id="lh-view-as-label" className="lh-top__member-label">{t('legalHub.viewAsAria')}</span>
                                    <SearchableSelect
                                        className={`lh-top__member${viewAs != null ? ' is-other' : ''}`}
                                        buttonClassName="lh-top__member-btn"
                                        buttonId="lh-view-as"
                                        aria-labelledby="lh-view-as-label"
                                        portalDropdown
                                        portalZIndex={80}
                                        portalMinWidth={240}
                                        placeholder={t('legalHub.viewAsMe')}
                                        emptyListText={t('legalHub.viewAsMe')}
                                        noMatchText={t('legalHub.teamNoMatch')}
                                        value={viewAs == null ? '' : String(viewAs.id)}
                                        items={memberOptions}
                                        getOptionValue={(item) => item.id}
                                        getOptionLabel={(item) => item.name}
                                        getSearchText={(item) => `${item.name} ${item.code}`}
                                        onSelect={(item) => choosePerson(item.id)}
                                        renderOption={(item) => (
                                            <span className="lh-top__member-opt">
                                                {item.code ? <span className="lh-top__member-code" aria-hidden>{item.code}</span> : null}
                                                <span className="lh-top__member-name">{item.name}</span>
                                            </span>
                                        )}
                                    />
                                </>
                            ) : null}
                            {showUtil ? (
                                <button
                                    type="button"
                                    className="lh-top__util"
                                    aria-label={t('legalHub.utilisationTitle')}
                                    aria-expanded={utilOpen}
                                    onClick={() => {
                                        setMenuOpen(false);
                                        setUtilOpen((open) => !open);
                                    }}
                                >
                                    <IconUtil />
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                </header>
                {viewAs != null && !onMemberPage ? (
                    <div className="lh-viewas" role="status">
                        <span className="lh-viewas__avatar" aria-hidden>{viewAs.code}</span>
                        <span className="lh-viewas__text">{t('legalHub.viewAsBanner').replace('{name}', viewAs.name)}</span>
                        <button type="button" className="lh-viewas__reset" onClick={() => setViewAsId(null)}>
                            {t('legalHub.viewAsReset')}
                        </button>
                    </div>
                ) : null}
                <ViewTransition default="none" enter="none" exit="none" update="lh-section">
                    <main key={onMemberPage ? `member-${memberIdParam}` : section} className="lh-page__content">
                        {onMemberPage ? (
                            memberId == null
                                ? <p className="lh-team__note">{t('legalHub.memberMissing')}</p>
                                : <LegalHubMemberTasks memberId={memberId} query={query} />
                        ) : (
                            <HeadActionsContext.Provider value={actionsSlot}>
                                {section === 'myTasks' || section === 'reviewQueue' || openProjectId != null ? null : (
                                    <header className="lh-page__head">
                                        <div className="lh-page__head-text">
                                            <h1 className="lh-page__title">{t(sectionTitle)}</h1>
                                            <p className="lh-page__hint">{t(SECTION_HINT[section])}</p>
                                        </div>
                                        <div className="lh-page__head-actions" ref={setActionsSlot} />
                                    </header>
                                )}
                                {section === 'myTasks' ? (
                                    <LegalHubMyTasks
                                        key={viewAs?.id ?? 'me'}
                                        query={query}
                                        source={viewedTasks}
                                        layout="board"
                                        tasks={hubTasks}
                                        onTasks={setHubTasks}
                                        loading={tasksLoading}
                                        boardOwnerId={viewAs?.id ?? userId}
                                    />
                                ) : null}
                                {section === 'reviewQueue' ? (
                                    <LegalHubMyTasks
                                        key={`queue-${viewAs?.id ?? 'me'}`}
                                        query={query}
                                        source={viewedTasks}
                                        layout="board"
                                        mode="queue"
                                        tasks={hubTasks}
                                        onTasks={setHubTasks}
                                        loading={tasksLoading}
                                        reviewerId={viewAs?.id ?? userId}
                                    />
                                ) : null}
                                {section === 'projects' && openProject ? (
                                    <LegalHubMyTasks
                                        key={openProject.id}
                                        query={query}
                                        layout="board"
                                        heading={openProject.name}
                                        headingNote={openProject.client}
                                        scope={openProject.id}
                                        onBack={closeProject}
                                        tasks={hubTasks}
                                        onTasks={setHubTasks}
                                        loading={tasksLoading}
                                    />
                                ) : null}
                                {section === 'projects' && !openProject ? (
                                    <LegalHubProjectMap canOpen={canOpenProject} onOpen={openMatter} />
                                ) : null}
                                {section === 'projects' && !openProject ? (
                                    <div className="lh-project-groups">
                                        {projectGroups.folders.map(({ folder, projects: folderProjects }) => (
                                            folderProjects.length === 0 ? null : (
                                                <section key={folder.id} className="lh-project-folder">
                                                    <h2>
                                                        <span className={folderSwatchClass(folder.color)} aria-hidden />
                                                        {folder.name.trim() || t('legalHub.projectFolderNew')}
                                                    </h2>
                                                    <ProjectList
                                                        projects={folderProjects}
                                                        order={folder.clientOrder}
                                                        canOpen={canOpenProject}
                                                        lockedLabel={t('legalHub.projectLocked')}
                                                        onOpen={openMatter}
                                                    />
                                                </section>
                                            )
                                        ))}
                                        {projectGroups.loose.length > 0 && projectGroups.folders.some((group) => group.projects.length > 0) ? (
                                            <h2 className="lh-project-folder__loose">{t('legalHub.projectFolderLoose')}</h2>
                                        ) : null}
                                        <ProjectList
                                            projects={projectGroups.loose}
                                            order={projectDisplay.sidebarOrder.flatMap((token) => token.type === 'client' ? [token.name] : [])}
                                            canOpen={canOpenProject}
                                            lockedLabel={t('legalHub.projectLocked')}
                                            onOpen={openMatter}
                                        />
                                    </div>
                                ) : null}
                                {section === 'allTeam' ? <LegalHubTeamBoard query={query} view={teamView} onViewChange={changeTeamView} /> : null}
                                {section === 'daily' && canSeeDaily ? <LegalHubDailyActivity query={query} /> : null}
                            </HeadActionsContext.Provider>
                        )}
                    </main>
                </ViewTransition>
            </div>
            {showUtil ? <LegalHubUtilRail mobileOpen={utilOpen} onMobileClose={() => setUtilOpen(false)} /> : null}
            {sideMenu != null ? createPortal(
                <div
                    className="lh-side__menu"
                    style={{ top: sideMenu.y, left: sideMenu.x }}
                    role="menu"
                    onMouseDown={(event) => event.stopPropagation()}
                >
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                            if (sideMenu.kind === 'client')
                                setClientArchived(sideMenu.name, !sideMenu.archived);
                            else
                                setProjectArchived(sideMenu.id, !sideMenu.archived);
                            dismissSide();
                        }}
                    >
                        {sideMenu.archived ? t('legalHub.unarchive') : t('legalHub.archive')}
                    </button>
                </div>,
                document.body,
            ) : null}
            <LegalHubProjectSettings
                open={displayOpen}
                settings={projectDisplay}
                projects={projects}
                onClose={() => setDisplayOpen(false)}
                onChange={setProjectDisplay}
            />
        </div>
    );
}

function collectClients<T extends { client: string }>(projects: readonly T[]): { client: string; projects: T[] }[] {
    const groups: { client: string; projects: T[] }[] = [];
    const index = new Map<string, { client: string; projects: T[] }>();
    for (const project of projects) {
        const client = project.client.trim();
        const key = client.toLowerCase();
        const existing = index.get(key);
        if (existing)
            existing.projects.push(project);
        else {
            const group = { client, projects: [project] };
            index.set(key, group);
            groups.push(group);
        }
    }
    return groups;
}

function SideDragRow({
    parent,
    itemKey,
    searching,
    surface,
    dropKey,
    drag,
    onOver,
    onEnd,
    onReorder,
    children,
}: {
    parent: string;
    itemKey: string;
    searching: boolean;
    surface?: boolean;
    dropKey: string | null;
    drag: { current: { parent: string; key: string } | null };
    onOver: (key: string | null) => void;
    onEnd: () => void;
    onReorder: (parent: string, fromKey: string, toKey: string) => void;
    children: ReactNode;
}) {
    const { t } = useI18n();
    const mark = `${parent}:${itemKey}`;
    const dragged = useRef(false);
    const startDrag = (event: DragEvent) => {
        dragged.current = true;
        drag.current = { parent, key: itemKey };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', itemKey);
    };
    return (
        <div
            className={`lh-side__row${surface ? ' lh-side__row--surface' : ''}${dropKey === mark ? ' is-over' : ''}`}
            onDragStart={() => {
                dragged.current = true;
            }}
            onClickCapture={(event) => {
                if (!dragged.current)
                    return;
                dragged.current = false;
                event.preventDefault();
                event.stopPropagation();
            }}
            onDragOver={(event) => {
                const current = drag.current;
                if (searching || current == null || current.parent !== parent || current.key === itemKey)
                    return;
                event.preventDefault();
                onOver(mark);
            }}
            onDrop={(event) => {
                event.preventDefault();
                const current = drag.current;
                if (current && current.parent === parent && current.key !== itemKey)
                    onReorder(parent, current.key, itemKey);
                onEnd();
            }}
        >
            {surface ? null : <span
                className="lh-side__grip"
                draggable={!searching}
                aria-label={t('legalHub.reorder')}
                title={t('legalHub.reorder')}
                onDragStart={startDrag}
                onDragEnd={onEnd}
            >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <circle cx="9" cy="7" r="1.3" />
                    <circle cx="15" cy="7" r="1.3" />
                    <circle cx="9" cy="12" r="1.3" />
                    <circle cx="15" cy="12" r="1.3" />
                    <circle cx="9" cy="17" r="1.3" />
                    <circle cx="15" cy="17" r="1.3" />
                </svg>
            </span>}
            {children}
        </div>
    );
}

function ClientGroups({
    projects,
    parent,
    order,
    searching,
    open,
    dropKey,
    drag,
    onOver,
    onEnd,
    onToggle,
    onReorder,
    onMenu,
    onProjectMenu,
    archived = false,
    reorderable = true,
    openProjectId,
    canOpen,
    lockedLabel,
    onOpen,
}: {
    projects: { id: string; name: string; client: string }[];
    parent: string;
    order: readonly string[];
    searching: boolean;
    open: Set<string>;
    dropKey: string | null;
    drag: { current: { parent: string; key: string } | null };
    onOver: (key: string | null) => void;
    onEnd: () => void;
    onToggle: (key: string) => void;
    onReorder: (parent: string, fromKey: string, toKey: string) => void;
    onMenu: (menu: { x: number; y: number; name: string; archived: boolean }) => void;
    onProjectMenu: (menu: { x: number; y: number; id: string; name: string; archived: boolean }) => void;
    archived?: boolean;
    reorderable?: boolean;
    openProjectId: string | null;
    canOpen: (id: string) => boolean;
    lockedLabel: string;
    onOpen: (id: string) => void;
}) {
    const { t } = useI18n();
    const groups = orderClientNames(collectClients(projects), order);
    return (
        <>
            {groups.map((group) => {
                const key = clientGroupKey(group.client);
                const folded = !open.has(`${parent}:${key}`) && !searching;
                const label = group.client || t('legalHub.projectNoClient');
                return (
                    <li key={key} className="lh-side__client">
                        <SideDragRow
                            parent={parent}
                            itemKey={key}
                            searching={searching || !reorderable}
                            surface={reorderable}
                            dropKey={dropKey}
                            drag={drag}
                            onOver={onOver}
                            onEnd={onEnd}
                            onReorder={onReorder}
                        >
                            <button
                                type="button"
                                className="lh-side__client-head"
                                data-side-keep=""
                                draggable={reorderable && !searching}
                                aria-expanded={!folded}
                                onDragStart={(event) => {
                                    drag.current = { parent, key };
                                    event.dataTransfer.effectAllowed = 'move';
                                    event.dataTransfer.setData('text/plain', key);
                                }}
                                onDragEnd={onEnd}
                                onClick={() => onToggle(`${parent}:${key}`)}
                                onContextMenu={(event) => {
                                    event.preventDefault();
                                    onMenu({ x: event.clientX, y: event.clientY, name: group.client, archived });
                                }}
                            >
                                <IconChevron open={!folded} />
                                <span className="lh-side__folder-name">{label}</span>
                                <em className="lh-side__folder-count">{group.projects.length}</em>
                            </button>
                        </SideDragRow>
                        {folded ? null : (
                            <ul className="lh-side__list lh-side__client-list">
                                {group.projects.map((project) => (
                                    <SideProject
                                        key={project.id}
                                        project={project}
                                        selected={openProjectId === project.id}
                                        locked={!canOpen(project.id)}
                                        lockedLabel={lockedLabel}
                                        archived={archived}
                                        onOpen={onOpen}
                                        onMenu={onProjectMenu}
                                    />
                                ))}
                            </ul>
                        )}
                    </li>
                );
            })}
        </>
    );
}

function projectTitle(project: { name: string; client: string }, locked: boolean, lockedLabel: string): string {
    const label = project.client ? `${project.name} · ${project.client}` : project.name;
    return locked ? `${label}. ${lockedLabel}` : label;
}

function SideProject({
    project,
    selected,
    locked,
    lockedLabel,
    archived,
    onOpen,
    onMenu,
}: {
    project: { id: string; name: string; client: string };
    selected: boolean;
    locked: boolean;
    lockedLabel: string;
    archived: boolean;
    onOpen: (id: string) => void;
    onMenu: (menu: { x: number; y: number; id: string; name: string; archived: boolean }) => void;
}) {
    return (
        <li>
            <button
                type="button"
                className={`lh-side__item${selected ? ' lh-side__item--active' : ''}${locked ? ' lh-side__item--locked' : ''}`}
                aria-current={selected ? 'page' : undefined}
                aria-disabled={locked || undefined}
                disabled={locked}
                title={projectTitle(project, locked, lockedLabel)}
                onClick={() => onOpen(project.id)}
                onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onMenu({ x: event.clientX, y: event.clientY, id: project.id, name: project.name, archived });
                }}
            >
                <span className="lh-side__sw lh-side__sw--project" aria-hidden />
                <span className="lh-side__item-label">{project.name}</span>
                {locked ? (
                    <span className="lh-lock" aria-hidden>
                        <IconLock />
                    </span>
                ) : null}
            </button>
        </li>
    );
}

function ProjectList({
    projects,
    order = [],
    canOpen,
    lockedLabel,
    onOpen,
}: {
    projects: { id: string; name: string; client: string }[];
    order?: readonly string[];
    canOpen: (id: string) => boolean;
    lockedLabel: string;
    onOpen: (id: string) => void;
}) {
    const { t } = useI18n();
    const [folded, setFolded] = useState<Set<string>>(() => new Set());
    const groups = orderClientNames(collectClients(projects), order);
    if (groups.length === 0)
        return null;
    return (
        <div className="lh-project-clients">
            {groups.map((group) => {
                const key = clientGroupKey(group.client);
                const open = !folded.has(key);
                const label = group.client || t('legalHub.projectNoClient');
                return (
                    <section key={key} className="lh-project-client">
                        <button
                            type="button"
                            className="lh-project-client__head"
                            aria-expanded={open}
                            onClick={() => setFolded((current) => {
                                const next = new Set(current);
                                if (next.has(key))
                                    next.delete(key);
                                else
                                    next.add(key);
                                return next;
                            })}
                        >
                            <IconChevron open={open} />
                            <span>{label}</span>
                            <em>{group.projects.length}</em>
                        </button>
                        {open ? (
                            <ul className="lh-project-list">
                                {group.projects.map((project) => {
                                    const locked = !canOpen(project.id);
                                    return (
                                        <li key={project.id}>
                                            <button
                                                type="button"
                                                className={`lh-project-list__item${locked ? ' lh-project-list__item--locked' : ''}`}
                                                aria-disabled={locked || undefined}
                                                disabled={locked}
                                                title={projectTitle(project, locked, lockedLabel)}
                                                onClick={() => onOpen(project.id)}
                                            >
                                                <span className="lh-project-list__title">{project.name}</span>
                                                {locked ? (
                                                    <span className="lh-lock" aria-hidden>
                                                        <IconLock />
                                                    </span>
                                                ) : null}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : null}
                    </section>
                );
            })}
        </div>
    );
}

export function LegalHubPage() {
    return (
        <LegalHubMockProvider>
            <LegalHubViewProvider>
                <LegalHubChromeProvider>
                    <LegalHubPageBody />
                </LegalHubChromeProvider>
            </LegalHubViewProvider>
        </LegalHubMockProvider>
    );
}
