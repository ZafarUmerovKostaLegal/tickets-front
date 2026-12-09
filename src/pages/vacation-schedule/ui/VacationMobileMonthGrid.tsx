import { useEffect, useMemo, useRef } from 'react';
import { VACATION_MONTH_NAMES, vacationDayIsWeekendRu } from '../lib/vacationScheduleModel';
import type { VacationCalendarPaint, VacationCalendarPeriod } from './VacationYearCalendar';
import { RU_MONTHS_GENITIVE } from '../lib/leaveRequestDisplay';

const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'] as const;
const MONTH_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const SWIPE_MIN_PX = 48;

type Props = {
    year: number;
    monthIndex: number;
    marksByDay: ReadonlyMap<string, VacationCalendarPaint[]>;
    selectedPeriod: VacationCalendarPeriod | null;
    onSelectDay: (monthIndex: number, day: number) => void;
    onPickMonth: (monthIndex: number) => void;
    onStepMonth: (delta: number) => void;
};

function serial(monthIndex: number, day: number): number {
    return monthIndex * 40 + day;
}

function isLate(mark: VacationCalendarPaint): boolean {
    return mark.kindLabel.startsWith('Опоздание');
}

function peopleWord(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11)
        return 'человек';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14))
        return 'человека';
    return 'человек';
}

export function VacationMobileMonthGrid({ year, monthIndex, marksByDay, selectedPeriod, onSelectDay, onPickMonth, onStepMonth }: Props) {
    const stripRef = useRef<HTMLDivElement>(null);
    const touch = useRef<{ x: number; y: number } | null>(null);
    const now = new Date();
    const todayDay = now.getFullYear() === year && now.getMonth() === monthIndex ? now.getDate() : null;

    const monthPeople = useMemo(() => {
        const sets = Array.from({ length: 12 }, () => new Set<number>());
        for (const [key, marks] of marksByDay) {
            const month = Number(key.split('-')[0]);
            for (const mark of marks) {
                if (!isLate(mark))
                    sets[month]?.add(mark.employeeId);
            }
        }
        return sets.map((set) => set.size);
    }, [marksByDay]);

    useEffect(() => {
        const chip = stripRef.current?.querySelector<HTMLElement>(`[data-month="${monthIndex}"]`);
        chip?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, [monthIndex]);

    const pad = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const days = new Date(year, monthIndex + 1, 0).getDate();
    const cells: Array<number | null> = [
        ...Array.from({ length: pad }, () => null),
        ...Array.from({ length: days }, (_, index) => index + 1),
    ];
    while (cells.length % 7 !== 0)
        cells.push(null);

    const low = selectedPeriod ? Math.min(serial(selectedPeriod.start.monthIndex, selectedPeriod.start.day), serial(selectedPeriod.end.monthIndex, selectedPeriod.end.day)) : null;
    const high = selectedPeriod ? Math.max(serial(selectedPeriod.start.monthIndex, selectedPeriod.start.day), serial(selectedPeriod.end.monthIndex, selectedPeriod.end.day)) : null;

    return (
        <section className="vac-mgrid" aria-label={`${VACATION_MONTH_NAMES[monthIndex]} ${year}`}>
            <div className="vac-mgrid__strip" ref={stripRef} role="tablist" aria-label="Месяц">
                {MONTH_SHORT.map((label, index) => (
                    <button
                        key={label}
                        type="button"
                        role="tab"
                        data-month={index}
                        aria-selected={index === monthIndex}
                        className={`vac-mgrid__chip${index === monthIndex ? ' is-on' : ''}`}
                        onClick={() => onPickMonth(index)}
                    >
                        {label}
                        {monthPeople[index] > 0 ? <em aria-label={`отсутствуют ${monthPeople[index]}`}>{monthPeople[index]}</em> : null}
                    </button>
                ))}
            </div>

            <div className="vac-mgrid__card">
                <header className="vac-mgrid__head">
                    <button type="button" className="vac-mgrid__step" aria-label="Предыдущий месяц" onClick={() => onStepMonth(-1)}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
                    </button>
                    <h2 className="vac-mgrid__title">{VACATION_MONTH_NAMES[monthIndex]} {year}</h2>
                    <button type="button" className="vac-mgrid__step" aria-label="Следующий месяц" onClick={() => onStepMonth(1)}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
                    </button>
                </header>

                <div
                    className="vac-mgrid__grid"
                    onTouchStart={(event) => {
                        const point = event.touches[0];
                        touch.current = point ? { x: point.clientX, y: point.clientY } : null;
                    }}
                    onTouchEnd={(event) => {
                        const start = touch.current;
                        const point = event.changedTouches[0];
                        touch.current = null;
                        if (!start || !point)
                            return;
                        const dx = point.clientX - start.x;
                        const dy = point.clientY - start.y;
                        if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5)
                            onStepMonth(dx < 0 ? 1 : -1);
                    }}
                >
                    {WEEKDAYS.map((label, index) => (
                        <span key={label} className={`vac-mgrid__wd${index >= 5 ? ' is-end' : ''}`}>{label}</span>
                    ))}
                    {cells.map((day, index) => {
                        if (day == null)
                            return <span key={`e-${index}`} className="vac-mgrid__cell is-empty" />;
                        const marks = (marksByDay.get(`${monthIndex}-${day}`) ?? []).filter((mark) => !isLate(mark));
                        const people = new Set(marks.map((mark) => mark.employeeId)).size;
                        const colors = [...new Set(marks.map((mark) => mark.color))].slice(0, 3);
                        const value = serial(monthIndex, day);
                        const edge = low != null && high != null && value >= low && value <= high
                            ? (value === low || value === high ? 'end' : 'mid')
                            : null;
                        const weekend = vacationDayIsWeekendRu(year, monthIndex, day);
                        const names = marks.map((mark) => `${mark.label} — ${mark.kindLabel}`).join(', ');
                        return (
                            <button
                                key={day}
                                type="button"
                                className={[
                                    'vac-mgrid__cell',
                                    weekend ? ' is-weekend' : '',
                                    todayDay === day ? ' is-today' : '',
                                    edge === 'end' ? ' is-picked' : '',
                                    edge === 'mid' ? ' is-range' : '',
                                    edge && value === low ? ' is-range-start' : '',
                                    edge && value === high ? ' is-range-end' : '',
                                    people > 0 ? ' has-marks' : '',
                                ].join('')}
                                aria-pressed={edge === 'end'}
                                aria-label={`${day} ${RU_MONTHS_GENITIVE[monthIndex]}${people > 0 ? `. Нет на месте ${people} ${peopleWord(people)}: ${names}` : ''}`}
                                onClick={() => onSelectDay(monthIndex, day)}
                            >
                                <span className="vac-mgrid__num">{day}</span>
                                <span className="vac-mgrid__dots" aria-hidden>
                                    {colors.map((color) => <i key={color} style={{ background: color }} />)}
                                </span>
                                {people > 1 ? <span className="vac-mgrid__count" aria-hidden>{people}</span> : null}
                            </button>
                        );
                    })}
                </div>
                <p className="vac-mgrid__hint">
                    {low == null
                        ? 'Нажмите на день, чтобы увидеть, кого нет на месте · листайте свайпом'
                        : low === high
                            ? 'Нажмите второй день, чтобы выбрать период'
                            : 'Нажмите любой день, чтобы начать новый выбор'}
                </p>
            </div>
        </section>
    );
}
