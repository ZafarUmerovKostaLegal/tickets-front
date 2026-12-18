import { Fragment, useMemo, useState } from 'react';
import { useI18n } from '@shared/i18n';
import type { TranslationKey } from '@shared/i18n/translate';
import { SearchableSelect } from '@shared/ui';
import { matchesSearch, searchVariants } from '@shared/lib/keyboardLayout';
import { AssigneeAvatars } from './LegalHubAssignees';
import { LegalHubTaskDrawer } from './LegalHubTaskDrawer';
import { COLUMN_LABEL, COLUMNS as BOARD_COLUMNS, columnOf, type BoardColumn, type MineTask } from './LegalHubMyTasks';
import { useLegalHubView } from './legalHubView';
import {
    PERSON_LABEL,
    TASK_PRIORITIES,
    type HubTask,
    type TaskPriorityId,
    type TaskStatusId,
    taskAssignees,
    taskOwnerLabel,
    taskProjectName,
    taskReviewerIds,
} from './legalHubTasks';

type Person = { code: string; name: string };

function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function projectKey(task: HubTask): string {
    return task.projectId || taskProjectName(task);
}

const COLUMN_TONE: Record<BoardColumn, string> = {
    todo: 'todo',
    progress: 'progress',
    waitClient: 'wait',
    waitGov: 'wait',
    hold: 'hold',
    associate: 'associate',
    partner: 'partner',
    changes: 'changes',
    done: 'done',
    completed: 'done',
};

function boardColumnOf(task: HubTask): BoardColumn | null {
    const column = columnOf(task as MineTask);
    return (BOARD_COLUMNS as readonly string[]).includes(column) ? column as BoardColumn : null;
}

function withCount(label: string, count: number): string {
    return count > 0 ? `${label} · ${count}` : label;
}

function ownerKeys(task: HubTask): string[] {
    const people = taskAssignees(task);
    return people.length > 0 ? people.map((person) => String(person.id)) : [task.owner];
}

type SortKey = 'project' | 'title' | 'workstream' | 'owner' | 'reviewer' | 'status' | 'priority' | 'review' | 'client' | 'minutes';

type Filters = {
    project: string;
    workstream: string;
    owner: string;
    reviewer: string;
    status: string;
    priority: string;
};

const EMPTY_FILTERS: Filters = {
    project: '',
    workstream: '',
    owner: '',
    reviewer: '',
    status: '',
    priority: '',
};

const NO_REVIEWER = '__none__';

const STATUS_LABEL: Record<TaskStatusId, TranslationKey> = {
    partner: 'legalHub.taskStatusPartner',
    progress: 'legalHub.statusInProgress',
    wait: 'legalHub.statusWaiting',
    changes: 'legalHub.statusChanges',
    associate: 'legalHub.taskStatusAssociate',
    todo: 'legalHub.taskStatusTodo',
};

const PRIORITY_LABEL: Record<TaskPriorityId, TranslationKey> = {
    high: 'legalHub.taskPriorityHigh',
    normal: 'legalHub.taskPriorityNormal',
    low: 'legalHub.taskPriorityLow',
};

const COLUMNS: { key: SortKey; labelKey: TranslationKey }[] = [
    { key: 'project', labelKey: 'legalHub.taskColProject' },
    { key: 'title', labelKey: 'legalHub.taskColTitle' },
    { key: 'workstream', labelKey: 'legalHub.taskColWorkstream' },
    { key: 'owner', labelKey: 'legalHub.taskColOwner' },
    { key: 'reviewer', labelKey: 'legalHub.taskColReviewer' },
    { key: 'status', labelKey: 'legalHub.taskColStatus' },
    { key: 'priority', labelKey: 'legalHub.taskColPriority' },
    { key: 'review', labelKey: 'legalHub.taskColReview' },
    { key: 'client', labelKey: 'legalHub.taskColClient' },
    { key: 'minutes', labelKey: 'legalHub.taskColEstimate' },
];

function dayDelta(iso: string, today: Date): number {
    const [year, month, day] = iso.split('-').map(Number);
    const target = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((target.getTime() - start.getTime()) / 86400000);
}

