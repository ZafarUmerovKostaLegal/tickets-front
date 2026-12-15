import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
    companyKeyFile,
    createIdentity,
    draftCompanyKey,
    draftRecoveryCode,
    fetchE2eRoomState,
    fetchUsersWithKeys,
    forgetThisDevice,
    formatRecoveryCode,
    isRecoveryCode,
    keyFingerprint,
    readCompanyKeyFile,
    registerCompanyKey,
    requestKeyFromDevice,
    reissueRecoveryCode,
    turnOnRoomEncryption,
    unlockWithCode,
    type E2eRoomState,
    type E2eSession,
    type RecoveryCodeDraft,
} from '@entities/chat';
import { downloadBlob } from '@shared/lib/downloadBlob';
import { showConfirm } from '@shared/ui/app-dialog/appDialogGate';
import { KostaDailyChatModalShell } from './KostaDailyChatModalShell';
import './KostaDailyEncryption.css';

export type KostaDailyEncryptionModalProps = {
    open: boolean;
    session: E2eSession;
    roomId: number | null;
    roomTitle: string;
    labelByUserId: (id: number) => string;
    onClose: () => void;
};

type Run = (action: () => Promise<void>) => void;

function useAction(): { busy: boolean; error: string | null; run: Run } {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const run = useCallback<Run>((action) => {
        setBusy(true);
        setError(null);
        action()
            .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Не получилось. Попробуйте ещё раз'))
            .finally(() => setBusy(false));
    }, []);
    return { busy, error, run };
}

function ErrorLine({ error }: { error: string | null }) {
    return error ? <p className="kd-tg__modal-error" role="alert">{error}</p> : null;
}

function PrimaryButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
    return (
        <button type="button" className="kd-tg__modal-btn kd-tg__modal-btn--primary" onClick={onClick} disabled={disabled}>
            {children}
        </button>
    );
}

function CodeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
    return (
        <label className="kd-tg__modal-field">
            <span className="kd-tg__modal-label">{label}</span>
            <input
                type="text"
                className="kd-tg__modal-input kd-e2e__code-input"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
            />
        </label>
    );
}

function CodeCard({ code, fileName }: { code: string; fileName: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <div className="kd-e2e__code">
            <output className="kd-e2e__code-value" aria-label="Код восстановления">{code}</output>
            <div className="kd-e2e__row">
                <button
                    type="button"
                    className="kd-tg__modal-btn"
                    onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true)).catch(() => undefined)}
                >
                    {copied ? 'Скопировано' : 'Копировать'}
                </button>
                <button
                    type="button"
                    className="kd-tg__modal-btn"
                    onClick={() => downloadBlob(new Blob([`Kosta Daily, код восстановления\r\n\r\n${code}\r\n`], { type: 'text/plain' }), fileName)}
                >
                    Скачать файлом
                </button>
            </div>
        </div>
    );
}

function FileButton({ label, disabled, onText }: { label: string; disabled?: boolean; onText: (text: string) => void }) {
    return (
        <label className={`kd-tg__modal-btn kd-e2e__file${disabled ? ' kd-e2e__file--off' : ''}`}>
            {label}
            <input
                type="file"
                accept=".txt,text/plain"
                disabled={disabled}
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file)
                        void file.text().then(onText);
                }}
            />
        </label>
    );
}

function CompanyKeySetup() {
    const { busy, error, run } = useAction();
    const [publicKey, setPublicKey] = useState<string | null>(null);

    const create = () => run(async () => {
        const draft = await draftCompanyKey();
        downloadBlob(new Blob([companyKeyFile(draft.secret)], { type: 'text/plain' }), 'kosta-daily-company-key.txt');
        setPublicKey(draft.publicKey);
    });
    const confirm = (text: string) => run(async () => {
        if ((await readCompanyKeyFile(text)).publicKey !== publicKey)
            throw new Error('Это другой файл. Выберите тот, что скачали сейчас');
        await registerCompanyKey(publicKey);
    });

    return (
        <>
            <p className="kd-e2e__text">
                Сначала нужен ключ компании. С ним вы сможете выдать новый код сотруднику, который потерял свой, и открыть
                переписку, если сотрудник уволился.
            </p>
            <ol className="kd-e2e__steps">
                <li>Скачайте файл ключа. На сервер он не попадает.</li>
                <li>Сохраните две копии вне сервера, например на двух флешках в сейфе.</li>
                <li>Выберите сохранённый файл, чтобы проверить его. После этого ключи сотрудников создадутся сами.</li>
            </ol>
            <p className="kd-e2e__warn">Владелец файла может прочитать любой зашифрованный чат. Потерянный файл восстановить нельзя.</p>
            <ErrorLine error={error} />
            <div className="kd-e2e__row">
                <PrimaryButton onClick={create} disabled={busy}>{publicKey ? 'Скачать новый файл' : 'Скачать файл ключа'}</PrimaryButton>
                <FileButton label="Проверить файл и включить" disabled={busy || !publicKey} onText={confirm} />
            </div>
        </>
    );
}

