import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listTimeTrackingTeams } from '@entities/time-tracking';
import {
    getVacationScheduleEmployee,
    listVacationAbsenceDays,
    listVacationLeaveRequests,
    listVacationScheduleEmployees,
    type VacationLeaveRequestApi,
    type VacationLeaveRequestKind,
} from '@entities/vacation';
import { peerDaysByIso, peerRunAround, summarizePeers, teammatesOf, type PeerDay, type PeerSummary } from '../lib/yearCalendarPeers';
import {
    apiAbsenceKindToUi,
    VACATION_ABSENCE_LEGEND,
    VACATION_KIND_COLORS,
    VACATION_KIND_SEALS,
    VACATION_MONTH_NAMES,
    vacationDayIsWeekendRu,
    vacationKindHumanLabel,
    vacationKindSealUsesDarkInk,
    type VacationAbsenceKind,
} from '../lib/vacationScheduleModel';
import { formatRuDate, formatRuRange, leaveKindLabel, leaveStatusLabel, leaveStatusTone, ruDaysWord } from '../lib/leaveRequestDisplay';
import { leaveApprovalWaitingFor, type LeaveRequestAvailableActions } from '../lib/leaveApprovalStage';
import './VacationLeaveYearCalendarModal.css';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

const LEAVE_KIND_TO_UI: Record<VacationLeaveRequestKind, VacationAbsenceKind> = {
    annual_vacation: 'annual',
    sick_leave: 'sick',
    day_off: 'dayoff',
    remote_work: 'remote',
};

type DayMark = {
    kind: VacationAbsenceKind;
    inRequest: boolean;
    fromSchedule: boolean;
};

type AbsenceRun = {
    from: string;
    to: string;
    kind: VacationAbsenceKind;
    days: number;
    inRequest: boolean;
};

type Props = {
    open: boolean;
    request: VacationLeaveRequestApi | null;
    onClose: () => void;
    actions?: LeaveRequestAvailableActions;
    closeLocked?: boolean;
    onOpenPdf?: (request: VacationLeaveRequestApi) => void;
    onWithdraw?: (request: VacationLeaveRequestApi) => void;
    onCancelApproved?: (request: VacationLeaveRequestApi) => void;
    onDelete?: (request: VacationLeaveRequestApi) => void;
    onApprove?: (request: VacationLeaveRequestApi) => void;
    onDecline?: (request: VacationLeaveRequestApi) => void;
};

function yearFromIso(iso: string): number {
    const y = Number(iso.slice(0, 4));
    return Number.isFinite(y) ? y : new Date().getFullYear();
}

