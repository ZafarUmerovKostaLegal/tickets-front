import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    acceptDevice,
    declineDevice,
    fetchWaitingDevice,
    subscribeChatWs,
    type DeviceRequest,
} from '@entities/chat';
import '@shared/ui/app-dialog/AppDialog.css';
import './DeviceRequestDialog.css';

type Step =
    | { name: 'ask'; request: DeviceRequest }
    | { name: 'waiting'; request: DeviceRequest }
    | { name: 'number'; request: DeviceRequest; check: (typed: string) => Promise<boolean> }
    | { name: 'end'; title: string; text: string };

const message = (error: unknown) => (error instanceof Error ? error.message : 'Не получилось. Начните заново на новом устройстве');

/** On a device that has the key: lets the employee's new device in. Works on any page of the app. */
export function DeviceRequestDialog() {
    const titleId = useId();
    const [step, setStep] = useState<Step | null>(null);
    const [typed, setTyped] = useState('');
    const [wrong, setWrong] = useState(false);
    const [busy, setBusy] = useState(false);
    const stepRef = useRef<Step | null>(null);
    const flowRef = useRef<AbortController | null>(null);
    stepRef.current = step;

    const look = useCallback(() => {
        if (stepRef.current && stepRef.current.name !== 'ask')
            return;
        fetchWaitingDevice().then((request) => {
            // Null also closes the question here when it was answered on another device.
            if (!stepRef.current || stepRef.current.name === 'ask')
                setStep(request ? { name: 'ask', request } : null);
        }).catch(() => undefined);
    }, []);

    useEffect(() => {
        const unsubscribe = subscribeChatWs((event) => {
            if (event.type === 'connected' || event.type === 'e2e_device')
                look();
        });
        return () => {
            unsubscribe();
            flowRef.current?.abort();
        };
    }, [look]);

    const fail = useCallback((error: unknown) => setStep({ name: 'end', title: 'Устройство не подключено', text: message(error) }), []);

    if (!step)
        return null;

    const accept = (request: DeviceRequest) => {
        const flow = new AbortController();
        flowRef.current = flow;
        setTyped('');
        setWrong(false);
        setStep({ name: 'waiting', request });
        acceptDevice(request.id, flow.signal)
            .then((check) => {
                if (!flow.signal.aborted)
                    setStep({ name: 'number', request, check });
            })
            .catch((error: unknown) => {
                if (!flow.signal.aborted)
                    fail(error);
            });
    };
    const decline = (request: DeviceRequest, text: string | null) => {
        flowRef.current?.abort();
        setStep(text ? { name: 'end', title: 'Запрос отклонён', text } : null);
        void declineDevice(request.id).then(look);
    };
    const close = () => {
        // Another request may have come while this one was being answered.
        stepRef.current = null;
        setStep(null);
        look();
    };
    const submit = (check: (value: string) => Promise<boolean>) => {
        setBusy(true);
        check(typed)
            .then((right) => {
                if (right)
                    setStep({ name: 'end', title: 'Готово', text: 'Новое устройство получило ключ. Зашифрованные чаты откроются на нём через несколько секунд.' });
                else {
                    setWrong(true);
                    setTyped('');
                }
            })
            .catch(fail)
            .finally(() => setBusy(false));
    };

    const button = (label: string, onClick: () => void, primary = false, focus = false) => (
        <button type="button" className={`app-dlg__btn${primary ? ' app-dlg__btn--primary' : ''}`} onClick={onClick} autoFocus={focus}>{label}</button>
    );

    return createPortal(
        <div className="app-dlg" role="presentation">
            <div className="app-dlg__panel" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
                {step.name === 'ask' ? (
                    <>
                        <h2 className="app-dlg__title" id={titleId}>Это вы входите в Kosta Daily?</h2>
                        <p className="app-dlg__text">
                            {`Новое устройство${step.request.label ? ` (${step.request.label})` : ''} просит доступ к вашим зашифрованным чатам. Если это не вы, отклоните запрос.`}
                        </p>
                        <div className="app-dlg__actions">
                            {button('Нет, отклонить', () => decline(step.request, 'Доступ не выдан. Если вы сейчас не входили на другом устройстве, сообщите администратору: возможно, кто-то вошёл под вашим именем.'), false, true)}
                            {button('Да, это я', () => accept(step.request), true)}
                        </div>
                    </>
                ) : null}
                {step.name === 'waiting' ? (
                    <>
                        <h2 className="app-dlg__title" id={titleId}>Ждём новое устройство</h2>
                        <p className="app-dlg__text" role="status">Не закрывайте Kosta Daily на нём. Сейчас там появится число.</p>
                        <div className="app-dlg__actions">{button('Отмена', () => decline(step.request, null))}</div>
                    </>
                ) : null}
                {step.name === 'number' ? (
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            submit(step.check);
                        }}
                    >
                        <h2 className="app-dlg__title" id={titleId}>Введите число с нового устройства</h2>
                        <input
                            className="device-request__number"
                            value={typed}
                            onChange={(event) => setTyped(event.target.value.replace(/\D/g, '').slice(0, 6))}
                            inputMode="numeric"
                            autoComplete="off"
                            aria-label="Число из шести цифр"
                            aria-invalid={wrong}
                            autoFocus
                        />
                        {wrong ? <p className="device-request__error" role="alert">Число не совпало. Проверьте его и введите ещё раз.</p> : null}
                        <div className="app-dlg__actions">
                            {button('Отмена', () => decline(step.request, null))}
                            <button type="submit" className="app-dlg__btn app-dlg__btn--primary" disabled={busy || typed.length !== 6}>Подтвердить</button>
                        </div>
                    </form>
                ) : null}
                {step.name === 'end' ? (
                    <>
                        <h2 className="app-dlg__title" id={titleId}>{step.title}</h2>
                        <p className="app-dlg__text" role="status">{step.text}</p>
                        <div className="app-dlg__actions">{button('Понятно', close, true, true)}</div>
                    </>
                ) : null}
            </div>
        </div>,
        document.body,
    );
}
