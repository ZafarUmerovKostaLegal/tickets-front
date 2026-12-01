import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
    wheelSegments,
    type SantaAdmin,
    type SantaGame,
    type SantaMine,
    type SantaParticipant,
} from './api';
import './SecretSantaModal.css';

const SPIN_MS = 6800;
const SPIN_MS_CALM = 1400;
const PALETTE = ['#b91c1c', '#166534', '#1e3a8a', '#b45309', '#9f1239', '#0f766e'];

function prefersCalm(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

function Countdown({ game }: { game: SantaGame }) {
    const { t, locale } = useI18n();
    const left = useCountdown(game.exchangeOn);
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateLabel = game.exchangeOn
        ? new Date(`${game.exchangeOn}T12:00:00`).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long' })
        : '';
    return (
        <div className="santa__hero">
            <div className="santa__hero-snow" aria-hidden />
            <div className="santa__hero-copy">
                <h2 id="santa-title" className="santa__title">{game.title || t('homeHub.santaTitle')}</h2>
                <div className="santa__chips">
                    {game.budget ? <span className="santa__chip santa__chip--gold">{t('homeHub.santaBudget')}: {game.budget}</span> : null}
                    {dateLabel ? <span className="santa__chip">{t('homeHub.santaExchangeDay').replace('{date}', dateLabel)}</span> : null}
                </div>
            </div>
            {left && !left.past ? (
                <div className="santa__clock" aria-label={t('homeHub.santaExchange')}>
                    <span className="santa__clock-label">{t('homeHub.santaExchange')}</span>
                    <div className="santa__clock-cells">
                        {([
                            [left.days, 'santaUnitDays'],
                            [left.hours, 'santaUnitHours'],
                            [left.minutes, 'santaUnitMinutes'],
                            [left.seconds, 'santaUnitSeconds'],
                        ] as const).map(([value, unit]) => (
                            <span key={unit} className="santa__clock-cell">
                                <b>{pad(value)}</b>
                                <small>{t(`homeHub.${unit}`)}</small>
                            </span>
                        ))}
                    </div>
                </div>
            ) : null}
            {left?.past ? <p className="santa__today">{t('homeHub.santaToday')}</p> : null}
        </div>
    );
}

function Wheel({ names, rotation, durationMs, blurred, target, done }: {
    names: string[];
    rotation: number;
    durationMs: number;
    blurred: boolean;
    target: number;
    done: boolean;
}) {
    const size = 300;
    const r = size / 2;
    const step = 360 / names.length;
    const point = (deg: number, radius: number) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        return [r + radius * Math.cos(rad), r + radius * Math.sin(rad)] as const;
    };
    return (
        <div className={`santa__wheel${blurred ? ' is-blurred' : ''}${done ? ' is-done' : ''}`}>
            <span className="santa__pointer" aria-hidden />
            <svg
                className="santa__disc"
                viewBox={`0 0 ${size} ${size}`}
                style={{ transform: `rotate(${rotation}deg)`, transitionDuration: `${durationMs}ms` }}
                aria-hidden
            >
                {names.map((name, i) => {
                    const [x1, y1] = point(i * step, r - 4);
                    const [x2, y2] = point((i + 1) * step, r - 4);
                    const mid = i * step + step / 2;
                    const [tx, ty] = point(mid, r * 0.58);
                    const label = name.length > 16 ? `${name.slice(0, 15)}…` : name;
                    return (
                        <g key={`${name}-${i}`} className={done && i === target ? 'is-win' : ''}>
                            <path d={`M${r} ${r} L${x1} ${y1} A${r - 4} ${r - 4} 0 0 1 ${x2} ${y2} Z`} fill={PALETTE[i % PALETTE.length]} />
                            <text x={tx} y={ty} transform={`rotate(${mid - 90} ${tx} ${ty})`} textAnchor="middle" dominantBaseline="middle">{label}</text>
                        </g>
                    );
                })}
                <circle cx={r} cy={r} r={r - 3} className="santa__rim" />
                <circle cx={r} cy={r} r={26} className="santa__hub" />
                <text x={r} y={r + 1} textAnchor="middle" dominantBaseline="middle" className="santa__hub-icon">🎁</text>
            </svg>
        </div>
    );
}

