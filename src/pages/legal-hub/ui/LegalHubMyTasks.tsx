import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useI18n } from '@shared/i18n';
import type { TranslationKey } from '@shared/i18n/translate';
import { DatePicker, LayoutSwapButton, SearchableSelect, showToast } from '@shared/ui';
import { matchesSearch, searchVariants } from '@shared/lib/keyboardLayout';
import { ProjectStageStrip } from './LegalHubProjectMap';
import { runTaskAction, type ProjectStage } from './legalHubTeamApi';
import { useSetLegalHubChrome } from './legalHubChrome';
import { AssigneeAvatars, LegalHubAssigneesField } from './LegalHubAssignees';
import { LegalHubRemindBell } from './LegalHubRemindBell';
import { LegalHubTaskDrawer } from './LegalHubTaskDrawer';
import { dueText, legalHubSectionUrl } from './legalHubShared';
import { boardFilterScope, fetchLegalHubBoard, saveLegalHubColumns, saveLegalHubFilters } from './legalHubBoardApi';
import { createLegalHubTask, patchLegalHubTask } from './legalHubTaskApi';
import { useLegalHubView } from './legalHubView';
import {
    HUB_TASKS,
    MOCK_DONE_IDS,
    PERSON_LABEL,
    PROJECT_TITLE,
    taskOwnerLabels,
    isTaskAssignee,
    taskProjectName,
    taskReviewerIds,
    TASK_PEOPLE,
    TASK_PRIORITIES,
    TASK_PROJECTS,
    type HubTask,
    type TaskAssignee,
    type TaskPersonId,
    type TaskPriorityId,
    type TaskProjectId,
    type TaskStatusId,
} from './legalHubTasks';
import './LegalHubMyTasksTable.css';

export type BoardColumn = 'todo' | 'progress' | 'waitClient' | 'waitGov' | 'hold' | 'associate' | 'partner' | 'changes' | 'done' | 'completed';

export type MineTask = HubTask & {
    done: boolean;
    hours: number;
    internalOn: string;
    instructions: string;
    approval: boolean;
    boardColumn?: string;
    archived?: boolean;
    commentCount?: number;
    fileCount?: number;
    checkTotal?: number;
    checkDone?: number;
};

export const COLUMNS: BoardColumn[] = ['todo', 'progress', 'waitClient', 'waitGov', 'hold', 'associate', 'partner', 'changes', 'done', 'completed'];
const DROPPABLE: BoardColumn[] = ['todo', 'progress', 'waitClient', 'waitGov', 'hold', 'changes', 'done', 'completed'];
/** «Утверждено» and «Завершено»: the work is accepted; a card leaves them only through «Вернуть на доработку». */
const FINISHED: readonly string[] = ['done', 'completed'];
const LOCKED: BoardColumn[] = ['associate', 'partner'];
const QUICK_ADD: BoardColumn[] = ['todo', 'progress'];

export const COLUMN_LABEL: Record<BoardColumn, TranslationKey> = {
    todo: 'legalHub.taskStatusTodo',
    progress: 'legalHub.statusInProgress',
    waitClient: 'legalHub.myTasksWaitClient',
    waitGov: 'legalHub.myTasksWaitGov',
    hold: 'legalHub.myTasksHold',
    associate: 'legalHub.taskStatusAssociate',
    partner: 'legalHub.taskStagePartner',
    changes: 'legalHub.statusChanges',
    done: 'legalHub.matterDoneCol',
    completed: 'legalHub.matterCompletedCol',
};

const COLUMN_SUB: Partial<Record<BoardColumn, TranslationKey>> = {
    waitClient: 'legalHub.myTasksSubWaitClient',
    waitGov: 'legalHub.myTasksSubWaitGov',
    hold: 'legalHub.myTasksSubHold',
    associate: 'legalHub.myTasksSubAssociate',
    partner: 'legalHub.myTasksSubPartner',
    changes: 'legalHub.myTasksSubChanges',
    done: 'legalHub.myTasksSubDone',
    completed: 'legalHub.myTasksSubCompleted',
};

const CARD_MONTHS: Record<string, string[]> = {
    ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const PRIORITY_LABEL: Record<TaskPriorityId, TranslationKey> = {
    high: 'legalHub.taskPriorityHigh',
    normal: 'legalHub.taskPriorityNormal',
    low: 'legalHub.taskPriorityLow',
};

const INTERNAL_ON: Record<string, string> = {};

function dayDelta(iso: string): number {
    const [year, month, day] = iso.split('-').map(Number);
    const target = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target.getTime() - start.getTime()) / 86400000);
}

function isClientWait(task: Pick<HubTask, 'waitingFor'>): boolean {
    const who = (task.waitingFor ?? '').toLowerCase();
    return who.includes('client') || who.includes('клиент');
}

export type DueColumn = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later';

function dueColumnOf(task: Pick<MineTask, 'clientOn'>): DueColumn {
    const delta = dayDelta(task.clientOn);
    if (delta < 0)
        return 'overdue';
    if (delta === 0)
        return 'today';
    if (delta === 1)
        return 'tomorrow';
    if (delta <= 7)
        return 'week';
    return 'later';
}

const COLUMN_STAGE: Record<BoardColumn, ProjectStage> = {
    todo: 'todo',
    progress: 'progress',
    waitClient: 'wait',
    waitGov: 'wait',
    hold: 'wait',
    associate: 'review',
    partner: 'review',
    changes: 'changes',
    done: 'done',
    completed: 'done',
};

function isBuiltin(column: string): column is BoardColumn {
    return (COLUMNS as readonly string[]).includes(column);
}

export function listGroups(tasks: MineTask[], byProject: boolean): Array<{ key: string; name: string; tasks: MineTask[]; late: number }> {
    if (!byProject)
        return [{ key: 'all', name: '', tasks, late: tasks.filter((task) => !task.done && dayDelta(task.clientOn) < 0).length }];
    const groups = new Map<string, { key: string; name: string; tasks: MineTask[]; late: number }>();
    for (const task of tasks) {
        const name = taskProjectName(task) || '—';
        const key = task.projectId || name;
        const group = groups.get(key) ?? { key, name, tasks: [], late: 0 };
        group.tasks.push(task);
        if (!task.done && dayDelta(task.clientOn) < 0)
            group.late += 1;
        groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => b.late - a.late
        || (a.tasks[0]?.clientOn ?? '').localeCompare(b.tasks[0]?.clientOn ?? '')
        || a.name.localeCompare(b.name, 'ru'));
}

export function columnOf(task: Pick<MineTask, 'status' | 'waitingFor' | 'done' | 'boardColumn'>): string {
    if (task.boardColumn)
        return task.boardColumn;
    if (task.done)
        return 'done';
    if (task.status === 'changes')
        return 'changes';
    if (task.status === 'wait')
        return isClientWait(task) ? 'waitClient' : 'waitGov';
    if (task.status === 'todo' || task.status === 'progress' || task.status === 'associate' || task.status === 'partner')
        return task.status;
    return 'todo';
}

function statusOf(column: BoardColumn): TaskStatusId {
    if (column === 'done' || column === 'completed')
        return 'progress';
    if (column === 'waitClient' || column === 'waitGov' || column === 'hold')
        return 'wait';
    return column;
}

function shortDate(iso: string, locale: string): string {
    const [, month, day] = iso.split('-').map(Number);
    const names = CARD_MONTHS[locale] ?? CARD_MONTHS.en!;
    return `${day ?? ''} ${names[(month ?? 1) - 1] ?? ''}`.trim();
}

function plusDays(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

export function mineFrom(source: HubTask[]): MineTask[] {
    return source.map((task) => ({
        ...task,
        done: MOCK_DONE_IDS.includes(task.id),
        hours: 4,
        internalOn: INTERNAL_ON[task.id] ?? task.reviewOn ?? task.clientOn,
        instructions: '',
        approval: task.priority === 'high',
    }));
}

const COLLAPSED_KEY = 'lh-board-collapsed';
const HIDE_EMPTY_KEY = 'lh-board-hide-empty';
const VIEW_KEY = 'lh-board-view';
const COLUMN_ORDER_KEY = 'lh-board-column-order';
const CUSTOM_COLUMNS_KEY = 'lh-board-custom-columns';

type CustomColumn = { id: string; title: string };

function readCustomColumns(): CustomColumn[] {
    const stored = readStored<unknown>(CUSTOM_COLUMNS_KEY, []);
    if (!Array.isArray(stored))
        return [];
    return stored.flatMap((item) => {
        if (!item || typeof item !== 'object')
            return [];
        const row = item as { id?: unknown; title?: unknown };
        const id = typeof row.id === 'string' ? row.id.trim() : '';
        const title = typeof row.title === 'string' ? row.title.trim() : '';
        if (!id || !title || isBuiltin(id))
            return [];
        return [{ id, title }];
    });
}

/** Saved order wins; a built-in column added later lands right after its neighbour, not at the end. */
export function mergeColumnOrder(stored: unknown, customIds: readonly string[]): string[] {
    const list = Array.isArray(stored) ? stored : [];
    const known = new Set<string>([...COLUMNS, ...customIds]);
    const order = list.filter((id, index): id is string => typeof id === 'string' && known.has(id) && list.indexOf(id) === index);
    COLUMNS.forEach((id, index) => {
        if (order.includes(id))
            return;
        const before = COLUMNS.slice(0, index).reverse().find((prev) => order.includes(prev));
        order.splice(before ? order.indexOf(before) + 1 : order.length, 0, id);
    });
    return [...order, ...customIds.filter((id) => !order.includes(id))];
}

function readColumnOrder(customIds: readonly string[]): string[] {
    return mergeColumnOrder(readStored<unknown>(COLUMN_ORDER_KEY, []), customIds);
}

function hasLocalColumnPrefs(): boolean {
    try {
        return localStorage.getItem(COLUMN_ORDER_KEY) != null
            || localStorage.getItem(CUSTOM_COLUMNS_KEY) != null
            || localStorage.getItem(COLLAPSED_KEY) != null;
    }
    catch {
        return false;
    }
}

function columnsAreDefault(columns: { custom: { id: string }[]; order: string[]; collapsed: string[] }): boolean {
    return columns.custom.length === 0
        && columns.collapsed.length === 1
        && columns.collapsed[0] === 'done'
        && columns.order.join('|') === COLUMNS.join('|');
}

function isLateTask(task: MineTask): boolean {
    return !task.done && dayDelta(task.clientOn) < 0;
}

function readStored<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : (JSON.parse(raw) as T);
    }
    catch {
        return fallback;
    }
}