/** Keys are created without questions; this is only seen when that has failed. */
function IdentitySetup() {
    const { busy, error, run } = useAction();
    const create = useCallback(() => run(async () => { await createIdentity(); }), [run]);
    useEffect(create, [create]);
    return (
        <>
            <p className="kd-e2e__text" role="status">{busy ? 'Создаём ваш ключ…' : 'Ключ пока не создан.'}</p>
            <ErrorLine error={error} />
            <PrimaryButton disabled={busy} onClick={create}>Попробовать ещё раз</PrimaryButton>
        </>
    );
}

function Unlock() {
    const { busy, error, run } = useAction();
    const [code, setCode] = useState('');
    const [digits, setDigits] = useState<string | null>(null);
    const [deviceError, setDeviceError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const flow = new AbortController();
        setDigits(null);
        setDeviceError(null);
        requestKeyFromDevice((value) => {
            if (!flow.signal.aborted)
                setDigits(value);
        }, flow.signal).catch((e: unknown) => {
            if (!flow.signal.aborted)
                setDeviceError(e instanceof Error ? e.message : 'Не получилось. Попробуйте ещё раз');
        });
        return () => flow.abort();
    }, [attempt]);

    return (
        <>
            <section className="kd-e2e__section">
                <h3 className="kd-e2e__heading">Подтвердить с другого устройства</h3>
                {deviceError ? (
                    <>
                        <ErrorLine error={deviceError} />
                        <button type="button" className="kd-tg__modal-btn" onClick={() => setAttempt((n) => n + 1)}>Начать заново</button>
                    </>
                ) : digits ? (
                    <>
                        <p className="kd-e2e__text">Введите это число на том устройстве:</p>
                        <output className="kd-e2e__digits" aria-label="Число для подтверждения">{digits}</output>
                    </>
                ) : (
                    <p className="kd-e2e__text" role="status">
                        Откройте приложение там, где вы уже читаете чаты: на другом компьютере, в браузере или телефоне.
                        Там появится вопрос, вы ли это. Ответьте «Да, это я». Это окно не закрывайте.
                    </p>
                )}
            </section>
            <section className="kd-e2e__section">
                <h3 className="kd-e2e__heading">Другого устройства нет</h3>
                <CodeField label="Код восстановления" value={code} onChange={setCode} />
                <p className="kd-e2e__text">Если кода нет, попросите администратора выдать его. Переписка сохранится.</p>
                <ErrorLine error={error} />
                <PrimaryButton disabled={busy || !isRecoveryCode(code)} onClick={() => run(async () => { await unlockWithCode(code); })}>
                    Открыть чаты
                </PrimaryButton>
            </section>
        </>
    );
}

