import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listColleaguesAsUsers } from '@entities/contacts';
import { listTimeTrackingUsers } from '@entities/time-tracking';
import { getUsers } from '@entities/user';
import { isHiddenSystemUser } from '@shared/lib';
import { useI18n } from '@shared/i18n';
import { DatePicker, useAppDialog } from '@shared/ui';
import {
    drawSanta,
    fetchMySanta,
    fetchSantaAdmin,
    resetSanta,
    revealSanta,
    saveSantaGame,
    type SantaAdmin,
    type SantaGame,
    type SantaMine,
    type SantaParticipant,
} from './api';
import './SecretSantaModal.css';

const SHUFFLE_MS = 6200;
const SHUFFLE_MS_CALM = 1200;
const HIDE_KEY = 'santa.hideName';
const SYLLABLES = ['ка', 'ли', 'на', 'ро', 'ми', 'та', 'са', 'ве', 'ди', 'ла', 'ру', 'зо', 'ни', 'ма', 'ра', 'фа', 'ко', 'ле'];

function prefersCalm(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A made-up name for the shuffle: real names never reach the screen before the reveal. */
export function decoyName(random: () => number = Math.random): string {
    const word = (min: number) => {
        let out = '';
        const parts = min + Math.floor(random() * 2);
        for (let i = 0; i < parts; i += 1)
            out += SYLLABLES[Math.floor(random() * SYLLABLES.length)];
        return out.charAt(0).toUpperCase() + out.slice(1);
    };
    return `${word(2)} ${word(3)}`;
}

export function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || '?';
}

export function pluralDays(n: number, forms: string): string {
    const [one, few, many] = forms.split('|');
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11)
        return one ?? '';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14))
        return few ?? one ?? '';
    return many ?? few ?? one ?? '';
}

function readHidden(): boolean {
    try {
        return window.localStorage.getItem(HIDE_KEY) === '1';
    }
    catch {
        return false;
    }
}

function writeHidden(value: boolean) {
    try {
        window.localStorage.setItem(HIDE_KEY, value ? '1' : '0');
    }
    catch {
    }
}

function useCountdown(iso: string | null): { days: number; hours: number; minutes: number; seconds: number; past: boolean } | null {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!iso)
            return undefined;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [iso]);
    if (!iso)
        return null;
    const [y, m, d] = iso.split('-').map(Number);
    const target = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).getTime();
    const left = Math.max(0, target - now);
    return {
        days: Math.floor(left / 86_400_000),
        hours: Math.floor(left / 3_600_000) % 24,
        minutes: Math.floor(left / 60_000) % 60,
        seconds: Math.floor(left / 1000) % 60,
        past: left === 0,
    };
}

function Branch({ className }: { className: string }) {
    return (
        <svg className={className} viewBox="0 0 150 80" aria-hidden>
            <path className="santa__branch-stem" d="M0 4 Q70 30 150 72" />
            {[0, 1].map((layer) => (
                <g key={layer} className={`santa__branch-needles santa__branch-needles--${layer}`}>
                    {Array.from({ length: 26 }, (_, i) => {
                        const t = i / 25;
                        const x = t * 146;
                        const y = 4 + t * 62 + t * t * 6;
                        const len = 17 - t * 6 + (i % 3) * 2 - layer * 3;
                        const off = layer * 3;
                        return <path key={i} d={`M${x + off} ${y} l${-len * 0.45} ${-len} M${x + off} ${y} l${len} ${-len * 0.35} M${x - off} ${y} l${-len * 0.6} ${len * 0.8} M${x - off} ${y} l${len * 0.9} ${len * 0.55}`} />;
                    })}
                </g>
            ))}
        </svg>
    );
}

function CountdownCard({ game }: { game: SantaGame }) {
    const { t } = useI18n();
    const left = useCountdown(game.exchangeOn);
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
        <section className="santa__card santa__count" aria-label={t('homeHub.santaExchange')}>
            <span className="santa__count-snow" aria-hidden />
            <Branch className="santa__branch santa__branch--left" />
            <Branch className="santa__branch santa__branch--right" />
            {left && !left.past ? (
                <>
                    <p className="santa__count-label">{t('homeHub.santaExchange')}:</p>
                    <p className="santa__count-days">{left.days} {pluralDays(left.days, t('homeHub.santaDayForms'))}</p>
                    <div className="santa__clock-cells">
                        {([
                            [left.days, 'santaUnitDays'],
                            [left.hours, 'santaUnitHours'],
                            [left.minutes, 'santaUnitMinutes'],
                            [left.seconds, 'santaUnitSeconds'],
                        ] as const).map(([value, unit], i) => (
                            <Fragment key={unit}>
                                {i > 0 ? <span className="santa__clock-sep" aria-hidden>:</span> : null}
                                <span className="santa__clock-cell">
                                    <b>{pad(value)}</b>
                                    <small>{t(`homeHub.${unit}`)}</small>
                                </span>
                            </Fragment>
                        ))}
                    </div>
                </>
            ) : (
                <p className="santa__count-days">{left?.past ? t('homeHub.santaToday') : t('homeHub.santaTitle')}</p>
            )}
            <span className="santa__count-ground" aria-hidden />
        </section>
    );
}

