import { useEffect, useMemo, useState } from 'react';
import {
    getVacationLeaveBalance,
    getVacationLeaveKinds,
    listVacationLeaveRequests,
    type VacationLeaveBalanceApi,
    type VacationLeaveKindApi,
    type VacationLeaveRequestApi,
} from '@entities/vacation';
import {
    formatRuRange,
    leaveKindLabel,
    leaveStatusLabel,
    leaveStatusTone,
    ruDaysWord,
} from '../lib/leaveRequestDisplay';

const MONTH_SHORT = ['ЯНВ', 'ФЕВ', 'МАР', 'АПР', 'МАЙ', 'ИЮН', 'ИЮЛ', 'АВГ', 'СЕН', 'ОКТ', 'НОЯ', 'ДЕК'];

export type VacationAwayPerson = {
    id: number;
    label: string;
    color: string;
    kindLabel: string;
};

type Props = {
    todayIso: string;
    refreshToken: number;
    awayToday: ReadonlyArray<VacationAwayPerson>;
    onPlan: () => void;
    onOpenRequests: () => void;
    onOpenCalendar: () => void;
};

function initials(label: string): string {
    const parts = label.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

function daysUntil(todayIso: string, iso: string): number {
    const a = Date.UTC(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)) - 1, Number(todayIso.slice(8, 10)));
    const b = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    return Math.round((b - a) / 86_400_000);
}

function untilLabel(days: number): string {
    if (days <= 0)
        return 'идёт сейчас';
    if (days === 1)
        return 'завтра';
    return `через ${days} дн.`;
}

function awayTitle(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    const word = mod10 === 1 && mod100 !== 11
        ? 'коллега'
        : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'коллеги' : 'коллег';
    return `Сегодня нет на месте ${count} ${word}`;
}