function writeStored(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    }
    catch {
    }
}

function FilterPick<T extends string>({
    label,
    value,
    items,
    noMatch,
    onSelect,
}: {
    label: string;
    value: T | '';
    items: { id: T | ''; label: string }[];
    noMatch: string;
    onSelect: (id: T | '') => void;
}) {
    return (
        <SearchableSelect
            className={`lh-bt__pick${value ? ' is-on' : ''}`}
            buttonClassName="lh-bt__pick-btn"
            portalMinWidth={240}
            aria-label={label}
            placeholder={label}
            emptyListText={label}
            noMatchText={noMatch}
            value={value}
            items={items}
            getOptionValue={(item) => item.id}
            getOptionLabel={(item) => item.label}
            getSearchText={(item) => item.label}
            onSelect={(item) => onSelect(item.id)}
        />
    );
}

function taskCountKey(count: number): TranslationKey {
    const n = Math.abs(count) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20)
        return 'legalHub.myTasksCountMany';
    if (n1 === 1)
        return 'legalHub.myTasksCountOne';
    if (n1 >= 2 && n1 <= 4)
        return 'legalHub.myTasksCountFew';
    return 'legalHub.myTasksCountMany';
}

export function LegalHubMyTasks({
    query,
    source = null,
    layout = 'list',
    mode = 'mine',
    project = null,
    tasks: tasksProp,
    onTasks,
    createSignal = 0,
    onBack,
    heading = null,
    headingNote = null,
    scope = null,
    boardOwnerId = null,
    reviewerId = null,
    loading = false,
}: {
    query: string;
    source?: HubTask[] | null;
    layout?: 'list' | 'board';
    mode?: 'mine' | 'queue';
    project?: TaskProjectId | null;
    tasks?: MineTask[];
    onTasks?: (tasks: MineTask[]) => void;
    createSignal?: number;
    onBack?: () => void;
    heading?: string | null;
    headingNote?: string | null;
    scope?: string | null;
    boardOwnerId?: number | null;
    /** In the review queue: only tasks this person has to check. */
    reviewerId?: number | null;
    loading?: boolean;
}) {
    const { t, locale } = useI18n();
    const [inner, setInner] = useState<MineTask[]>(() => mineFrom(source ?? HUB_TASKS));
    const tasks = tasksProp ?? inner;
    const setTasks = (updater: MineTask[] | ((current: MineTask[]) => MineTask[])) => {
        const next = typeof updater === 'function' ? updater(latest.current) : updater;
        if (onTasks)
            onTasks(next);
        else
            setInner(next);
    };
    const navigate = useNavigate();
    const latest = useRef(tasks);
    latest.current = tasks;
    const replaceTasks = (next: MineTask[]) => {
        if (onTasks)
            onTasks(next);
        else
            setInner(next);
    };
    const viewKey = `${VIEW_KEY}-${mode}`;
    const [view, setViewState] = useState<'list' | 'board'>(() => {
        const stored = readStored<string | null>(viewKey, null);
        return stored === 'list' || stored === 'board' ? stored : layout;
    });
    const setView = (next: 'list' | 'board') => {
        setViewState(next);
        writeStored(viewKey, next);
    };
    const [collapsed, setCollapsedState] = useState<string[]>(() => readStored<string[]>(COLLAPSED_KEY, ['done']));
    const toggleCollapsed = (id: string) => {
        setCollapsedState((current) => {
            const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
            writeStored(COLLAPSED_KEY, next);
            return next;
        });
    };
    const [hideEmpty, setHideEmptyState] = useState<boolean>(() => readStored<boolean>(HIDE_EMPTY_KEY, false));
    const setHideEmpty = (next: boolean) => {
        armFlip('columns');
        setHideEmptyState(next);
        writeStored(HIDE_EMPTY_KEY, next);
    };
    const [customColumns, setCustomColumns] = useState<CustomColumn[]>(readCustomColumns);
    const [columnOrder, setColumnOrder] = useState<string[]>(() => readColumnOrder(readCustomColumns().map((column) => column.id)));
    const [columnDrag, setColumnDrag] = useState<string | null>(null);
    const [columnOver, setColumnOver] = useState<string | null>(null);
    const [onlyLate, setOnlyLate] = useState(false);
    const [onlyUrgent, setOnlyUrgent] = useState(false);
    const [projectFilter, setProjectFilter] = useState<TaskProjectId | ''>('');
    const [statusFilter, setStatusFilter] = useState('');
    const [streamFilter, setStreamFilter] = useState('');
    const [ownerFilter, setOwnerFilter] = useState<TaskPersonId | ''>('');
    const [priorityFilter, setPriorityFilter] = useState<TaskPriorityId | ''>('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filtersRef = useRef<HTMLDivElement>(null);
    const boardScope = scope?.trim() || project || 'mine';
    const filterScope = boardFilterScope(mode, scope);
    const columnsReady = useRef(false);
    const columnsTouched = useRef(false);
    const savedColumns = useRef('');
    const pendingColumns = useRef<(() => void) | null>(null);
    const filtersReady = useRef(false);
    const titleKey = `lh-board-title-${boardScope}`;
    const [boardTitle, setBoardTitle] = useState('');
    const [dragging, setDragging] = useState<string | null>(null);
    const endDrag = useCallback(() => setDragging(null), []);
    const boardRef = useRef<HTMLDivElement>(null);
    const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null);
    const attachBoard = useCallback((node: HTMLDivElement | null) => {
        boardRef.current = node;
        setBoardEl(node);
    }, []);
    const flip = useRef<null | 'cards' | 'columns'>(null);
    const cardBoxes = useRef(new Map<string, { left: number; top: number }>());
    const colBoxes = useRef(new Map<string, { left: number; top: number }>());
    const armFlip = (kind: 'cards' | 'columns') => {
        const board = boardRef.current;
        flip.current = kind;
        if (!board)
            return;
        const [selector, attr, store] = kind === 'columns'
            ? ['[data-col]', 'data-col', colBoxes.current] as const
            : ['[data-card]', 'data-card', cardBoxes.current] as const;
        store.clear();
        for (const [id, , box] of measureBoard(board, selector, attr))
            store.set(id, box);
    };
    const [composer, setComposer] = useState(false);
    const seenCreate = useRef(createSignal);
    useEffect(() => {
        if (!filtersOpen)
            return;
        const onPointer = (event: MouseEvent) => {
            if (!filtersRef.current?.contains(event.target as Node))
                setFiltersOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape')
                setFiltersOpen(false);
        };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [filtersOpen]);
    useEffect(() => {
        let cancelled = false;
        columnsReady.current = false;
        void fetchLegalHubBoard().then((remote) => {
            if (cancelled)
                return;
            const localCustom = readCustomColumns();
            if (columnsTouched.current) {
                columnsReady.current = true;
                return;
            }
            if (remote && !columnsAreDefault(remote.columns)) {
                const custom = remote.columns.custom;
                const order = mergeColumnOrder(remote.columns.order, custom.map((column) => column.id));
                savedColumns.current = JSON.stringify({ custom, order, collapsed: remote.columns.collapsed });
                setCustomColumns(custom);
                setColumnOrder(order);
                setCollapsedState(remote.columns.collapsed);
                writeStored(CUSTOM_COLUMNS_KEY, custom);
                writeStored(COLUMN_ORDER_KEY, order);
                writeStored(COLLAPSED_KEY, remote.columns.collapsed);
            }
            else if (remote && hasLocalColumnPrefs()) {
                const local = {
                    custom: localCustom,
                    order: readColumnOrder(localCustom.map((column) => column.id)),
                    collapsed: readStored<string[]>(COLLAPSED_KEY, ['done']),
                };
                if (!columnsAreDefault(local))
                    void saveLegalHubColumns(local);
            }
            columnsReady.current = true;
        });
        return () => {
            cancelled = true;
        };
    }, []);
    useEffect(() => {
        if (!columnsReady.current)
            return undefined;
        writeStored(CUSTOM_COLUMNS_KEY, customColumns);
        writeStored(COLUMN_ORDER_KEY, columnOrder);
        writeStored(COLLAPSED_KEY, collapsed);
        const payload = { custom: customColumns, order: columnOrder, collapsed };
        const json = JSON.stringify(payload);
        if (json === savedColumns.current)
            return undefined;
        pendingColumns.current = () => {
            pendingColumns.current = null;
            if (savedColumns.current === json)
                return;
            savedColumns.current = json;
            void saveLegalHubColumns(payload);
        };
        const handle = window.setTimeout(() => pendingColumns.current?.(), 400);
        return () => window.clearTimeout(handle);
    }, [collapsed, columnOrder, customColumns]);
    useEffect(() => () => pendingColumns.current?.(), []);
    useEffect(() => {
        let cancelled = false;
        filtersReady.current = false;
        void fetchLegalHubBoard().then((remote) => {
            if (cancelled)
                return;
            const stored = remote?.filters.find((item) => item.scope === filterScope);
            if (stored) {
                setOnlyLate(stored.onlyLate);
                setOnlyUrgent(stored.onlyUrgent);
                setProjectFilter((TASK_PROJECTS as readonly string[]).includes(stored.project) ? stored.project as TaskProjectId : '');
                setStatusFilter(stored.status);
                setStreamFilter(stored.stream);
                setOwnerFilter((TASK_PEOPLE as readonly string[]).includes(stored.owner) ? stored.owner as TaskPersonId : '');
                setPriorityFilter((TASK_PRIORITIES as readonly string[]).includes(stored.priority) ? stored.priority as TaskPriorityId : '');
            }
            filtersReady.current = true;
        });
        return () => {
            cancelled = true;
        };
    }, [filterScope]);
    useEffect(() => {
        if (!filtersReady.current)
            return undefined;
        const handle = window.setTimeout(() => {
            void saveLegalHubFilters({
                scope: filterScope,
                onlyLate,
                onlyUrgent,
                project: projectFilter,
                status: statusFilter,
                stream: streamFilter,
                owner: ownerFilter,
                priority: priorityFilter,
            });
        }, 400);
        return () => window.clearTimeout(handle);
    }, [filterScope, onlyLate, onlyUrgent, ownerFilter, priorityFilter, projectFilter, statusFilter, streamFilter]);
    useEffect(() => {
        const storedTitle = readStored<unknown>(titleKey, '');
        setBoardTitle(typeof storedTitle === 'string' ? storedTitle : '');
    }, [titleKey]);
    useEffect(() => {
        if (createSignal === seenCreate.current)
            return;
        seenCreate.current = createSignal;
        if (mode === 'mine') {
            setComposeColumn(null);
            setComposer(true);
        }
    }, [createSignal, mode]);
    const [composeColumn, setComposeColumn] = useState<string | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);
    const [showArchived, setShowArchived] = useState(false);
    const [cardMenu, setCardMenu] = useState<{ x: number; y: number; id: string } | null>(null);
    const moveHistory = useRef(new Map<string, string>());
    const deferredQuery = useDeferredValue(query);
    const needle = deferredQuery.trim().toLowerCase();
    const needleTerms = useMemo(() => searchVariants(needle), [needle]);
    const openTask = tasks.find((task) => task.id === openId) ?? null;
    const [searchParams, setSearchParams] = useSearchParams();
    const linkedTaskId = searchParams.get('task');
    useEffect(() => {
        if (!linkedTaskId || !tasks.some((task) => task.id === linkedTaskId))
            return;
        setOpenId(linkedTaskId);
        const next = new URLSearchParams(searchParams);
        next.delete('task');
        setSearchParams(next, { replace: true });
    }, [linkedTaskId, searchParams, setSearchParams, tasks]);

    const scoped = useMemo(() => tasks.filter((task) => {
        if (scope && task.projectId && task.projectId !== scope)
            return false;
        if (!scope && boardOwnerId != null && task.assigneeId != null && !isTaskAssignee(task, boardOwnerId))
            return false;
        if (project != null && task.project !== project)
            return false;
        if (mode === 'queue' && (task.done || (task.status !== 'associate' && task.status !== 'partner')))
            return false;
        if (mode === 'queue' && (reviewerId == null || !taskReviewerIds(task).includes(reviewerId)))
            return false;
        if (view === 'list' && task.done && !showArchived)
            return false;
        if (showArchived)
            return task.archived === true;
        return task.archived !== true;
    }), [boardOwnerId, mode, project, reviewerId, scope, showArchived, tasks, view]);
    const visible = useMemo(() => scoped.filter((task) => {
        if (projectFilter && task.project !== projectFilter)
            return false;
        if (statusFilter && columnOf(task) !== statusFilter)
            return false;
        if (streamFilter && task.workstream !== streamFilter)
            return false;
        if (ownerFilter && task.owner !== ownerFilter)
            return false;
        if (priorityFilter && task.priority !== priorityFilter)
            return false;
        if (onlyLate && !isLateTask(task))
            return false;
        if (onlyUrgent && task.priority !== 'high')
            return false;
        if (!needle)
            return true;
        const owner = taskOwnerLabels(task).map((person) => person.name).join(' ');
        const reviewer = task.reviewer && (TASK_PEOPLE as readonly string[]).includes(task.reviewer) ? PERSON_LABEL[task.reviewer].name : '';
        return matchesSearch(`${task.title} ${taskProjectName(task)} ${task.workstream} ${owner} ${reviewer}`, needleTerms);
    }), [needle, needleTerms, onlyLate, onlyUrgent, ownerFilter, priorityFilter, projectFilter, scoped, statusFilter, streamFilter]);
    const lateCount = scoped.filter(isLateTask).length;
    const urgentCount = scoped.filter((task) => !task.done && task.priority === 'high').length;
    const filtersOn = Boolean(onlyLate || onlyUrgent || projectFilter || statusFilter || streamFilter || ownerFilter || priorityFilter);
    const resetFilters = () => {
        setOnlyLate(false);
        setOnlyUrgent(false);
        setProjectFilter('');
        setStatusFilter('');
        setStreamFilter('');
        setOwnerFilter('');
        setPriorityFilter('');
    };

    const placeTask = (task: MineTask, column: string): MineTask => {
        if (!isBuiltin(column))
            return { ...task, boardColumn: column, done: false, approval: false };
        const waitingFor = column === 'waitClient'
            ? (isClientWait(task) ? task.waitingFor : 'Client')
            : column === 'waitGov'
                ? (task.waitingFor && !isClientWait(task) ? task.waitingFor : undefined)
                : task.waitingFor;
        return {
            ...task,
            boardColumn: column,
            done: FINISHED.includes(column),
            approval: FINISHED.includes(column),
            status: statusOf(column),
            waitingFor,
        };
    };
    const moveTask = (id: string, column: string, remember = true) => {
        const source = latest.current.find((task) => task.id === id);
        const sourceColumn = source ? columnOf(source) : '';
        const leavesFinished = FINISHED.includes(sourceColumn) && !(sourceColumn === 'done' && column === 'completed');
        if (remember && source && sourceColumn !== column && (leavesFinished || (column === 'completed' && sourceColumn !== 'done'))) {
            const message = column === 'completed' && !FINISHED.includes(sourceColumn)
                ? 'legalHub.cardCompleteNeedsApproval'
                : sourceColumn === 'completed' ? 'legalHub.cardCompletedLocked' : 'legalHub.cardDoneLocked';
            showToast({ message: t(message) });
            setDragging(null);
            setCardMenu(null);
            setOpenId(id);
            return;
        }
        if (isBuiltin(column) && !DROPPABLE.includes(column)) {
            showToast({ message: t('legalHub.cardMoveLocked') });
            setDragging(null);
            setCardMenu(null);
            setOpenId(id);
            return;
        }
        armFlip('cards');
        let changed = false;
        let before: MineTask | null = null;
        setTasks((current) => current.map((task) => {
            if (task.id !== id)
                return task;
            const from = columnOf(task);
            if (from === column)
                return task;
            changed = true;
            before = task;
            if (remember)
                moveHistory.current.set(id, from);
            else
                moveHistory.current.delete(id);
            return placeTask(task, column);
        }));
        if (!changed)
            return;
        const builtin = isBuiltin(column);
        const previous = before as MineTask | null;
        if (FINISHED.includes(column)) {
            const completing = column === 'completed';
            moveHistory.current.delete(id);
            void runTaskAction(id, completing ? 'complete' : 'approve').then(({ task }) => {
                if (task)
                    replaceTasks(latest.current.map((item) => item.id === id ? { ...item, ...task } : item));
                // With several reviewers the card stays in review until each of them has accepted the work.
                const waiting = task != null && columnOf(task) !== column;
                showToast({
                    message: t(waiting ? 'legalHub.cardAcceptedPartly' : completing ? 'legalHub.cardCompleted' : 'legalHub.cardApproved'),
                    variant: waiting ? 'info' : 'success',
                });
            }).catch((error: unknown) => {
                if (previous)
                    replaceTasks(latest.current.map((item) => item.id === id ? previous : item));
                const reason = error instanceof Error && error.message ? error.message : '';
                showToast({ message: `${t(completing ? 'legalHub.cardCompleteDenied' : 'legalHub.cardApproveDenied')}${reason ? ` ${reason}` : ''}`, variant: 'error' });
            });
            setDragging(null);
            setCardMenu(null);
            return;
        }
        void patchLegalHubTask(id, {
            boardColumn: column,
            status: builtin ? statusOf(column) : undefined,
            approval: FINISHED.includes(column),
        }).then((ok) => {
            if (ok || !previous)
                return;
            moveHistory.current.delete(id);
            replaceTasks(latest.current.map((task) => task.id === id ? previous : task));
            showToast({ message: t('legalHub.cardMoveFailed'), variant: 'error' });
        });
        setDragging(null);
        setCardMenu(null);
    };
    const undoMove = (id: string) => {
        const previous = moveHistory.current.get(id);
        if (!previous)
            return;
        moveTask(id, previous, false);
    };
    const setArchived = (id: string, archived: boolean) => {
        setTasks((current) => current.map((task) => task.id === id ? { ...task, archived } : task));
        void patchLegalHubTask(id, { archived });
        setCardMenu(null);
    };
    useEffect(() => {
        if (cardMenu == null)
            return;
        const close = () => setCardMenu(null);
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape')
                return;
            event.stopPropagation();
            setCardMenu(null);
        };
        window.addEventListener('mousedown', close);
        window.addEventListener('keydown', onKey, true);
        return () => {
            window.removeEventListener('mousedown', close);
            window.removeEventListener('keydown', onKey, true);
        };
    }, [cardMenu]);

    const reorderColumns = (from: string, to: string) => {
        if (from === to)
            return;
        armFlip('columns');
        columnsTouched.current = true;
        columnsReady.current = true;
        setColumnOrder((current) => {
            const fromIndex = current.indexOf(from);
            const toIndex = current.indexOf(to);
            if (fromIndex < 0 || toIndex < 0)
                return current;
            const next = [...current];
            const [item] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, item!);
            writeStored(COLUMN_ORDER_KEY, next);
            return next;
        });
        setColumnDrag(null);
        setColumnOver(null);
    };

    const addColumn = (title: string) => {
        const name = title.trim();
        if (!name)
            return;
        const id = `c-${Date.now().toString(36)}`;
        armFlip('columns');
        setCustomColumns((current) => {
            const next = [...current, { id, title: name }];
            writeStored(CUSTOM_COLUMNS_KEY, next);
            return next;
        });
        setColumnOrder((current) => {
            const next = [...current, id];
            writeStored(COLUMN_ORDER_KEY, next);
            return next;
        });
        requestAnimationFrame(() => {
            const board = boardRef.current;
            if (board)
                board.scrollLeft = board.scrollWidth;
        });
    };

    const removeColumn = (id: string) => {
        armFlip('columns');
        setCustomColumns((current) => {
            const next = current.filter((column) => column.id !== id);
            writeStored(CUSTOM_COLUMNS_KEY, next);
            return next;
        });
        setColumnOrder((current) => {
            const next = current.filter((column) => column !== id);
            writeStored(COLUMN_ORDER_KEY, next);
            return next;
        });
        setTasks((current) => current.map((task) => (
            task.boardColumn === id ? { ...task, boardColumn: undefined } : task
        )));
    };

    const openComposer = (column: string | null) => {
        setComposeColumn(column);
        setComposer(true);
    };
    const closeComposer = () => {
        setComposer(false);
        setComposeColumn(null);
    };

    useLayoutEffect(() => {
        const board = boardRef.current;
        const kind = flip.current;
        flip.current = null;
        if (!board || kind == null || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        const [selector, attr, store] = kind === 'columns'
            ? ['[data-col]', 'data-col', colBoxes.current] as const
            : ['[data-card]', 'data-card', cardBoxes.current] as const;
        const next = measureBoard(board, selector, attr);
        for (const [id, node, box] of next) {
            const prev = store.get(id);
            if (!prev)
                continue;
            const dx = prev.left - box.left;
            const dy = prev.top - box.top;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                node.animate(
                    [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
                    { duration: kind === 'columns' ? 320 : 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
                );
            }
        }
        store.clear();
    });

    useEffect(() => {
        const board = boardEl;
        if (!board || view !== 'board')
            return;
        let pan: { x: number; left: number; pointerId: number } | null = null;
        const onDown = (event: PointerEvent) => {
            if (event.button !== 0)
                return;
            const target = event.target;
            if (!(target instanceof Element))
                return;
            if (target.closest('button, a, input, textarea, select, label, [draggable="true"], .lh-my__card, .lh-my__adder'))
                return;
            const rect = board.getBoundingClientRect();
            if (event.clientY >= rect.bottom - 18)
                return;
            event.preventDefault();
            pan = { x: event.clientX, left: board.scrollLeft, pointerId: event.pointerId };
            board.classList.add('is-panning');
            board.setPointerCapture(event.pointerId);
        };
        const onMove = (event: PointerEvent) => {
            if (!pan || event.pointerId !== pan.pointerId)
                return;
            board.scrollLeft = pan.left - (event.clientX - pan.x);
        };
        const onUp = (event: PointerEvent) => {
            if (!pan || event.pointerId !== pan.pointerId)
                return;
            if (board.hasPointerCapture(pan.pointerId))
                board.releasePointerCapture(pan.pointerId);
            pan = null;
            board.classList.remove('is-panning');
        };
        board.addEventListener('pointerdown', onDown);
        board.addEventListener('pointermove', onMove);
        board.addEventListener('pointerup', onUp);
        board.addEventListener('pointercancel', onUp);
        board.addEventListener('lostpointercapture', onUp);
        return () => {
            board.classList.remove('is-panning');
            board.removeEventListener('pointerdown', onDown);
            board.removeEventListener('pointermove', onMove);
            board.removeEventListener('pointerup', onUp);
            board.removeEventListener('pointercancel', onUp);
            board.removeEventListener('lostpointercapture', onUp);
        };
    }, [boardEl, view]);

    useEffect(() => {
        if (!dragging && !columnDrag)
            return;
        const board = boardRef.current;
        if (!board)
            return;
        let dx = 0;
        let frame = 0;
        const onOver = (event: globalThis.DragEvent) => {
            const rect = board.getBoundingClientRect();
            const edge = 72;
            if (event.clientX < rect.left + edge)
                dx = -16;
            else if (event.clientX > rect.right - edge)
                dx = 16;
            else
                dx = 0;
        };
        const tick = () => {
            if (dx)
                board.scrollLeft += dx;
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        window.addEventListener('dragover', onOver);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('dragover', onOver);
        };
    }, [columnDrag, dragging]);

    const canCreate = mode === 'mine';
    const title = heading?.trim()
        || (project != null ? PROJECT_TITLE[project] : t(mode === 'queue' ? 'legalHub.sideReview' : 'legalHub.myTasks'));
    const projectOptions = useMemo(
        () => [{ id: '' as const, label: t('legalHub.boardAllProjects') }, ...TASK_PROJECTS.map((id) => ({ id, label: PROJECT_TITLE[id] }))],
        [t],
    );
    const statusOptions = useMemo(() => {
        const ids: string[] = mode === 'queue' ? ['associate', 'partner'] : [...COLUMNS, ...customColumns.map((column) => column.id)];
        return [{ id: '' as const, label: t('legalHub.boardAllStatuses') }, ...ids.map((id) => ({
            id,
            label: customColumns.find((column) => column.id === id)?.title ?? (isBuiltin(id) ? t(COLUMN_LABEL[id]) : id),
        }))];
    }, [customColumns, mode, t]);
    const streamOptions = useMemo(() => {
        const names = [...new Set(scoped.map((task) => task.workstream).filter((name) => name && name !== '—'))];
        names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        return [{ id: '', label: t('legalHub.boardAllStreams') }, ...names.map((name) => ({ id: name, label: name }))];
    }, [scoped, t]);
    const ownerOptions = useMemo(
        () => [{ id: '' as const, label: t('legalHub.boardAllOwners') }, ...TASK_PEOPLE.map((id) => ({ id, label: PERSON_LABEL[id].name }))],
        [t],
    );
    const priorityOptions = useMemo(
        () => [{ id: '' as const, label: t('legalHub.boardAllPriorities') }, ...TASK_PRIORITIES.map((id) => ({ id, label: t(PRIORITY_LABEL[id]) }))],
        [t],
    );

    type BoardColumnModel = { id: string; label: string; hint: string | null; review: boolean; droppable: boolean; canAdd: boolean; custom: boolean; cards: MineTask[] };
    const columns: BoardColumnModel[] = mode === 'queue'
        ? ([
            { id: 'overdue', label: 'legalHub.queueDueOverdue', hint: 'legalHub.queueDueSubOverdue' },
            { id: 'today', label: 'legalHub.queueDueToday', hint: 'legalHub.queueDueSubToday' },
            { id: 'tomorrow', label: 'legalHub.queueDueTomorrow', hint: 'legalHub.queueDueSubTomorrow' },
            { id: 'week', label: 'legalHub.queueDueWeek', hint: 'legalHub.queueDueSubWeek' },
            { id: 'later', label: 'legalHub.queueDueLater', hint: 'legalHub.queueDueSubLater' },
        ] as { id: DueColumn; label: TranslationKey; hint: TranslationKey }[]).map((column) => ({
            id: column.id,
            label: t(column.label),
            hint: t(column.hint),
            review: false,
            droppable: false,
            canAdd: false,
            custom: false,
            cards: visible.filter((task) => dueColumnOf(task) === column.id).sort((a, b) => a.clientOn.localeCompare(b.clientOn)),
        }))
        : columnOrder.flatMap((column): BoardColumnModel[] => {
            const custom = customColumns.find((item) => item.id === column);
            const cards = visible
                .filter((task) => columnOf(task) === column)
                .sort((a, b) => Number(isLateTask(b)) - Number(isLateTask(a)) || Number(b.priority === 'high') - Number(a.priority === 'high') || a.clientOn.localeCompare(b.clientOn));
            if (custom) {
                return [{
                    id: custom.id,
                    label: custom.title,
                    hint: null,
                    review: false,
                    droppable: true,
                    canAdd: canCreate,
                    custom: true,
                    cards,
                }];
            }
            if (!isBuiltin(column))
                return [];
            const sub = COLUMN_SUB[column];
            return [{
                id: column,
                label: t(COLUMN_LABEL[column]),
                hint: sub ? t(sub) : null,
                review: LOCKED.includes(column),
                droppable: DROPPABLE.includes(column),
                canAdd: canCreate && QUICK_ADD.includes(column),
                custom: false,
                cards,
            }];
        });
    const shownColumns = columns.filter((column) => !hideEmpty || column.custom || column.cards.length > 0 || (dragging != null && column.droppable));
    const hiddenCount = columns.length - shownColumns.length;
    const shownTitle = heading?.trim() || boardTitle.trim() || title;
    const setChrome = useSetLegalHubChrome();
    useEffect(() => {
        setChrome(undefined);
        try {
            const keys: string[] = [];
            for (let index = 0; index < localStorage.length; index += 1) {
                const key = localStorage.key(index);
                if (key?.startsWith('lh-board-bg-'))
                    keys.push(key);
            }
            keys.forEach((key) => localStorage.removeItem(key));
        }
        catch {
        }
    }, [setChrome]);
    const toolbar = (
        <div className="lh-bt">
            <div className="lh-bt__head">
                <div className="lh-bt__title">
                    {onBack ? (
                        <nav className="lh-bt__crumbs" aria-label={t('legalHub.projects')}>
                            <button type="button" onClick={onBack}>{t('legalHub.projectsBack')}</button>
                            <span aria-hidden>/</span>
                        </nav>
                    ) : null}
                    <h1 title={shownTitle}>{shownTitle}</h1>
                    {headingNote?.trim() ? <span className="lh-bt__client">{headingNote.trim()}</span> : null}
                    <span className="lh-bt__meta" hidden={loading && tasks.length === 0}>
                        {t(taskCountKey(visible.length)).replace('{count}', String(visible.length))}
                        {lateCount > 0 ? <em>{t('legalHub.boardLate').replace('{count}', String(lateCount))}</em> : null}
                    </span>
                </div>
                <div className="lh-bt__actions">
                    {scope == null && mode === 'mine' ? (
                        <button type="button" className="lh-bt__filter lh-bt__map" aria-label={t('legalHub.projects')} title={t('legalHub.projects')} onClick={() => navigate(legalHubSectionUrl('projects'))}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                <path d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4Z" />
                                <path d="M9 4v13.5M15 6.5V20" />
                            </svg>
                            <span className="lh-bt__map-label">{t('legalHub.projects')}</span>
                        </button>
                    ) : null}
                    <div className="lh-bt__menu" ref={filtersRef}>
                        <button type="button" className={`lh-bt__filter${filtersOpen || filtersOn ? ' is-on' : ''}`} aria-expanded={filtersOpen} aria-haspopup="dialog" onClick={() => setFiltersOpen((value) => !value)}>
                            <IconFilter />
                            {t('legalHub.boardFilters')}
                            {filtersOn ? <em>{[onlyLate, onlyUrgent, projectFilter, statusFilter, streamFilter, ownerFilter, priorityFilter].filter(Boolean).length}</em> : null}
                        </button>
                        {filtersOpen ? (
                            <div className="lh-bt__panel" role="dialog" aria-label={t('legalHub.boardFilters')}>
                                <div className="lh-bt__chips">
                                    <button type="button" className={`lh-bt__chip lh-bt__chip--late${onlyLate ? ' is-on' : ''}`} aria-pressed={onlyLate} disabled={lateCount === 0 && !onlyLate} onClick={() => setOnlyLate((value) => !value)}>
                                        <i aria-hidden />
                                        {t('legalHub.boardFilterLate')}
                                        <em>{lateCount}</em>
                                    </button>
                                    <button type="button" className={`lh-bt__chip${showArchived ? ' is-on' : ''}`} aria-pressed={showArchived} onClick={() => setShowArchived((value) => !value)}>
                                        {t('legalHub.boardShowArchive')}
                                    </button>
                                    <button type="button" className={`lh-bt__chip${onlyUrgent ? ' is-on' : ''}`} aria-pressed={onlyUrgent} disabled={urgentCount === 0 && !onlyUrgent} onClick={() => setOnlyUrgent((value) => !value)}>
                                        <IconFlag />
                                        {t('legalHub.boardFilterUrgent')}
                                        <em>{urgentCount}</em>
                                    </button>
                                </div>
                                {project == null ? (
                                    <FilterPick label={t('legalHub.taskColProject')} value={projectFilter} items={projectOptions} noMatch={t('legalHub.teamNoMatch')} onSelect={setProjectFilter} />
                                ) : null}
                                <FilterPick label={t('legalHub.taskColStatus')} value={statusFilter} items={statusOptions} noMatch={t('legalHub.teamNoMatch')} onSelect={setStatusFilter} />
                                <FilterPick label={t('legalHub.taskColWorkstream')} value={streamFilter} items={streamOptions} noMatch={t('legalHub.teamNoMatch')} onSelect={setStreamFilter} />
                                <FilterPick label={t('legalHub.taskColOwner')} value={ownerFilter} items={ownerOptions} noMatch={t('legalHub.teamNoMatch')} onSelect={setOwnerFilter} />
                                <FilterPick label={t('legalHub.taskColPriority')} value={priorityFilter} items={priorityOptions} noMatch={t('legalHub.teamNoMatch')} onSelect={setPriorityFilter} />
                                {view === 'board' && mode === 'mine' && columnOrder.join() !== mergeColumnOrder([], customColumns.map((column) => column.id)).join() ? (
                                    <button
                                        type="button"
                                        className="lh-bt__reset"
                                        onClick={() => {
                                            armFlip('columns');
                                            columnsTouched.current = true;
                                            setColumnOrder(mergeColumnOrder([], customColumns.map((column) => column.id)));
                                        }}
                                    >
                                        {t('legalHub.boardResetColumns')}
                                    </button>
                                ) : null}
                                {view === 'board' ? (
                                    <label className={`lh-bt__toggle${hideEmpty ? ' is-on' : ''}`}>
                                        <input type="checkbox" checked={hideEmpty} onChange={(event) => setHideEmpty(event.target.checked)} />
                                        {t('legalHub.boardHideEmpty')}
                                        {hideEmpty && hiddenCount > 0 ? <em>{t('legalHub.boardHiddenCount').replace('{count}', String(hiddenCount))}</em> : null}
                                    </label>
                                ) : null}
                                {filtersOn ? (
                                    <button type="button" className="lh-bt__reset" onClick={resetFilters}>{t('legalHub.myTasksClear')}</button>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                    <div className="lh-bt__seg" role="group" aria-label={t('legalHub.viewAria')}>
                        <button type="button" className={view === 'board' ? 'is-on' : ''} aria-pressed={view === 'board'} onClick={() => setView('board')}>
                            <IconBoard />
                            {t('legalHub.boardViewBoard')}
                        </button>
                        <button type="button" className={view === 'list' ? 'is-on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>
                            <IconList />
                            {t('legalHub.boardViewList')}
                        </button>
                    </div>
                    {canCreate ? (
                        <button type="button" className="lh-bt__new" onClick={() => openComposer(null)}>
                            <span aria-hidden>+</span>
                            {t('legalHub.myTasksNew')}
                        </button>
                    ) : null}
                </div>
            </div>
            {scope ? (
                <ProjectStageStrip
                    stages={scoped.filter((task) => task.archived !== true).map((task) => {
                        const column = columnOf(task);
                        return isBuiltin(column) ? COLUMN_STAGE[column] : 'progress';
                    })}
                    onMap={onBack}
                />
            ) : null}
        </div>
    );

    const drawer = openTask ? (
        <LegalHubTaskDrawer
            key={openTask.id}
            task={openTask}
            owner={null}
            onClose={() => setOpenId(null)}
            onReviewed={(patch) => {
                setTasks((current) => current.map((item) => item.id === openTask.id ? { ...item, ...patch } : item));
            }}
            onEdited={(patch) => {
                setTasks((current) => current.map((item) => item.id === openTask.id ? { ...item, ...patch } : item));
            }}
        />
    ) : null;
    const dialog = composer ? (
        <NewTaskDialog
            fixedProjectId={scope}
            boardOwnerId={boardOwnerId}
            column={composeColumn}
            onClose={closeComposer}
            onCreate={(created) => {
                setTasks((current) => [...current.filter((item) => item.id !== created.id), created]);
                closeComposer();
            }}
        />
    ) : null;
    const menuTask = cardMenu == null ? null : tasks.find((task) => task.id === cardMenu.id) ?? null;
    const cardMenuNode = cardMenu != null && menuTask != null ? createPortal(
        <div
            className="lh-card-menu"
            role="menu"
            style={{ top: Math.max(8, Math.min(cardMenu.y, window.innerHeight - 420)), left: Math.max(8, Math.min(cardMenu.x, window.innerWidth - 230)) }}
            onMouseDown={(event) => event.stopPropagation()}
        >
            <button type="button" role="menuitem" onClick={() => { setOpenId(menuTask.id); setCardMenu(null); }}>{t('legalHub.cardOpen')}</button>
            {columnOf(menuTask) === 'completed' ? null : (
                <>
                    <p className="lh-card-menu__label">{t('legalHub.cardMoveTo')}</p>
                    {/* «Завершено» is reached only from «Утверждено», and an approved card can go nowhere else. */}
                    {columns.filter((column) => column.droppable && column.id !== columnOf(menuTask)
                        && (columnOf(menuTask) === 'done') === (column.id === 'completed')).map((column) => (
                        <button key={column.id} type="button" role="menuitem" className="lh-card-menu__move" onClick={() => moveTask(menuTask.id, column.id)}>
                            {column.label}
                        </button>
                    ))}
                </>
            )}
            <button type="button" role="menuitem" className="lh-card-menu__flow" onClick={() => { setOpenId(menuTask.id); setCardMenu(null); }}>{t('legalHub.cardWorkflow')}</button>
            <button type="button" role="menuitem" disabled={!moveHistory.current.has(menuTask.id)} onClick={() => undoMove(menuTask.id)}>{t('legalHub.cardUndoMove')}</button>
            <button type="button" role="menuitem" onClick={() => setArchived(menuTask.id, menuTask.archived !== true)}>
                {menuTask.archived ? t('legalHub.unarchive') : t('legalHub.archive')}
            </button>
        </div>,
        document.body,
    ) : null;
    const noMatch = visible.length === 0 && (filtersOn || needle) ? (
        <div className="lh-rows__empty">
            <strong>{t('legalHub.boardNoMatch')}</strong>
            {filtersOn ? <button type="button" className="lh-bt__reset" onClick={resetFilters}>{t('legalHub.myTasksClear')}</button> : null}
        </div>
    ) : null;

    if (view === 'list') {
        const listed = [...visible].sort((a, b) => a.clientOn.localeCompare(b.clientOn));
        const emptyTitle = mode === 'queue' ? t('legalHub.queueEmptyTitle') : t('legalHub.myTasksEmptyTitle');
        const emptyText = mode === 'queue' ? t('legalHub.queueEmptyText') : t('legalHub.myTasksEmptyText');
        return (
            <div className="lh-my lh-my--docket lh-my--list">
                {toolbar}
                <div key={view} className="lh-my__swap">
                    <div className={`lh-rows${project == null ? '' : ' lh-rows--one'}`}>
                        {noMatch ?? (listed.length === 0 ? (
                            <div className="lh-rows__empty">
                                <strong>{emptyTitle}</strong>
                                <p>{emptyText}</p>
                            </div>
                        ) : (
                            <div className="lh-mt">
                                <table className="lh-mt__table">
                                    <colgroup>
                                        <col />
                                        <col className="lh-mt__col-owner" />
                                        <col className="lh-mt__col-status" />
                                        <col className="lh-mt__col-due" />
                                    </colgroup>
                                    <thead>
                                        <tr>
                                            <th scope="col">{t('legalHub.taskColTitle')}</th>
                                            <th scope="col">{t('legalHub.taskColOwner')}</th>
                                            <th scope="col">{t('legalHub.taskColStatus')}</th>
                                            <th scope="col">{t('legalHub.taskColClient')}</th>
                                        </tr>
                                    </thead>
                                    {listGroups(listed, project == null).map((group) => (
                                        <tbody key={group.key} aria-label={group.name}>
                                            {project == null ? (
                                                <tr className="lh-mt__group">
                                                    <th scope="colgroup" colSpan={4}>
                                                        <span className="lh-mt__group-name" title={group.name}>{group.name}</span>
                                                        <span className="lh-mt__group-count">{group.tasks.length}</span>
                                                        {group.late ? <span className="lh-mt__group-late">{t('legalHub.mapOverdue').replace('{count}', String(group.late))}</span> : null}
                                                    </th>
                                                </tr>
                                            ) : null}
                                            {group.tasks.map((task) => {
                                                const column = columnOf(task);
                                                const owner = taskOwnerLabels(task).map((person) => person.name).join(', ');
                                                const reviewer = task.reviewer && (TASK_PEOPLE as readonly string[]).includes(task.reviewer) ? PERSON_LABEL[task.reviewer] : null;
                                                const stream = task.workstream && task.workstream !== '—' ? task.workstream : '';
                                                const delta = dayDelta(task.clientOn);
                                                const late = delta < 0;
                                                const soon = !late && delta <= 1;
                                                const tone = late ? ' is-late' : soon ? ' is-soon' : '';
                                                return (
                                                    <tr
                                                        key={task.id}
                                                        className={`lh-mt__row${late ? ' is-late' : ''}`}
                                                        onClick={() => setOpenId(task.id)}
                                                        onContextMenu={(event) => {
                                                            event.preventDefault();
                                                            setCardMenu({ x: event.clientX, y: event.clientY, id: task.id });
                                                        }}
                                                    >
                                                        <td className="lh-mt__task">
                                                            <button type="button" className="lh-mt__open" onClick={(event) => { event.stopPropagation(); setOpenId(task.id); }}>
                                                                {task.priority === 'high' ? <span className="lh-mt__flag" title={t('legalHub.myTasksUrgent')}><IconFlag /></span> : null}
                                                                <span className="lh-mt__title" title={task.title}>{task.title}</span>
                                                            </button>
                                                            {stream ? <small className="lh-mt__stream">{stream}</small> : null}
                                                        </td>
                                                        <td className="lh-mt__owner">
                                                            <span title={owner}>{owner}</span>
                                                            {reviewer ? <small>→ {reviewer.name}</small> : null}
                                                        </td>
                                                        <td className="lh-mt__status">
                                                            <span className={`lh-rows__stage lh-rows__stage--${column}`}>{customColumns.find((item) => item.id === column)?.title ?? (isBuiltin(column) ? t(COLUMN_LABEL[column]) : column)}</span>
                                                        </td>
                                                        <td className={`lh-mt__due${tone}`}>
                                                            <span>{shortDate(task.clientOn, locale)}</span>
                                                            <small>{dueText(delta, t)}</small>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    ))}
                                </table>
                            </div>
                        ))}
                    </div>
                </div>
                {drawer}
                {dialog}
                {cardMenuNode}
            </div>
        );
    }

    return (
        <div className="lh-my lh-my--docket">
            {toolbar}
            <div key={view} className="lh-my__swap">
                {loading && tasks.length === 0 ? <BoardSkeleton label={t('legalHub.boardLoading')} /> : noMatch ?? (
                    <div className="lh-my__board" ref={attachBoard}>
                        {shownColumns.map((column) => (
                            <BoardColumnView
                                key={column.id}
                                id={column.id}
                                title={column.label}
                                hint={column.hint}
                                review={column.review}
                                cards={column.cards}
                                showProject={project == null && !scope}
                                collapsed={collapsed.includes(column.id) && dragging == null && columnDrag == null}
                                onToggleCollapsed={() => toggleCollapsed(column.id)}
                                droppable={column.droppable}
                                dragging={dragging}
                                reorderable={mode === 'mine'}
                                columnDrag={columnDrag}
                                columnOver={columnOver === column.id}
                                onColumnDragStart={setColumnDrag}
                                onColumnDragEnd={() => {
                                    setColumnDrag(null);
                                    setColumnOver(null);
                                }}
                                onColumnOver={setColumnOver}
                                onColumnDrop={reorderColumns}
                                onAdd={() => openComposer(column.id as BoardColumn)}
                                canAdd={column.canAdd}
                                onMove={(id) => moveTask(id, column.id)}
                                onDragStart={setDragging}
                                onDragEnd={endDrag}
                                onOpen={setOpenId}
                                onCardMenu={setCardMenu}
                                onRemove={column.custom ? () => removeColumn(column.id) : undefined}
                            />
                        ))}
                        {mode === 'mine' ? <ColumnAdder onCreate={addColumn} /> : null}
                    </div>
                )}
            </div>
            {drawer}
            {dialog}
            {cardMenuNode}
        </div>
    );
}

function measureBoard(board: HTMLElement, selector: string, attr: string): Array<[string, HTMLElement, { left: number; top: number }]> {
    const boardBox = board.getBoundingClientRect();
    const out: Array<[string, HTMLElement, { left: number; top: number }]> = [];
    board.querySelectorAll<HTMLElement>(selector).forEach((node) => {
        const id = node.getAttribute(attr);
        if (!id)
            return;
        const box = node.getBoundingClientRect();
        out.push([id, node, { left: box.left - boardBox.left + board.scrollLeft, top: box.top - boardBox.top + board.scrollTop }]);
    });
    return out;
}

function BoardColumnView({ id, title, hint, review, cards, showProject, collapsed, onToggleCollapsed, droppable, dragging, reorderable, columnDrag, columnOver, onColumnDragStart, onColumnDragEnd, onColumnOver, onColumnDrop, onAdd, canAdd, onMove, onDragStart, onDragEnd, onOpen, onCardMenu, onRemove }: {
    id: string;
    title: string;
    hint: string | null;
    review: boolean;
    cards: MineTask[];
    showProject: boolean;
    collapsed: boolean;
    onToggleCollapsed: () => void;
    droppable: boolean;
    dragging: string | null;
    reorderable: boolean;
    columnDrag: string | null;
    columnOver: boolean;
    onColumnDragStart: (id: string) => void;
    onColumnDragEnd: () => void;
    onColumnOver: (id: string | null) => void;
    onColumnDrop: (from: string, to: string) => void;
    onAdd: () => void;
    canAdd: boolean;
    onMove: (id: string) => void;
    onDragStart: (id: string) => void;
    onDragEnd: () => void;
    onOpen: (id: string) => void;
    onCardMenu: (menu: { x: number; y: number; id: string }) => void;
    onRemove?: () => void;
}) {
    const { t } = useI18n();
    const foldLabel = t(collapsed ? 'legalHub.myTasksColumnExpand' : 'legalHub.myTasksColumnCollapse');
    const moveLabel = t('legalHub.boardMoveColumn');
    const lateCount = cards.filter((task) => !task.done && dayDelta(task.clientOn) < 0).length;
    const onDragOver = (event: DragEvent) => {
        if (columnDrag) {
            if (reorderable && columnDrag !== id) {
                event.preventDefault();
                onColumnOver(id);
            }
            return;
        }
        if (!droppable || !dragging)
            return;
        event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
        if (columnDrag) {
            event.preventDefault();
            onColumnDrop(columnDrag, id);
            return;
        }
        if (!droppable || !dragging)
            return;
        event.preventDefault();
        onMove(dragging);
    };
    const grip = reorderable ? (
        <ColumnGrip
            label={moveLabel}
            folded={collapsed}
            onDragStart={() => onColumnDragStart(id)}
            onDragEnd={onColumnDragEnd}
        />
    ) : null;
    if (collapsed) {
        return (
            <section
                className={`lh-my__col lh-my__col--${id} is-folded${columnDrag === id ? ' is-col-dragging' : ''}${columnOver ? ' is-target' : ''}`}
                data-col={id}
                aria-label={title}
                onDragOver={onDragOver}
                onDragLeave={(event) => {
                    if (!columnDrag || event.currentTarget.contains(event.relatedTarget as Node))
                        return;
                    onColumnOver(null);
                }}
                onDrop={onDrop}
            >
                {grip}
                <button type="button" className="lh-my__fold-spine" aria-label={`${foldLabel}: ${title}`} title={foldLabel} onClick={onToggleCollapsed}>
                    <span className={`lh-my__dot lh-my__dot--${id}`} aria-hidden />
                    <em className={lateCount > 0 ? 'is-late' : ''}>{cards.length}</em>
                    <span className="lh-my__fold-label">{title}</span>
                </button>
            </section>
        );
    }
    return (
        <section
            className={`lh-my__col lh-my__col--${id}${cards.length === 0 && !dragging ? ' is-empty' : ''}${columnDrag === id ? ' is-col-dragging' : ''}${columnOver || (dragging && droppable) ? ' is-target' : ''}${dragging && !droppable && !columnDrag ? ' is-locked-col' : ''}`}
            data-col={id}
            aria-label={title}
            onDragOver={onDragOver}
            onDragLeave={(event) => {
                if (!columnDrag || event.currentTarget.contains(event.relatedTarget as Node))
                    return;
                onColumnOver(null);
            }}
            onDrop={onDrop}
        >
            <header>
                {grip}
                <span className={`lh-my__dot lh-my__dot--${id}`} aria-hidden />
                <span className="lh-my__col-title" title={hint ?? undefined}>
                    <strong>{title}</strong>
                    <em>{cards.length}</em>
                </span>
                {review ? (
                    <span className="lh-my__lock" title={hint ?? undefined}>
                        <LockIcon />
                    </span>
                ) : null}
                {onRemove ? (
                    <button type="button" className="lh-my__col-remove" aria-label={t('legalHub.boardRemoveColumn')} title={t('legalHub.boardRemoveColumn')} onClick={onRemove}>×</button>
                ) : null}
                <button type="button" className="lh-my__fold-btn" aria-label={foldLabel} title={foldLabel} onClick={onToggleCollapsed}>
                    <FoldIcon />
                </button>
            </header>
            {cards.length === 0 ? <p className="lh-my__empty">{droppable ? t('legalHub.myTasksDrop') : t('legalHub.myTasksColEmpty')}</p> : null}
            {cards.length > 0 ? (
                <ul>
                    {cards.map((task) => (
                        <TaskCard
                            key={task.id}
                            task={task}
                            showProject={showProject}
                            draggable={droppable && !columnDrag && id !== 'completed'}
                            lifting={dragging === task.id}
                            onDragStart={onDragStart}
                            onDragEnd={onDragEnd}
                            onOpen={onOpen}
                            onMenu={onCardMenu}
                        />
                    ))}
                </ul>
            ) : null}
            {canAdd ? (
                <div className="lh-my__quick">
                    <button type="button" onClick={onAdd}>+ {t('legalHub.myTasksAddCard')}</button>
                </div>
            ) : null}
        </section>
    );
}

function ColumnGrip({ label, folded, onDragStart, onDragEnd }: {
    label: string;
    folded: boolean;
    onDragStart: () => void;
    onDragEnd: () => void;
}) {
    return (
        <button
            type="button"
            className={`lh-my__col-grip${folded ? ' lh-my__col-grip--fold' : ''}`}
            draggable
            aria-label={label}
            title={label}
            onClick={(event) => event.stopPropagation()}
            onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.setData('application/x-lh-column', '1');
                event.dataTransfer.effectAllowed = 'move';
                onDragStart();
            }}
            onDragEnd={(event) => {
                event.stopPropagation();
                onDragEnd();
            }}
        >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="9" cy="7" r="1.4" />
                <circle cx="15" cy="7" r="1.4" />
                <circle cx="9" cy="12" r="1.4" />
                <circle cx="15" cy="12" r="1.4" />
                <circle cx="9" cy="17" r="1.4" />
                <circle cx="15" cy="17" r="1.4" />
            </svg>
        </button>
    );
}

function LockIcon() {
    return (
        <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </svg>
    );
}

function FoldIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m11 7-5 5 5 5" />
            <path d="m18 7-5 5 5 5" />
        </svg>
    );
}

function IconFilter() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 5h16l-6 7v6l-4 2v-8z" />
        </svg>
    );
}

function IconBoard() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="5" height="16" rx="1.5" />
            <rect x="10" y="4" width="5" height="11" rx="1.5" />
            <rect x="17" y="4" width="4" height="7" rx="1.5" />
        </svg>
    );
}

function IconList() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
        </svg>
    );
}

