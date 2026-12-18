import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@shared/i18n';
import type { TranslationKey } from '@shared/i18n/translate';
import { DatePicker } from '@shared/ui';
import { matchesSearch, searchVariants } from '@shared/lib/keyboardLayout';
import { useLegalHubView } from './legalHubView';
import { fetchDailyActivity, type DailyEvent, type DailyPerson } from './legalHubDailyApi';
import './LegalHubDaily.css';
import './LegalHubDailyDashboard.css';
import { useLegalHubLiveRefresh } from './legalHubLive';

const EVENT_LABEL: Record<string, TranslationKey> = {
    taken: 'legalHub.taskHistTaken',
    submitted: 'legalHub.taskHistSubmitted',
    returned: 'legalHub.taskHistReturned',
    approved: 'legalHub.taskHistApproved',
    accepted: 'legalHub.taskHistAccepted',
    reminded: 'legalHub.taskHistReminded',
    completed: 'legalHub.taskHistCompleted',
    reassigned: 'legalHub.taskHistReassigned',
    created: 'legalHub.taskHistCreated',
    started: 'legalHub.taskHistStarted',
    review: 'legalHub.taskHistReview',
    file: 'legalHub.taskHistFile',
    comment: 'legalHub.taskHistComment',
    edited: 'legalHub.taskHistEdited',
};

const HOURS = Array.from({ length: 14 }, (_, i) => i + 8);
const WEEKDAYS: TranslationKey[] = [
    'legalHub.dailyMon', 'legalHub.dailyTue', 'legalHub.dailyWed', 'legalHub.dailyThu',
    'legalHub.dailyFri', 'legalHub.dailySat', 'legalHub.dailySun',
];

type DayData = { people: DailyPerson[]; timeDenied: boolean };
type Sort = 'hours' | 'events' | 'name';
type Row = DailyPerson & { name: string; hours: number; projects: Array<{ key: string; hours: number }> };

