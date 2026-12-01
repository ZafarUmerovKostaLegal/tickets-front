import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@shared/i18n';
import type { TranslationKey } from '@shared/i18n/translate';
import { DatePicker } from '@shared/ui';
import { useLegalHubView } from './legalHubView';
import { fetchDailyActivity, type DailyPerson } from './legalHubDailyApi';
import './LegalHubDaily.css';

const EVENT_LABEL: Record<string, TranslationKey> = {
    taken: 'legalHub.taskHistTaken',
    submitted: 'legalHub.taskHistSubmitted',
    returned: 'legalHub.taskHistReturned',
    approved: 'legalHub.taskHistApproved',
    reassigned: 'legalHub.taskHistReassigned',
    created: 'legalHub.taskHistCreated',
    started: 'legalHub.taskHistStarted',
    review: 'legalHub.taskHistReview',
    file: 'legalHub.taskHistFile',
    comment: 'legalHub.taskHistComment',
};

function isoDay(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDay(iso: string, days: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    return isoDay(new Date(y ?? 0, (m ?? 1) - 1, (d ?? 1) + days));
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

type Row = DailyPerson & { name: string; hours: number };

function PersonCard({ person }: { person: Row }) {
    const { t } = useI18n();
    return (
        <article className="lh-daily__card" aria-label={person.name}>
            <header className="lh-daily__who">
                <span className="lh-daily__avatar" aria-hidden>{initials(person.name)}</span>
                <h2>{person.name}</h2>
                <span className="lh-daily__chips">
                    <span className="lh-daily__chip">{t('legalHub.dailyHours').replace('{hours}', hoursText(person.hours))}</span>
                    <span className="lh-daily__chip">{t('legalHub.dailyActions').replace('{count}', String(person.events.length))}</span>
                </span>
            </header>
            <div className="lh-daily__cols">
                <section className="lh-daily__col" aria-label={t('legalHub.dailyTime')}>
                    <h3>{t('legalHub.dailyTime')}</h3>
                    {person.entries.length === 0 ? <p className="lh-daily__none">{t('legalHub.dailyNoTime')}</p> : (
                        <ul className="lh-daily__entries">
                            {person.entries.map((entry) => (
                                <li key={entry.id}>
                                    <div className="lh-daily__entry-head">
                                        <span className="lh-daily__project">{[entry.clientName, entry.projectName].filter(Boolean).join(' · ') || '—'}</span>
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
                            {person.events.map((event) => (
                                <li key={event.id}>
                                    <time dateTime={event.at}>{clock(event.at)}</time>
                                    <div>
                                        <span className="lh-daily__event">{EVENT_LABEL[event.kind] ? t(EVENT_LABEL[event.kind]!) : event.kind}</span>
                                        <span className="lh-daily__event-task">
                                            {event.taskTitle}
                                            {event.projectLabel ? <span> · {event.projectLabel}</span> : null}
                                        </span>
                                        {event.kind === 'comment' || event.kind === 'file' || event.kind === 'returned'
                                            ? <p className="lh-daily__desc">{event.text}</p>
                                            : null}
                                    </div>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
            </div>
        </article>
    );
}

export function LegalHubDailyActivity({ query }: { query: string }) {
    const { t } = useI18n();
    const { staff } = useLegalHubView();
    const [day, setDay] = useState(() => isoDay(new Date()));
    const [state, setState] = useState<{ day: string; people: DailyPerson[]; timeDenied: boolean } | 'error' | null>(null);
    const today = isoDay(new Date());

    useEffect(() => {
        let cancelled = false;
        setState(null);
        void fetchDailyActivity(day).then((result) => {
            if (!cancelled)
                setState(result ? { day, ...result } : 'error');
        });
        return () => {
            cancelled = true;
        };
    }, [day]);

    const names = useMemo(() => new Map(staff.map((person) => [person.id, person.name])), [staff]);
    const needle = query.trim().toLowerCase();
    const rows = useMemo<Row[]>(() => {
        if (state == null || state === 'error')
            return [];
        return state.people
            .map((person) => ({
                ...person,
                name: person.name || names.get(person.userId) || `#${person.userId}`,
                hours: person.entries.reduce((sum, entry) => sum + entry.hours, 0),
            }))
            .filter((person) => !needle || person.name.toLowerCase().includes(needle))
            .sort((a, b) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' }));
    }, [state, names, needle]);
    const active = rows.filter((row) => row.entries.length > 0 || row.events.length > 0);
    const idle = rows.filter((row) => row.entries.length === 0 && row.events.length === 0);
    const totalHours = active.reduce((sum, row) => sum + row.hours, 0);
    const totalEvents = active.reduce((sum, row) => sum + row.events.length, 0);

    return (
        <div className="lh-daily">
            <div className="lh-daily__bar">
                <div className="lh-daily__nav" role="group" aria-label={t('legalHub.daily')}>
                    <button type="button" className="lh-daily__step" aria-label={t('legalHub.dailyPrev')} onClick={() => setDay((d) => shiftDay(d, -1))}>‹</button>
                    <DatePicker value={day} onChange={(iso) => iso && setDay(iso)} max={today} buttonClassName="lh-daily__pick" />
                    <button type="button" className="lh-daily__step" aria-label={t('legalHub.dailyNext')} disabled={day >= today} onClick={() => setDay((d) => shiftDay(d, 1))}>›</button>
                    {day !== today ? <button type="button" className="lh-daily__today" onClick={() => setDay(today)}>{t('legalHub.dailyToday')}</button> : null}
                </div>
                {state != null && state !== 'error' ? (
                    <p className="lh-daily__totals">
                        {t('legalHub.dailyTotals')
                            .replace('{people}', String(active.length))
                            .replace('{hours}', hoursText(totalHours))
                            .replace('{events}', String(totalEvents))}
                    </p>
                ) : null}
            </div>
            {state == null ? <p className="lh-team__note">{t('legalHub.teamLoading')}</p> : null}
            {state === 'error' ? <p className="lh-team__note">{t('legalHub.dailyError')}</p> : null}
            {state != null && state !== 'error' && state.timeDenied ? <p className="lh-daily__warn">{t('legalHub.dailyTimeDenied')}</p> : null}
            {state != null && state !== 'error' && rows.length === 0 ? <p className="lh-team__note">{t('legalHub.dailyEmpty')}</p> : null}
            {active.length > 0 ? (
                <div className="lh-daily__list">
                    {active.map((person) => <PersonCard key={person.userId} person={person} />)}
                </div>
            ) : null}
            {idle.length > 0 ? (
                <section className="lh-daily__idle" aria-label={t('legalHub.dailyIdle')}>
                    <h3>{t('legalHub.dailyIdle')}</h3>
                    <ul>
                        {idle.map((person) => (
                            <li key={person.userId}>
                                <span className="lh-daily__avatar lh-daily__avatar--sm" aria-hidden>{initials(person.name)}</span>
                                {person.name}
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </div>
    );
}