function IconFlag() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 21V4" />
            <path d="M5 4h11l-2 4 2 4H5" />
        </svg>
    );
}

const TaskCard = memo(function TaskCard({ task, showProject, draggable, lifting, onDragStart, onDragEnd, onOpen, onMenu }: {
    task: MineTask;
    showProject: boolean;
    draggable: boolean;
    lifting: boolean;
    onDragStart: (id: string) => void;
    onDragEnd: () => void;
    onOpen: (id: string) => void;
    onMenu: (menu: { x: number; y: number; id: string }) => void;
}) {
    const { t, locale } = useI18n();
    const dragged = useRef(false);
    const owners = taskOwnerLabels(task);
    const ownerNames = owners.map((person) => person.name).join(', ');
    const reviewer = task.reviewer && (TASK_PEOPLE as readonly string[]).includes(task.reviewer) ? PERSON_LABEL[task.reviewer] : null;
    const clientLate = !task.done && dayDelta(task.clientOn) < 0;
    const soon = !task.done && !clientLate && dayDelta(task.clientOn) <= 1;
    const due = `${shortDate(task.clientOn, locale)} · ${task.done ? t(task.boardColumn === 'completed' ? 'legalHub.taskStageCompleted' : 'legalHub.taskStageApproved') : dueText(dayDelta(task.clientOn), t)}`;
    const context = [showProject ? taskProjectName(task) : '', task.workstream && task.workstream !== '—' ? task.workstream : ''].filter(Boolean).join(' · ');
    const stage = columnOf(task);
    const checks = task.checkTotal ?? 0;
    const checksDone = task.checkDone ?? 0;
    return (
        <li
            data-card={task.id}
            data-stage={stage}
            className={`lh-my__card${draggable ? '' : ' is-locked'}${lifting ? ' is-lifting' : ''}${clientLate ? ' is-late' : ''}${task.done ? ' is-done' : ''}`}
            title={draggable ? t('legalHub.cardDragHint') : t('legalHub.myTasksLocked')}
            draggable={draggable}
            tabIndex={0}
            role="button"
            aria-label={`${task.title}. ${due}`}
            onDragStart={() => {
                dragged.current = true;
                onDragStart(task.id);
            }}
            onDragEnd={() => {
                onDragEnd();
                window.setTimeout(() => {
                    dragged.current = false;
                }, 0);
            }}
            onClick={() => {
                if (dragged.current)
                    return;
                onOpen(task.id);
            }}
            onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onMenu({ x: event.clientX, y: event.clientY, id: task.id });
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpen(task.id);
                }
            }}
        >
            <span className="lh-card__labels" aria-hidden>
                <i className={`lh-card__label lh-card__label--${isBuiltin(stage) ? stage : 'custom'}`} />
                {task.priority === 'high' && !task.done ? <i className="lh-card__label lh-card__label--urgent" /> : null}
            </span>
            <strong>
                {task.priority === 'high' && !task.done ? <span className="lh-my__hot" title={t('legalHub.myTasksUrgent')}><IconFlag /></span> : null}
                {task.title}
            </strong>
            {context ? <span className="lh-my__context">{context}</span> : null}
            <span className="lh-my__card-foot">
                <span className={`lh-my__duepill${clientLate ? ' is-late' : ''}${soon ? ' is-soon' : ''}${task.done ? ' is-done' : ''}`}>{due}</span>
                <span className="lh-card__badges">
                    {task.commentCount ? (
                        <span className="lh-card__badge" title={t('legalHub.cardBadgeComments')}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                            {task.commentCount}
                        </span>
                    ) : null}
                    {task.fileCount ? (
                        <span className="lh-card__badge" title={t('legalHub.cardBadgeFiles')}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg>
                            {task.fileCount}
                        </span>
                    ) : null}
                    {checks ? (
                        <span className={`lh-card__badge${checksDone === checks ? ' is-complete' : ''}`} title={t('legalHub.cardBadgeChecks')}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                            {checksDone}/{checks}
                        </span>
                    ) : null}
                </span>
                <AssigneeAvatars people={owners} tone={task.assigneeName ? '' : ` lh-tasks__avatar--${task.owner}`} title={reviewer ? `${ownerNames} → ${reviewer.name}` : ownerNames} />
            </span>
            <button
                type="button"
                className="lh-my__card-more"
                aria-label={`${t('legalHub.cardMenuAria')}: ${task.title}`}
                title={t('legalHub.cardMenuAria')}
                draggable={false}
                onMouseDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                    event.stopPropagation();
                    const box = event.currentTarget.getBoundingClientRect();
                    onMenu({ x: box.right - 220, y: box.bottom + 4, id: task.id });
                }}
            >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
            </button>
            <LegalHubRemindBell task={task} variant="card" />
        </li>
    );
});