function RecoveryCodeSection({ exists }: { exists: boolean }) {
    const { busy, error, run } = useAction();
    const [draft, setDraft] = useState<RecoveryCodeDraft | null>(null);
    const [tail, setTail] = useState('');
    const confirmed = draft != null && formatRecoveryCode(tail) === draft.code.slice(-5);
    return (
        <section className="kd-e2e__section">
            <h3 className="kd-e2e__heading">Код восстановления</h3>
            <p className="kd-e2e__text">
                {exists
                    ? 'Код есть. Если вы его потеряли, создайте новый: старый перестанет действовать.'
                    : 'Необязательно. С кодом вы откроете чаты на новом устройстве, даже если других под рукой нет.'}
            </p>
            {draft ? (
                <>
                    <CodeCard code={draft.code} fileName="kosta-daily-code.txt" />
                    <label className="kd-tg__modal-field">
                        <span className="kd-tg__modal-label">Сохраните код и введите его последние 5 знаков</span>
                        <input
                            type="text"
                            className="kd-tg__modal-input kd-e2e__code-input"
                            value={tail}
                            maxLength={5}
                            onChange={(e) => setTail(e.target.value)}
                            autoComplete="off"
                            spellCheck={false}
                        />
                    </label>
                    <PrimaryButton
                        disabled={busy || !confirmed}
                        onClick={() => run(async () => {
                            await draft.save();
                            setDraft(null);
                            setTail('');
                        })}
                    >
                        Код сохранён
                    </PrimaryButton>
                </>
            ) : (
                <button type="button" className="kd-tg__modal-btn" disabled={busy} onClick={() => run(async () => setDraft(await draftRecoveryCode()))}>
                    {exists ? 'Создать новый код' : 'Создать код'}
                </button>
            )}
            <ErrorLine error={error} />
        </section>
    );
}

function RoomSection({ roomId, roomTitle, labelByUserId }: { roomId: number; roomTitle: string; labelByUserId: (id: number) => string }) {
    const { busy, error, run } = useAction();
    const [state, setState] = useState<E2eRoomState | null>(null);
    const [prints, setPrints] = useState<Record<number, string>>({});

    const load = useCallback(async () => {
        const next = await fetchE2eRoomState(roomId, true);
        const known = next.members.filter((member) => member.publicKey);
        const pairs = await Promise.all(known.map(async (member) => [member.userId, await keyFingerprint(member.publicKey!)] as const));
        setState(next);
        setPrints(Object.fromEntries(pairs));
    }, [roomId]);

    useEffect(() => run(load), [load, run]);

    if (!state)
        return <ErrorLine error={error} />;
    const waiting = state.members.filter((member) => !member.publicKey);
    return (
        <section className="kd-e2e__section">
            <h3 className="kd-e2e__heading">{roomTitle}</h3>
            {!state.supported ? (
                <p className="kd-e2e__text">Общий чат и каналы не шифруются: их читают все сотрудники.</p>
            ) : state.epoch > 0 ? (
                <p className="kd-e2e__text">
                    Новые сообщения зашифрованы. Сообщения, отправленные раньше, остались как были.
                    {waiting.length > 0 ? ` Пока не увидят переписку: ${waiting.map((m) => labelByUserId(m.userId)).join(', ')}.` : ''}
                </p>
            ) : (
                <>
                    <p className="kd-e2e__text">
                        {waiting.length > 0
                            ? `Шифрование включится, когда все участники хотя бы раз откроют обновлённое приложение. Ждём: ${waiting.map((m) => labelByUserId(m.userId)).join(', ')}.`
                            : 'Шифрование включится со следующим сообщением.'}
                    </p>
                    {waiting.length > 0 ? (
                        <button
                            type="button"
                            className="kd-tg__modal-btn"
                            disabled={busy}
                            onClick={() => run(async () => {
                                const ok = await showConfirm({
                                    title: 'Включить шифрование сейчас?',
                                    message: 'Остальные не смогут читать новые сообщения, пока не откроют обновлённое приложение.',
                                    confirmLabel: 'Включить',
                                    cancelLabel: 'Отмена',
                                });
                                if (!ok)
                                    return;
                                await turnOnRoomEncryption(roomId);
                                await load();
                            })}
                        >
                            Включить сейчас
                        </button>
                    ) : null}
                </>
            )}
            {state.supported && Object.keys(prints).length > 0 ? (
                <details className="kd-e2e__prints">
                    <summary>Проверить ключи</summary>
                    <p className="kd-e2e__text">Сверьте цифры с коллегой по телефону. Если они совпали, ключ не подменён.</p>
                    <ul>
                        {state.members.filter((m) => prints[m.userId]).map((m) => (
                            <li key={m.userId}><span>{labelByUserId(m.userId)}</span><code>{prints[m.userId]}</code></li>
                        ))}
                    </ul>
                </details>
            ) : null}
            <ErrorLine error={error} />
        </section>
    );
}

