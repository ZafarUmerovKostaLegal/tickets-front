import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
    createVacationLeaveRequest,
    getVacationLeaveBalance,
    getVacationLeaveKinds,
    getVacationPartners,
    invalidateVacationLeaveRequests,
    isVacationManagingPartner,
    listVacationScheduleEmployees,
    type VacationLeaveBalanceApi,
    type VacationLeaveKindApi,
    type VacationLeaveRequestApi,
    type VacationLeaveRequestKind,
    type VacationPartnerApi,
} from '@entities/vacation';
import { listTimeTrackingUsers } from '@entities/time-tracking';
import { isManualTtAuthUserId, isWithoutAuthRegistration } from '@entities/time-tracking/model/manualUsers';
import { useCurrentUser } from '@shared/hooks';
import { VACATION_POLICY_FACTS, VACATION_POLICY_RU } from '@shared/config';
import { canEditVacationSchedule, canFileVacationForAnyEmployee, canFileVacationOfAnyLength } from '../model/vacationScheduleAccess';
import { DatePicker, SearchableSelect, useAppToast } from '@shared/ui';
import {
    emptyAnnualOverlapCache,
    loadAnnualTeamOverlapWarning,
} from '../lib/annualTeamOverlap';
import {
    countCalendarDaysInclusive,
    leaveKindLabel,
    ruDaysWord,
} from '../lib/leaveRequestDisplay';
import './VacationScheduleImportModal.css';
import './VacationAbsenceRequestModal.css';

type PartnerOption = {
    id: string;
    label: string;
    search: string;
    userId: number;
    position: string | null;
    email: string;
};

type StaffOption = { id: string; userId: number; label: string; position: string | null; search: string };

/** Staff without a portal account: hand-made time-tracking users and schedule rows with their ids. */
async function loadStaff(year: number, withAccounts: boolean, selfId: number | null): Promise<StaffOption[]> {
    const [ttUsers, schedule] = await Promise.all([
        listTimeTrackingUsers().catch(() => []),
        listVacationScheduleEmployees(year).catch(() => []),
    ]);
    const byId = new Map<number, StaffOption>();
    const add = (userId: number, name: string, position: string | null) => {
        const label = name.trim();
        if (!label || byId.has(userId))
            return;
        byId.set(userId, { id: String(userId), userId, label, position, search: `${label} ${position ?? ''}`.toLowerCase() });
    };
    for (const row of ttUsers) {
        if (row.is_archived || row.is_blocked || row.id === selfId)
            continue;
        if (withAccounts || isWithoutAuthRegistration(row))
            add(row.id, row.display_name || row.email || '', row.position ?? null);
    }
    for (const row of schedule) {
        if (row.auth_user_id != null && isManualTtAuthUserId(row.auth_user_id))
            add(row.auth_user_id, row.full_name, null);
    }
    return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru', { sensitivity: 'base' }));
}

type Props = {
    open: boolean;
    onClose: () => void;

    onSubmitted?: (request: VacationLeaveRequestApi) => void;
};

const FALLBACK_KINDS: VacationLeaveKindApi[] = [
    { kind_code: 1, kind: 'annual_vacation', label_ru: 'Ежегодный отпуск', color_hex: '#E8D5F2', color_text_hex: '#4A148C' },
    { kind_code: 2, kind: 'sick_leave', label_ru: 'Больничный', color_hex: '#FF1493', color_text_hex: '#880E4F' },
    { kind_code: 3, kind: 'day_off', label_ru: 'Неоплачиваемый отпуск', color_hex: '#81D4FA', color_text_hex: '#01579B' },
    { kind_code: 5, kind: 'remote_work', label_ru: 'Дистанционный режим', color_hex: '#FFF59D', color_text_hex: '#F57F17' },
];

const KIND_DESCRIPTIONS: Record<VacationLeaveRequestKind, string> = {
    annual_vacation: 'Оплачиваемый отпуск в пределах доступного остатка. Одна из частей отпуска должна быть непрерывной — не менее 14 календарных дней.',
    sick_leave: 'Отсутствие по болезни. Укажите период нетрудоспособности.',
    day_off: 'Отпуск без сохранения заработной платы. Эти дни не вычитаются из остатка ежегодного отпуска.',
    remote_work: 'Работа вне офиса в течение согласованного периода.',
};