function isoDay(year: number, monthIndex: number, day: number): string {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayIso(): string {
    const d = new Date();
    return isoDay(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysInMonth(year: number, monthIndex: number): number {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function firstWeekdayMon0(year: number, monthIndex: number): number {
    return (new Date(year, monthIndex, 1).getDay() + 6) % 7;
}

function inInclusiveRange(iso: string, from: string, to: string): boolean {
    const d = iso.slice(0, 10);
    return d >= from.slice(0, 10) && d <= to.slice(0, 10);
}

function addDaysIso(iso: string, delta: number): string {
    const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    d.setDate(d.getDate() + delta);
    return isoDay(d.getFullYear(), d.getMonth(), d.getDate());
}

function buildMonthCells(year: number, monthIndex: number): Array<{ day: number | null; iso: string | null }> {
    const total = daysInMonth(year, monthIndex);
    const offset = firstWeekdayMon0(year, monthIndex);
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < offset; i += 1)
        cells.push({ day: null, iso: null });
    for (let d = 1; d <= total; d += 1)
        cells.push({ day: d, iso: isoDay(year, monthIndex, d) });
    while (cells.length < 42)
        cells.push({ day: null, iso: null });
    return cells;
}

function collectRuns(marks: Record<string, DayMark>): AbsenceRun[] {
    const dates = Object.keys(marks).sort();
    if (dates.length === 0)
        return [];
    const runs: AbsenceRun[] = [];
    let start = dates[0];
    let prev = dates[0];
    let kind = marks[dates[0]].kind;
    let inRequest = marks[dates[0]].inRequest;
    let days = 1;

    const flush = () => {
        runs.push({ from: start, to: prev, kind, days, inRequest });
    };

    for (let i = 1; i < dates.length; i += 1) {
        const iso = dates[i];
        const mark = marks[iso];
        const contiguous = addDaysIso(prev, 1) === iso && mark.kind === kind && mark.inRequest === inRequest;
        if (contiguous) {
            prev = iso;
            days += 1;
            continue;
        }
        flush();
        start = iso;
        prev = iso;
        kind = mark.kind;
        inRequest = mark.inRequest;
        days = 1;
    }
    flush();
    return runs;
}

function runEdge(iso: string, marks: Record<string, DayMark>): 'single' | 'start' | 'mid' | 'end' | null {
    const mark = marks[iso];
    if (!mark)
        return null;
    const prev = marks[addDaysIso(iso, -1)];
    const next = marks[addDaysIso(iso, 1)];
    const samePrev = prev && prev.kind === mark.kind && prev.inRequest === mark.inRequest;
    const sameNext = next && next.kind === mark.kind && next.inRequest === mark.inRequest;
    if (!samePrev && !sameNext)
        return 'single';
    if (!samePrev && sameNext)
        return 'start';
    if (samePrev && !sameNext)
        return 'end';
    return 'mid';
}

function PeerList({ people, clash, onPick }: {
    people: PeerSummary[];
    clash: (person: PeerSummary) => boolean;
    onPick: (iso: string) => void;
}) {
    return (
        <ul className="vac-yr-cal__peer-list">
            {people.map((person) => (
                <li key={person.authId} className={clash(person) ? 'is-clash' : ''}>
                    <div className="vac-yr-cal__peer-name">
                        <strong>{person.name}</strong>
                        <b>{person.days}</b>
                    </div>
                    <div className="vac-yr-cal__peer-ranges">
                        {person.ranges.map((range) => (
                            <button key={range.from} type="button" onClick={() => onPick(range.from)} title={vacationKindHumanLabel(range.kind)}>
                                <i style={{ background: VACATION_KIND_COLORS[range.kind] }} aria-hidden />
                                {range.from === range.to ? formatRuDate(range.from) : formatRuRange(range.from, range.to)}
                            </button>
                        ))}
                    </div>
                </li>
            ))}
        </ul>
    );
}

export function VacationLeaveYearCalendarModal({
    open,
    request,
    onClose,
    actions,
    closeLocked = false,
    onOpenPdf,
    onWithdraw,
    onCancelApproved,
    onDelete,
    onApprove,
    onDecline,
}: Props) {
    const requestYear = request ? yearFromIso(request.date_from) : new Date().getFullYear();
    const requestMonth = request ? Math.max(0, Number(request.date_from.slice(5, 7)) - 1) : 0;
    const [year, setYear] = useState(requestYear);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [scheduleFound, setScheduleFound] = useState(true);
    const [marksByIso, setMarksByIso] = useState<Record<string, DayMark>>({});
    const [hiddenKinds, setHiddenKinds] = useState<Set<VacationAbsenceKind>>(() => new Set());
    const [selectedIso, setSelectedIso] = useState<string | null>(null);
    const [focusMonth, setFocusMonth] = useState<number | null>(null);
    const [peerSets, setPeerSets] = useState<{ all: Record<string, PeerDay[]>; team: Record<string, PeerDay[]> | null }>({ all: {}, team: null });
    const [onlyTeam, setOnlyTeam] = useState(false);
    const peerDays = onlyTeam && peerSets.team ? peerSets.team : peerSets.all;
    const peerScope: 'team' | 'all' | 'none' = Object.keys(peerSets.all).length === 0 && !peerSets.team ? 'none' : onlyTeam && peerSets.team ? 'team' : 'all';
    const [showPeers, setShowPeers] = useState(true);
    const [hover, setHover] = useState<{ iso: string; x: number; top: number; bottom: number } | null>(null);
    const canHover = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(hover: hover)').matches;
    const monthRefs = useRef<Array<HTMLElement | null>>([]);

    useEffect(() => {
        if (!open || !request)
            return;
        setYear(yearFromIso(request.date_from));
        setFocusMonth(Math.max(0, Number(request.date_from.slice(5, 7)) - 1));
        setSelectedIso(request.date_from.slice(0, 10));
        setHiddenKinds(new Set());
    }, [open, request]);

    useEffect(() => {
        if (!open)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (closeLocked)
                    return;
                onClose();
            }
            if (e.key === 'ArrowLeft' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                setYear((y) => y - 1);
            }
            if (e.key === 'ArrowRight' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                setYear((y) => y + 1);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose, closeLocked]);

    useEffect(() => {
        if (!open || !request)
            return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        setScheduleFound(true);
        const requestKind = LEAVE_KIND_TO_UI[request.kind] ?? 'annual';

        void (async () => {
            try {
                const [employees, absenceDays, teams, requests] = await Promise.all([
                    listVacationScheduleEmployees(year),
                    listVacationAbsenceDays(year).catch(() => []),
                    listTimeTrackingTeams().catch(() => null),
                    listVacationLeaveRequests({ scope: 'all', status: 'any' }).catch(() => []),
                ]);
                if (cancelled)
                    return;
                const mates = teams ? teammatesOf(request.employee_user_id, teams) : new Set<number>();
                const base = { authId: request.employee_user_id, year, employees, absenceDays, requests };
                setPeerSets({
                    all: peerDaysByIso({ ...base, peers: null }),
                    team: mates.size > 0 ? peerDaysByIso({ ...base, peers: mates }) : null,
                });
                const row = employees.find((e) => e.auth_user_id === request.employee_user_id);
                const map: Record<string, DayMark> = {};

                if (row) {
                    const detail = await getVacationScheduleEmployee(row.id, year);
                    if (cancelled)
                        return;
                    for (const day of detail.absence_days ?? []) {
                        const iso = day.absence_on?.slice(0, 10);
                        if (!iso || yearFromIso(iso) !== year)
                            continue;
                        const ui = apiAbsenceKindToUi(day.kind);
                        if (!ui)
                            continue;
                        map[iso] = {
                            kind: ui,
                            inRequest: inInclusiveRange(iso, request.date_from, request.date_to),
                            fromSchedule: true,
                        };
                    }
                }
                else {
                    setScheduleFound(false);
                }

                if (year === yearFromIso(request.date_from) || year === yearFromIso(request.date_to)) {
                    const cursor = new Date(
                        Number(request.date_from.slice(0, 4)),
                        Number(request.date_from.slice(5, 7)) - 1,
                        Number(request.date_from.slice(8, 10)),
                    );
                    const end = new Date(
                        Number(request.date_to.slice(0, 4)),
                        Number(request.date_to.slice(5, 7)) - 1,
                        Number(request.date_to.slice(8, 10)),
                    );
                    while (cursor <= end) {
                        if (cursor.getFullYear() === year) {
                            const iso = isoDay(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
                            const existing = map[iso];
                            map[iso] = {
                                kind: existing?.kind ?? requestKind,
                                inRequest: true,
                                fromSchedule: existing?.fromSchedule ?? false,
                            };
                        }
                        cursor.setDate(cursor.getDate() + 1);
                    }
                }

                if (!cancelled)
                    setMarksByIso(map);
            }
            catch (e: unknown) {
                if (!cancelled)
                    setError(e instanceof Error ? e.message : 'Не удалось загрузить календарь');
            }
            finally {
                if (!cancelled)
                    setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [open, request, year]);

    const visibleMarks = useMemo(() => {
        const out: Record<string, DayMark> = {};
        for (const [iso, mark] of Object.entries(marksByIso)) {
            if (hiddenKinds.has(mark.kind) && !mark.inRequest)
                continue;
            out[iso] = mark;
        }
        return out;
    }, [marksByIso, hiddenKinds]);

    const runs = useMemo(() => collectRuns(visibleMarks), [visibleMarks]);

    const stats = useMemo(() => {
        const byKind: Partial<Record<VacationAbsenceKind, number>> = {};
        const monthCounts = Array.from({ length: 12 }, () => 0);
        for (const [iso, mark] of Object.entries(visibleMarks)) {
            byKind[mark.kind] = (byKind[mark.kind] ?? 0) + 1;
            const mo = Number(iso.slice(5, 7)) - 1;
            if (mo >= 0 && mo < 12)
                monthCounts[mo] += 1;
        }
        return { byKind, monthCounts };
    }, [visibleMarks]);

    const usedKinds = useMemo(() => {
        const set = new Set<VacationAbsenceKind>();
        for (const m of Object.values(marksByIso))
            set.add(m.kind);
        return VACATION_ABSENCE_LEGEND.filter((x) => set.has(x.kind));
    }, [marksByIso]);

    const selectedMark = selectedIso ? visibleMarks[selectedIso] ?? marksByIso[selectedIso] : undefined;
    const selectedRun = selectedIso
        ? runs.find((r) => selectedIso >= r.from && selectedIso <= r.to)
        : undefined;

    const today = todayIso();

    const visiblePeers = showPeers ? peerDays : {};
    const yearOverlaps = useMemo(
        () => summarizePeers(peerDays, `${year}-01-01`, `${year}-12-31`, (iso) => Boolean(visibleMarks[iso])),
        [peerDays, visibleMarks, year],
    );
    const clashDays = useMemo(() => Object.keys(peerDays).filter((iso) => visibleMarks[iso]).length, [peerDays, visibleMarks]);
    const sideMonth = focusMonth ?? requestMonth;
    const monthPeers = useMemo(() => {
        const from = isoDay(year, sideMonth, 1);
        const to = isoDay(year, sideMonth, daysInMonth(year, sideMonth));
        return summarizePeers(peerDays, from, to);
    }, [peerDays, year, sideMonth]);
    const selectedPeers = selectedIso ? peerDays[selectedIso] ?? [] : [];
    const clashes = (person: PeerSummary) => person.ranges.some((range) => {
        for (let iso = range.from; iso <= range.to; iso = addDaysIso(iso, 1)) {
            if (visibleMarks[iso])
                return true;
        }
        return false;
    });

    const scrollToMonth = (monthIndex: number) => {
        setFocusMonth(monthIndex);
        monthRefs.current[monthIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    const toggleKind = (kind: VacationAbsenceKind) => {
        setHiddenKinds((prev) => {
            const next = new Set(prev);
            if (next.has(kind))
                next.delete(kind);
            else
                next.add(kind);
            return next;
        });
    };

    if (!open || !request)
        return null;

    const titleName = request.employee_full_name || request.employee_email || `Сотрудник #${request.employee_user_id}`;
    const period = formatRuRange(request.date_from, request.date_to);
    const isRequestYear = year === requestYear;
    const statusTone = leaveStatusTone(request.status);
    const statusLabel = leaveStatusLabel(request.status, request);
    const waitingFor = leaveApprovalWaitingFor(request);
    const showActions = Boolean(
        onOpenPdf
        || actions?.canDecide
        || actions?.canWithdraw
        || actions?.canCancelApproved
        || actions?.canDelete,
    );

    return createPortal(
        <div
            className="vac-yr-cal-ov"
            role="presentation"
            onClick={closeLocked ? undefined : onClose}
        >
            <div
                className="vac-yr-cal vac-yr-cal--advanced"
                role="dialog"
                aria-modal="true"
                aria-labelledby="vac-yr-cal-title"
                onClick={(e) => e.stopPropagation()}
            >
                <header className="vac-yr-cal__head">
                    <div className="vac-yr-cal__head-copy">
                        <div className="vac-yr-cal__title-row">
                            <h2 id="vac-yr-cal-title" className="vac-yr-cal__title">{titleName}</h2>
                            {request.employee_position ? (
                                <span className="vac-yr-cal__badge">{request.employee_position}</span>
                            ) : null}
                            <span className={`vac-yr-cal__req-status vac-yr-cal__req-status--${statusTone}`}>
                                {statusLabel}
                            </span>
                        </div>
                        <p className="vac-yr-cal__request">
                            Заявка #{request.id}: {leaveKindLabel(request.kind)} · {period}
                            <span className="vac-yr-cal__days-pill">
                                {request.days_count} {ruDaysWord(request.days_count)}
                            </span>
                        </p>
                        {waitingFor ? (
                            <p className="vac-yr-cal__waiting">Ждёт решения: {waitingFor}</p>
                        ) : null}
                    </div>

                    <div className="vac-yr-cal__year-nav" role="group" aria-label="Год календаря">
                        <button type="button" className="vac-yr-cal__year-btn" onClick={() => setYear((y) => y - 1)} aria-label="Предыдущий год">
                            ‹
                        </button>
                        <strong className="vac-yr-cal__year">{year}</strong>
                        <button type="button" className="vac-yr-cal__year-btn" onClick={() => setYear((y) => y + 1)} aria-label="Следующий год">
                            ›
                        </button>
                        {!isRequestYear && (
                            <button type="button" className="vac-yr-cal__year-reset" onClick={() => setYear(requestYear)}>
                                К заявке
                            </button>
                        )}
                    </div>

                    <button type="button" className="vac-yr-cal__x" onClick={onClose} aria-label="Закрыть">
                        ×
                    </button>
                </header>

                <div className="vac-yr-cal__layout">
                    <div className="vac-yr-cal__main" onScroll={hover ? () => setHover(null) : undefined}>
                        {loading && <p className="vac-yr-cal__status">Загрузка календаря…</p>}
                        {error && <p className="vac-yr-cal__err" role="alert">{error}</p>}
                        {!loading && !error && !scheduleFound && (
                            <p className="vac-yr-cal__hint">
                                Сотрудник ещё не в графике на {year}. Показан период заявки; остальные отметки появятся после попадания в график.
                            </p>
                        )}

                        {!loading && !error && (
                            <>
                                <div className="vac-yr-cal__legend" aria-label="Легенда и фильтр">
                                    <div className="vac-yr-cal__legend-group">
                                        <span className="vac-yr-cal__legend-cap">Сотрудник</span>
                                        <span className="vac-yr-cal__legend-item vac-yr-cal__legend-item--request">
                                            <i />
                                            Период заявки
                                        </span>
                                        {usedKinds.map((k) => {
                                            const hidden = hiddenKinds.has(k.kind);
                                            return (
                                                <button
                                                    key={k.kind}
                                                    type="button"
                                                    className={`vac-yr-cal__legend-item vac-yr-cal__legend-btn${hidden ? ' vac-yr-cal__legend-item--off' : ''}`}
                                                    onClick={() => toggleKind(k.kind)}
                                                    aria-pressed={!hidden}
                                                    title={hidden ? 'Показать' : 'Скрыть'}
                                                >
                                                    <i style={{ background: k.color }}>{VACATION_KIND_SEALS[k.kind]}</i>
                                                    {k.label}
                                                    <b>{stats.byKind[k.kind] ?? 0}</b>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {peerScope !== 'none' ? (
                                        <div className="vac-yr-cal__legend-group">
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={showPeers}
                                                className={`vac-yr-cal__peers-switch${showPeers ? ' is-on' : ''}`}
                                                onClick={() => setShowPeers((v) => !v)}
                                            >
                                                <span className="vac-yr-cal__peers-track" aria-hidden><i /></span>
                                                Отсутствия коллег
                                            </button>
                                            {peerSets.team && showPeers ? (
                                                <span className="vac-yr-cal__scope" role="group" aria-label="Чьи отсутствия показывать">
                                                    <button type="button" aria-pressed={!onlyTeam} className={onlyTeam ? '' : 'is-on'} onClick={() => setOnlyTeam(false)}>Все сотрудники</button>
                                                    <button type="button" aria-pressed={onlyTeam} className={onlyTeam ? 'is-on' : ''} onClick={() => setOnlyTeam(true)}>Моя команда</button>
                                                </span>
                                            ) : null}
                                            {showPeers ? (
                                                <>
                                                    <span className="vac-yr-cal__scale" title="Сколько коллег нет на месте в этот день">
                                                        Нет на месте:
                                                        {(['1', '2', '3–4', '5+'] as const).map((label, i) => (
                                                            <span key={label} className="vac-yr-cal__scale-step">
                                                                <i className={`vac-yr-cal__load-${i + 1}`} aria-hidden />
                                                                {label}
                                                            </span>
                                                        ))}
                                                    </span>
                                                    <span className={`vac-yr-cal__clash-key${clashDays > 0 ? ' is-hot' : ''}`} title="Дни, когда отсутствуют и сотрудник, и коллеги">
                                                        <i aria-hidden />
                                                        {clashDays > 0 ? `Пересечения: ${clashDays} дн.` : 'Пересечений нет'}
                                                    </span>
                                                </>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="vac-yr-cal__months">
                                    {Array.from({ length: 12 }, (_, monthIndex) => {
                                        const cells = buildMonthCells(year, monthIndex);
                                        const monthCount = stats.monthCounts[monthIndex];
                                        const isFocus = focusMonth === monthIndex;
                                        const hasRequest = isRequestYear && monthIndex === requestMonth;
                                        return (
                                            <section
                                                key={monthIndex}
                                                ref={(el) => {
                                                    monthRefs.current[monthIndex] = el;
                                                }}
                                                className={[
                                                    'vac-yr-cal__month',
                                                    isFocus ? ' vac-yr-cal__month--focus' : '',
                                                    hasRequest ? ' vac-yr-cal__month--request' : '',
                                                ].join('')}
                                            >
                                                <div className="vac-yr-cal__month-head">
                                                    <h3 className="vac-yr-cal__month-title">
                                                        <button type="button" onClick={() => setFocusMonth(monthIndex)} aria-pressed={isFocus}>
                                                            {VACATION_MONTH_NAMES[monthIndex]}
                                                        </button>
                                                    </h3>
                                                    <span className={`vac-yr-cal__month-count${monthCount > 0 ? '' : ' vac-yr-cal__month-count--empty'}`}>
                                                        {monthCount > 0 ? monthCount : ''}
                                                    </span>
                                                </div>
                                                <div className="vac-yr-cal__weekdays">
                                                    {WEEKDAYS.map((w) => (
                                                        <span key={w}>{w}</span>
                                                    ))}
                                                </div>
                                                <div className="vac-yr-cal__grid">
                                                    {cells.map((cell, idx) => {
                                                        if (cell.day == null || cell.iso == null) {
                                                            return <span key={`e-${idx}`} className="vac-yr-cal__cell vac-yr-cal__cell--empty" />;
                                                        }
                                                        const mark = visibleMarks[cell.iso];
                                                        const weekend = vacationDayIsWeekendRu(year, monthIndex, cell.day);
                                                        const edge = mark ? runEdge(cell.iso, visibleMarks) : null;
                                                        const isToday = cell.iso === today;
                                                        const selected = cell.iso === selectedIso;
                                                        const peers = visiblePeers[cell.iso] ?? [];
                                                        const classes = [
                                                            'vac-yr-cal__cell',
                                                            weekend ? ' vac-yr-cal__cell--weekend' : '',
                                                            mark ? ' vac-yr-cal__cell--mark' : '',
                                                            mark?.inRequest ? ' vac-yr-cal__cell--request' : '',
                                                            edge ? ` vac-yr-cal__cell--${edge}` : '',
                                                            isToday ? ' vac-yr-cal__cell--today' : '',
                                                            selected ? ' vac-yr-cal__cell--selected' : '',
                                                            peers.length > 0 ? ' vac-yr-cal__cell--peers' : '',
                                                            peers.length > 0 && !mark ? ` vac-yr-cal__load-${peerLoad(peers.length)}` : '',
                                                            peers.length > 0 && mark ? ' vac-yr-cal__cell--clash' : '',
                                                        ].join('');
                                                        return (
                                                            <button
                                                                key={cell.iso}
                                                                type="button"
                                                                className={classes}
                                                                onClick={() => {
                                                                    setSelectedIso(cell.iso);
                                                                    setFocusMonth(monthIndex);
                                                                }}
                                                                onMouseEnter={canHover && (mark || peers.length > 0) ? (event) => {
                                                                    const rect = event.currentTarget.getBoundingClientRect();
                                                                    setHover({ iso: cell.iso!, x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom });
                                                                } : undefined}
                                                                onMouseLeave={canHover ? () => setHover(null) : undefined}
                                                                aria-describedby={hover?.iso === cell.iso ? 'vac-yr-cal-tip' : undefined}
                                                                style={mark ? {
                                                                    background: VACATION_KIND_COLORS[mark.kind],
                                                                    color: vacationKindSealUsesDarkInk(mark.kind) ? '#1e293b' : '#fff',
                                                                } : undefined}
                                                                aria-label={[
                                                                    formatRuDate(cell.iso),
                                                                    mark ? `${vacationKindHumanLabel(mark.kind)}${mark.inRequest ? ' · заявка' : ''}` : '',
                                                                    peers.length > 0 ? `Нет на месте: ${peers.map((p) => p.name).join(', ')}` : '',
                                                                ].filter(Boolean).join(' · ')}
                                                            >
                                                                {cell.day}
                                                                {peers.length > 0 && mark ? <span className="vac-yr-cal__peer-dot" aria-hidden>{peers.length}</span> : null}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </section>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </div>

                    <aside className="vac-yr-cal__side" aria-label="Детали">
                        {showActions && (
                            <section className="vac-yr-cal__side-card vac-yr-cal__side-card--actions">
                                <h3 className="vac-yr-cal__side-title">Действия по заявке</h3>
                                <div className="vac-yr-cal__actions">
                                    {onOpenPdf && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--ghost"
                                            onClick={() => onOpenPdf(request)}
                                        >
                                            PDF
                                        </button>
                                    )}
                                    {actions?.canWithdraw && onWithdraw && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => onWithdraw(request)}
                                            title="Отозвать заявку, пока она на согласовании"
                                        >
                                            Отозвать
                                        </button>
                                    )}
                                    {actions?.canCancelApproved && onCancelApproved && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => onCancelApproved(request)}
                                            title="Отменить согласованное отсутствие и убрать дни из графика"
                                        >
                                            Отменить
                                        </button>
                                    )}
                                    {actions?.canDelete && onDelete && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => onDelete(request)}
                                            title="Удалить заявку безвозвратно"
                                        >
                                            Удалить
                                        </button>
                                    )}
                                    {actions?.canDecide && onDecline && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--decline"
                                            onClick={() => onDecline(request)}
                                        >
                                            Отклонить
                                        </button>
                                    )}
                                    {actions?.canDecide && onApprove && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--approve"
                                            onClick={() => onApprove(request)}
                                        >
                                            Утвердить
                                        </button>
                                    )}
                                </div>
                            </section>
                        )}
                        <section className="vac-yr-cal__side-card">
                            <h3 className="vac-yr-cal__side-title">Выбранный день</h3>
                            {selectedIso ? (
                                <>
                                    <p className="vac-yr-cal__side-date">{formatRuDate(selectedIso)}</p>
                                    {selectedMark ? (
                                        <div className="vac-yr-cal__side-mark">
                                            <span
                                                className="vac-yr-cal__side-seal"
                                                style={{
                                                    background: VACATION_KIND_COLORS[selectedMark.kind],
                                                    color: vacationKindSealUsesDarkInk(selectedMark.kind) ? '#1e293b' : '#fff',
                                                }}
                                            >
                                                {VACATION_KIND_SEALS[selectedMark.kind]}
                                            </span>
                                            <div>
                                                <strong>{vacationKindHumanLabel(selectedMark.kind)}</strong>
                                                <span>
                                                    {selectedMark.inRequest ? 'В периоде заявки' : 'Отметка в графике'}
                                                    {!selectedMark.fromSchedule && selectedMark.inRequest ? ' · ещё не в графике' : ''}
                                                </span>
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="vac-yr-cal__side-empty">Отметок нет</p>
                                    )}
                                    {selectedPeers.length > 0 ? (
                                        <div className="vac-yr-cal__peers">
                                            <span className="vac-yr-cal__peers-label">Также нет на месте</span>
                                            <ul>
                                                {selectedPeers.map((peer) => (
                                                    <li key={peer.authId}>
                                                        <i style={{ background: VACATION_KIND_COLORS[peer.kind] }} aria-hidden />
                                                        <span>{peer.name}</span>
                                                        <em>{vacationKindHumanLabel(peer.kind)}</em>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    ) : null}
                                    {selectedRun && selectedRun.days > 1 ? (
                                        <p className="vac-yr-cal__side-run">
                                            {formatRuRange(selectedRun.from, selectedRun.to)}
                                            {' · '}
                                            {selectedRun.days} {ruDaysWord(selectedRun.days)}
                                        </p>
                                    ) : null}
                                </>
                            ) : (
                                <p className="vac-yr-cal__side-empty">Кликните по дню в календаре</p>
                            )}
                        </section>

                        {peerScope !== 'none' ? (
                            <section className="vac-yr-cal__side-card" aria-label="Коллеги в выбранном месяце">
                                <div className="vac-yr-cal__side-head">
                                    <button type="button" className="vac-yr-cal__side-step" aria-label="Предыдущий месяц" disabled={sideMonth === 0} onClick={() => setFocusMonth(sideMonth - 1)}>‹</button>
                                    <h3 className="vac-yr-cal__side-title">{VACATION_MONTH_NAMES[sideMonth]} · коллеги</h3>
                                    <button type="button" className="vac-yr-cal__side-step" aria-label="Следующий месяц" disabled={sideMonth === 11} onClick={() => setFocusMonth(sideMonth + 1)}>›</button>
                                </div>
                                {monthPeers.length === 0 ? (
                                    <p className="vac-yr-cal__side-empty">Коллеги в этом месяце на месте</p>
                                ) : (
                                    <PeerList people={monthPeers} clash={clashes} onPick={(iso) => setSelectedIso(iso)} />
                                )}
                            </section>
                        ) : null}

                        {peerScope !== 'none' ? (
                            <section className="vac-yr-cal__side-card" aria-label="Пересечения за год">
                                <h3 className="vac-yr-cal__side-title">Пересечения за {year}</h3>
                                {yearOverlaps.length === 0 ? (
                                    <p className="vac-yr-cal__side-empty">Отсутствия сотрудника ни с кем не пересекаются</p>
                                ) : (
                                    <PeerList
                                        people={yearOverlaps}
                                        clash={() => true}
                                        onPick={(iso) => {
                                            setSelectedIso(iso);
                                            scrollToMonth(Number(iso.slice(5, 7)) - 1);
                                        }}
                                    />
                                )}
                            </section>
                        ) : null}

                        <section className="vac-yr-cal__side-card">
                            <h3 className="vac-yr-cal__side-title">Периоды за {year}</h3>
                            {runs.length === 0 ? (
                                <p className="vac-yr-cal__side-empty">Нет отмеченных периодов</p>
                            ) : (
                                <ul className="vac-yr-cal__runs">
                                    {runs.map((run) => (
                                        <li key={`${run.from}-${run.to}-${run.kind}`}>
                                            <button
                                                type="button"
                                                className={`vac-yr-cal__run${run.inRequest ? ' vac-yr-cal__run--req' : ''}${selectedRun?.from === run.from && selectedRun.to === run.to ? ' vac-yr-cal__run--on' : ''}`}
                                                onClick={() => {
                                                    setSelectedIso(run.from);
                                                    scrollToMonth(Number(run.from.slice(5, 7)) - 1);
                                                }}
                                            >
                                                <i style={{ background: VACATION_KIND_COLORS[run.kind] }} />
                                                <span className="vac-yr-cal__run-body">
                                                    <strong>{vacationKindHumanLabel(run.kind)}</strong>
                                                    <em>{formatRuRange(run.from, run.to)}</em>
                                                </span>
                                                <b>{run.days}</b>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </aside>
                </div>
            </div>
            {hover ? (
                <DayTip
                    hover={hover}
                    titleName={titleName}
                    mark={visibleMarks[hover.iso]}
                    peers={visiblePeers[hover.iso] ?? []}
                    runOf={(authId) => peerRunAround(peerDays, authId, hover.iso)}
                />
            ) : null}
        </div>,
        document.body,
    );
}

function peerLoad(count: number): number {
    if (count >= 5)
        return 4;
    if (count >= 3)
        return 3;
    return count;
}

const WEEKDAY_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

function DayTip({ hover, titleName, mark, peers, runOf }: {
    hover: { iso: string; x: number; top: number; bottom: number };
    titleName: string;
    mark: DayMark | undefined;
    peers: PeerDay[];
    runOf: (authId: number) => { from: string; to: string };
}) {
    const width = 280;
    const below = hover.top < 260;
    const left = Math.min(Math.max(8, hover.x - width / 2), window.innerWidth - width - 8);
    const style = below
        ? { left, top: hover.bottom + 8, width }
        : { left, bottom: window.innerHeight - hover.top + 8, width };
    const weekday = WEEKDAY_LONG[new Date(Number(hover.iso.slice(0, 4)), Number(hover.iso.slice(5, 7)) - 1, Number(hover.iso.slice(8, 10))).getDay()];
    const clash = Boolean(mark) && peers.length > 0;
    return (
        <div id="vac-yr-cal-tip" role="tooltip" className={`vac-yr-cal__tip${below ? ' is-below' : ''}`} style={style}>
            <div className="vac-yr-cal__tip-head">
                <strong>{formatRuDate(hover.iso)}</strong>
                <span>{weekday}</span>
            </div>
            {mark ? (
                <div className="vac-yr-cal__tip-self">
                    <i style={{ background: VACATION_KIND_COLORS[mark.kind] }} aria-hidden />
                    <span>
                        <b>{titleName}</b>
                        {vacationKindHumanLabel(mark.kind)}{mark.inRequest ? ' · по этой заявке' : ''}
                    </span>
                </div>
            ) : null}
            {clash ? (
                <p className="vac-yr-cal__tip-clash">
                    Пересечение: ещё {peers.length} {peers.length === 1 ? 'коллега' : peers.length < 5 ? 'коллеги' : 'коллег'} не на месте
                </p>
            ) : null}
            {peers.length > 0 ? (
                <>
                    <span className="vac-yr-cal__tip-label">{mark ? 'Также отсутствуют' : 'Отсутствуют'}</span>
                    <ul className="vac-yr-cal__tip-list">
                        {peers.slice(0, 8).map((peer) => {
                            const run = runOf(peer.authId);
                            return (
                                <li key={peer.authId}>
                                    <i style={{ background: VACATION_KIND_COLORS[peer.kind] }} aria-hidden />
                                    <span className="vac-yr-cal__tip-name">{peer.name}</span>
                                    <em>
                                        {vacationKindHumanLabel(peer.kind)}
                                        {' · '}
                                        {run.from === run.to ? formatRuDate(run.from) : formatRuRange(run.from, run.to)}
                                    </em>
                                </li>
                            );
                        })}
                    </ul>
                    {peers.length > 8 ? <p className="vac-yr-cal__tip-more">и ещё {peers.length - 8}</p> : null}
                </>
            ) : (
                <p className="vac-yr-cal__tip-free">Коллеги на месте</p>
            )}
        </div>
    );
}