function formatDay(iso: string, locale: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', {
        day: 'numeric',
        month: 'short',
    });
}

function compareText(a: string, b: string, dir: 1 | -1): number {
    return a.localeCompare(b, undefined, { sensitivity: 'base' }) * dir;
}

function compareDate(a: string | null, b: string | null, dir: 1 | -1): number {
    if (a == null && b == null)
        return 0;
    if (a == null)
        return 1;
    if (b == null)
        return -1;
    return a.localeCompare(b) * dir;
}

function taskSortValue(task: HubTask, key: SortKey, label: (task: HubTask, key: SortKey) => string): string | number | null {
    if (key === 'review')
        return task.reviewOn;
    if (key === 'client')
        return task.clientOn || null;
    if (key === 'minutes')
        return task.minutes;
    if (key === 'reviewer')
        return label(task, key) || null;
    return label(task, key);
}

function IconFolder() {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-10z" />
        </svg>
    );
}

function IconSort({ dir }: { dir: 'asc' | 'desc' }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {dir === 'asc' ? <path d="m6 14 6-6 6 6" /> : <path d="m6 10 6 6 6-6" />}
        </svg>
    );
}

function IconRoute() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M5 19c4-8 10-8 14-2" />
            <path d="m15 5 4 2-2 4" />
        </svg>
    );
}

function FilterSelect({ label, value, options, onChange }: {
    label: string;
    value: string;
    options: { id: string; label: string }[];
    onChange: (id: string) => void;
}) {
    const { t } = useI18n();
    const items = useMemo(
        () => [{ id: '', label: t('legalHub.taskFilterAll') }, ...options],
        [options, t],
    );
    return (
        <div className={`lh-tasks__filter${value ? ' is-set' : ''}`}>
            <span>{label}</span>
            <SearchableSelect
                portalDropdown
                portalZIndex={40}
                buttonClassName="lh-tasks__pick"
                placeholder={t('legalHub.taskFilterAll')}
                emptyListText={t('legalHub.taskFilterAll')}
                noMatchText={t('legalHub.teamNoMatch')}
                aria-label={label}
                value={value}
                items={items}
                getOptionValue={(item) => item.id}
                getOptionLabel={(item) => item.label}
                getSearchText={(item) => item.label}
                onSelect={(item) => onChange(item.id)}
            />
        </div>
    );
}

function DeadlineCell({ iso }: { iso: string | null }) {
    const { t, locale } = useI18n();
    if (!iso)
        return <span className="lh-tasks__dash">—</span>;
    const delta = dayDelta(iso, new Date());
    const tone = delta < 0 ? 'hot' : delta <= 2 ? 'soon' : 'calm';
    const hint = delta < 0
        ? t('legalHub.taskOverdue').replace('{count}', String(-delta))
        : delta === 0
            ? t('legalHub.taskToday')
            : t('legalHub.taskDaysLeft').replace('{count}', String(delta));
    return (
        <span className="lh-tasks__date">
            <span>{formatDay(iso, locale)}</span>
            <span className={`lh-tasks__delta lh-tasks__delta--${tone}`}>{hint}</span>
        </span>
    );
}

function PersonCell({ person }: { person: Person | null }) {
    const shown = person;
    if (shown == null)
        return <span className="lh-tasks__dash">—</span>;
    const tone = 'member';
    return (
        <span className="lh-tasks__person">
            <span className={`lh-tasks__avatar lh-tasks__avatar--${tone}`} aria-hidden>{shown.code}</span>
            <span>{shown.name}</span>
        </span>
    );
}

function OwnersCell({ people }: { people: Person[] }) {
    if (people.length < 2)
        return <PersonCell person={people[0] ?? null} />;
    const names = people.map((person) => person.name).join(', ');
    return (
        <span className="lh-tasks__person" title={names}>
            <AssigneeAvatars people={people} tone=" lh-tasks__avatar--member" />
            <span>{people[0]!.name} +{people.length - 1}</span>
        </span>
    );
}

