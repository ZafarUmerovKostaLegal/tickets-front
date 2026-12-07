import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errorText, filesApi } from '../api/filesApi';
import { Icon, useFm } from './fmShared';

const STORAGE_KEY = 'fm.monitoringUnlock';

export type MonitoringUnlock = { token: string; expiresAt: number };

/** The unlock lives until the tab is closed or the server token expires, whichever comes first. */
export function readMonitoringUnlock(): MonitoringUnlock | null {
    try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        if (!raw)
            return null;
        const value = JSON.parse(raw) as Partial<MonitoringUnlock>;
        if (typeof value.token !== 'string' || typeof value.expiresAt !== 'number' || value.expiresAt * 1000 <= Date.now()) {
            sessionStorage.removeItem(STORAGE_KEY);
            return null;
        }
        return { token: value.token, expiresAt: value.expiresAt };
    }
    catch {
        return null;
    }
}

export function writeMonitoringUnlock(value: MonitoringUnlock | null): void {
    try {
        if (value)
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        else
            sessionStorage.removeItem(STORAGE_KEY);
    }
    catch {
        // Private mode without storage: the unlock simply lasts until the page is reloaded.
    }
}

export function MonitoringLock({ expired, onUnlocked }: { expired: boolean; onUnlocked: (value: MonitoringUnlock) => void }) {
    const { tr } = useFm();
    const [password, setPassword] = useState('');
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!password || busy)
            return;
        setBusy(true);
        setError('');
        try {
            const result = await filesApi.unlockMonitoring(password);
            onUnlocked({ token: result.token, expiresAt: result.expiresAt });
        }
        catch (err) {
            setError(errorText(err, tr('common.error')));
            setPassword('');
            inputRef.current?.focus();
        }
        finally {
            setBusy(false);
        }
    };

    return (
        <section className="fm-mon-lock">
            <form className="fm-mon-lock__card" onSubmit={submit}>
                <span className="fm-mon-lock__ico" aria-hidden><Icon name="lock" /></span>
                <h2>{tr('monitoringX.lock.title')}</h2>
                <p>{tr('monitoringX.lock.hint')}</p>
                {expired ? <p className="fm-mon-lock__note">{tr('monitoringX.lock.expired')}</p> : null}
                <label className="fm-mon-lock__field">
                    <span>{tr('monitoringX.lock.label')}</span>
                    <span className="fm-mon-lock__input">
                        <input
                            ref={inputRef}
                            type={visible ? 'text' : 'password'}
                            value={password}
                            autoComplete="off"
                            aria-invalid={error ? true : undefined}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                        <button
                            type="button"
                            className="fm-mon-lock__eye"
                            aria-label={tr(visible ? 'monitoringX.lock.hide' : 'monitoringX.lock.show')}
                            title={tr(visible ? 'monitoringX.lock.hide' : 'monitoringX.lock.show')}
                            onClick={() => setVisible((value) => !value)}
                        >
                            <Icon name={visible ? 'x' : 'eye'} />
                        </button>
                    </span>
                </label>
                {error ? <p className="fm-mon-lock__error" role="alert">{error}</p> : null}
                <button type="submit" className="fm-btn fm-btn--primary" disabled={!password || busy}>
                    <Icon name="key" />{tr('monitoringX.lock.submit')}
                </button>
            </form>
        </section>
    );
}