export function VacationMobileHome({ todayIso, refreshToken, awayToday, onPlan, onOpenRequests, onOpenCalendar }: Props) {
    const year = Number(todayIso.slice(0, 4));
    const [balance, setBalance] = useState<VacationLeaveBalanceApi | null>(null);
    const [balanceState, setBalanceState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [requests, setRequests] = useState<VacationLeaveRequestApi[]>([]);
    const [requestsLoading, setRequestsLoading] = useState(true);
    const [kinds, setKinds] = useState<VacationLeaveKindApi[]>([]);

    useEffect(() => {
        let cancelled = false;
        setBalanceState('loading');
        void getVacationLeaveBalance(year)
            .then((next) => {
                if (cancelled)
                    return;
                setBalance(next);
                setBalanceState('ready');
            })
            .catch(() => {
                if (!cancelled)
                    setBalanceState('error');
            });
        return () => {
            cancelled = true;
        };
    }, [year, refreshToken]);

    useEffect(() => {
        let cancelled = false;
        setRequestsLoading(true);
        void listVacationLeaveRequests({ scope: 'mine', status: 'any' })
            .then((list) => {
                if (!cancelled)
                    setRequests(list);
            })
            .catch(() => {
                if (!cancelled)
                    setRequests([]);
            })
            .finally(() => {
                if (!cancelled)
                    setRequestsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [refreshToken]);

    useEffect(() => {
        let cancelled = false;
        void getVacationLeaveKinds()
            .then((list) => {
                if (!cancelled && list.length > 0)
                    setKinds(list);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);

    const nearest = useMemo(() => requests
        .filter((req) => (req.status === 'approved' || req.status === 'pending' || req.status === 'pending_final') && req.date_to >= todayIso)
        .sort((a, b) => a.date_from.localeCompare(b.date_from))[0] ?? null, [requests, todayIso]);
    const recent = useMemo(() => requests
        .slice()
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 3), [requests]);

    const entitled = Math.max(balance?.entitled_days ?? 0, 0);
    const usedPct = entitled > 0 ? Math.min(100, ((balance?.used_days ?? 0) / entitled) * 100) : 0;
    const pendingPct = entitled > 0 ? Math.min(100 - usedPct, ((balance?.pending_days ?? 0) / entitled) * 100) : 0;

    return (
        <div className="vac-home">
            <h2 className="vac-home__title">Мой отпуск</h2>

            <section className="vac-home__balance" aria-label="Баланс ежегодного отпуска" aria-busy={balanceState === 'loading'}>
                {balanceState === 'error' ? (
                    <p className="vac-home__balance-err">Не удалось загрузить баланс отпуска.</p>
                ) : (
                    <>
                        <div className="vac-home__balance-top">
                            <div className="vac-home__balance-main">
                                <span className="vac-home__balance-cap">Доступно на {year} год</span>
                                <div className="vac-home__balance-value">
                                    <strong>{balance ? balance.remaining_days : '—'}</strong>
                                    {balance ? <span>из {balance.entitled_days} {ruDaysWord(balance.entitled_days)}</span> : null}
                                </div>
                            </div>
                            <span className="vac-home__balance-tag">Ежегодный</span>
                        </div>
                        <div className="vac-home__meter" aria-hidden>
                            <i className="vac-home__meter-used" style={{ width: `${usedPct}%` }} />
                            <i className="vac-home__meter-pending" style={{ width: `${pendingPct}%` }} />
                        </div>
                        <dl className="vac-home__stats">
                            <div>
                                <dt>использовано</dt>
                                <dd>{balance?.used_days ?? '—'}</dd>
                            </div>
                            <div>
                                <dt>на согласовании</dt>
                                <dd className={balance && balance.pending_days > 0 ? 'is-pending' : undefined}>{balance?.pending_days ?? '—'}</dd>
                            </div>
                            <div>
                                <dt>положено</dt>
                                <dd>{balance?.entitled_days ?? '—'}</dd>
                            </div>
                        </dl>
                        {balance && !balance.continuous_14_satisfied ? (
                            <p className="vac-home__balance-note">
                                Непрерывные {balance.min_continuous_days} дн. ещё не взяты · дробных осталось {balance.flexible_days_remaining} из {balance.flexible_days_max}
                            </p>
                        ) : null}
                    </>
                )}
            </section>

            <button type="button" className="vac-home__cta" onClick={onPlan}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="M12 5v14M5 12h14" />
                </svg>
                Запланировать отпуск
            </button>

            {nearest ? (
                <section className="vac-home__section">
                    <h3 className="vac-home__h">Ближайшее отсутствие</h3>
                    <button type="button" className="vac-home__next" onClick={onOpenRequests}>
                        <span className="vac-home__date-tile" aria-hidden>
                            <span>{MONTH_SHORT[Number(nearest.date_from.slice(5, 7)) - 1]}</span>
                            <b>{Number(nearest.date_from.slice(8, 10))}</b>
                        </span>
                        <span className="vac-home__next-copy">
                            <strong>{formatRuRange(nearest.date_from, nearest.date_to)}</strong>
                            <span>{leaveKindLabel(nearest.kind, kinds)} · {nearest.days_count} {ruDaysWord(nearest.days_count)}</span>
                            <span className={`vac-home__chip vac-home__chip--${leaveStatusTone(nearest.status)}`}>
                                {leaveStatusLabel(nearest.status, nearest)}
                            </span>
                        </span>
                        <span className="vac-home__until">{untilLabel(daysUntil(todayIso, nearest.date_from))}</span>
                    </button>
                </section>
            ) : null}

            <section className="vac-home__section">
                <div className="vac-home__section-head">
                    <h3 className="vac-home__h">Мои заявки</h3>
                    <button type="button" className="vac-home__link" onClick={onOpenRequests}>Все</button>
                </div>
                {requestsLoading && requests.length === 0 ? (
                    <div className="vac-home__list vac-home__list--skel" aria-busy="true" aria-label="Загрузка заявок">
                        <span />
                        <span />
                    </div>
                ) : recent.length === 0 ? (
                    <p className="vac-home__empty">Заявок пока нет — запланируйте первый отпуск.</p>
                ) : (
                    <ul className="vac-home__list">
                        {recent.map((req) => (
                            <li key={req.id}>
                                <button type="button" className="vac-home__row" onClick={onOpenRequests}>
                                    <span className="vac-home__row-copy">
                                        <strong>{formatRuRange(req.date_from, req.date_to)}</strong>
                                        <span>{leaveKindLabel(req.kind, kinds)} · {req.days_count} {ruDaysWord(req.days_count)}</span>
                                    </span>
                                    <span className={`vac-home__chip vac-home__chip--${leaveStatusTone(req.status)}`}>
                                        {leaveStatusLabel(req.status, req)}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <button type="button" className="vac-home__team" onClick={onOpenCalendar}>
                {awayToday.length > 0 ? (
                    <span className="vac-home__faces" aria-hidden>
                        {awayToday.slice(0, 2).map((person) => (
                            <span key={person.id} style={{ background: `color-mix(in srgb, ${person.color} 26%, var(--app-surface, #fff))` }}>
                                {initials(person.label)}
                            </span>
                        ))}
                        {awayToday.length > 2 ? <span>+{awayToday.length - 2}</span> : null}
                    </span>
                ) : null}
                <span className="vac-home__team-copy">
                    <strong>{awayToday.length > 0 ? awayTitle(awayToday.length) : 'Сегодня все на месте'}</strong>
                    <span>
                        {awayToday.length > 0
                            ? awayToday.slice(0, 3).map((person) => `${person.label.split(/\s+/)[0]} — ${person.kindLabel.toLowerCase()}`).join(', ')
                            : 'Открыть календарь команды'}
                    </span>
                </span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="m9 18 6-6-6-6" />
                </svg>
            </button>
        </div>
    );
}