function RoomCard({ game, count }: { game: SantaGame; count: number }) {
    const { t, locale } = useI18n();
    const seats = Math.min(Math.max(count, 3), 10);
    const dateLabel = game.exchangeOn
        ? new Date(`${game.exchangeOn}T12:00:00`).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long' })
        : '';
    return (
        <section className="santa__card santa__room" aria-labelledby="santa-room">
            <div className="santa__room-head">
                <h3 id="santa-room">{t('homeHub.santaRoom')}</h3>
                {game.budget ? <span className="santa__pill">{t('homeHub.santaBudget')}: {game.budget}</span> : null}
            </div>
            <div className="santa__room-body">
                <div className="santa__ring" aria-hidden>
                    <span className="santa__ring-line" />
                    {Array.from({ length: seats }, (_, i) => {
                        const angle = (i / seats) * Math.PI * 2 - Math.PI / 2;
                        return (
                            <span key={i} className="santa__seat" style={{ left: `${50 + Math.cos(angle) * 40}%`, top: `${50 + Math.sin(angle) * 40}%` }}>
                                <svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4" /><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" /></svg>
                            </span>
                        );
                    })}
                    <span className="santa__ring-gift">🎁</span>
                </div>
                <div className="santa__facts">
                    <p><span>{t('homeHub.santaPeopleCount')}</span><b>{count}</b></p>
                    {dateLabel ? <p><span>{t('homeHub.santaExchangeField')}</span><b>{dateLabel}</b></p> : null}
                    <small>{t('homeHub.santaAnon')}</small>
                </div>
            </div>
        </section>
    );
}