function PlayTab({ mine, onRevealed }: { mine: SantaMine; onRevealed: (receiver: string) => void }) {
    const { t } = useI18n();
    const [spinning, setSpinning] = useState(false);
    const [shown, setShown] = useState<string | null>(mine.revealed ? mine.receiver : null);
    const [rotation, setRotation] = useState(0);
    const [error, setError] = useState('');
    const [segments, setSegments] = useState(() => wheelSegments(mine.wheel, mine.revealed ? mine.receiver : null));
    const timer = useRef<number | null>(null);
    const calm = prefersCalm();
    const duration = calm ? SPIN_MS_CALM : SPIN_MS;

    useEffect(() => () => {
        if (timer.current != null)
            window.clearTimeout(timer.current);
    }, []);

    const spin = useCallback(async () => {
        if (spinning)
            return;
        setError('');
        setShown(null);
        setSpinning(true);
        try {
            const receiver = mine.revealed && mine.receiver ? mine.receiver : (await revealSanta()).receiver;
            const next = wheelSegments(mine.wheel, receiver);
            setSegments(next);
            const step = 360 / next.names.length;
            const jitter = (Math.random() - 0.5) * step * 0.6;
            setRotation((current) => {
                const base = current - (current % 360) + 360 * (calm ? 2 : 7);
                return base + (360 - (next.target * step + step / 2)) + jitter;
            });
            timer.current = window.setTimeout(() => {
                setSpinning(false);
                setShown(receiver);
                onRevealed(receiver);
            }, duration + 150);
        }
        catch (err) {
            setSpinning(false);
            setError(err instanceof Error ? err.message : t('homeHub.santaLoadError'));
        }
    }, [spinning, mine, calm, duration, onRevealed, t]);

    if (!mine.participant)
        return <p className="santa__note">{t('homeHub.santaNotParticipant')}</p>;
    if (mine.game?.status !== 'drawn') {
        return (
            <div className="santa__play">
                <Wheel names={segments.names} rotation={0} durationMs={0} blurred target={-1} done={false} />
                <p className="santa__note">{t('homeHub.santaNotDrawn')}</p>
            </div>
        );
    }
    return (
        <div className="santa__play">
            <Wheel names={segments.names} rotation={rotation} durationMs={duration} blurred={!spinning && shown == null} target={segments.target} done={shown != null} />
            <div className="santa__result" aria-live="polite">
                {shown ? (
                    <>
                        <span className="santa__result-label">{t('homeHub.santaYourGiftee')}</span>
                        <strong className="santa__result-name">{shown}</strong>
                        <p className="santa__secret">{t('homeHub.santaSecret')}</p>
                    </>
                ) : (
                    <p className="santa__hint">{spinning ? t('homeHub.santaSpinning') : t('homeHub.santaPress')}</p>
                )}
                {error ? <p className="santa__error" role="alert">{error}</p> : null}
                <button type="button" className="santa__go" disabled={spinning} onClick={() => void spin()}>
                    {spinning ? t('homeHub.santaSpinning') : shown ? t('homeHub.santaReplay') : t('homeHub.santaReveal')}
                </button>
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
    const save = () => run(() => saveSantaGame({ title, budget, exchangeOn, participants: participants() }), t('homeHub.santaSaved'));
    const toggle = (row: SantaUser) => setPicked((current) => {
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
                    {(drawn ? shownUsers.filter((row) => picked.has(row.id)) : shownUsers).map((row) => (
                        <li key={row.id}>
                            <label>
                                <input type="checkbox" checked={picked.has(row.id)} disabled={drawn} onChange={() => toggle(row)} />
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
                {game ? <Countdown game={game} /> : (
                    <div className="santa__hero santa__hero--plain">
                        <div className="santa__hero-snow" aria-hidden />
                        <h2 id="santa-title" className="santa__title">{t('homeHub.santaTitle')}</h2>
                    </div>
                )}
                {mine?.isAdmin ? (
                    <div className="santa__tabs" role="tablist">
                        <button type="button" role="tab" aria-selected={tab === 'play'} className={tab === 'play' ? 'is-on' : ''} onClick={() => setTab('play')}>{t('homeHub.santaPlayTab')}</button>
                        <button type="button" role="tab" aria-selected={tab === 'admin'} className={tab === 'admin' ? 'is-on' : ''} onClick={() => setTab('admin')}>{t('homeHub.santaAdminTab')}</button>
                    </div>
                ) : null}
                <div className="santa__body">
                    {error ? <p className="santa__error" role="alert">{error}</p> : null}
                    {!error && mine == null ? <p className="santa__note">…</p> : null}
                    {mine && tab === 'play' ? (
                        game ? <PlayTab key={`${tick}-${game.status}`} mine={mine} onRevealed={() => undefined} /> : <p className="santa__note">{t('homeHub.santaNoGame')}</p>
                    ) : null}
                    {mine?.isAdmin && tab === 'admin' ? <AdminTab onChanged={() => setTick((n) => n + 1)} /> : null}
                </div>
            </div>
        </div>,
        document.body,
    );
}