function mergeLeaveKinds(apiList: VacationLeaveKindApi[]): VacationLeaveKindApi[] {
    const byKind = new Map(apiList.map((k) => [k.kind, k]));
    const merged: VacationLeaveKindApi[] = [];
    for (const fb of FALLBACK_KINDS) {
        merged.push(byKind.get(fb.kind) ?? fb);
        byKind.delete(fb.kind);
    }
    for (const extra of byKind.values())
        merged.push(extra);
    return merged;
}

function yearFromIso(iso: string): number | null {
    const m = /^(\d{4})-/.exec(iso.trim());
    if (!m)
        return null;
    const y = Number(m[1]);
    return Number.isFinite(y) ? y : null;
}

export function VacationAbsenceRequestModal({ open, onClose, onSubmitted }: Props) {
    const uid = useId();
    const [policyOpen, setPolicyOpen] = useState(false);
    const { user } = useCurrentUser();
    const { pushToast } = useAppToast();
    const [kinds, setKinds] = useState<VacationLeaveKindApi[]>(FALLBACK_KINDS);
    const [kind, setKind] = useState<VacationLeaveRequestKind>('annual_vacation');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [reason, setReason] = useState('');
    const [partnerId, setPartnerId] = useState('');
    const [partners, setPartners] = useState<PartnerOption[]>([]);
    const [partnersLoading, setPartnersLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [balance, setBalance] = useState<VacationLeaveBalanceApi | null>(null);
    const [balanceLoading, setBalanceLoading] = useState(false);
    const [teamWarning, setTeamWarning] = useState<string | null>(null);
    const canFileForAny = canFileVacationForAnyEmployee(user);
    const canFileForStaff = canFileForAny || canEditVacationSchedule(user);
    const [forStaff, setForStaff] = useState(false);
    const [staff, setStaff] = useState<StaffOption[]>([]);
    const [staffLoading, setStaffLoading] = useState(false);
    const [staffId, setStaffId] = useState('');
    const selectedStaff = useMemo(() => staff.find((item) => item.id === staffId) ?? null, [staff, staffId]);
    const anyLength = forStaff && canFileVacationOfAnyLength(user);
    const balanceSubject = forStaff ? (selectedStaff?.userId ?? null) : null;
    const overlapCache = useRef(emptyAnnualOverlapCache());

    const dayCount = useMemo(() => countCalendarDaysInclusive(dateFrom, dateTo), [dateFrom, dateTo]);
    const selectedPartner = useMemo(
        () => partners.find((p) => p.id === partnerId) ?? null,
        [partners, partnerId],
    );
    const selectedIsManaging = Boolean(selectedPartner && isVacationManagingPartner(selectedPartner.email));
    const balanceYear = useMemo(() => {
        return yearFromIso(dateFrom) ?? yearFromIso(dateTo) ?? new Date().getFullYear();
    }, [dateFrom, dateTo]);

    useEffect(() => {
        if (!open)
            return;
        setKind('annual_vacation');
        setDateFrom('');
        setDateTo('');
        setReason('');
        setPartnerId('');
        setError(null);
        setSubmitting(false);
        setBalance(null);
        setTeamWarning(null);
        setForStaff(false);
        setStaffId('');
        overlapCache.current = emptyAnnualOverlapCache();
    }, [open]);

    useEffect(() => {
        if (!open || !forStaff || staff.length > 0)
            return;
        let cancelled = false;
        setStaffLoading(true);
        void loadStaff(new Date().getFullYear(), canFileForAny, user?.id ?? null)
            .then((list) => {
                if (!cancelled)
                    setStaff(list);
            })
            .finally(() => {
                if (!cancelled)
                    setStaffLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, forStaff, staff.length, canFileForAny, user?.id]);

    useEffect(() => {
        if (!open)
            return;
        let cancelled = false;
        void getVacationLeaveKinds()
            .then((list) => {
                if (cancelled || list.length === 0)
                    return;
                setKinds(mergeLeaveKinds(list));
            })
            .catch(() => {
            });
        return () => {
            cancelled = true;
        };
    }, [open]);

    useEffect(() => {
        setBalance(null);
        if (!open || kind !== 'annual_vacation' || (forStaff && balanceSubject == null))
            return;
        let cancelled = false;
        setBalanceLoading(true);
        void getVacationLeaveBalance(balanceYear, balanceSubject)
            .then((b) => {
                if (!cancelled)
                    setBalance(b);
            })
            .catch(() => {
                if (!cancelled)
                    setBalance(null);
            })
            .finally(() => {
                if (!cancelled)
                    setBalanceLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, kind, balanceYear, forStaff, balanceSubject]);

    useEffect(() => {
        if (!open)
            return;
        let cancelled = false;
        setPartnersLoading(true);
        void getVacationPartners()
            .then((list: VacationPartnerApi[]) => {
                if (cancelled)
                    return;
                const opts: PartnerOption[] = list
                    .map((u) => {
                        const label = (u.display_name?.trim() || u.email || `Пользователь ${u.user_id}`).trim();
                        const position = u.position?.trim() || null;
                        return {
                            id: String(u.user_id),
                            userId: u.user_id,
                            label,
                            position,
                            email: u.email || '',
                            search: `${label} ${position ?? ''} ${u.email}`.toLowerCase(),
                        };
                    })
                    .sort((a, b) => a.label.localeCompare(b.label, 'ru', { sensitivity: 'base' }));
                setPartners(opts);
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setPartners([]);
                    setError(e instanceof Error ? e.message : 'Не удалось загрузить список партнёров.');
                }
            })
            .finally(() => {
                if (!cancelled)
                    setPartnersLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open]);

    useEffect(() => {
        if (!open)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !submitting)
                onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose, submitting]);

    useEffect(() => {
        const subjectId = forStaff ? selectedStaff?.userId : user?.id;
        if (!open || kind !== 'annual_vacation' || !dateFrom || !dateTo || dayCount < 1 || subjectId == null) {
            setTeamWarning(null);
            return;
        }
        let cancelled = false;
        const userId = subjectId;
        const from = dateFrom.slice(0, 10);
        const to = dateTo.slice(0, 10);
        setTeamWarning(null);
        void loadAnnualTeamOverlapWarning(overlapCache.current, userId, from, to)
            .then((text) => {
                if (!cancelled)
                    setTeamWarning(text);
            })
            .catch(() => {
                if (!cancelled)
                    setTeamWarning(null);
            });
        return () => {
            cancelled = true;
        };
    }, [open, kind, dateFrom, dateTo, dayCount, user?.id, forStaff, selectedStaff?.userId]);

    const handleSubmit = useCallback(async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        if (!user) {
            setError('Не удалось определить текущего пользователя.');
            return;
        }
        if (!dateFrom || !dateTo) {
            setError('Укажите дату начала и окончания.');
            return;
        }
        if (dateTo < dateFrom) {
            setError('Дата окончания не может быть раньше даты начала.');
            return;
        }
        if (dayCount < 1) {
            setError('Проверьте выбранный период.');
            return;
        }
        if (forStaff && !selectedStaff) {
            setError('Выберите сотрудника, за которого подаётся заявка.');
            return;
        }
        if (kind === 'annual_vacation' && balance) {
            if (dayCount > balance.remaining_days) {
                setError(
                    `Недостаточно дней отпуска: доступно ${balance.remaining_days}, в заявке — ${dayCount}.`,
                );
                return;
            }
            if (!anyLength && !balance.continuous_14_satisfied && dayCount < balance.min_continuous_days) {
                if (dayCount > balance.flexible_days_remaining) {
                    setError(
                        balance.flexible_days_remaining > 0
                            ? `Дробный ежегодный отпуск: осталось ${balance.flexible_days_remaining} из ${balance.flexible_days_max} дн., в заявке — ${dayCount}. `
                                + `Иначе оформите непрерывные ${balance.min_continuous_days} дн. или неоплачиваемый отпуск.`
                            : `Дробные ${balance.flexible_days_max} дн. ежегодного отпуска исчерпаны. `
                                + `Оформите непрерывный отпуск не менее ${balance.min_continuous_days} дн. `
                                + `либо выберите неоплачиваемый отпуск.`,
                    );
                    return;
                }
            }
        }
        const partner = partners.find((p) => p.id === partnerId);
        if (!partner) {
            setError('Выберите курирующего партнёра для согласования.');
            return;
        }
        setSubmitting(true);
        try {
            const created = await createVacationLeaveRequest({
                kind,
                date_from: dateFrom.slice(0, 10),
                date_to: dateTo.slice(0, 10),
                partner_user_id: partner.userId,
                reason: reason.trim() || null,
                ...(forStaff && selectedStaff ? { employee_user_id: selectedStaff.userId, employee_full_name: selectedStaff.label } : {}),
            });
            pushToast({
                variant: 'success',
                message: forStaff && selectedStaff
                    ? `Заявка #${created.id} за сотрудника ${selectedStaff.label} отправлена курирующему партнёру ${partner.label}.`
                    : `Заявка #${created.id} отправлена курирующему партнёру ${partner.label}.`,
            });
            invalidateVacationLeaveRequests();
            onSubmitted?.(created);
            onClose();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Не удалось создать заявку.');
        }
        finally {
            setSubmitting(false);
        }
    }, [user, dateFrom, dateTo, dayCount, partners, partnerId, kind, balance, reason, onClose, onSubmitted, pushToast, forStaff, selectedStaff, anyLength]);

    if (!open)
        return null;

    const periodValid = Boolean(dateFrom && dateTo && dayCount > 0);
    const daysMeta = !dateFrom || !dateTo
        ? 'Дни посчитаются автоматически'
        : dayCount > 0
            ? 'Календарные дни'
            : 'Укажите корректный период';

    const ruleHint = kind === 'annual_vacation' && balance
        ? (anyLength
            ? `Заявку за сотрудника можно оформить на любое число дней — в пределах остатка ${balance.remaining_days} из ${balance.entitled_days} дн. оплачиваемого отпуска.`
            : balance.continuous_14_satisfied
            ? `Остаток можно оформлять любыми частями (не больше ${balance.remaining_days} дн.).`
            : balance.flexible_days_remaining > 0
                ? `Дробный ежегодный отпуск: ещё ${balance.flexible_days_remaining} из ${balance.flexible_days_max} дн. (по 1–2–3…). Дальше — непрерывные ${balance.min_continuous_days} дн. или неоплачиваемый отпуск.`
                : `Дробные ${balance.flexible_days_max} дн. исчерпаны. Оформите непрерывный ежегодный отпуск не менее ${balance.min_continuous_days} дн. либо выберите неоплачиваемый отпуск.`)
        : null;

    return createPortal(
        <div className="vac-imp-modal" role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
            <form className={`vac-imp-modal__dialog vac-req-modal__dialog${policyOpen ? ' is-policy' : ''}`} onSubmit={handleSubmit}>
                <div className="vac-imp-modal__head">
                    <h2 id={`${uid}-title`} className="vac-imp-modal__title">
                        {policyOpen ? VACATION_POLICY_RU.title : 'Заявка на отсутствие'}
                    </h2>
                    <div className="vac-req-modal__head-actions">
                        <button
                            type="button"
                            className={`vac-req-modal__help${policyOpen ? ' is-on' : ''}`}
                            onClick={() => setPolicyOpen((v) => !v)}
                            aria-expanded={policyOpen}
                            aria-controls={`${uid}-policy`}
                            aria-label={policyOpen ? 'Вернуться к заявке' : 'Порядок предоставления отпусков'}
                            title={policyOpen ? 'Вернуться к заявке' : 'Порядок предоставления отпусков'}
                        >
                            ?
                        </button>
                        <button type="button" className="vac-imp-modal__x" onClick={onClose} disabled={submitting} aria-label="Закрыть">
                            ×
                        </button>
                    </div>
                </div>
                {policyOpen ? (
                    <>
                        <div id={`${uid}-policy`} className="vac-imp-modal__body vac-policy">
                            <section className="vac-policy__hero">
                                {VACATION_POLICY_RU.effectiveFrom ? (
                                    <span className="vac-policy__badge">{VACATION_POLICY_RU.effectiveFrom}</span>
                                ) : null}
                                {VACATION_POLICY_RU.paragraphs.map((p) => <p key={p}>{p}</p>)}
                            </section>
                            <ul className="vac-policy__facts" aria-label="Коротко">
                                {VACATION_POLICY_FACTS.map((fact) => (
                                    <li key={fact.value} className={`vac-policy__fact is-${fact.tone}`}>
                                        <strong>{fact.value}</strong>
                                        <span>{fact.label}</span>
                                    </li>
                                ))}
                            </ul>
                            <ol className="vac-policy__list">
                                {VACATION_POLICY_RU.list.map((text, index) => {
                                    const n = index + 1;
                                    const heading = VACATION_POLICY_RU.listTitles?.[index];
                                    const warn = VACATION_POLICY_RU.warnItems?.includes(n) ?? false;
                                    return (
                                        <li key={text} className={`vac-policy__item${warn ? ' is-warn' : ''}`}>
                                            <span className="vac-policy__num" aria-hidden>{n}</span>
                                            <div className="vac-policy__item-body">
                                                {heading ? <h3><span className="vac-policy__sr">Пункт {n}. </span>{heading}</h3> : null}
                                                <p>{text}</p>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                            <section className="vac-policy__closing">
                                {VACATION_POLICY_RU.closing.map((p) => <p key={p}>{p}</p>)}
                            </section>
                        </div>
                        <div className="vac-req-modal__footer vac-policy__footer">
                            <button type="button" className="vac-req-modal__submit" onClick={() => setPolicyOpen(false)}>
                                ← Вернуться к заявке
                            </button>
                        </div>
                    </>
                ) : null}
                <div className="vac-imp-modal__body vac-req-modal__body" hidden={policyOpen}>
                    {canFileForStaff ? (
                        <fieldset className="vac-req-modal__section">
                            <legend className="vac-req-modal__legend">Чья заявка</legend>
                            <div className="vac-req-modal__who" role="radiogroup" aria-label="Чья заявка">
                                <label className={`vac-req-modal__who-opt${!forStaff ? ' is-on' : ''}`}>
                                    <input type="radio" name={`${uid}-who`} checked={!forStaff} onChange={() => setForStaff(false)} />
                                    Моя заявка
                                </label>
                                <label className={`vac-req-modal__who-opt${forStaff ? ' is-on' : ''}`}>
                                    <input type="radio" name={`${uid}-who`} checked={forStaff} onChange={() => setForStaff(true)} />
                                    {canFileForAny ? 'За сотрудника' : 'За сотрудника без учётной записи'}
                                </label>
                            </div>
                            {forStaff ? (
                                <>
                                    {staffLoading ? (
                                        <span className="vac-req-modal__hint">{canFileForAny ? 'Загрузка сотрудников…' : 'Загрузка технического персонала…'}</span>
                                    ) : (
                                        <SearchableSelect<StaffOption>
                                            portalDropdown
                                            className="vac-req-modal__select"
                                            buttonClassName="vac-req-modal__select-btn"
                                            aria-label={canFileForAny ? 'Сотрудник' : 'Сотрудник без учётной записи'}
                                            placeholder={staff.length === 0 ? (canFileForAny ? 'Нет сотрудников' : 'Нет сотрудников без учётной записи') : 'Выберите сотрудника…'}
                                            emptyListText="Нет в списке"
                                            noMatchText="Не найдено"
                                            value={staffId}
                                            items={staff}
                                            getOptionValue={(o) => o.id}
                                            getOptionLabel={(o) => (o.position ? `${o.label} (${o.position})` : o.label)}
                                            getSearchText={(o) => o.search}
                                            disabled={staff.length === 0}
                                            onSelect={(o) => setStaffId(o.id)}
                                        />
                                    )}
                                    <p className="vac-req-modal__tip">
                                        {canFileForAny
                                            ? `Заявка уйдёт партнёру от имени сотрудника, в ней будет отмечено, что подали вы.${anyLength ? ' Ежегодный отпуск можно оформить на любое число дней в пределах остатка оплачиваемого отпуска.' : ''} Отозвать заявку смогут сотрудник, вы и другие ответственные за график.`
                                            : 'Для технического персонала без входа в портал: заявка уйдёт партнёру от имени сотрудника, в ней будет отмечено, что подали вы. Отозвать или отменить её сможете вы и другие ответственные за график. Остаток дней проверяется при отправке.'}
                                        {staff.length === 0 && !staffLoading && !canFileForAny ? ' Сотрудника без учётной записи можно добавить в «Учёте времени».' : ''}
                                    </p>
                                </>
                            ) : null}
                        </fieldset>
                    ) : null}
                    {kind === 'annual_vacation' && (!forStaff || selectedStaff != null) && (
                        <div className="vac-req-modal__balance" aria-live="polite">
                            {balanceLoading && !balance ? (
                                <p className="vac-req-modal__hint">Загрузка баланса отпуска…</p>
                            ) : balance ? (
                                <>
                                    <div className="vac-req-modal__balance-top">
                                        <p className="vac-req-modal__balance-title">
                                            Ежегодный отпуск · {forStaff && selectedStaff ? `${selectedStaff.label} · ` : ''}{balance.year}
                                        </p>
                                        {!balance.continuous_14_satisfied && !anyLength && (
                                            <span className="vac-req-modal__flex-pill" title="Оставшиеся дробные дни">
                                                Дробные {balance.flexible_days_remaining}/{balance.flexible_days_max}
                                            </span>
                                        )}
                                    </div>
                                    <div className="vac-req-modal__balance-main">
                                        <div className="vac-req-modal__balance-hero">
                                            <span className="vac-req-modal__balance-hero-label">Остаток</span>
                                            <span className="vac-req-modal__balance-hero-value">{balance.remaining_days}</span>
                                        </div>
                                        <dl className="vac-req-modal__balance-side">
                                            <div>
                                                <dt>Положено</dt>
                                                <dd>{balance.entitled_days}</dd>
                                            </div>
                                            <div>
                                                <dt>Использовано</dt>
                                                <dd>{balance.used_days}</dd>
                                            </div>
                                        </dl>
                                    </div>
                                    {balance.pending_days > 0 && (
                                        <p className="vac-req-modal__hint vac-req-modal__hint--tight">
                                            В ожидании согласования: {balance.pending_days} дн. (уже учтены в остатке).
                                        </p>
                                    )}
                                    {ruleHint && (
                                        <p className="vac-req-modal__rule">{ruleHint}</p>
                                    )}
                                </>
                            ) : (
                                <p className="vac-req-modal__hint">Не удалось загрузить баланс отпуска.</p>
                            )}
                        </div>
                    )}

                    <fieldset className="vac-req-modal__section">
                        <legend className="vac-req-modal__legend">Тип отсутствия</legend>
                        <div className="vac-req-modal__categories" role="radiogroup" aria-label="Тип отсутствия">
                            {kinds.map((item) => (
                                <label
                                    key={item.kind}
                                    className={`vac-req-modal__cat${kind === item.kind ? ' vac-req-modal__cat--on' : ''}`}
                                >
                                    <input
                                        type="radio"
                                        name={`${uid}-kind`}
                                        value={item.kind}
                                        checked={kind === item.kind}
                                        onChange={() => setKind(item.kind)}
                                    />
                                    <span
                                        className="vac-req-modal__cat-dot"
                                        style={{ background: item.color_hex || 'var(--app-accent, #4f46e5)' }}
                                        aria-hidden
                                    />
                                    <span className="vac-req-modal__cat-copy">
                                        <span className="vac-req-modal__cat-label">{leaveKindLabel(item.kind, kinds)}</span>
                                        <span className="vac-req-modal__cat-description">{KIND_DESCRIPTIONS[item.kind]}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <fieldset className="vac-req-modal__section">
                        <legend className="vac-req-modal__legend">Период</legend>
                        <div className="vac-req-modal__dates">
                            <div className="vac-req-modal__field">
                                <span id={`${uid}-from`}>С</span>
                                <DatePicker
                                    className="vac-req-modal__date-picker"
                                    buttonClassName="vac-req-modal__date-picker-btn"
                                    value={dateFrom}
                                    max={dateTo || undefined}
                                    onChange={(iso) => {
                                        setDateFrom(iso);
                                        if (dateTo && iso > dateTo)
                                            setDateTo(iso);
                                    }}
                                    portal
                                    portalZIndex={12600}
                                    emptyLabel="дд.мм.гггг"
                                    showChevron={false}
                                    iconAfterLabel
                                    title="Дата начала"
                                    aria-labelledby={`${uid}-from`}
                                />
                            </div>
                            <div className="vac-req-modal__field">
                                <span id={`${uid}-to`}>По</span>
                                <DatePicker
                                    className="vac-req-modal__date-picker"
                                    buttonClassName="vac-req-modal__date-picker-btn"
                                    value={dateTo}
                                    min={dateFrom || undefined}
                                    onChange={(iso) => {
                                        setDateTo(iso);
                                        if (dateFrom && iso < dateFrom)
                                            setDateFrom(iso);
                                    }}
                                    portal
                                    portalZIndex={12600}
                                    emptyLabel="дд.мм.гггг"
                                    showChevron={false}
                                    iconAfterLabel
                                    title="Дата окончания"
                                    aria-labelledby={`${uid}-to`}
                                />
                            </div>
                        </div>
                        <div className="vac-req-modal__period-meta" aria-live="polite">
                            {periodValid ? (
                                <span className="vac-req-modal__days-pill">{dayCount} {ruDaysWord(dayCount)}</span>
                            ) : null}
                            <span className={`vac-req-modal__days-hint${periodValid ? '' : ' vac-req-modal__days-hint--alone'}`}>
                                {daysMeta}
                            </span>
                        </div>
                        {kind === 'annual_vacation' && teamWarning ? (
                            <p className="vac-req-modal__team-warn" role="status">{teamWarning}</p>
                        ) : null}
                    </fieldset>

                    <fieldset className="vac-req-modal__section">
                        <legend className="vac-req-modal__legend">Согласование</legend>
                        <label className="vac-req-modal__field vac-req-modal__field--full">
                            <span>Курирующий партнёр</span>
                            {partnersLoading ? (
                                <span className="vac-req-modal__hint">Загрузка списка партнёров…</span>
                            ) : (
                                <SearchableSelect<PartnerOption>
                                    portalDropdown
                                    className="vac-req-modal__select"
                                    buttonClassName="vac-req-modal__select-btn"
                                    aria-label="Курирующий партнёр для согласования"
                                    placeholder={partners.length === 0 ? 'Партнёры не найдены' : 'Выберите курирующего партнёра…'}
                                    emptyListText="Нет в списке"
                                    noMatchText="Не найдено"
                                    value={partnerId}
                                    items={partners}
                                    getOptionValue={(o) => o.id}
                                    getOptionLabel={(o) => (o.position ? `${o.label} (${o.position})` : o.label)}
                                    getSearchText={(o) => o.search}
                                    disabled={partners.length === 0}
                                    onSelect={(o) => setPartnerId(o.id)}
                                />
                            )}
                        </label>
                        <p className="vac-req-modal__tip">
                            {selectedIsManaging
                                ? 'Вы выбрали управляющего партнёра. Он одобряет заявку сразу, без промежуточного согласования — после утверждения дни появятся в графике.'
                                : 'Курирующий партнёр получит PDF с кнопками «Утвердить» / «Отклонить». Если он отклонит — заявка аннулируется, если согласует — заявку финально подтверждает управляющий партнёр, и только после этого дни появятся в графике.'}
                        </p>
                    </fieldset>

                    <fieldset className="vac-req-modal__section">
                        <legend className="vac-req-modal__legend">Комментарий</legend>
                        <textarea
                            className="vac-req-modal__reason"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Необязательно — для партнёра в заявке и PDF"
                            rows={3}
                            maxLength={500}
                            disabled={submitting}
                        />
                    </fieldset>

                    {error && (
                        <p className="vac-req-modal__error" role="alert">
                            {error}
                        </p>
                    )}
                </div>
                <div className="vac-req-modal__footer" hidden={policyOpen}>
                    <button type="button" className="vac-imp-modal__btn-secondary" onClick={onClose} disabled={submitting}>
                        Отмена
                    </button>
                    <button type="submit" className="vac-req-modal__submit" disabled={submitting || partnersLoading}>
                        {submitting ? 'Отправка…' : 'Отправить партнёру'}
                    </button>
                </div>
            </form>
        </div>,
        document.body,
    );
}