function GifteeCard({ mine }: { mine: SantaMine }) {
    const { t, locale } = useI18n();
    const exchangeLabel = mine.game?.exchangeOn
        ? new Date(`${mine.game.exchangeOn}T12:00:00`).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long' })
        : '';
    const [phase, setPhase] = useState<'idle' | 'shuffle' | 'shown'>(mine.revealed && mine.receiver ? 'shown' : 'idle');
    const [receiver, setReceiver] = useState<string | null>(mine.revealed ? mine.receiver : null);
    const [decoy, setDecoy] = useState(() => decoyName());
    const [hidden, setHidden] = useState(readHidden);
    const [error, setError] = useState('');
    const timers = useRef<number[]>([]);

    useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

    const reveal = useCallback(async () => {
        if (phase === 'shuffle')
            return;
        setError('');
        setPhase('shuffle');
        const total = prefersCalm() ? SHUFFLE_MS_CALM : SHUFFLE_MS;
        let elapsed = 0;
        let delay = 70;
        while (elapsed + delay < total) {
            elapsed += delay;
            timers.current.push(window.setTimeout(() => setDecoy(decoyName()), elapsed));
            delay = Math.min(520, delay * 1.11);
        }
        try {
            const name = receiver ?? (await revealSanta()).receiver;
            timers.current.push(window.setTimeout(() => {
                setReceiver(name);
                setHidden(false);
                writeHidden(false);
                setPhase('shown');
            }, total));
        }
        catch (err) {
            timers.current.forEach((id) => window.clearTimeout(id));
            timers.current = [];
            setPhase('idle');
            setError(err instanceof Error ? err.message : t('homeHub.santaLoadError'));
        }
    }, [phase, receiver, t]);

    const toggleHidden = () => setHidden((value) => {
        writeHidden(!value);
        return !value;
    });

    const drawn = mine.game?.status === 'drawn';
    const shown = phase === 'shown' && receiver != null;
    const name = shown ? receiver : decoy;
    let sub = t('homeHub.santaPress');
    if (phase === 'shuffle')
        sub = t('homeHub.santaSpinning');
    else if (shown)
        sub = hidden ? t('homeHub.santaNameHidden') : t('homeHub.santaSecretShort');
    return (
        <section className={`santa__card santa__giftee is-${phase}`} aria-labelledby="santa-giftee">
            <div className="santa__giftee-head">
                <h3 id="santa-giftee">{t('homeHub.santaYourGiftee')}</h3>
                {shown ? (
                    <button
                        type="button"
                        className={`santa__eye${hidden ? '' : ' is-on'}`}
                        role="switch"
                        aria-checked={!hidden}
                        aria-label={t('homeHub.santaShowName')}
                        onClick={toggleHidden}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden>
                            <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
                            <circle cx="12" cy="12" r="3" />
                            {hidden ? <path d="M4 4l16 16" /> : null}
                        </svg>
                        <span className="santa__eye-track"><i /></span>
                    </button>
                ) : null}
            </div>

            {!mine.participant ? <p className="santa__note">{t('homeHub.santaNotParticipant')}</p> : null}
            {mine.participant && !drawn ? (
                <div className="santa__wait">
                    <span className="santa__wait-icon" aria-hidden>🔒</span>
                    <p className="santa__note">{t('homeHub.santaNotDrawn')}</p>
                </div>
            ) : null}
            {mine.participant && drawn ? (
                <>
                    <div className={`santa__person${phase === 'shuffle' || (shown && hidden) ? ' is-veiled' : ''}`} aria-live="polite">
                        <span className="santa__avatar" aria-hidden>{phase === 'idle' ? '?' : initialsOf(name ?? '')}</span>
                        <div className="santa__person-text">
                            {phase === 'idle' ? (
                                <span className="santa__placeholder" aria-hidden><i /><i /></span>
                            ) : (
                                <strong className={`santa__name${shown ? ' is-final' : ''}`} aria-hidden={!shown || hidden}>{name}</strong>
                            )}
                            <span className="santa__person-sub">{sub}</span>
                        </div>
                    </div>
                    {shown ? (
                        <>
                            <div className="santa__tags">
                                {mine.game?.budget ? <span>💰 {t('homeHub.santaBudget')}: {mine.game.budget}</span> : null}
                                {exchangeLabel ? <span>📅 {t('homeHub.santaExchangeDay').replace('{date}', exchangeLabel)}</span> : null}
                            </div>
                            <p className="santa__secret">{t('homeHub.santaSecret')}</p>
                        </>
                    ) : null}
                    {error ? <p className="santa__error" role="alert">{error}</p> : null}
                    {!shown ? (
                        <button type="button" className="santa__go" disabled={phase === 'shuffle'} onClick={() => void reveal()}>
                            <span aria-hidden>🎁</span>
                            {phase === 'shuffle' ? t('homeHub.santaSpinning') : t('homeHub.santaReveal')}
                        </button>
                    ) : null}
                </>
            ) : null}
        </section>
    );
}

function PlayTab({ mine }: { mine: SantaMine }) {
    const game = mine.game!;
    return (
        <div className="santa__play">
            <GifteeCard mine={mine} />
            <div className="santa__col">
                <CountdownCard game={game} />
                <RoomCard game={game} count={mine.participantCount ?? 0} />
            </div>
        </div>
    );
}