export function LegalHubTaskTable({ query, tasks, owner = null, title = null }: {
    query: string;
    tasks: HubTask[];
    owner?: { code: string; name: string } | null;
    title?: string | null;
}) {
    const { t } = useI18n();
    const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
    const [openId, setOpenId] = useState<string | null>(null);
    const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'client', dir: 'asc' });
    const needle = query.trim().toLowerCase();
    const needleTerms = useMemo(() => searchVariants(needle), [needle]);
    const workstreams = useMemo(() => {
        const names = [...new Set(tasks.map((task) => task.workstream))];
        names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        return names.map((name) => ({ id: name, label: name }));
    }, [tasks]);
    const { staff, projects } = useLegalHubView();
    const staffById = useMemo(() => new Map(staff.map((person) => [person.id, person])), [staff]);
    const ownersOf = (task: HubTask): Person[] => {
        const people = taskAssignees(task);
        if (owner && people.length < 2)
            return [owner];
        if (people.length === 0)
            return [taskOwnerLabel(task)];
        return people.map((person) => {
            const name = person.name || staffById.get(person.id)?.name || `#${person.id}`;
            return { name, code: person.code || staffById.get(person.id)?.code || initialsOf(name) };
        });
    };
    const ownerNames = (task: HubTask) => ownersOf(task).map((person) => person.name).join(', ');
    const reviewerOf = (task: HubTask): Person | null => {
        const ids = taskReviewerIds(task);
        if (ids.length > 0) {
            const names = ids.map((id) => staffById.get(id)?.name ?? `#${id}`);
            const first = staffById.get(ids[0]!);
            return { name: names.join(', '), code: first?.code || initialsOf(names[0]!) };
        }
        return task.reviewer && task.assigneeId == null ? PERSON_LABEL[task.reviewer] : null;
    };
    const options = (pairs: [string, string][]) => [...new Map(pairs).entries()]
        .map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
    const countBy = (key: (task: HubTask) => string | string[]) => {
        const counts = new Map<string, number>();
        for (const task of tasks) {
            for (const id of [key(task)].flat())
                counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        return counts;
    };
    const counted = (list: { id: string; label: string }[], counts: Map<string, number>) =>
        list.map((item) => ({ id: item.id, label: withCount(item.label, counts.get(item.id) ?? 0) }));
    const projectOptions = counted(options([
        ...projects.map((project): [string, string] => [project.id, project.client ? `${project.name} · ${project.client}` : project.name]),
        ...tasks.map((task): [string, string] => [projectKey(task), taskProjectName(task)]),
    ]), countBy(projectKey));
    const peopleOptions = owner ? [] : counted(options([
        ...staff.map((person): [string, string] => [String(person.id), person.name]),
        ...tasks.flatMap((task): [string, string][] => {
            const people = ownersOf(task);
            return ownerKeys(task).map((id, index) => [id, people[index]!.name]);
        }),
    ]), countBy(ownerKeys));
    const reviewerCounts = countBy((task) => {
        const ids = taskReviewerIds(task);
        return ids.length > 0 ? ids.map(String) : NO_REVIEWER;
    });
    const reviewerOptions = [
        { id: NO_REVIEWER, label: withCount(t('legalHub.taskNoReviewer'), tasks.filter((task) => reviewerOf(task) == null).length) },
        ...counted(options([
            ...staff.map((person): [string, string] => [String(person.id), person.name]),
            ...tasks.flatMap((task): [string, string][] => {
                return taskReviewerIds(task).map((id): [string, string] => [String(id), staffById.get(id)?.name ?? `#${id}`]);
            }),
        ]), reviewerCounts),
    ];
    const statusCounts = countBy((task) => boardColumnOf(task) ?? '');
    const statusOptions = BOARD_COLUMNS.map((id) => ({ id, label: withCount(t(COLUMN_LABEL[id]), statusCounts.get(id) ?? 0) }));
    const priorityCounts = countBy((task) => task.priority);
    const priorityOptions = TASK_PRIORITIES.map((id) => ({ id, label: withCount(t(PRIORITY_LABEL[id]), priorityCounts.get(id) ?? 0) }));
    const statusLabel = (task: HubTask) => {
        const column = boardColumnOf(task);
        return column ? t(COLUMN_LABEL[column]) : t(STATUS_LABEL[task.status]);
    };
    const labelOf = (task: HubTask, key: SortKey): string => {
        if (key === 'project')
            return taskProjectName(task);
        if (key === 'title')
            return task.title;
        if (key === 'workstream')
            return task.workstream;
        if (key === 'owner')
            return ownerNames(task);
        if (key === 'reviewer')
            return reviewerOf(task)?.name ?? '';
        if (key === 'status')
            return statusLabel(task);
        if (key === 'priority')
            return t(PRIORITY_LABEL[task.priority]);
        return '';
    };
    const rows = useMemo(() => {
        const dir = sort.dir === 'asc' ? 1 : -1;
        const filtered = tasks.filter((task) => {
            if (filters.project && projectKey(task) !== filters.project)
                return false;
            if (filters.workstream && task.workstream !== filters.workstream)
                return false;
            if (!owner && filters.owner && !ownerKeys(task).includes(filters.owner))
                return false;
            if (filters.reviewer === NO_REVIEWER && reviewerOf(task) != null)
                return false;
            if (filters.reviewer && filters.reviewer !== NO_REVIEWER && !taskReviewerIds(task).map(String).includes(filters.reviewer))
                return false;
            if (filters.status && boardColumnOf(task) !== filters.status)
                return false;
            if (filters.priority && task.priority !== filters.priority)
                return false;
            if (!needle)
                return true;
            const reviewer = reviewerOf(task)?.name ?? '';
            const haystack = `${taskProjectName(task)} ${task.title} ${task.workstream} ${ownerNames(task)} ${reviewer} ${statusLabel(task)}`;
            return matchesSearch(haystack, needleTerms);
        });
        filtered.sort((a, b) => {
            const byProject = compareText(taskProjectName(a), taskProjectName(b), 1);
            if (byProject !== 0)
                return byProject;
            const left = taskSortValue(a, sort.key, labelOf);
            const right = taskSortValue(b, sort.key, labelOf);
            if (typeof left === 'number' && typeof right === 'number')
                return (left - right) * dir;
            if (sort.key === 'review' || sort.key === 'client' || sort.key === 'reviewer')
                return compareDate(typeof left === 'string' ? left : null, typeof right === 'string' ? right : null, dir);
            return compareText(String(left ?? ''), String(right ?? ''), dir);
        });
        return filtered;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- labelOf depends only on owner, staff and t
    }, [filters, needle, needleTerms, owner, sort, t, tasks, staffById]);
    const openTask = tasks.find((task) => task.id === openId) ?? null;
    const filtersOn = Object.values(filters).some(Boolean);
    const setFilter = (key: keyof Filters) => (id: string) => setFilters((current) => ({ ...current, [key]: id }));
    const toggleSort = (key: SortKey) => {
        setSort((current) => (current.key === key
            ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
            : { key, dir: 'asc' }));
    };
    return (
        <section className="lh-tasks" aria-label={title ?? (owner ? t('legalHub.taskMemberTitle').replace('{name}', owner.name) : t('legalHub.viewDetails'))}>
            {title || owner ? <h3 className="lh-tasks__who">{title ?? t('legalHub.taskMemberTitle').replace('{name}', owner?.name ?? '')}</h3> : null}
            <div className="lh-tasks__bar">
                <div className="lh-tasks__filters">
                    <FilterSelect label={t('legalHub.taskColProject')} value={filters.project} options={projectOptions} onChange={setFilter('project')} />
                    <FilterSelect label={t('legalHub.taskColWorkstream')} value={filters.workstream} options={workstreams} onChange={setFilter('workstream')} />
                    {owner ? null : (
                        <FilterSelect label={t('legalHub.taskColOwner')} value={filters.owner} options={peopleOptions} onChange={setFilter('owner')} />
                    )}
                    <FilterSelect label={t('legalHub.taskColReviewer')} value={filters.reviewer} options={reviewerOptions} onChange={setFilter('reviewer')} />
                    <FilterSelect label={t('legalHub.taskColStatus')} value={filters.status} options={statusOptions} onChange={setFilter('status')} />
                    <FilterSelect label={t('legalHub.taskColPriority')} value={filters.priority} options={priorityOptions} onChange={setFilter('priority')} />
                </div>
                <div className="lh-tasks__meta">
                    <span>{t('legalHub.taskShown').replace('{count}', String(rows.length))}</span>
                    {filtersOn ? (
                        <button type="button" className="lh-tasks__reset" onClick={() => setFilters(EMPTY_FILTERS)}>
                            {t('legalHub.taskFilterReset')}
                        </button>
                    ) : null}
                </div>
            </div>
            {rows.length === 0 ? (
                <p className="lh-tasks__empty">{t('legalHub.taskEmpty')}</p>
            ) : (
                <div className="lh-tasks__scroll">
                    <table>
                        <thead>
                            <tr>
                                {COLUMNS.map((column) => {
                                    const active = sort.key === column.key;
                                    return (
                                        <th key={column.key} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                                            <button type="button" onClick={() => toggleSort(column.key)}>
                                                {t(column.labelKey)}
                                                {active ? <IconSort dir={sort.dir} /> : null}
                                            </button>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((task, index) => (
                                <Fragment key={task.id}>
                                {index === 0 || taskProjectName(rows[index - 1]!) !== taskProjectName(task) ? (
                                    <tr className="lh-tasks__group">
                                        <th colSpan={COLUMNS.length} scope="colgroup">
                                            {taskProjectName(task)}
                                            <span>{t('legalHub.groupCount').replace('{count}', String(rows.filter((row) => taskProjectName(row) === taskProjectName(task)).length))}</span>
                                        </th>
                                    </tr>
                                ) : null}
                                <tr
                                    className={openId === task.id ? 'is-open' : ''}
                                    tabIndex={0}
                                    style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}
                                    onClick={() => setOpenId(task.id)}
                                    onKeyDown={(event) => {
                                        if (event.key !== 'Enter' && event.key !== ' ')
                                            return;
                                        event.preventDefault();
                                        setOpenId(task.id);
                                    }}
                                >
                                    <td>
                                        <span className={`lh-tasks__project lh-tasks__project--${task.project}`}>
                                            <IconFolder />
                                            <span>{taskProjectName(task)}</span>
                                        </span>
                                    </td>
                                    <td className="lh-tasks__cell-title">
                                        <span className="lh-tasks__title">{task.title}</span>
                                        {task.autoRouted ? (
                                            <span className="lh-tasks__route">
                                                <IconRoute />
                                                {t('legalHub.taskAutoRouted')}
                                            </span>
                                        ) : null}
                                    </td>
                                    <td className="lh-tasks__muted">{task.workstream}</td>
                                    <td><OwnersCell people={ownersOf(task)} /></td>
                                    <td><PersonCell person={reviewerOf(task)} /></td>
                                    <td>
                                        <span className={`lh-tasks__pill lh-tasks__pill--${(() => { const column = boardColumnOf(task); return column ? COLUMN_TONE[column] : task.status; })()}`}>{statusLabel(task)}</span>
                                    </td>
                                    <td>
                                        <span className={`lh-tasks__pill lh-tasks__pill--priority-${task.priority}`}>{t(PRIORITY_LABEL[task.priority])}</span>
                                    </td>
                                    <td><DeadlineCell iso={task.reviewOn} /></td>
                                    <td><DeadlineCell iso={task.clientOn} /></td>
                                    <td className="lh-tasks__muted lh-tasks__cell-estimate">{task.minutes > 0 ? t('legalHub.taskMinutes').replace('{count}', String(task.minutes)) : '—'}</td>
                                </tr>
                                </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {openTask ? (
                <LegalHubTaskDrawer
                    key={openTask.id}
                    task={openTask}
                    owner={owner}
                    onClose={() => setOpenId(null)}
                />
            ) : null}
        </section>
    );
}
