import { useEffect, useRef, useState } from 'react';
import type { VacationScheduleEmployeeRow } from '../lib/vacationScheduleModel';

export type VacationTimelineBar = {
    employeeId: number;
    label: string;
    color: string;
    startDay: number;
    endDay: number;
    pending: boolean;
    remote: boolean;
    unpaid: boolean;
};

type Person = VacationScheduleEmployeeRow & { teamName: string };

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export type VacationTimelineSpan = 'week' | 'twoWeeks' | 'month';

const SPANS: ReadonlyArray<{ id: VacationTimelineSpan; label: string }> = [
    { id: 'week', label: 'Неделя' },
    { id: 'twoWeeks', label: '2 недели' },
    { id: 'month', label: 'Месяц' },
];

function spanLength(span: VacationTimelineSpan, daysInMonth: number): number {
    return span === 'week' ? 7 : span === 'twoWeeks' ? 14 : daysInMonth;
}

/** Monday on or before the given day, clamped to the month. */
function weekStart(year: number, monthIndex: number, day: number): number {
    const weekday = (new Date(year, monthIndex, day).getDay() + 6) % 7;
    return Math.max(1, day - weekday);
}

function monthGenitive(monthIndex: number): string {
    return ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][monthIndex] ?? '';
}

type Props = {
    year: number;
    monthIndex: number;
    daysInMonth: number;
    todayDay: number | null;
    people: Person[];
    selectedIds: ReadonlySet<number>;
    bars: VacationTimelineBar[];
    outCounts: number[];
    pickedStart: number | null;
    pickedEnd: number | null;
    onPickRange: (startDay: number, endDay: number) => void;
    onToggle: (person: Person) => void;
    /** Phone layout: a 1–2 week window without sideways scrolling, "away" row on top. */
    compact?: boolean;
    onStepMonth?: (delta: number) => void;
};

/** «Нигора Тошпулатова» → «Нигора Т.»: на телефоне колонка имён узкая. */
function shortPersonName(label: string): string {
    const parts = label.trim().split(/\s+/);
    if (parts.length < 2)
        return label;
    return `${parts[0]} ${parts[1].charAt(0)}.`;
}