/** "300000" → "300 000"; text with words ("300 000 сум") is left as typed. */
export function groupDigits(value: string): string {
    if (!/^[\d\s]*$/.test(value))
        return value;
    const digits = value.replace(/\D/g, '');
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

type SantaUser = { id: number; email: string; display_name?: string | null; position?: string | null; is_archived?: boolean; is_blocked?: boolean };

async function loadSantaUsers(): Promise<SantaUser[]> {
    const lists = await Promise.all([
        getUsers(false).catch(() => [] as SantaUser[]),
        listColleaguesAsUsers().catch(() => [] as SantaUser[]),
        listTimeTrackingUsers().catch(() => [] as SantaUser[]),
    ]);
    const byId = new Map<number, SantaUser>();
    for (const list of lists) {
        for (const row of list) {
            if (!row.id || row.is_archived || row.is_blocked || isHiddenSystemUser(row) || !userName(row))
                continue;
            const known = byId.get(row.id);
            byId.set(row.id, known ? { ...row, ...known, position: known.position || row.position, display_name: known.display_name || row.display_name } : row);
        }
    }
    return [...byId.values()];
}

function userName(row: SantaUser): string {
    return (row.display_name || row.email || '').trim();
}

function AdminTab({ onChanged }: { onChanged: () => void }) {
    const { t } = useI18n();
    const { showConfirm } = useAppDialog();
    const [state, setState] = useState<SantaAdmin | null>(null);
    const [users, setUsers] = useState<SantaUser[]>([]);
    const [title, setTitle] = useState('');
    const [budget, setBudget] = useState('');
    const [exchangeOn, setExchangeOn] = useState('');
    const [picked, setPicked] = useState<Map<number, string>>(new Map());
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    const apply = useCallback((next: SantaAdmin) => {
        setState(next);
        setTitle(next.game?.title ?? t('homeHub.santaTitle'));
        setBudget(next.game?.budget ?? '');
        setExchangeOn(next.game?.exchangeOn ?? '');
        setPicked(new Map(next.participants.map((p) => [p.userId, p.name])));
    }, [t]);

    useEffect(() => {
        void Promise.all([fetchSantaAdmin(), loadSantaUsers()]).then(([admin, rows]) => {
            apply(admin);
            setUsers(rows);
        }).catch((err: unknown) => setMessage(err instanceof Error ? err.message : t('homeHub.santaLoadError')));
    }, [apply, t]);

    const drawn = state?.game?.status === 'drawn';
    const locked = useMemo(() => new Set(drawn ? state?.participants.map((p) => p.userId) : []), [drawn, state]);
    const added = drawn ? [...picked.keys()].filter((id) => !locked.has(id)).length : 0;
    const needle = query.trim().toLowerCase();
    const shownUsers = useMemo(() => users
        .filter((row) => !needle || userName(row).toLowerCase().includes(needle) || row.email.toLowerCase().includes(needle))
        .sort((a, b) => userName(a).localeCompare(userName(b), 'ru', { sensitivity: 'base' })), [users, needle]);

    const run = async (action: () => Promise<SantaAdmin>, done?: string) => {
        setBusy(true);
        setMessage('');
        try {
            apply(await action());
            setMessage(done ?? '');
            onChanged();
        }
        catch (err) {
            setMessage(err instanceof Error ? err.message : t('homeHub.santaLoadError'));
        }
        finally {
            setBusy(false);
        }
    };
    const participants = (): SantaParticipant[] => [...picked.entries()].map(([userId, name]) => ({ userId, name }));
    const save = async () => {
        if (added > 0 && !(await showConfirm({ message: t('homeHub.santaAddConfirm').replace('{count}', String(added)) })))
            return;
        await run(() => saveSantaGame({ title, budget, exchangeOn, participants: participants() }), t(added > 0 ? 'homeHub.santaAdded' : 'homeHub.santaSaved'));
    };
    const toggle = (row: SantaUser) => setPicked((current) => {
        if (locked.has(row.id))
            return current;
        const next = new Map(current);
        if (next.has(row.id))
            next.delete(row.id);
        else
            next.set(row.id, userName(row));
        return next;
    });

    if (state == null)
        return <p className="santa__note">{message || '…'}</p>;
    return (
        <div className="santa__admin">
            <p className={`santa__status${drawn ? ' is-drawn' : ''}`}>
                {drawn
                    ? t('homeHub.santaStatusDrawn').replace('{revealed}', String(state.revealedCount)).replace('{total}', String(state.participants.length))
                    : t('homeHub.santaStatusDraft')}
            </p>
            <div className="santa__fields">
                <label className="santa__field">
                    <span>{t('homeHub.santaGameName')}</span>
                    <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <label className="santa__field">
                    <span>{t('homeHub.santaBudgetField')}</span>
                    <input value={budget} maxLength={120} inputMode="numeric" placeholder="300 000 сум" onChange={(e) => setBudget(groupDigits(e.target.value))} />
                </label>
                <div className="santa__field">
                    <span>{t('homeHub.santaExchangeField')}</span>
                    <DatePicker value={exchangeOn} onChange={setExchangeOn} portal />
                </div>
            </div>
            <div className="santa__people">
                <div className="santa__people-head">
                    <strong>{t('homeHub.santaParticipants').replace('{count}', String(picked.size))}</strong>
                    {!drawn ? (
                        <span className="santa__people-tools">
                            <button type="button" onClick={() => setPicked((current) => {
                                const next = new Map(current);
                                shownUsers.forEach((row) => next.set(row.id, userName(row)));
                                return next;
                            })}>{t('homeHub.santaSelectShown')}</button>
                            <button type="button" onClick={() => setPicked(new Map())}>{t('homeHub.santaClearAll')}</button>
                        </span>
                    ) : null}
                </div>
                {drawn ? <p className="santa__note santa__note--small">{t('homeHub.santaLocked')}</p> : null}
                <input
                    type="search"
                    className="santa__search"
                    placeholder={t('homeHub.santaSearch')}
                    aria-label={t('homeHub.santaSearch')}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                <ul className="santa__people-list">
                    {(drawn ? [...shownUsers.filter((row) => locked.has(row.id)), ...shownUsers.filter((row) => !locked.has(row.id))] : shownUsers).map((row) => (
                        <li key={row.id} className={drawn && !locked.has(row.id) && picked.has(row.id) ? 'is-new' : undefined}>
                            <label>
                                <input type="checkbox" checked={picked.has(row.id)} disabled={locked.has(row.id)} onChange={() => toggle(row)} />
                                <span>{userName(row)}</span>
                                {row.position ? <em>{row.position}</em> : null}
                            </label>
                        </li>
                    ))}
                </ul>
            </div>
            {message ? <p className="santa__message" role="status">{message}</p> : null}
            <div className="santa__admin-actions">
                <button type="button" className="santa__btn" disabled={busy} onClick={() => void save()}>{t('homeHub.santaSave')}</button>
                {drawn ? (
                    <button
                        type="button"
                        className="santa__btn santa__btn--danger"
                        disabled={busy}
                        onClick={() => void showConfirm({ message: t('homeHub.santaResetConfirm'), variant: 'danger' }).then(async (ok) => {
                            if (ok)
                                await run(resetSanta);
                        })}
                    >
                        {t('homeHub.santaReset')}
                    </button>
                ) : (
                    <button
                        type="button"
                        className="santa__btn santa__btn--primary"
                        disabled={busy || picked.size < 3}
                        title={picked.size < 3 ? t('homeHub.santaMinPeople') : undefined}
                        onClick={() => void showConfirm({ message: t('homeHub.santaDrawConfirm').replace('{count}', String(picked.size)) }).then(async (ok) => {
                            if (!ok)
                                return;
                            await run(async () => {
                                await saveSantaGame({ title, budget, exchangeOn, participants: participants() });
                                return drawSanta();
                            });
                        })}
                    >
                        {t('homeHub.santaDraw')}
                    </button>
                )}
            </div>
        </div>
    );
}

export function SecretSantaModal({ onClose }: { onClose: () => void }) {
    const { t } = useI18n();
    const [mine, setMine] = useState<SantaMine | null>(null);
    const [error, setError] = useState('');
    const [tab, setTab] = useState<'play' | 'admin'>('play');
    const [tick, setTick] = useState(0);
    const closeRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetchMySanta()
            .then((data) => {
                if (!cancelled)
                    setMine(data);
            })
            .catch((err: unknown) => {
                if (!cancelled)
                    setError(err instanceof Error ? err.message : t('homeHub.santaLoadError'));
            });
        return () => {
            cancelled = true;
        };
    }, [tick, t]);

    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape')
                onCloseRef.current();
        };
        document.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = overflow;
        };
    }, []);

    const game = mine?.game ?? null;
    return createPortal(
        <div className="santa-ov" role="presentation" onClick={onClose}>
            <div className="santa" role="dialog" aria-modal="true" aria-labelledby="santa-title" onClick={(e) => e.stopPropagation()}>
                <button ref={closeRef} type="button" className="santa__x" aria-label={t('homeHub.santaClose')} onClick={onClose}>×</button>
                <header className="santa__head">
                    <span className="santa__head-icon" aria-hidden>🎅</span>
                    <h2 id="santa-title" className="santa__title">{game?.title || t('homeHub.santaTitle')}</h2>
                    {mine?.isAdmin ? (
                        <div className="santa__tabs" role="tablist">
                            <button type="button" role="tab" aria-selected={tab === 'play'} className={tab === 'play' ? 'is-on' : ''} onClick={() => setTab('play')}>{t('homeHub.santaPlayTab')}</button>
                            <button type="button" role="tab" aria-selected={tab === 'admin'} className={tab === 'admin' ? 'is-on' : ''} onClick={() => setTab('admin')}>{t('homeHub.santaAdminTab')}</button>
                        </div>
                    ) : null}
                </header>
                <div className="santa__body">
                    {error ? <p className="santa__error" role="alert">{error}</p> : null}
                    {!error && mine == null ? <p className="santa__note">…</p> : null}
                    {mine && tab === 'play' ? (
                        game ? <PlayTab key={`${tick}-${game.status}`} mine={mine} /> : <p className="santa__note">{t('homeHub.santaNoGame')}</p>
                    ) : null}
                    {mine?.isAdmin && tab === 'admin' ? <AdminTab onChanged={() => setTick((n) => n + 1)} /> : null}
                </div>
            </div>
        </div>,
        document.body,
    );
}