function BoardSkeleton({ label }: { label: string }) {
    const shape = [3, 2, 1, 2, 0, 1];
    return (
        <div className="lh-skel" role="status" aria-busy="true" aria-label={label}>
            {shape.map((cards, column) => (
                <div key={column} className="lh-skel__col" aria-hidden>
                    <span className="lh-skel__bar lh-skel__bar--head" />
                    {Array.from({ length: cards }, (_, index) => (
                        <span key={index} className="lh-skel__card">
                            <span className="lh-skel__bar lh-skel__bar--label" />
                            <span className="lh-skel__bar" />
                            <span className="lh-skel__bar lh-skel__bar--short" />
                        </span>
                    ))}
                    <span className="lh-skel__bar lh-skel__bar--add" />
                </div>
            ))}
        </div>
    );
}

function ColumnAdder({ onCreate }: { onCreate: (title: string) => void }) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const submit = () => {
        const name = title.trim();
        if (!name)
            return;
        onCreate(name);
        setTitle('');
        setOpen(false);
    };
    if (!open) {
        return (
            <div className="lh-my__adder">
                <button type="button" className="lh-my__add" onClick={() => setOpen(true)}>+ {t('legalHub.boardAddColumn')}</button>
            </div>
        );
    }
    return (
        <div className="lh-my__adder">
            <form onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
            >
                <input
                    autoFocus
                    value={title}
                    placeholder={t('legalHub.boardColumnName')}
                    aria-label={t('legalHub.boardColumnName')}
                    onChange={(event) => setTitle(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            setTitle('');
                            setOpen(false);
                        }
                    }}
                />
                <div className="lh-my__adder-actions">
                    <button type="submit" disabled={!title.trim()}>{t('legalHub.boardAddColumn')}</button>
                    <button type="button" onClick={() => { setTitle(''); setOpen(false); }}>{t('legalHub.myTasksCancel')}</button>
                </div>
            </form>
        </div>
    );
}