export function VacationMonthTimeline({ year, monthIndex, daysInMonth, todayDay, people, selectedIds, bars, outCounts, pickedStart, pickedEnd, onPickRange, onToggle, compact = false, onStepMonth }: Props) {
    const [span, setSpan] = useState<VacationTimelineSpan>('twoWeeks');
    const [windowStart, setWindowStart] = useState(1);
    const landAtEnd = useRef(false);
    const activeSpan: VacationTimelineSpan = compact ? span : 'month';
    const length = Math.min(spanLength(activeSpan, daysInMonth), daysInMonth);

    useEffect(() => {
        if (!compact)
            return;
        if (landAtEnd.current) {
            landAtEnd.current = false;
            setWindowStart(Math.max(1, daysInMonth - length + 1));
            return;
        }
        setWindowStart(todayDay != null && length < daysInMonth ? weekStart(year, monthIndex, todayDay) : 1);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- re-anchor only when the month or window size changes
    }, [compact, year, monthIndex, daysInMonth, length]);

    const from = compact ? Math.min(Math.max(1, windowStart), Math.max(1, daysInMonth - length + 1)) : 1;
    const to = Math.min(daysInMonth, from + length - 1);
    const shown = to - from + 1;
    const stepWindow = (delta: number) => {
        if (delta > 0) {
            if (to >= daysInMonth) {
                onStepMonth?.(1);
                return;
            }
            setWindowStart(Math.min(to + 1, daysInMonth - length + 1));
            return;
        }
        if (from <= 1) {
            landAtEnd.current = true;
            onStepMonth?.(-1);
            return;
        }
        setWindowStart(Math.max(1, from - length));
    };
    const pct = (day: number) => ((day - from) / shown) * 100;

    const groups: { name: string; people: Person[] }[] = [];
    for (const person of people) {
        const last = groups[groups.length - 1];
        if (!last || last.name !== person.teamName)
            groups.push({ name: person.teamName, people: [person] });
        else
            last.people.push(person);
    }
    const days = Array.from({ length: shown }, (_, index) => from + index);
    const todayShown = todayDay != null && todayDay >= from && todayDay <= to ? todayDay : null;
    const sumRow = (
        <div className="vac-gantt__row vac-gantt__row--sum">
            <div className="vac-gantt__name">{compact ? 'Нет на месте' : 'Отсутствуют'}</div>
            <div className="vac-gantt__track">
                {days.map((day) => {
                    const count = outCounts[day] ?? 0;
                    return (
                        <div key={day} className={`vac-gantt__sum${count >= 4 ? ' is-hot' : ''}${count === 0 ? ' is-empty' : ''}`}>
                            {count > 0 ? count : compact ? '–' : ''}
                        </div>
                    );
                })}
            </div>
        </div>
    );
    const selected = selectedIds.size > 0;
    const picked = (day: number) => pickedStart != null && pickedEnd != null && day >= pickedStart && day <= pickedEnd;

    return (
        <div className={`vac-gantt${compact ? ' vac-gantt--compact' : ''}`}>
            {compact ? (
                <div className="vac-gantt__window">
                    <div className="vac-gantt__spans" role="group" aria-label="Сколько дней показать">
                        {SPANS.map((item) => (
                            <button key={item.id} type="button" aria-pressed={span === item.id} className={span === item.id ? 'is-on' : undefined} onClick={() => setSpan(item.id)}>
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <div className="vac-gantt__nav">
                        <button type="button" aria-label="Предыдущий период" onClick={() => stepWindow(-1)}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
                        </button>
                        <span>
                            {from === to ? from : `${from} — ${to}`} {monthGenitive(monthIndex)} {year}
                        </span>
                        <button type="button" aria-label="Следующий период" onClick={() => stepWindow(1)}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
                        </button>
                    </div>
                </div>
            ) : null}
            <div className="vac-gantt__scroll">
                <div className="vac-gantt__sheet" style={{ ['--vac-days' as string]: shown }}>
                    <div className="vac-gantt__row vac-gantt__row--head">
                        <div className="vac-gantt__name vac-gantt__name--head">Сотрудники</div>
                        <div className="vac-gantt__track">
                            {days.map((day) => (
                                <button type="button" key={day} className={`vac-gantt__head-day${todayDay === day ? ' is-today' : ''}${picked(day) ? ' is-picked' : ''}${(new Date(year, monthIndex, day).getDay() + 6) % 7 >= 5 ? ' is-weekend' : ''}${(new Date(year, monthIndex, day).getDay() + 6) % 7 === 0 || day === from ? ' is-week-start' : ''}`} onClick={() => onPickRange(day, day)}>
                                    <b>{day}</b>
                                    <span>{WEEK[(new Date(year, monthIndex, day).getDay() + 6) % 7]}</span>
                                </button>
                            ))}
                            {todayShown != null ? (
                                <i className="vac-gantt__today" style={{ left: `${pct(todayShown + 0.5)}%` }} />
                            ) : null}
                        </div>
                    </div>
                    {compact ? sumRow : null}
                    {groups.map((group) => (
                        <section key={group.name}>
                            <h3 className="vac-gantt__team">{group.name} · {group.people.length}</h3>
                            {group.people.map((person) => {
                                const on = !selected || selectedIds.has(person.id);
                                const personBars = bars.filter((bar) => bar.employeeId === person.id && bar.endDay >= from && bar.startDay <= to);
                                return (
                                    <div key={person.id} className={`vac-gantt__row${on ? '' : ' is-off'}`}>
                                        <button type="button" className="vac-gantt__name" aria-pressed={selectedIds.has(person.id)} aria-label={compact ? person.label : undefined} title={compact ? person.label : undefined} onClick={() => onToggle(person)}>
                                            <span className={`vac-gantt__check${selectedIds.has(person.id) || !selected ? ' is-on' : ''}`} aria-hidden />
                                            <span>{compact ? shortPersonName(person.label) : person.label}</span>
                                        </button>
                                        <div className="vac-gantt__track">
                                            {days.map((day) => (
                                                <button type="button" key={day} className={`vac-gantt__cell${todayDay === day ? ' is-today' : ''}${picked(day) ? ' is-picked' : ''}`} aria-label={`${day}`} onClick={() => onPickRange(day, day)} />
                                            ))}
                                            {personBars.map((bar) => {
                                                const startDay = Math.max(bar.startDay, from);
                                                const endDay = Math.min(bar.endDay, to);
                                                return (
                                                <span
                                                    key={`${bar.employeeId}-${bar.startDay}-${bar.label}-${bar.pending}`}
                                                    className={`vac-gantt__bar${bar.pending ? ' is-pending' : ''}${bar.remote ? ' is-remote' : ''}${bar.unpaid ? ' is-unpaid' : ''}${picked(bar.startDay) && picked(bar.endDay) ? ' is-picked' : ''}`}
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => onPickRange(bar.startDay, bar.endDay)}
                                                    style={{
                                                        left: `${pct(startDay)}%`,
                                                        width: `${((endDay - startDay + 1) / shown) * 100}%`,
                                                        background: bar.pending || bar.remote ? 'transparent' : bar.color,
                                                        color: bar.pending || bar.remote ? bar.color : '#fff',
                                                        borderColor: bar.color,
                                                    }}
                                                    title={`${person.label}: ${bar.label}`}
                                                >
                                                    {bar.label}
                                                </span>
                                                );
                                            })}
                                            {todayShown != null ? (
                                                <i className="vac-gantt__today" style={{ left: `${pct(todayShown + 0.5)}%` }} />
                                            ) : null}
                                        </div>
                                    </div>
                                );
                            })}
                        </section>
                    ))}
                    {compact ? null : sumRow}
                </div>
            </div>
            <p className="vac-gantt__note">
                Сплошная полоса — согласовано. Пунктир — ждёт согласования. Красная цифра — в этот день нет четырёх и больше человек.
            </p>
        </div>
    );
}