function ReissueSection({ labelByUserId }: { labelByUserId: (id: number) => string }) {
    const { busy, error, run } = useAction();
    const [users, setUsers] = useState<number[]>([]);
    const [userId, setUserId] = useState('');
    const [code, setCode] = useState<string | null>(null);

    useEffect(() => run(async () => setUsers(await fetchUsersWithKeys())), [run]);

    return (
        <section className="kd-e2e__section">
            <h3 className="kd-e2e__heading">Новый код для сотрудника</h3>
            <p className="kd-e2e__text">Нужен файл ключа компании. Он читается только в этом окне и никуда не отправляется.</p>
            <label className="kd-tg__modal-field">
                <span className="kd-tg__modal-label">Сотрудник</span>
                <select
                    className="kd-tg__modal-input"
                    value={userId}
                    onChange={(e) => {
                        setUserId(e.target.value);
                        setCode(null);
                    }}
                >
                    <option value="">Выберите</option>
                    {users
                        .map((id) => ({ id, name: labelByUserId(id) }))
                        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
                        .map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>
            {code ? (
                <>
                    <CodeCard code={code} fileName="kosta-daily-code.txt" />
                    <p className="kd-e2e__text">Передайте код лично. Старый код больше не действует.</p>
                </>
            ) : (
                <FileButton
                    label="Выбрать файл ключа"
                    disabled={busy || !userId}
                    onText={(text) => run(async () => setCode(await reissueRecoveryCode(Number(userId), text)))}
                />
            )}
            <ErrorLine error={error} />
        </section>
    );
}

function Ready({ session, roomId, roomTitle, labelByUserId }: Omit<KostaDailyEncryptionModalProps, 'open' | 'onClose'>) {
    const { busy, error, run } = useAction();
    const forget = () => run(async () => {
        const ok = await showConfirm({
            title: 'Удалить ключ с этого устройства?',
            message: session.backup
                ? 'Чтобы снова читать зашифрованные чаты здесь, понадобится другое ваше устройство или код восстановления.'
                : 'Кода восстановления у вас нет. Если это единственное ваше устройство, вернуть доступ сможет только администратор.',
            confirmLabel: 'Удалить',
            cancelLabel: 'Отмена',
            variant: 'danger',
        });
        if (ok)
            await forgetThisDevice();
    });
    return (
        <>
            {roomId != null ? <RoomSection key={roomId} roomId={roomId} roomTitle={roomTitle} labelByUserId={labelByUserId} /> : null}
            {session.canManage ? <ReissueSection labelByUserId={labelByUserId} /> : null}
            <RecoveryCodeSection exists={session.backup != null} />
            <section className="kd-e2e__section">
                <h3 className="kd-e2e__heading">Это устройство</h3>
                <p className="kd-e2e__text">Ключ сохранён здесь. На чужом или общем компьютере удалите его после работы.</p>
                <ErrorLine error={error} />
                <button type="button" className="kd-tg__modal-btn" disabled={busy} onClick={forget}>Удалить ключ с устройства</button>
            </section>
        </>
    );
}

export function KostaDailyEncryptionModal({ open, session, roomId, roomTitle, labelByUserId, onClose }: KostaDailyEncryptionModalProps) {
    if (!open)
        return null;
    return (
        <KostaDailyChatModalShell open title="Сквозное шифрование" onClose={onClose} className="kd-tg__modal--e2e">
            {session.phase === 'off' && session.canManage ? <CompanyKeySetup /> : null}
            {session.phase === 'off' && !session.canManage ? <p className="kd-e2e__text">Шифрование ещё не включено администратором.</p> : null}
            {session.phase === 'unsupported' ? (
                <p className="kd-e2e__text">Это устройство не поддерживает шифрование. Откройте Kosta Daily в современном браузере.</p>
            ) : null}
            {session.phase === 'setup' ? <IdentitySetup /> : null}
            {session.phase === 'locked' ? <Unlock /> : null}
            {session.phase === 'ready' ? (
                <Ready session={session} roomId={roomId} roomTitle={roomTitle} labelByUserId={labelByUserId} />
            ) : null}
        </KostaDailyChatModalShell>
    );
}