function NewTaskDialog({ fixedProjectId = null, boardOwnerId = null, column = null, onClose, onCreate }: {
    fixedProjectId?: string | null;
    boardOwnerId?: number | null;
    column?: string | null;
    onClose: () => void;
    onCreate: (task: MineTask) => void;
}) {
    const { t } = useI18n();
    const { staff, projects: hubProjects, userId, me } = useLegalHubView();
    const openProjects = useMemo(
        () => hubProjects.filter((project) => userId != null && project.accessIds.includes(userId)),
        [hubProjects, userId],
    );
    const assignees = useMemo(() => (me == null ? [] : staff), [me, staff]);
    const reviewers = useMemo(() => (me == null ? [] : staff.filter((person) => person.id !== me.id)), [me, staff]);
    const showOwner = assignees.some((person) => person.id !== me?.id);
    const [title, setTitle] = useState('');
    const [projectId, setProjectId] = useState(() => {
        if (fixedProjectId && openProjects.some((project) => project.id === fixedProjectId))
            return fixedProjectId;
        return openProjects[0]?.id ?? '';
    });
    const [internalOn, setInternalOn] = useState(() => plusDays(2));
    const [clientOn, setClientOn] = useState(() => plusDays(4));
    const [priority, setPriority] = useState<TaskPriorityId>('normal');
    const defaultOwner = assignees.find((person) => person.id === boardOwnerId) ?? assignees[0] ?? me;
    const [picked, setPicked] = useState<TaskAssignee[]>([]);
    const stillHere = picked.filter((person) => assignees.some((item) => item.id === person.id));
    const owners = stillHere.length > 0
        ? stillHere
        : defaultOwner ? [{ id: defaultOwner.id, name: defaultOwner.name, code: defaultOwner.code }] : [];
    const [checkers, setCheckers] = useState<TaskAssignee[]>([]);
    const [approval, setApproval] = useState(false);
    const [instructions, setInstructions] = useState('');
    const titleRef = useRef<HTMLInputElement>(null);
    const instructionsRef = useRef<HTMLTextAreaElement>(null);
    const [error, setError] = useState('');
    const [saving, setSavingState] = useState(false);
    const savingRef = useRef(false);
    const setSaving = (value: boolean) => {
        savingRef.current = value;
        setSavingState(value);
    };
    const priorities = (['normal', 'high', 'low'] as const).map((id) => ({ id, label: t(PRIORITY_LABEL[id]) }));
    useEffect(() => {
        if (projectId && openProjects.some((project) => project.id === projectId))
            return;
        const next = fixedProjectId && openProjects.some((project) => project.id === fixedProjectId)
            ? fixedProjectId
            : openProjects[0]?.id ?? '';
        if (next !== projectId)
            setProjectId(next);
    }, [fixedProjectId, openProjects, projectId]);
    const close = useCallback(() => {
        if (!savingRef.current)
            onClose();
    }, [onClose]);
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape')
                return;
            if (document.querySelector('.ttp-pop, .tsp-srch--open'))
                return;
            close();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [close]);

    const submit = async () => {
        const project = openProjects.find((item) => item.id === projectId) ?? null;
        if (!title.trim()) {
            setError(t('legalHub.myTasksTitleRequired'));
            return;
        }
        if (project == null) {
            setError(t('legalHub.myTasksProjectRequired'));
            return;
        }
        if (owners.length === 0) {
            setError(t('legalHub.taskFieldOwner'));
            return;
        }
        if (!clientOn) {
            setError(t('legalHub.myTasksDateRequired'));
            return;
        }
        const columnId = column && isBuiltin(column) ? column : 'todo';
        if (saving)
            return;
        setError('');
        setSaving(true);
        const { task: created, error: failure } = await createLegalHubTask({
            title: title.trim(),
            projectId: project.id,
            projectLabel: project.client ? `${project.name} · ${project.client}` : project.name,
            assignees: owners,
            reviewers: checkers.map((person) => person.id),
            status: column && isBuiltin(column) ? statusOf(column) : 'todo',
            priority,
            dueOn: clientOn,
            internalOn,
            instructions: instructions.trim(),
            approval,
            boardColumn: column && !isBuiltin(column) ? column : columnId,
        });
        if (created == null) {
            setSaving(false);
            setError(failure || t('legalHub.taskSaveError'));
            return;
        }
        onCreate(created);
    };

    return createPortal(
        <div className="lh-my__overlay" role="presentation" onMouseDown={close}>
            <form
                className={`lh-my__dialog${saving ? ' is-saving' : ''}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="lh-new-task-title"
                aria-busy={saving || undefined}
                onMouseDown={(event) => event.stopPropagation()}
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <header>
                    <h2 id="lh-new-task-title">{t('legalHub.myTasksNew')}</h2>
                    <button type="button" className="lh-drawer__close" aria-label={t('legalHub.taskDrawerClose')} disabled={saving} onClick={close}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                            <path d="M6 6l12 12M18 6 6 18" />
                        </svg>
                    </button>
                </header>
                <div className="lh-drawer__field">
                    <span className="lh-drawer__label-row">
                        <span id="lh-new-task-name">{t('legalHub.myTasksTitle')}</span>
                        <LayoutSwapButton fieldRef={titleRef} value={title} onChange={setTitle} toRuTitle={t('legalHub.layoutToRu')} toEnTitle={t('legalHub.layoutToEn')} />
                    </span>
                    <input ref={titleRef} className="lh-drawer__input" aria-labelledby="lh-new-task-name" autoFocus value={title} placeholder={t('legalHub.myTasksTitlePh')} onChange={(event) => setTitle(event.target.value)} />
                </div>
                <div className="lh-drawer__grid">
                    <label className="lh-drawer__field lh-drawer__field--wide">
                        <span>{t('legalHub.taskColProject')}</span>
                        <SearchableSelect
                            portalDropdown
                            portalZIndex={6000}
                            buttonClassName="lh-drawer__pick"
                            aria-label={t('legalHub.taskColProject')}
                            placeholder={t('legalHub.taskColProject')}
                            emptyListText={t('legalHub.myTasksProjectRequired')}
                            noMatchText={t('legalHub.teamNoMatch')}
                            value={projectId}
                            items={openProjects}
                            getOptionValue={(item) => item.id}
                            getOptionLabel={(item) => item.client ? `${item.name} · ${item.client}` : item.name}
                            getSearchText={(item) => `${item.name} ${item.client}`}
                            onSelect={(item) => setProjectId(item.id)}
                        />
                    </label>
                    <DateField label={t('legalHub.taskFieldInternal')} value={internalOn} onChange={setInternalOn} />
                    <DateField label={t('legalHub.taskFieldClient')} value={clientOn} onChange={setClientOn} />
                    <label className="lh-drawer__field">
                        <span>{t('legalHub.taskColPriority')}</span>
                        <SearchableSelect
                            portalDropdown
                            portalZIndex={6000}
                            buttonClassName="lh-drawer__pick"
                            aria-label={t('legalHub.taskColPriority')}
                            placeholder={t('legalHub.taskColPriority')}
                            emptyListText={t('legalHub.taskFilterAll')}
                            noMatchText={t('legalHub.teamNoMatch')}
                            value={priority}
                            items={priorities}
                            getOptionValue={(item) => item.id}
                            getOptionLabel={(item) => item.label}
                            getSearchText={(item) => item.label}
                            onSelect={(item) => setPriority(item.id)}
                        />
                    </label>
                    {showOwner ? (
                        <div className="lh-drawer__field">
                            <span>{t(owners.length > 1 ? 'legalHub.taskFieldOwners' : 'legalHub.taskFieldOwner')}</span>
                            <LegalHubAssigneesField variant="form" value={owners} staff={assignees} onChange={setPicked} />
                        </div>
                    ) : null}
                    <div className="lh-drawer__field">
                        <span>{t(checkers.length > 1 ? 'legalHub.taskFieldReviewers' : 'legalHub.taskFieldReviewer')}</span>
                        <LegalHubAssigneesField
                            variant="form"
                            value={checkers}
                            staff={reviewers}
                            labels={{
                                one: 'legalHub.taskFieldReviewer',
                                many: 'legalHub.taskFieldReviewers',
                                add: 'legalHub.taskReviewerAdd',
                                remove: 'legalHub.taskReviewerRemove',
                                empty: me != null && owners.every((person) => person.id !== me.id) ? t('legalHub.taskReviewerDefaultMe') : `+ ${t('legalHub.taskAssign')}`,
                            }}
                            onChange={setCheckers}
                        />
                    </div>
                </div>
                <button
                    type="button"
                    className={`lh-my__switch${approval ? ' is-on' : ''}`}
                    role="switch"
                    aria-checked={approval}
                    onClick={() => setApproval((value) => !value)}
                >
                    <span>{t('legalHub.myTasksApproval')}</span>
                    <i aria-hidden />
                </button>
                <div className="lh-drawer__field">
                    <span className="lh-drawer__label-row">
                        <span id="lh-new-task-instructions">{t('legalHub.taskFieldInstructions')}</span>
                        <LayoutSwapButton fieldRef={instructionsRef} value={instructions} onChange={setInstructions} toRuTitle={t('legalHub.layoutToRu')} toEnTitle={t('legalHub.layoutToEn')} />
                    </span>
                    <textarea ref={instructionsRef} className="lh-drawer__area" aria-labelledby="lh-new-task-instructions" rows={3} value={instructions} placeholder={t('legalHub.myTasksInstructionsPh')} onChange={(event) => setInstructions(event.target.value)} />
                </div>
                {error ? <p className="lh-my__error">{error}</p> : null}
                <footer>
                    <button type="button" disabled={saving} onClick={close}>{t('legalHub.myTasksCancel')}</button>
                    <button type="submit" className={saving ? 'is-busy' : undefined} disabled={saving} aria-live="polite">
                        {saving ? <span className="lh-my__spinner" aria-hidden /> : null}
                        {saving ? t('legalHub.myTasksCreating') : t('legalHub.myTasksCreate')}
                    </button>
                </footer>
            </form>
        </div>,
        document.body,
    );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (iso: string) => void }) {
    const id = label.replace(/\s+/g, '-');
    return (
        <div className="lh-drawer__field">
            <span id={id}>{label}</span>
            <DatePicker
                portal
                portalZIndex={6000}
                className="lh-drawer__calendar"
                buttonClassName="lh-drawer__date"
                aria-labelledby={id}
                title={label}
                emptyLabel="—"
                value={value}
                onChange={onChange}
            />
        </div>
    );
}
