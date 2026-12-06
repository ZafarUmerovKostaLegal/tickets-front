import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '@shared/api';
import { routes } from '@shared/config';
import { useI18n } from '@shared/i18n';
import './OutlookPairPage.css';

type Phase = 'idle' | 'busy' | 'done' | 'denied';

type PairInfo = { code: string; device: string; ip: string; sameNetwork: boolean };

function cleanCode(raw: string): string {
    const value = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return value.length > 4 ? `${value.slice(0, 4)}-${value.slice(4)}` : value;
}

function deviceLabel(userAgent: string): string {
    const ua = userAgent || '';
    const os = /iPhone|iPad|iOS/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Windows/i.test(ua) ? 'Windows' : '';
    const app = /Outlook/i.test(ua) ? 'Outlook' : /Edg\//i.test(ua) ? 'Edge' : /Chrome\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : '';
    return [app, os].filter(Boolean).join(' · ') || ua.slice(0, 80);
}

export function OutlookPairPage() {
    const { t } = useI18n();
    const [params] = useSearchParams();
    const [code, setCode] = useState(() => cleanCode(params.get('code') ?? ''));
    const [info, setInfo] = useState<PairInfo | null>(null);
    const [number, setNumber] = useState('');
    const [phase, setPhase] = useState<Phase>('idle');
    const [error, setError] = useState('');
    const ready = code.replace('-', '').length === 8;
    const current = info?.code === code ? info : null;
    const deviceText = current?.device ?? '';

    useEffect(() => {
        if (!ready)
            return;
        const controller = new AbortController();
        void apiFetch(`/api/v1/auth/outlook/pair/info?code=${encodeURIComponent(code)}`, { signal: controller.signal })
            .then(async (response) => {
                if (response.status === 404) {
                    setError(t('outlookPair.notFound'));
                    return;
                }
                if (response.ok) {
                    const body = await response.json() as { device?: string; requesterIp?: string; sameNetwork?: boolean };
                    setError('');
                    setInfo({ code, device: deviceLabel(body.device ?? ''), ip: body.requesterIp ?? '', sameNetwork: Boolean(body.sameNetwork) });
                }
            })
            .catch(() => undefined);
        return () => controller.abort();
    }, [code, ready, t]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!ready || phase === 'busy')
            return;
        setPhase('busy');
        setError('');
        try {
            const response = await apiFetch('/api/v1/auth/outlook/pair/confirm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            });
            if (response.ok) {
                const body = await response.json() as { number?: string };
                if (body.number) {
                    setNumber(body.number);
                    setPhase('done');
                    return;
                }
            }
            setError(t(response.status === 404 ? 'outlookPair.notFound' : 'outlookPair.failed'));
        }
        catch {
            setError(t('outlookPair.failed'));
        }
        setPhase('idle');
    };

    const deny = async () => {
        if (!ready || phase === 'busy')
            return;
        setPhase('busy');
        try {
            await apiFetch('/api/v1/auth/outlook/pair/deny', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            });
        }
        catch {
            // The code expires on its own; the user still sees that it is cancelled on their side.
        }
        setNumber('');
        setPhase('denied');
    };

    return (
        <main className="op-pair">
            <section className="op-pair__card" aria-live="polite">
                {phase === 'denied' ? (
                    <>
                        <h1>{t('outlookPair.deniedTitle')}</h1>
                        <p className="op-pair__lead">{t('outlookPair.deniedText')}</p>
                        <Link className="op-pair__link" to={routes.home}>{t('outlookPair.cancel')}</Link>
                    </>
                ) : phase === 'done' ? (
                    <>
                        <h1>{t('outlookPair.doneTitle')}</h1>
                        <strong className="op-pair__number" aria-label={number.split('').join(' ')}>{number}</strong>
                        <p className="op-pair__lead">{t('outlookPair.doneText')}</p>
                        <p className="op-pair__warn" role="alert">{t('outlookPair.numberWarning')}</p>
                        <button type="button" className="op-pair__link op-pair__deny" onClick={() => void deny()}>{t('outlookPair.deny')}</button>
                    </>
                ) : (
                    <form onSubmit={(event) => void submit(event)}>
                        <span className="op-pair__icon" aria-hidden>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
                        </span>
                        <h1>{t('outlookPair.title')}</h1>
                        <p className="op-pair__lead">{t('outlookPair.lead')}</p>
                        <label className="op-pair__field">
                            <span>{t('outlookPair.codeLabel')}</span>
                            <input value={code} onChange={(event) => setCode(cleanCode(event.target.value))}
                                inputMode="text" autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false}
                                placeholder="ABCD-EFGH" maxLength={9} />
                        </label>
                        {deviceText ? <p className="op-pair__device">{t('outlookPair.device')}: <strong>{deviceText}</strong></p> : null}
                        {current?.ip ? (
                            <p className={`op-pair__device${current.sameNetwork ? '' : ' op-pair__device--warn'}`}>
                                {t('outlookPair.network')}: <strong>{current.ip}</strong> — {t(current.sameNetwork ? 'outlookPair.sameNetwork' : 'outlookPair.otherNetwork')}
                            </p>
                        ) : null}
                        {error ? <p className="op-pair__error" role="alert">{error}</p> : null}
                        <button type="submit" className="op-pair__btn" disabled={!ready || phase === 'busy'}>
                            {phase === 'busy' ? t('outlookPair.confirming') : t('outlookPair.confirm')}
                        </button>
                        <p className="op-pair__warn">{t('outlookPair.warning')}</p>
                        {ready ? <button type="button" className="op-pair__link op-pair__deny" onClick={() => void deny()}>{t('outlookPair.deny')}</button> : null}
                    </form>
                )}
            </section>
        </main>
    );
}
