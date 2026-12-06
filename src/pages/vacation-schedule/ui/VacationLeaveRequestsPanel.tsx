import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    getVacationLeaveKinds,
    invalidateVacationLeaveRequests,
    listVacationLeaveRequests,
    type VacationLeaveKindApi,
    type VacationLeaveRequestApi,
    type VacationLeaveRequestStatus,
} from '@entities/vacation';
import { useCurrentUser, useMediaQuery } from '@shared/hooks';
import { canEditVacationSchedule } from '../model/vacationScheduleAccess';
import { SearchableSelect } from '@shared/ui';
import {
    EMPTY_LEAVE_FILTERS,
    filterLeaveRequests,
    leaveFilterOptions,
    leaveFiltersActive,
    type LeaveRequestFilters,
} from '../lib/leaveRequestFilters';
import {
    leaveApprovalWaitingFor,
    leaveRequestAvailableActions,
    leaveRequestMatchesInboxFilter,
} from '../lib/leaveApprovalStage';
import { canDecideVacationLeaveRequests } from '../model/vacationScheduleAccess';
import {
    formatRuRange,
    formatTimestampShort,
    leaveKindLabel,
    leaveStatusLabel,
    leaveStatusTone,
    ruDaysWord,
} from '../lib/leaveRequestDisplay';
import {
    VacationCancelRequestModal,
    type VacationRequestAuthorAction,
} from './VacationCancelRequestModal';
import { VacationDecisionModal } from './VacationDecisionModal';
import { VacationLeavePdfPreview } from './VacationLeavePdfPreview';
import { VacationLeaveYearCalendarModal } from './VacationLeaveYearCalendarModal';
import './VacationLeaveRequestsPanel.css';

function employeeTitleFromReq(req: VacationLeaveRequestApi): string {
    return req.employee_full_name || req.employee_email || `Сотрудник #${req.employee_user_id}`;
}

type Mode = 'mine' | 'to_decide' | 'all';

type Props = {
    mode: Mode;

    refreshToken?: number;

    onScheduleMayHaveChanged?: () => void;
};

type Option = { id: string; label: string };