export function isoDay(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(iso: string, days: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    return isoDay(new Date(y ?? 0, (m ?? 1) - 1, (d ?? 1) + days));
}

/** Monday..Sunday of the week that contains the day. */
export function weekOf(iso: string): string[] {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
    const monday = shiftDay(iso, -((date.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
}

function initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function hoursText(value: number): string {
    return (Math.round(value * 100) / 100).toFixed(2);
}

function clock(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime()))
        return '';
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function projectKey(entry: { clientName: string; projectName: string }): string {
    return [entry.clientName, entry.projectName].filter(Boolean).join(' · ') || '—';
}

export function summarize(people: readonly DailyPerson[]) {
    let hours = 0;
    let events = 0;
    let active = 0;
    for (const person of people) {
        const h = person.entries.reduce((sum, entry) => sum + entry.hours, 0);
        hours += h;
        events += person.events.length;
        if (person.entries.length > 0 || person.events.length > 0)
            active += 1;
    }
    return { hours, events, active, total: people.length };
}

function Delta({ now, before, unit = '' }: { now: number; before: number | null; unit?: string }) {
    const { t } = useI18n();
    if (before == null)
        return null;
    const diff = Math.round((now - before) * 100) / 100;
    if (diff === 0)
        return <span className="lh-daily__delta">{t('legalHub.dailySame')}</span>;
    const text = `${diff > 0 ? '+' : '−'}${Math.abs(diff)}${unit}`;
    return <span className={`lh-daily__delta ${diff > 0 ? 'is-up' : 'is-down'}`}>{t('legalHub.dailyVsPrev').replace('{delta}', text)}</span>;
}

function PersonDetail({ person, project }: { person: Row; project: string | null }) {
    const { t } = useI18n();
    return (
        <div className="lh-daily__cols">
            <section className="lh-daily__col" aria-label={t('legalHub.dailyTime')}>
                <h3>{t('legalHub.dailyTime')}</h3>
                {person.entries.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyNoTime')}</p> : (
                    <ul className="lh-daily__entries">
                        {person.entries.map((entry) => (
                            <li key={entry.id} className={project && projectKey(entry) === project ? 'is-match' : ''}>
                                <div className="lh-daily__entry-head">
                                    <span className="lh-daily__project">{projectKey(entry)}</span>
                                    <span className="lh-daily__hours">{hoursText(entry.hours)}</span>
                                </div>
                                {entry.taskName ? <span className="lh-daily__task">{entry.taskName}</span> : null}
                                {entry.description ? <p className="lh-daily__desc">{entry.description}</p> : null}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <section className="lh-daily__col" aria-label={t('legalHub.dailyTasks')}>
                <h3>{t('legalHub.dailyTasks')}</h3>
                {person.events.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyNoTasks')}</p> : (
                    <ol className="lh-daily__events">
                        {person.events.map((event) => <EventLine key={event.id} event={event} />)}
                    </ol>
                )}
            </section>
        </div>
    );
}

function EventLine({ event, who }: { event: DailyEvent; who?: string }) {
    const { t } = useI18n();
    const label = EVENT_LABEL[event.kind];
    return (
        <li>
            <time dateTime={event.at}>{clock(event.at)}</time>
            <div>
                <span className="lh-daily__event">
                    {who ? <b>{who} · </b> : null}
                    {label ? t(label) : event.kind}
                </span>
                <span className="lh-daily__event-task">
                    {event.taskTitle}
                    {event.projectLabel ? <span> · {event.projectLabel}</span> : null}
                </span>
                {event.text && (event.kind === 'comment' || event.kind === 'file' || event.kind === 'returned' || event.kind === 'edited')
                    ? <p className="lh-daily__desc">{event.text}</p>
                    : null}
            </div>
        </li>
    );
}

export function LegalHubDailyActivity({ query }: { query: string }) {
    const { t } = useI18n();
    const { staff } = useLegalHubView();
    const today = isoDay(new Date());
    const [day, setDay] = useState(today);
    const [days, setDays] = useState<Record<string, DayData | 'error'>>({});
    const [sort, setSort] = useState<Sort>('hours');
    const [onlyActive, setOnlyActive] = useState(false);
    const [project, setProject] = useState<string | null>(null);
    const [open, setOpen] = useState<number | null>(null);
    const pending = useRef(new Map<string, Promise<void>>());
    const rowRefs = useRef(new Map<number, HTMLElement>());

    const load = useCallback((iso: string, force = false) => {
        if (!force && pending.current.has(iso))
            return pending.current.get(iso)!;
        const job = fetchDailyActivity(iso).then((result) => {
            setDays((current) => ({ ...current, [iso]: result ?? 'error' }));
        });
        pending.current.set(iso, job);
        return job;
    }, []);

    useLegalHubLiveRefresh(() => {
        void load(today, true);
    }, 800);

    const week = useMemo(() => weekOf(day), [day]);
    useEffect(() => {
        void load(day, day === today);
        void load(shiftDay(day, -1));
        for (const iso of week) {
            if (iso <= today)
                void load(iso);
        }
    }, [day, week, today, load]);

    useEffect(() => {
        setProject(null);
        setOpen(null);
    }, [day]);

    const current = days[day];
    const data = current && current !== 'error' ? current : null;
    const prev = days[shiftDay(day, -1)];
    const prevData = prev && prev !== 'error' ? prev : null;
    const names = useMemo(() => new Map(staff.map((person) => [person.id, person.name])), [staff]);
    const nameOf = useCallback((person: DailyPerson) => person.name || names.get(person.userId) || `#${person.userId}`, [names]);

    const all = useMemo<Row[]>(() => (data?.people ?? []).map((person) => {
        const byProject = new Map<string, number>();
        for (const entry of person.entries)
            byProject.set(projectKey(entry), (byProject.get(projectKey(entry)) ?? 0) + entry.hours);
        return {
            ...person,
            name: nameOf(person),
            hours: person.entries.reduce((sum, entry) => sum + entry.hours, 0),
            projects: [...byProject.entries()].map(([key, hours]) => ({ key, hours })).sort((a, b) => b.hours - a.hours),
        };
    }), [data, nameOf]);

    const totals = summarize(all);
    const prevTotals = prevData ? summarize(prevData.people) : null;
    const projects = useMemo(() => {
        const map = new Map<string, { hours: number; people: Set<number> }>();
        for (const row of all) {
            for (const item of row.projects) {
                const slot = map.get(item.key) ?? { hours: 0, people: new Set<number>() };
                slot.hours += item.hours;
                slot.people.add(row.userId);
                map.set(item.key, slot);
            }
        }
        return [...map.entries()].map(([key, v]) => ({ key, hours: v.hours, people: v.people.size })).sort((a, b) => b.hours - a.hours);
    }, [all]);
    const byHour = useMemo(() => {
        const counts = new Map<number, number>();
        for (const row of all) {
            for (const event of row.events) {
                const hour = new Date(event.at).getHours();
                if (Number.isFinite(hour))
                    counts.set(hour, (counts.get(hour) ?? 0) + 1);
            }
        }
        return HOURS.map((hour) => ({ hour, count: counts.get(hour) ?? 0 }));
    }, [all]);
    const feed = useMemo(() => all
        .flatMap((row) => row.events.map((event) => ({ event, row })))
        .sort((a, b) => b.event.at.localeCompare(a.event.at)), [all]);

    const needle = query.trim().toLowerCase();
    const rows = useMemo(() => {
        const terms = searchVariants(needle);
        const list = all.filter((row) => matchesSearch(row.name, terms)
            && (!onlyActive || row.entries.length > 0 || row.events.length > 0)
            && (!project || row.projects.some((item) => item.key === project)));
        const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' });
        if (sort === 'name')
            return list.sort(byName);
        if (sort === 'events')
            return list.sort((a, b) => b.events.length - a.events.length || b.hours - a.hours || byName(a, b));
        return list.sort((a, b) => b.hours - a.hours || b.events.length - a.events.length || byName(a, b));
    }, [all, needle, onlyActive, project, sort]);

    const maxHours = Math.max(8, ...all.map((row) => row.hours));
    const maxProject = Math.max(1, ...projects.map((item) => item.hours));
    const maxHour = Math.max(1, ...byHour.map((item) => item.count));
    const weekStats = week.map((iso) => {
        const value = days[iso];
        return { iso, future: iso > today, stats: value && value !== 'error' ? summarize(value.people) : null };
    });
    const maxWeek = Math.max(1, ...weekStats.map((item) => item.stats?.hours ?? 0));

    const focusPerson = (userId: number) => {
        setOpen(userId);
        setProject(null);
        window.setTimeout(() => rowRefs.current.get(userId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
    };

    return (
        <div className="lh-daily">
            <div className="lh-daily__bar">
                <div className="lh-daily__nav" role="group" aria-label={t('legalHub.daily')}>
                    <button type="button" className="lh-daily__step" aria-label={t('legalHub.dailyPrev')} onClick={() => setDay((d) => shiftDay(d, -1))}>‹</button>
                    <DatePicker value={day} onChange={(iso) => iso && setDay(iso)} max={today} buttonClassName="lh-daily__pick" />
                    <button type="button" className="lh-daily__step" aria-label={t('legalHub.dailyNext')} disabled={day >= today} onClick={() => setDay((d) => shiftDay(d, 1))}>›</button>
                    {day !== today ? <button type="button" className="lh-daily__today" onClick={() => setDay(today)}>{t('legalHub.dailyToday')}</button> : null}
                </div>
                <div className="lh-daily__week" role="group" aria-label={t('legalHub.dailyWeek')}>
                    {weekStats.map((item, i) => {
                        const height = item.stats ? Math.max(item.stats.hours > 0 ? 10 : 3, (item.stats.hours / maxWeek) * 100) : 3;
                        const tip = item.stats
                            ? `${item.iso.slice(8, 10)}.${item.iso.slice(5, 7)} · ${hoursText(item.stats.hours)} ч · ${t('legalHub.dailyActions').replace('{count}', String(item.stats.events))}`
                            : item.iso;
                        return (
                            <button
                                key={item.iso}
                                type="button"
                                className={`lh-daily__wday${item.iso === day ? ' is-on' : ''}${item.iso === today ? ' is-today' : ''}`}
                                disabled={item.future}
                                aria-pressed={item.iso === day}
                                aria-label={tip}
                                title={tip}
                                onClick={() => setDay(item.iso)}
                            >
                                <span className="lh-daily__wbar" aria-hidden><i style={{ height: `${height}%` }} /></span>
                                <span className="lh-daily__wlabel">{t(WEEKDAYS[i]!)}</span>
                                <span className="lh-daily__wnum">{Number(item.iso.slice(8, 10))}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {current == null ? <p className="lh-team__note">{t('legalHub.teamLoading')}</p> : null}
            {current === 'error' ? <p className="lh-team__note">{t('legalHub.dailyError')}</p> : null}
            {data?.timeDenied ? <p className="lh-daily__warn">{t('legalHub.dailyTimeDenied')}</p> : null}

            {data ? (
                <>
                    <div className="lh-daily__kpis">
                        <div className="lh-daily__kpi">
                            <span>{t('legalHub.dailyKpiActive')}</span>
                            <strong>{totals.active}<small> / {totals.total}</small></strong>
                            <span className="lh-daily__meter" aria-hidden><i style={{ width: `${totals.total ? (totals.active / totals.total) * 100 : 0}%` }} /></span>
                            <Delta now={totals.active} before={prevTotals?.active ?? null} />
                        </div>
                        <div className="lh-daily__kpi">
                            <span>{t('legalHub.dailyKpiHours')}</span>
                            <strong>{hoursText(totals.hours)}</strong>
                            <small className="lh-daily__kpi-sub">
                                {t('legalHub.dailyKpiAvg').replace('{hours}', hoursText(totals.active ? totals.hours / totals.active : 0))}
                            </small>
                            <Delta now={totals.hours} before={prevTotals?.hours ?? null} unit=" ч" />
                        </div>
                        <div className="lh-daily__kpi">
                            <span>{t('legalHub.dailyKpiActions')}</span>
                            <strong>{totals.events}</strong>
                            <small className="lh-daily__kpi-sub">{t('legalHub.dailyKpiTasksTouched').replace('{count}', String(new Set(feed.map((item) => item.event.taskId)).size))}</small>
                            <Delta now={totals.events} before={prevTotals?.events ?? null} />
                        </div>
                        <div className="lh-daily__kpi">
                            <span>{t('legalHub.dailyKpiProjects')}</span>
                            <strong>{projects.length}</strong>
                            <small className="lh-daily__kpi-sub">{projects[0] ? t('legalHub.dailyKpiTop').replace('{project}', projects[0].key) : '—'}</small>
                        </div>
                    </div>

                    <div className="lh-daily__grid">
                        <section className="lh-daily__panel lh-daily__people" aria-label={t('legalHub.dailyTeam')}>
                            <header className="lh-daily__panel-head">
                                <h2>{t('legalHub.dailyTeam')}</h2>
                                <div className="lh-daily__seg" role="group" aria-label={t('legalHub.dailySortLabel')}>
                                    {(['hours', 'events', 'name'] as const).map((id) => (
                                        <button key={id} type="button" aria-pressed={sort === id} className={sort === id ? 'is-on' : ''} onClick={() => setSort(id)}>
                                            {t(id === 'hours' ? 'legalHub.dailySortHours' : id === 'events' ? 'legalHub.dailySortActions' : 'legalHub.dailySortName')}
                                        </button>
                                    ))}
                                </div>
                                <label className="lh-daily__check">
                                    <input type="checkbox" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)} />
                                    {t('legalHub.dailyOnlyActive')}
                                </label>
                            </header>
                            {project ? (
                                <p className="lh-daily__filter">
                                    {t('legalHub.dailyFilterProject').replace('{project}', project)}
                                    <button type="button" onClick={() => setProject(null)}>{t('legalHub.dailyClear')}</button>
                                </p>
                            ) : null}
                            {rows.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyEmpty')}</p> : (
                                <ul className="lh-daily__rows">
                                    {rows.map((row) => {
                                        const expanded = open === row.userId;
                                        const idle = row.entries.length === 0 && row.events.length === 0;
                                        return (
                                            <li key={row.userId} ref={(node) => { if (node) rowRefs.current.set(row.userId, node); else rowRefs.current.delete(row.userId); }} className={`${expanded ? 'is-open' : ''}${idle ? ' is-idle' : ''}`}>
                                                <button type="button" className="lh-daily__row" aria-expanded={expanded} disabled={idle} onClick={() => setOpen(expanded ? null : row.userId)}>
                                                    <span className="lh-daily__avatar" aria-hidden>{initials(row.name)}</span>
                                                    <span className="lh-daily__row-main">
                                                        <span className="lh-daily__row-name">{row.name}</span>
                                                        <span className="lh-daily__row-projects">
                                                            {idle ? t('legalHub.dailyIdleShort') : row.projects.slice(0, 3).map((item) => item.key).join(' · ') || t('legalHub.dailyOnlyTasks')}
                                                        </span>
                                                    </span>
                                                    <span className="lh-daily__row-bar" title={`${hoursText(row.hours)} ч`} aria-hidden>
                                                        <i style={{ width: `${Math.min(100, (row.hours / maxHours) * 100)}%` }} />
                                                        <em style={{ left: `${(8 / maxHours) * 100}%` }} />
                                                    </span>
                                                    <span className="lh-daily__row-num">{hoursText(row.hours)}<small> ч</small></span>
                                                    <span className="lh-daily__row-num lh-daily__row-num--events">{row.events.length}<small> {t('legalHub.dailyActionsShort')}</small></span>
                                                    <span className="lh-daily__chev" aria-hidden>{idle ? '' : '›'}</span>
                                                </button>
                                                {expanded ? <PersonDetail person={row} project={project} /> : null}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>

                        <aside className="lh-daily__side">
                            <section className="lh-daily__panel" aria-label={t('legalHub.dailyProjects')}>
                                <header className="lh-daily__panel-head"><h2>{t('legalHub.dailyProjects')}</h2></header>
                                {projects.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyNoProjects')}</p> : (
                                    <ul className="lh-daily__pbars">
                                        {projects.slice(0, 8).map((item) => (
                                            <li key={item.key}>
                                                <button
                                                    type="button"
                                                    aria-pressed={project === item.key}
                                                    className={project === item.key ? 'is-on' : ''}
                                                    title={`${item.key} · ${hoursText(item.hours)} ч · ${item.people} ${t('legalHub.dailyPeopleShort')}`}
                                                    onClick={() => setProject(project === item.key ? null : item.key)}
                                                >
                                                    <span className="lh-daily__pname">{item.key}</span>
                                                    <span className="lh-daily__pval">{hoursText(item.hours)}</span>
                                                    <span className="lh-daily__ptrack" aria-hidden><i style={{ width: `${(item.hours / maxProject) * 100}%` }} /></span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            <section className="lh-daily__panel" aria-label={t('legalHub.dailyByHour')}>
                                <header className="lh-daily__panel-head"><h2>{t('legalHub.dailyByHour')}</h2></header>
                                <div className="lh-daily__hours-chart">
                                    {byHour.map((item) => (
                                        <span key={item.hour} className="lh-daily__hcol" title={`${item.hour}:00 · ${t('legalHub.dailyActions').replace('{count}', String(item.count))}`}>
                                            <span className="lh-daily__htrack"><i style={{ height: `${item.count ? Math.max(8, (item.count / maxHour) * 100) : 0}%` }} /></span>
                                            <small>{item.hour % 2 === 0 ? item.hour : ''}</small>
                                        </span>
                                    ))}
                                </div>
                            </section>

                            <section className="lh-daily__panel" aria-label={t('legalHub.dailyFeed')}>
                                <header className="lh-daily__panel-head"><h2>{t('legalHub.dailyFeed')}</h2><span className="lh-daily__count">{feed.length}</span></header>
                                {feed.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyNoFeed')}</p> : (
                                    <ol className="lh-daily__events lh-daily__feed">
                                        {feed.slice(0, 30).map(({ event, row }) => (
                                            <li key={`${row.userId}-${event.id}`} className="lh-daily__feed-item">
                                                <button type="button" onClick={() => focusPerson(row.userId)}>
                                                    <time dateTime={event.at}>{clock(event.at)}</time>
                                                    <span className="lh-daily__avatar lh-daily__avatar--sm" aria-hidden>{initials(row.name)}</span>
                                                    <span>
                                                        <span className="lh-daily__event"><b>{row.name}</b> · {EVENT_LABEL[event.kind] ? t(EVENT_LABEL[event.kind]!) : event.kind}</span>
                                                        <span className="lh-daily__event-task">{event.taskTitle}</span>
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </section>
                        </aside>
                    </div>
                </>
            ) : null}
        </div>
    );
}