function FilterPick({ label, value, options, allLabel, onChange }: {
    label: string;
    value: string;
    options: Option[];
    allLabel: string;
    onChange: (id: string) => void;
}) {
    const items = useMemo(() => [{ id: '', label: allLabel }, ...options], [options, allLabel]);
    return (
        <div className={`vac-lr-panel__pick${value ? ' is-set' : ''}`}>
            <span>{label}</span>
            <SearchableSelect
                portalDropdown
                portalZIndex={40}
                aria-label={label}
                placeholder={allLabel}
                emptyListText={allLabel}
                noMatchText="Ничего не найдено"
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

const SORT_OPTIONS: Option[] = [
    { id: 'submitted', label: 'Сначала новые заявки' },
    { id: 'start', label: 'По дате начала' },
];

const FILTERS: ReadonlyArray<{ value: VacationLeaveRequestStatus; label: string }> = [
    { value: 'pending', label: 'У курирующего' },
    { value: 'pending_final', label: 'У управляющего' },
    { value: 'approved', label: 'Утверждённые' },
    { value: 'declined', label: 'Отклонённые' },
    { value: 'cancelled', label: 'Отменённые' },
];

export function VacationLeaveRequestsPanel({ mode, refreshToken = 0, onScheduleMayHaveChanged }: Props) {
    const { user } = useCurrentUser();
    const [status, setStatus] = useState<VacationLeaveRequestStatus | 'any'>('any');
    const [items, setItems] = useState<VacationLeaveRequestApi[]>([]);
    const [kinds, setKinds] = useState<VacationLeaveKindApi[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);
    const [filters, setFilters] = useState<LeaveRequestFilters>(EMPTY_LEAVE_FILTERS);
    const isMobile = useMediaQuery('(max-width: 768px)');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [decisionState, setDecisionState] = useState<{
        request: VacationLeaveRequestApi;
        decision: 'approve' | 'decline';
    } | null>(null);
    const [calendarRequest, setCalendarRequest] = useState<VacationLeaveRequestApi | null>(null);
    const [pdfRequest, setPdfRequest] = useState<VacationLeaveRequestApi | null>(null);
    const [authorAction, setAuthorAction] = useState<{
        request: VacationLeaveRequestApi;
        action: VacationRequestAuthorAction;
    } | null>(null);

    useEffect(() => {
        setStatus('any');
    }, [mode]);

    useEffect(() => {
        let cancelled = false;
        void getVacationLeaveKinds()
            .then((list) => {
                if (!cancelled && list.length > 0)
                    setKinds(list);
            })
            .catch(() => {
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        void listVacationLeaveRequests({ scope: mode, status: 'any' })
            .then((list) => {
                if (cancelled)
                    return;
                setItems(list);
            })
            .catch((e: unknown) => {
                if (cancelled)
                    return;
                setItems([]);
                setError(e instanceof Error ? e.message : 'Не удалось загрузить заявки.');
            })
            .finally(() => {
                if (!cancelled)
                    setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [mode, reloadTick, refreshToken]);

    useEffect(() => {
        const onFocus = () => setReloadTick((t) => t + 1);
        const onVisibility = () => {
            if (document.visibilityState === 'visible')
                setReloadTick((t) => t + 1);
        };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, []);

    const showFilters = mode !== 'mine';
    const filtered = useMemo(() => (showFilters ? filterLeaveRequests(items, filters) : items), [items, filters, showFilters]);
    const options = useMemo(() => leaveFilterOptions(items), [items]);
    const kindOptions = useMemo(
        () => options.kinds.map((kind) => ({ id: kind, label: leaveKindLabel(kind, kinds) })),
        [options.kinds, kinds],
    );
    const filtersOn = showFilters && leaveFiltersActive(filters);
    const setFilter = <K extends keyof LeaveRequestFilters>(key: K) => (value: LeaveRequestFilters[K]) => setFilters((current) => ({ ...current, [key]: value }));

    const counts = useMemo(() => {
        const acc: Record<VacationLeaveRequestStatus, number> = {
            pending: 0,
            pending_final: 0,
            approved: 0,
            declined: 0,
            cancelled: 0,
        };
        for (const it of filtered)
            acc[it.status] += 1;
        return acc;
    }, [filtered]);

    const visibleItems = useMemo(
        () => filtered.filter((it) => leaveRequestMatchesInboxFilter(it, status, mode)),
        [filtered, mode, status],
    );

    const handleAuthorActionApplied = useCallback((next: VacationLeaveRequestApi) => {
        setItems((prev) => prev.map((it) => (it.id === next.id ? next : it)));
        setCalendarRequest((prev) => (prev?.id === next.id ? next : prev));
        invalidateVacationLeaveRequests();
        if (authorAction?.action === 'cancel')
            onScheduleMayHaveChanged?.();
    }, [authorAction, onScheduleMayHaveChanged]);

    const handleRequestDeleted = useCallback((id: number) => {
        setItems((prev) => prev.filter((it) => it.id !== id));
        setCalendarRequest((prev) => (prev?.id === id ? null : prev));
        invalidateVacationLeaveRequests();
        onScheduleMayHaveChanged?.();
    }, [onScheduleMayHaveChanged]);

    const handleDecisionApplied = useCallback((next: VacationLeaveRequestApi) => {
        setItems((prev) => prev.map((it) => (it.id === next.id ? next : it)));
        setCalendarRequest((prev) => (prev?.id === next.id ? next : prev));
        if (next.status === 'approved')
            onScheduleMayHaveChanged?.();
        invalidateVacationLeaveRequests();
    }, [onScheduleMayHaveChanged]);

    const isMine = mode === 'mine';
    const isAll = mode === 'all';
    const managesSchedule = canEditVacationSchedule(user);
    /** The employee, or — for a request filed for staff without an account — its filer or a schedule manager. */
    const actsAsAuthor = useCallback((req: VacationLeaveRequestApi) => req.employee_user_id === user?.id
        || (req.filed_by_user_id != null && (req.filed_by_user_id === user?.id || managesSchedule)), [user?.id, managesSchedule]);
    const isPartner = canDecideVacationLeaveRequests(user);
    const canActAsDecider = mode === 'to_decide' || mode === 'all';
    const calendarActions = useMemo(() => {
        if (!calendarRequest)
            return undefined;
        return leaveRequestAvailableActions(calendarRequest, {
            userId: user?.id,
            userEmail: user?.email,
            isAuthor: actsAsAuthor(calendarRequest),
            canActAsDecider,
            isPartner,
        });
    }, [calendarRequest, canActAsDecider, isPartner, user?.email, user?.id, actsAsAuthor]);

    return (
        <div className="vac-lr-panel">
            <div className="vac-lr-panel__head">
                <h2 className="vac-lr-panel__title">
                    {isMine ? 'Мои заявки' : isAll ? 'Все заявки' : 'Заявки на согласование'}
                </h2>
                <p className="vac-lr-panel__subtitle">
                    {isMine
                        ? 'Заявка идёт курирующему партнёру, затем на финальное подтверждение управляющему партнёру. Если курирующим выбран управляющий партнёр — достаточно одного решения.'
                        : isAll
                            ? 'Все заявки сотрудников. Партнёр может утвердить, отклонить или удалить заявку на своей ступени.'
                            : 'Курирующий партнёр согласовывает первым, финальное решение принимает управляющий партнёр — после него дни появляются в графике. Если курирующим выбран сам управляющий партнёр, промежуточной ступени нет.'}
                </p>
            </div>

            <div className="vac-lr-panel__filters" role="tablist" aria-label="Фильтр по статусу">
                {FILTERS.map((f) => {
                    const active = status === f.value;
                    return (
                        <button
                            key={f.value}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            className={`vac-lr-panel__chip${active ? ' vac-lr-panel__chip--on' : ''}`}
                            onClick={() => setStatus((prev) => (prev === f.value ? 'any' : f.value))}
                        >
                            <span>{f.label}</span>
                            <span className="vac-lr-panel__chip-count" aria-hidden>{counts[f.value]}</span>
                        </button>
                    );
                })}
                <span className="vac-lr-panel__filters-spacer" aria-hidden />
                <button
                    type="button"
                    className="vac-lr-panel__refresh"
                    onClick={() => setReloadTick((t) => t + 1)}
                    title="Обновить список"
                    aria-label="Обновить"
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <polyline points="23 4 23 10 17 10"/>
                        <polyline points="1 20 1 14 7 14"/>
                        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/>
                        <path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/>
                    </svg>
                </button>
            </div>

            {showFilters && isMobile ? (
                <button
                    type="button"
                    className={`vac-lr-panel__more-toggle${filtersOn ? ' is-on' : ''}`}
                    aria-expanded={filtersOpen}
                    aria-controls="vac-lr-panel-more"
                    onClick={() => setFiltersOpen((open) => !open)}
                >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                        <path d="M4 6h16M7 12h10M10 18h4" />
                    </svg>
                    <span>{filtersOn ? 'Фильтры включены' : 'Поиск и фильтры'}</span>
                    <em>Показано {visibleItems.length} из {items.length}</em>
                </button>
            ) : null}

            {showFilters && (!isMobile || filtersOpen) ? (
                <div className="vac-lr-panel__more" id="vac-lr-panel-more" aria-label="Фильтры заявок">
                    <label className="vac-lr-panel__search">
                        <span>Поиск</span>
                        <input
                            type="search"
                            value={filters.query}
                            placeholder="Сотрудник, email или №"
                            aria-label="Поиск по сотруднику"
                            onChange={(e) => setFilter('query')(e.target.value)}
                        />
                    </label>
                    <FilterPick label="Тип" value={filters.kind} options={kindOptions} allLabel="Все типы" onChange={setFilter('kind')} />
                    <FilterPick label="Курирующий" value={filters.partner} options={options.partners} allLabel="Все партнёры" onChange={setFilter('partner')} />
                    <FilterPick label="Месяц" value={filters.month} options={options.months} allLabel="Любой месяц" onChange={setFilter('month')} />
                    <FilterPick
                        label="Порядок"
                        value={filters.sort === 'submitted' ? '' : filters.sort}
                        options={SORT_OPTIONS.slice(1)}
                        allLabel={SORT_OPTIONS[0]!.label}
                        onChange={(id) => setFilter('sort')(id === 'start' ? 'start' : 'submitted')}
                    />
                    <div className="vac-lr-panel__more-meta">
                        <span>Показано {visibleItems.length} из {items.length}</span>
                        {filtersOn ? (
                            <button type="button" className="vac-lr-panel__reset" onClick={() => setFilters(EMPTY_LEAVE_FILTERS)}>Сбросить</button>
                        ) : null}
                    </div>
                </div>
            ) : null}

            {error && (
                <p className="vac-lr-panel__error" role="alert">{error}</p>
            )}

            {loading ? (
                <p className="vac-lr-panel__status">Загрузка заявок…</p>
            ) : visibleItems.length === 0 ? (
                <p className="vac-lr-panel__empty">
                    {filtersOn
                        ? 'По выбранным фильтрам заявок нет.'
                        : status !== 'any'
                        ? 'Нет заявок в этом статусе.'
                        : isMine
                            ? 'У вас пока нет заявок. Нажмите «+», чтобы подать новую.'
                            : isAll
                                ? 'Заявок пока нет.'
                                : 'Заявок, которые ждут вашего решения, нет.'}
                </p>
            ) : (
                <ul className="vac-lr-panel__list">
                    {visibleItems.map((req) => {
                        const tone = leaveStatusTone(req.status);
                        const statusLabel = leaveStatusLabel(req.status, req);
                        const kindLabel = leaveKindLabel(req.kind, kinds);
                        const range = formatRuRange(req.date_from, req.date_to);
                        const filedForOther = req.filed_by_user_id != null && req.employee_user_id !== user?.id;
                        const showPartner = isMine && !filedForOther;
                        const personLabel = showPartner
                            ? (req.partner_full_name || req.partner_email || `#${req.partner_user_id}`)
                            : (req.employee_full_name || req.employee_email || `#${req.employee_user_id}`);
                        const personRole = showPartner ? 'Согласующий' : filedForOther ? 'Сотрудник без учётной записи' : 'Сотрудник';
                        const personPosition = !showPartner ? req.employee_position : null;
                        const waitingFor = leaveApprovalWaitingFor(req);
                        const cardActions = leaveRequestAvailableActions(req, {
                            userId: user?.id,
                            userEmail: user?.email,
                            isAuthor: actsAsAuthor(req),
                            canActAsDecider,
                            isPartner,
                        });
                        const { canDecide, canWithdraw, canCancelApproved, canDelete } = cardActions;
                        return (
                            <li key={req.id} className={`vac-lr-card vac-lr-card--${tone} vac-lr-card--clickable`}>
                                <button
                                    type="button"
                                    className="vac-lr-card__open"
                                    onClick={() => setCalendarRequest(req)}
                                    aria-label={`Календарь отметок: ${employeeTitleFromReq(req)}, заявка #${req.id}`}
                                >
                                    <div className="vac-lr-card__top">
                                        <span
                                            className={`vac-lr-card__status vac-lr-card__status--${tone}`}
                                            title={req.decision_reason ? `${statusLabel}: ${req.decision_reason}` : statusLabel}
                                        >
                                            <i className="vac-lr-card__status-dot" aria-hidden />
                                            <span className="vac-lr-card__status-text">{statusLabel}</span>
                                        </span>
                                        <span className="vac-lr-card__kind">{kindLabel}</span>
                                        <span className="vac-lr-card__id">#{req.id}</span>
                                    </div>

                                    <div className="vac-lr-card__hero">
                                        <div className="vac-lr-card__person">
                                            <span className="vac-lr-card__person-role">{personRole}</span>
                                            <strong className="vac-lr-card__person-name">{personLabel}</strong>
                                            {personPosition ? (
                                                <span className="vac-lr-card__person-pos">{personPosition}</span>
                                            ) : null}
                                        </div>
                                        <div className="vac-lr-card__period">
                                            <span className="vac-lr-card__period-dates">{range}</span>
                                            <span className="vac-lr-card__days">
                                                {req.days_count} {ruDaysWord(req.days_count)}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="vac-lr-card__meta">
                                        <span>Отправлено {formatTimestampShort(req.created_at)}</span>
                                        {req.filed_by_name ? (
                                            <span className="vac-lr-card__filed">Подал(а) за сотрудника: {req.filed_by_name}</span>
                                        ) : null}
                                        {!showPartner ? (
                                            <span>Курирующий: {req.partner_full_name || req.partner_email || `#${req.partner_user_id}`}</span>
                                        ) : null}
                                        {waitingFor ? (
                                            <span>Ждёт решения: {waitingFor}</span>
                                        ) : null}
                                        {req.decision_at ? (
                                            <span>Курирующий {formatTimestampShort(req.decision_at)}</span>
                                        ) : null}
                                        {req.final_decision_at ? (
                                            <span>Управляющий {formatTimestampShort(req.final_decision_at)}</span>
                                        ) : null}
                                        <span className="vac-lr-card__calendar-hint">Календарь года →</span>
                                    </div>

                                    {req.reason && (
                                        <p className="vac-lr-card__reason">
                                            <span className="vac-lr-card__reason-tag">Комментарий</span>
                                            {req.reason}
                                        </p>
                                    )}
                                    {req.decision_reason && req.status !== 'pending' && (
                                        <p className="vac-lr-card__reason vac-lr-card__reason--decision">
                                            <span className="vac-lr-card__reason-tag">Курирующий партнёр</span>
                                            {req.decision_reason}
                                        </p>
                                    )}
                                    {req.final_decision_reason && (
                                        <p className="vac-lr-card__reason vac-lr-card__reason--decision">
                                            <span className="vac-lr-card__reason-tag">Управляющий партнёр</span>
                                            {req.final_decision_reason}
                                        </p>
                                    )}
                                </button>

                                <div className="vac-lr-card__actions">
                                    <button
                                        type="button"
                                        className="vac-lr-card__btn vac-lr-card__btn--ghost"
                                        onClick={() => setPdfRequest(req)}
                                    >
                                        PDF
                                    </button>
                                    {canWithdraw && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => setAuthorAction({ request: req, action: 'withdraw' })}
                                            title="Отозвать заявку, пока она на согласовании"
                                        >
                                            Отозвать
                                        </button>
                                    )}
                                    {canCancelApproved && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => setAuthorAction({ request: req, action: 'cancel' })}
                                            title="Отменить согласованное отсутствие и убрать дни из графика"
                                        >
                                            Отменить
                                        </button>
                                    )}
                                    {canDelete && (
                                        <button
                                            type="button"
                                            className="vac-lr-card__btn vac-lr-card__btn--danger"
                                            onClick={() => setAuthorAction({ request: req, action: 'delete' })}
                                            title="Удалить заявку безвозвратно"
                                        >
                                            Удалить
                                        </button>
                                    )}
                                    {canDecide && (
                                        <>
                                            <button
                                                type="button"
                                                className="vac-lr-card__btn vac-lr-card__btn--decline"
                                                onClick={() => setDecisionState({ request: req, decision: 'decline' })}
                                            >
                                                Отклонить
                                            </button>
                                            <button
                                                type="button"
                                                className="vac-lr-card__btn vac-lr-card__btn--approve"
                                                onClick={() => setDecisionState({ request: req, decision: 'approve' })}
                                            >
                                                Утвердить
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            <VacationLeaveYearCalendarModal
                open={calendarRequest != null}
                request={calendarRequest}
                onClose={() => setCalendarRequest(null)}
                actions={calendarActions}
                closeLocked={decisionState != null || authorAction != null}
                onOpenPdf={(req) => setPdfRequest(req)}
                onWithdraw={(req) => setAuthorAction({ request: req, action: 'withdraw' })}
                onCancelApproved={(req) => setAuthorAction({ request: req, action: 'cancel' })}
                onDelete={(req) => setAuthorAction({ request: req, action: 'delete' })}
                onApprove={(req) => setDecisionState({ request: req, decision: 'approve' })}
                onDecline={(req) => setDecisionState({ request: req, decision: 'decline' })}
            />
            <VacationDecisionModal
                open={decisionState != null}
                onClose={() => setDecisionState(null)}
                request={decisionState?.request ?? null}
                decision={decisionState?.decision ?? 'approve'}
                onDecided={handleDecisionApplied}
            />
            <VacationCancelRequestModal
                open={authorAction != null}
                onClose={() => setAuthorAction(null)}
                request={authorAction?.request ?? null}
                action={authorAction?.action ?? 'withdraw'}
                onUpdated={handleAuthorActionApplied}
                onDeleted={handleRequestDeleted}
            />
            {pdfRequest ? (
                <VacationLeavePdfPreview
                    request={pdfRequest}
                    onClose={() => setPdfRequest(null)}
                />
            ) : null}
        </div>
    );
}
