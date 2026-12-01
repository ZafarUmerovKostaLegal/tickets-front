import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import {
    createInvoice,
    patchInvoice,
    ensureInvoiceFxRatesForBilling,
    fetchUnbilledExpenses,
    fetchUnbilledTimeEntries,
    isForbiddenError,
    listPartnerReportConfirmationsConfirmed,
    listTimeTrackingUsers,
    type PartnerReportConfirmationRequest,
    type TimeManagerClientProjectRow,
    type TimeManagerClientRow,
    type TimeTrackingUserRow,
} from '@entities/time-tracking';
import { getUsers } from '@entities/user';
import { DatePicker } from '@shared/ui/DatePicker';
import { InvoiceDueDayCalculator } from './InvoiceDueDayCalculator';
import { SearchableSelect } from '@shared/ui/SearchableSelect';
import { CombinedInvoiceDocument } from './CombinedInvoiceDocument';
import {
    buildCombinedReportSnapshot,
    type CombinedReportLayout,
    buildCombinedShares,
    withProjectCurrencyExpenseAmounts,
    formatCombinedShareNote,
    equalPayerPercents,
    formatPayerSplitNote,
    MAX_SPLIT_PAYERS,
    payerSplitProblem,
    splitAmountByPercents,
    loadCombinedInvoiceTemplates,
    saveCombinedInvoiceTemplates,
    type CombinedAllocation,
    type CombinedExpenseLine,
    type CombinedInvoiceTemplate,
    type CombinedTimeLine,
} from '../lib/combinedInvoice';
import { addDaysIso, firstOfMonthIso, lastOfMonthIso, todayIso } from '../lib/invoicePageShared';
import {
    assertNoApprovedUnpaidProjectExpenses,
    formatUnpaidExpenseListLines,
    isProjectUnpaidExpensesError,
} from '../lib/projectUnpaidExpenses';

type Props = {
    clients: TimeManagerClientRow[];
    projects: TimeManagerClientProjectRow[];
    onCreated: (invoiceId: string, splitInvoiceIds?: string[]) => void;
    onError: (message: string) => void;
};

export function CombinedInvoicePanel({ clients, projects, onCreated, onError }: Props) {
    const [payerId, setPayerId] = useState('');
    const [projectIds, setProjectIds] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [suggestOpen, setSuggestOpen] = useState(false);
    const [suggestIndex, setSuggestIndex] = useState(0);
    const [projectSource, setProjectSource] = useState<'all' | 'confirmed'>('all');
    const [confirmedRows, setConfirmedRows] = useState<PartnerReportConfirmationRequest[]>([]);
    const [confirmedLoading, setConfirmedLoading] = useState(true);
    const [allocation, setAllocation] = useState<CombinedAllocation>('hours');
    const [reportLayout, setReportLayout] = useState<CombinedReportLayout>('merged');
    const [from, setFrom] = useState(firstOfMonthIso());
    const [to, setTo] = useState(lastOfMonthIso());
    const [issueDate, setIssueDate] = useState(todayIso());
    const [dueDate, setDueDate] = useState(addDaysIso(30));
    const [number, setNumber] = useState('');
    const [feeTitle, setFeeTitle] = useState('');
    const [time, setTime] = useState<CombinedTimeLine[]>([]);
    const [expenses, setExpenses] = useState<CombinedExpenseLine[]>([]);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(false);
    const [users, setUsers] = useState<TimeTrackingUserRow[]>([]);
    const [templates, setTemplates] = useState<CombinedInvoiceTemplate[]>(() => loadCombinedInvoiceTemplates());
    const [templateId, setTemplateId] = useState('');
    const [templateName, setTemplateName] = useState('');
    const [loadNote, setLoadNote] = useState<string | null>(null);
    const [skipPartnerConfirmation, setSkipPartnerConfirmation] = useState(false);
    const [extraPayers, setExtraPayers] = useState<string[]>([]);
    const [payerPercents, setPayerPercents] = useState<string[] | null>(null);

    useEffect(() => {
        let cancelled = false;
        void listPartnerReportConfirmationsConfirmed()
            .then((rows) => {
                if (!cancelled)
                    setConfirmedRows(rows.filter((row) => String(row.status ?? '').trim().toLowerCase() === 'fully_confirmed'));
            })
            .catch(() => {
                if (!cancelled)
                    setConfirmedRows([]);
            })
            .finally(() => {
                if (!cancelled)
                    setConfirmedLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        void Promise.all([listTimeTrackingUsers(), getUsers(true).catch(() => [])])
            .then(([rows, authUsers]) => {
                if (cancelled)
                    return;
                const initialsById = new Map(authUsers.map((user) => [user.id, user.initials]));
                setUsers(rows.map((row) => ({
                    ...row,
                    initials: initialsById.get(row.id)?.trim() || row.initials,
                })));
            })
            .catch(() => {
                if (!cancelled)
                    setUsers([]);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const templateChoices = useMemo(
        () => [{ id: '', name: 'Без шаблона' }, ...templates.map((item) => ({ id: item.id, name: item.name }))],
        [templates],
    );
    const clientName = useMemo(() => {
        const map = new Map<string, string>();
        for (const client of clients)
            map.set(client.id, client.name);
        return map;
    }, [clients]);
    const selectedProjects = useMemo(
        () => projectIds
            .map((id) => projects.find((project) => project.id === id))
            .filter((project): project is TimeManagerClientProjectRow => Boolean(project)),
        [projectIds, projects],
    );
    const confirmedPeriodByProject = useMemo(() => {
        const map = new Map<string, { dateFrom: string; dateTo: string }>();
        for (const row of confirmedRows) {
            const projectId = String(row.projectId ?? '').trim();
            const dateFrom = String(row.dateFrom ?? '').slice(0, 10);
            const dateTo = String(row.dateTo ?? '').slice(0, 10);
            if (!projectId || !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo))
                continue;
            const overlaps = Boolean(from && to) && dateFrom <= to && dateTo >= from;
            const prev = map.get(projectId);
            if (!prev) {
                map.set(projectId, { dateFrom, dateTo });
                continue;
            }
            const prevOverlaps = Boolean(from && to) && prev.dateFrom <= to && prev.dateTo >= from;
            if (overlaps && !prevOverlaps)
                map.set(projectId, { dateFrom, dateTo });
            else if (overlaps === prevOverlaps && dateTo > prev.dateTo)
                map.set(projectId, { dateFrom, dateTo });
        }
        return map;
    }, [confirmedRows, from, to]);
    const confirmedProjects = useMemo(
        () => projects
            .filter((project) => confirmedPeriodByProject.has(project.id))
            .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        [confirmedPeriodByProject, projects],
    );
    const [confirmedQuery, setConfirmedQuery] = useState('');
    const visibleConfirmed = useMemo(() => {
        const words = confirmedQuery.trim().toLocaleLowerCase('ru').split(/\s+/).filter(Boolean);
        if (!words.length)
            return confirmedProjects;
        return confirmedProjects.filter((project) => {
            const text = `${project.name} ${project.code ?? ''} ${clientName.get(project.client_id) ?? ''}`.toLocaleLowerCase('ru');
            return words.every((word) => text.includes(word));
        });
    }, [clientName, confirmedProjects, confirmedQuery]);
    const suggestions = useMemo(() => {
        const q = query.trim().toLocaleLowerCase('ru');
        if (!q)
            return [];
        return projects
            .filter((project) => {
                if (projectIds.includes(project.id))
                    return false;
                const client = clientName.get(project.client_id) ?? '';
                return `${project.name} ${project.code ?? ''} ${client}`.toLocaleLowerCase('ru').includes(q);
            })
            .slice(0, 8);
    }, [clientName, projectIds, projects, query]);
    const currency = time.find((line) => line.currency)?.currency ?? 'USD';
    const shares = useMemo(
        () => buildCombinedShares(selectedProjects, clientName, time, expenses, allocation, currency),
        [allocation, clientName, currency, expenses, selectedProjects, time],
    );
    const totalHours = time.reduce((sum, line) => sum + (line.billableHours ?? line.hours), 0);
    const totalFees = time.reduce((sum, line) => sum + line.billableAmount, 0);
    const totalExp = shares.reduce((sum, share) => sum + share.expenses, 0);
    const splitOn = extraPayers.length > 0;
    const payerIds = [payerId, ...extraPayers];
    const percentValues = payerPercents
        ? payerIds.map((_, index) => Number(String(payerPercents[index] ?? '').replace(',', '.')))
        : equalPayerPercents(payerIds.length);
    const grandTotal = Math.round((totalFees + totalExp) * 100) / 100;
    const payerAmounts = splitAmountByPercents(grandTotal, payerPercents ? percentValues : payerIds.map(() => 1));
    const splitProblem = splitOn
        ? payerSplitProblem(payerIds.map((clientId, index) => ({ clientId, percent: percentValues[index] ?? 0 })))
        : null;
    const addPayer = () => {
        setExtraPayers((prev) => (prev.length + 1 >= MAX_SPLIT_PAYERS ? prev : [...prev, '']));
        setPayerPercents(null);
    };
    const setExtraPayer = (index: number, clientId: string) => {
        setExtraPayers((prev) => prev.map((id, i) => (i === index ? clientId : id)));
    };
    const removeExtraPayer = (index: number) => {
        setExtraPayers((prev) => prev.filter((_, i) => i !== index));
        setPayerPercents(null);
    };
    const setPayerPercent = (index: number, value: string) => {
        const base = payerPercents ?? equalPayerPercents(payerIds.length).map(String);
        setPayerPercents(payerIds.map((_, i) => (i === index ? value : (base[i] ?? ''))));
    };

    useEffect(() => {
        if (payerId)
            return;
        const ids = [...new Set(selectedProjects.map((project) => project.client_id).filter(Boolean))];
        if (ids.length === 1)
            setPayerId(ids[0]!);
    }, [payerId, selectedProjects]);

    const projectTitle = (project: TimeManagerClientProjectRow) => (
        project.code ? `${project.name} (${project.code})` : project.name
    );
    const periodLabel = (isoFrom: string, isoTo: string) => {
        const fmt = (iso: string) => {
            const [year, month, day] = iso.slice(0, 10).split('-');
            return day && month && year ? `${day}.${month}.${year}` : iso;
        };
        return `${fmt(isoFrom)}–${fmt(isoTo)}`;
    };
    const addProject = (id: string) => {
        setProjectIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setQuery('');
        setSuggestOpen(false);
        setSuggestIndex(0);
    };
    const applyConfirmedIds = (ids: string[]) => {
        setProjectIds(ids);
        const periods = ids.flatMap((id) => {
            const period = confirmedPeriodByProject.get(id);
            return period ? [period] : [];
        });
        if (periods.length === 0)
            return;
        setFrom(periods.reduce((min, period) => period.dateFrom < min ? period.dateFrom : min, periods[0]!.dateFrom));
        setTo(periods.reduce((max, period) => period.dateTo > max ? period.dateTo : max, periods[0]!.dateTo));
    };
    const toggleConfirmed = (id: string) => {
        applyConfirmedIds(projectIds.includes(id) ? projectIds.filter((item) => item !== id) : [...projectIds, id]);
    };
    const removeProject = (id: string) => {
        setProjectIds((prev) => prev.filter((item) => item !== id));
    };
    const onSuggestKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (suggestions.length === 0)
                return;
            setSuggestOpen(true);
            setSuggestIndex((index) => Math.min(suggestions.length - 1, index + 1));
            return;
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSuggestIndex((index) => Math.max(0, index - 1));
            return;
        }
        if (event.key === 'Escape') {
            setSuggestOpen(false);
            return;
        }
        if (event.key === 'Enter' && suggestOpen && suggestions[suggestIndex]) {
            event.preventDefault();
            addProject(suggestions[suggestIndex].id);
        }
    };

    const loadLines = async () => {
        if (projectIds.length === 0) {
            onError('Выберите хотя бы один проект.');
            return;
        }
        setLoading(true);
        setLoadNote(null);
        try {
            const packs = await Promise.all(projectIds.map(async (projectId) => {
                const label = projects.find((project) => project.id === projectId)?.name ?? projectId;
                try {
                    const [timeRows, expenseRows] = await Promise.all([
                        fetchUnbilledTimeEntries({ projectId, dateFrom: from, dateTo: to }),
                        fetchUnbilledExpenses({ projectId, dateFrom: from, dateTo: to }),
                    ]);
                    return {
                        ok: true as const,
                        label,
                        time: timeRows.map((row) => ({ ...row, projectId })),
                        expenses: expenseRows.map((row) => ({ ...row, projectId })),
                    };
                }
                catch (error: unknown) {
                    const message = error instanceof Error ? error.message : 'ошибка загрузки';
                    return { ok: false as const, label, message };
                }
            }));
            const nextTime: CombinedTimeLine[] = [];
            let nextExpenses: CombinedExpenseLine[] = [];
            const failed: string[] = [];
            for (const pack of packs) {
                if (pack.ok) {
                    nextTime.push(...pack.time);
                    nextExpenses.push(...pack.expenses);
                }
                else {
                    failed.push(`${pack.label}: ${pack.message}`);
                }
            }
            const loadedCurrency = nextTime.find((line) => line.currency)?.currency ?? 'USD';
            nextExpenses = await withProjectCurrencyExpenseAmounts(nextExpenses, loadedCurrency);
            setTime(nextTime);
            setExpenses(nextExpenses);
            if (nextTime.length === 0 && nextExpenses.length === 0) {
                const extra = failed.length > 0 ? `\n${failed.join('\n')}` : '';
                onError(`За период нет незакрытых часов и расходов.${extra}`);
                setLoadNote(null);
                return;
            }
            const hours = nextTime.reduce((sum, line) => sum + (line.billableHours ?? line.hours), 0);
            setLoadNote(`Загружено: ${nextTime.length} записей времени (${hours.toFixed(2)} ч), расходов: ${nextExpenses.length}.${failed.length ? ` Не удалось загрузить ${failed.length} проект(а).` : ''}`);
            if (failed.length > 0)
                onError(`Часть проектов не загрузилась:\n${failed.join('\n')}`);
        }
        catch (error: unknown) {
            onError(error instanceof Error ? error.message : 'Не удалось загрузить строки.');
        }
        finally {
            setLoading(false);
        }
    };

    const persistTemplate = () => {
        const name = templateName.trim();
        if (!name) {
            onError('Назовите шаблон.');
            return;
        }
        if (!payerId || projectIds.length === 0) {
            onError('Сначала выберите плательщика и проекты.');
            return;
        }
        const id = templates.find((item) => item.name === name)?.id ?? `${Date.now()}`;
        const next = [...templates.filter((item) => item.name !== name), {
            id,
            name,
            payerClientId: payerId,
            projectIds,
            allocation,
            feeTitle,
            ...(splitOn ? { splitPayers: payerIds.map((clientId, index) => ({ clientId, percent: percentValues[index] ?? 0 })) } : {}),
        }];
        setTemplates(next);
        saveCombinedInvoiceTemplates(next);
        setTemplateId(id);
        setTemplateName('');
    };

    const applyTemplate = (id: string) => {
        setTemplateId(id);
        const template = templates.find((item) => item.id === id);
        if (!template)
            return;
        setPayerId(template.payerClientId);
        setProjectIds(template.projectIds.filter((projectId) => projects.some((project) => project.id === projectId)));
        setAllocation(template.allocation);
        setFeeTitle(template.feeTitle);
        const split = template.splitPayers ?? [];
        setExtraPayers(split.slice(1).map((payer) => payer.clientId));
        const equal = equalPayerPercents(split.length);
        setPayerPercents(split.length > 1 && split.some((payer, index) => Math.abs(payer.percent - (equal[index] ?? 0)) > 0.011)
            ? split.map((payer) => String(payer.percent))
            : null);
    };

    const removeTemplate = () => {
        if (!templateId)
            return;
        const next = templates.filter((item) => item.id !== templateId);
        setTemplates(next);
        saveCombinedInvoiceTemplates(next);
        setTemplateId('');
    };

    const createDraft = async () => {
        if (!payerId) {
            onError('Выберите плательщика — поле вверху формы.');
            return;
        }
        if (time.length === 0 && expenses.length === 0) {
            onError('Сначала нажмите «Загрузить часы».');
            return;
        }
        if (splitProblem) {
            onError(splitProblem);
            return;
        }
        setBusy(true);
        try {
            for (const project of selectedProjects) {
                try {
                    await assertNoApprovedUnpaidProjectExpenses(project.id);
                }
                catch (error) {
                    if (isProjectUnpaidExpensesError(error)) {
                        onError(`${project.name}: нельзя сформировать счёт, есть неоплаченные возмещаемые расходы (${error.expenses.length}).\n${formatUnpaidExpenseListLines(error.expenses)}`);
                        return;
                    }
                    throw error;
                }
            }
            const billedTotal = grandTotal;
            const shareNote = formatCombinedShareNote(shares);
            const splitRows = splitOn
                ? payerIds.map((clientId, index) => ({
                    clientId,
                    name: clientName.get(clientId) ?? clientId,
                    percent: percentValues[index] ?? 0,
                    amount: payerAmounts[index] ?? 0,
                }))
                : [];
            const noteFor = (index: number) => (splitOn
                ? `${formatPayerSplitNote({ payers: splitRows, index, total: billedTotal, currency })}\n\n${shareNote}`
                : shareNote);
            const allocationNote = allocation === 'equal' ? 'Equal split' : 'Hours split';
            const expenseDates = expenses
                .map((line) => String(line.expenseDate ?? '').trim().slice(0, 10))
                .filter(Boolean);
            await ensureInvoiceFxRatesForBilling({
                dateFrom: from,
                dateTo: to,
                issueDate,
                expenseDates,
                currency,
            });
            const snapshot = buildCombinedReportSnapshot({
                feeTitle,
                currency,
                layout: reportLayout,
                projects: selectedProjects,
                time,
                expenses,
                shares,
                users,
                totalHours,
                totalFees,
                totalExpenses: totalExp,
            });
            const created = await createInvoice({
                clientId: payerId,
                issueDate,
                dueDate,
                invoiceNumber: number.trim() || null,
                currency,
                ...(skipPartnerConfirmation
                    ? { skipPartnerInvoiceConfirmation: true, deferPartnerConfirmation: true }
                    : {}),
                partnerBillingPeriodFrom: from,
                partnerBillingPeriodTo: to,
                timeEntryIds: time.map((line) => line.id),
                expenseIds: expenses.map((line) => line.id),
                billedAmount: splitOn ? splitRows[0]!.amount : billedTotal,
                billedIncludesExpenses: true,
                serviceDescription: feeTitle.trim() || 'Fees for services under several projects',
                clientNote: noteFor(0),
                internalNote: `${allocationNote}\n${noteFor(0)}`,
                taxPercent: 0,
                tax2Percent: 0,
                discountPercent: 0,
            });
            await patchInvoice(created.id, {
                documentOverrides: {
                    v: 1,
                    reportLayout: 'combined',
                    combinedReport: snapshot,
                },
            });
            if (!splitOn) {
                onCreated(created.id);
                return;
            }
            const splitIds: string[] = [];
            const failed: string[] = [];
            for (const [index, row] of splitRows.entries()) {
                if (index === 0)
                    continue;
                try {
                    const part = await createInvoice({
                        clientId: row.clientId,
                        issueDate,
                        dueDate,
                        invoiceNumber: null,
                        currency,
                        billedAmount: row.amount,
                        serviceDescription: feeTitle.trim() || 'Fees for services under several projects',
                        clientNote: noteFor(index),
                        internalNote: `${allocationNote}\nTime and expenses are closed by the invoice of ${splitRows[0]!.name}.\n${noteFor(index)}`,
                        taxPercent: 0,
                        tax2Percent: 0,
                        discountPercent: 0,
                    });
                    await patchInvoice(part.id, {
                        documentOverrides: { v: 1, reportLayout: 'combined', combinedReport: snapshot },
                    });
                    splitIds.push(part.id);
                }
                catch (error: unknown) {
                    failed.push(`${row.name}: ${error instanceof Error ? error.message : 'ошибка'}`);
                }
            }
            if (failed.length)
                onError(`Счёт для ${splitRows[0]!.name} создан, но не все доли выставлены:\n${failed.join('\n')}\nСоздайте недостающие счета вручную на указанные суммы.`);
            onCreated(created.id, splitIds);
        }
        catch (error: unknown) {
            const raw = error instanceof Error ? error.message : 'Не удалось создать черновик.';
            const hint = isForbiddenError(error)
                ? (skipPartnerConfirmation
                    ? ' Сервер всё равно требует подтверждение партнёров.'
                    : ' Включите «Разовое исключение: этот счёт без всех подписей», чтобы создать счёт без подтверждения партнёров.')
                : '';
            onError(`${raw}${hint}`);
        }
        finally {
            setBusy(false);
        }
    };

    return (
        <section className="tt-inv-page__section tt-inv-combined">
            <div className="tt-inv-page__section-head">
                <h2 className="tt-inv-page__section-title">Сводный счёт</h2>
                <p className="tt-inv-page__section-desc">Один счёт плательщику за несколько проектов, в том числе чужих. Доля считается по часам табеля или делится поровну.</p>
            </div>
            <div className="tt-inv-dialog__grid tt-inv-dialog__grid--2">
                <div className="tt-inv-dialog__field">
                    <label id="tt-inv-combined-payer-lbl" className="tt-inv-dialog__label" htmlFor="tt-inv-combined-payer-btn">Плательщик</label>
                    <SearchableSelect<TimeManagerClientRow>
                        className="tsp-srch tt-inv-dialog-searchable"
                        buttonClassName="tsp-srch__btn tt-inv-dialog-searchable__btn"
                        buttonId="tt-inv-combined-payer-btn"
                        portalDropdown
                        portalZIndex={12050}
                        portalMinWidth={400}
                        placeholder={clients.length === 0 ? 'Клиенты загружаются…' : 'Выберите клиента'}
                        emptyListText="Нет клиентов"
                        noMatchText="Клиент не найден"
                        value={payerId}
                        items={clients}
                        getOptionValue={(client) => client.id}
                        getOptionLabel={(client) => client.name}
                        getSearchText={(client) => `${client.name} ${client.id}`.trim()}
                        onSelect={(client) => setPayerId(client.id)}
                        disabled={clients.length === 0}
                        aria-labelledby="tt-inv-combined-payer-lbl"
                    />
                </div>
                <div className="tt-inv-dialog__field">
                    <div className="tt-inv-combined__label-row">
                        <label id="tt-inv-combined-template-lbl" className="tt-inv-dialog__label" htmlFor="tt-inv-combined-template-btn">Шаблон</label>
                        {templateId ? (
                            <button type="button" className="tt-inv-combined__link" onClick={removeTemplate}>Удалить</button>
                        ) : null}
                    </div>
                    <SearchableSelect<{ id: string; name: string }>
                        className="tsp-srch tt-inv-dialog-searchable"
                        buttonClassName="tsp-srch__btn tt-inv-dialog-searchable__btn"
                        buttonId="tt-inv-combined-template-btn"
                        portalDropdown
                        portalZIndex={12050}
                        portalMinWidth={320}
                        placeholder="Без шаблона"
                        emptyListText="Нет шаблонов"
                        noMatchText="Шаблон не найден"
                        value={templateId}
                        items={templateChoices}
                        getOptionValue={(item) => item.id}
                        getOptionLabel={(item) => item.name}
                        getSearchText={(item) => item.name}
                        onSelect={(item) => applyTemplate(item.id)}
                        aria-labelledby="tt-inv-combined-template-lbl"
                    />
                </div>
            </div>
            {splitOn ? (
                <div className="tt-inv-combined__split" role="group" aria-labelledby="tt-inv-combined-split-lbl">
                    <div className="tt-inv-combined__pick-label">
                        <span id="tt-inv-combined-split-lbl" className="tt-inv-dialog__label">Разделить сумму между компаниями</span>
                        <button type="button" className="tt-inv-combined__link" onClick={() => setPayerPercents(null)} disabled={!payerPercents}>Поровну</button>
                    </div>
                    <ol className="tt-inv-combined__split-list">
                        {payerIds.map((clientId, index) => (
                            <li key={index}>
                                <span className="tt-inv-combined__split-no" aria-hidden>{index + 1}</span>
                                <div className="tt-inv-combined__split-who">
                                    {index === 0 ? (
                                        <span className="tt-inv-combined__split-main">
                                            {clientName.get(clientId) ?? 'Выберите плательщика выше'}
                                            <small>Плательщик · закрывает часы и расходы</small>
                                        </span>
                                    ) : (
                                        <SearchableSelect<TimeManagerClientRow>
                                            className="tsp-srch tt-inv-dialog-searchable"
                                            buttonClassName="tsp-srch__btn tt-inv-dialog-searchable__btn"
                                            portalDropdown
                                            portalZIndex={12050}
                                            portalMinWidth={320}
                                            placeholder="Выберите компанию"
                                            emptyListText="Нет клиентов"
                                            noMatchText="Клиент не найден"
                                            value={clientId}
                                            items={clients.filter((client) => client.id === clientId || !payerIds.includes(client.id))}
                                            getOptionValue={(client) => client.id}
                                            getOptionLabel={(client) => client.name}
                                            getSearchText={(client) => client.name}
                                            onSelect={(client) => setExtraPayer(index - 1, client.id)}
                                            aria-label={`Компания ${index + 1}`}
                                        />
                                    )}
                                </div>
                                <label className="tt-inv-combined__split-pct">
                                    <input
                                        className="tt-inv-dialog__control"
                                        inputMode="decimal"
                                        value={payerPercents ? (payerPercents[index] ?? '') : String(percentValues[index] ?? '')}
                                        onChange={(event) => setPayerPercent(index, event.target.value)}
                                        aria-label={`Доля компании ${index + 1}, %`}
                                    />
                                    <span aria-hidden>%</span>
                                </label>
                                <span className="tt-inv-combined__split-sum">
                                    {time.length + expenses.length > 0 ? `${currency} ${(payerAmounts[index] ?? 0).toFixed(2)}` : null}
                                </span>
                                {index > 0 ? (
                                    <button type="button" className="tt-inv-combined__split-del" aria-label={`Убрать компанию ${index + 1}`} onClick={() => removeExtraPayer(index - 1)}>×</button>
                                ) : <span className="tt-inv-combined__split-del" aria-hidden />}
                            </li>
                        ))}
                    </ol>
                    {splitProblem ? <p className="tt-inv-combined__split-error" role="alert">{splitProblem}</p> : null}
                    <p className="tt-inv-combined__pick-hint">
                        На каждую компанию — отдельный счёт на её долю с общим отчётом о времени. Часы и расходы закрываются счётом первого плательщика.
                    </p>
                </div>
            ) : null}
            <div className="tt-inv-combined__split-add">
                <button type="button" className="tt-inv-combined__link" onClick={addPayer} disabled={!payerId || payerIds.length >= MAX_SPLIT_PAYERS}>
                    + {splitOn ? 'Добавить компанию' : 'Разделить сумму между компаниями'}
                </button>
                {!payerId && !splitOn ? <span>Сначала выберите плательщика</span> : null}
            </div>
            <label className="tt-inv-dialog__field tt-inv-combined__block">
                <span className="tt-inv-dialog__label">Заголовок услуг</span>
                <textarea className="tt-inv-dialog__control tt-inv-combined__textarea" rows={3} value={feeTitle} onChange={(event) => setFeeTitle(event.target.value)} placeholder="Fees for services in the period… under the engagement agreement with…" />
            </label>
            <div className="tt-inv-combined__alloc" role="group" aria-label="Как распределить сумму">
                <button type="button" className={allocation === 'hours' ? 'is-on' : ''} onClick={() => setAllocation('hours')}>По наработанным часам</button>
                <button type="button" className={allocation === 'equal' ? 'is-on' : ''} onClick={() => setAllocation('equal')}>Поровну по проектам</button>
            </div>
            <div className="tt-inv-combined__alloc" role="group" aria-label="Как собрать отчёт">
                <button type="button" className={reportLayout === 'merged' ? 'is-on' : ''} onClick={() => setReportLayout('merged')}>Общая таблица</button>
                <button type="button" className={reportLayout === 'perProject' ? 'is-on' : ''} onClick={() => setReportLayout('perProject')}>Каждый проект на своей странице</button>
            </div>
            <div className="tt-inv-combined__pick">
                <div className="tt-inv-combined__pick-label">
                    <label className="tt-inv-dialog__label" htmlFor={projectSource === 'all' ? 'tt-inv-combined-project-search' : undefined}>Проекты, в том числе чужие</label>
                    {projectIds.length > 0 ? (
                        <button type="button" className="tt-inv-combined__link" onClick={() => setProjectIds([])}>Снять все</button>
                    ) : null}
                </div>
                <div className="tt-inv-combined__alloc tt-inv-combined__source" role="tablist" aria-label="Откуда брать проекты">
                    <button type="button" role="tab" aria-selected={projectSource === 'all'} className={projectSource === 'all' ? 'is-on' : ''} onClick={() => { setProjectSource('all'); setSuggestIndex(0); if (!query.trim()) setSuggestOpen(false); }}>Все</button>
                    <button type="button" role="tab" aria-selected={projectSource === 'confirmed'} className={projectSource === 'confirmed' ? 'is-on' : ''} onClick={() => { setProjectSource('confirmed'); setSuggestOpen(false); }}>Подтверждённые</button>
                </div>
                {projectSource === 'confirmed' ? (
                    <>
                        <input
                            type="search"
                            className="tt-inv-dialog__control tt-inv-combined__confirmed-search"
                            value={confirmedQuery}
                            onChange={(event) => setConfirmedQuery(event.target.value)}
                            placeholder="Найти проект, код или клиента"
                            aria-label="Поиск по подтверждённым проектам"
                            disabled={confirmedLoading || projects.length === 0}
                        />
                        <div className="tt-inv-combined__confirmed-tools">
                            <span>{confirmedProjects.filter((project) => projectIds.includes(project.id)).length} из {confirmedProjects.length}{confirmedQuery.trim() ? ` · найдено ${visibleConfirmed.length}` : ''}</span>
                            <button type="button" className="tt-inv-combined__link" onClick={() => applyConfirmedIds([...new Set([...projectIds, ...visibleConfirmed.map((project) => project.id)])])} disabled={visibleConfirmed.length === 0}>{confirmedQuery.trim() ? 'Выбрать найденные' : 'Выбрать все'}</button>
                            <button type="button" className="tt-inv-combined__link" onClick={() => applyConfirmedIds(projectIds.filter((id) => !confirmedPeriodByProject.has(id)))} disabled={!confirmedProjects.some((project) => projectIds.includes(project.id))}>Снять выбор</button>
                        </div>
                        <ul className="tt-inv-combined__confirmed">
                            {confirmedLoading || projects.length === 0 ? (
                                <li className="tt-inv-combined__suggest-empty">Проекты загружаются…</li>
                            ) : confirmedProjects.length === 0 ? (
                                <li className="tt-inv-combined__suggest-empty">Нет проектов с полным подтверждением партнёров</li>
                            ) : visibleConfirmed.length === 0 ? (
                                <li className="tt-inv-combined__suggest-empty">Ничего не найдено</li>
                            ) : visibleConfirmed.map((project) => {
                                const checked = projectIds.includes(project.id);
                                const period = confirmedPeriodByProject.get(project.id);
                                return (
                                    <li key={project.id} className={checked ? 'is-on' : ''}>
                                        <label>
                                            <input className="tt-inv-combined__check" type="checkbox" checked={checked} onChange={() => toggleConfirmed(project.id)} />
                                            <span>{projectTitle(project)}</span>
                                            <em>{[clientName.get(project.client_id) ?? 'Без клиента', period ? periodLabel(period.dateFrom, period.dateTo) : ''].filter(Boolean).join(' · ')}</em>
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                ) : (
                    <>
                        <div className="tt-inv-combined__suggest">
                            <input
                                id="tt-inv-combined-project-search"
                                className="tt-inv-dialog__control"
                                role="combobox"
                                aria-expanded={suggestOpen && query.trim().length > 0}
                                aria-autocomplete="list"
                                aria-controls="tt-inv-combined-project-suggest"
                                value={query}
                                placeholder={projects.length === 0 ? 'Проекты загружаются…' : 'Найти проект или клиента'}
                                disabled={projects.length === 0}
                                onChange={(event) => {
                                    setQuery(event.target.value);
                                    setSuggestOpen(true);
                                    setSuggestIndex(0);
                                }}
                                onFocus={() => setSuggestOpen(true)}
                                onBlur={() => setSuggestOpen(false)}
                                onKeyDown={onSuggestKeyDown}
                            />
                            {suggestOpen && query.trim() ? (
                                <ul id="tt-inv-combined-project-suggest" className="tt-inv-combined__suggest-list" role="listbox">
                                    {suggestions.length === 0 ? (
                                        <li className="tt-inv-combined__suggest-empty">Ничего не найдено</li>
                                    ) : suggestions.map((project, index) => (
                                        <li key={project.id} role="option" aria-selected={index === suggestIndex}>
                                            <button
                                                type="button"
                                                className={index === suggestIndex ? 'is-on' : ''}
                                                onMouseDown={(event) => event.preventDefault()}
                                                onClick={() => addProject(project.id)}
                                                onMouseEnter={() => setSuggestIndex(index)}
                                            >
                                                <span>{projectTitle(project)}</span>
                                                <em>{clientName.get(project.client_id) ?? 'Без клиента'}</em>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                        </div>
                        {selectedProjects.length > 0 ? (
                            <ul className="tt-inv-combined__chips">
                                {selectedProjects.map((project) => (
                                    <li key={project.id}>
                                        <span>{projectTitle(project)}</span>
                                        <small>{clientName.get(project.client_id) ?? 'Без клиента'}</small>
                                        <button type="button" aria-label={`Убрать ${projectTitle(project)}`} onClick={() => removeProject(project.id)}>×</button>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="tt-inv-combined__pick-hint">Начните вводить название — проект добавится из подсказки.</p>
                        )}
                    </>
                )}
            </div>
            <div className="tt-inv-dialog__grid tt-inv-dialog__grid--2 tt-inv-combined__block">
                <div className="tt-inv-dialog__field">
                    <span className="tt-inv-dialog__label">С</span>
                    <DatePicker className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={from} max={to || undefined} onChange={setFrom} portal portalZIndex={12100} showChevron />
                </div>
                <div className="tt-inv-dialog__field">
                    <span className="tt-inv-dialog__label">По</span>
                    <DatePicker className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={to} min={from || undefined} onChange={setTo} portal portalZIndex={12100} showChevron />
                </div>
                <div className="tt-inv-date-row tt-inv-date-row--span">
                    <div className="tt-inv-dialog__field">
                        <span className="tt-inv-dialog__label">Дата счёта</span>
                        <DatePicker className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={issueDate} max={dueDate || undefined} onChange={setIssueDate} portal portalZIndex={12100} showChevron />
                    </div>
                    <InvoiceDueDayCalculator issueDate={issueDate} dueDate={dueDate} onDueDateChange={setDueDate} />
                    <div className="tt-inv-dialog__field">
                        <span className="tt-inv-dialog__label">Срок оплаты</span>
                        <DatePicker className="tt-inv-dialog-dp" buttonClassName="tt-inv-dialog-dp-btn" value={dueDate} min={issueDate || undefined} onChange={setDueDate} portal portalZIndex={12100} showChevron />
                    </div>
                </div>
            </div>
            <label className="tt-inv-dialog__field tt-inv-combined__block">
                <span className="tt-inv-dialog__label">Номер</span>
                <input className="tt-inv-dialog__control" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Пусто — номер назначит система" />
                {splitOn ? <span className="tt-inv-combined__pick-hint">Номер — для счёта первого плательщика, остальным система назначит свои.</span> : null}
            </label>
            {loadNote ? <p className="tt-inv-page__section-desc" role="status">{loadNote}</p> : null}
            {!payerId ? <p className="tt-inv-page__section-desc">Сначала выберите плательщика вверху формы.</p> : null}
            {shares.length > 0 && time.length + expenses.length > 0 ? (
                <table className="tt-inv-combined__table">
                    <caption>Распределение: {allocation === 'equal' ? 'поровну' : 'по часам проекта'} · {currency}</caption>
                    <thead>
                        <tr>
                            <th>Проект</th>
                            <th>%</th>
                            <th>Услуги</th>
                            <th>Расходы</th>
                            <th>К счёту</th>
                        </tr>
                    </thead>
                    <tbody>
                        {shares.map((share) => (
                            <tr key={share.projectId}>
                                <td>{share.projectName}<br /><small>{share.clientName}</small></td>
                                <td>{share.percent.toFixed(2)}%</td>
                                <td>{share.fees.toFixed(2)}</td>
                                <td>{share.expenses.toFixed(2)}</td>
                                <td>{share.total.toFixed(2)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr>
                            <td>Итого · {totalHours.toFixed(2)} ч</td>
                            <td>100%</td>
                            <td>{totalFees.toFixed(2)}</td>
                            <td>{totalExp.toFixed(2)}</td>
                            <td>{(totalFees + totalExp).toFixed(2)}</td>
                        </tr>
                    </tfoot>
                </table>
            ) : null}
            <div className="tt-inv-dialog__field tt-inv-combined__block">
                <label className="tt-ios-toggle-row">
                    <span className="tt-ios-toggle-row__text">Разовое исключение: этот счёт без всех подписей</span>
                    <span className="tt-ios-toggle">
                        <input
                            type="checkbox"
                            className="tt-ios-toggle__input"
                            checked={skipPartnerConfirmation}
                            onChange={(event) => setSkipPartnerConfirmation(event.target.checked)}
                            disabled={busy}
                            aria-describedby="tt-inv-combined-skip-partner-hint"
                        />
                        <span className="tt-ios-toggle__slider" aria-hidden />
                    </span>
                </label>
                <p id="tt-inv-combined-skip-partner-hint" className="tt-inv-page__section-desc" style={{ marginTop: '0.35rem' }}>
                    Не меняет настройки проектов. Можно создать сводный счёт по выбранным часам, даже если партнёры ещё не подписали отчёты.
                </p>
            </div>
            <div className="tt-inv-combined__actions">
                <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={() => void loadLines()} disabled={loading}>{loading ? 'Загрузка…' : 'Загрузить часы'}</button>
                <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={() => setPreview(true)} disabled={time.length + expenses.length === 0}>Предпросмотр</button>
                <button type="button" className="tt-reports__btn tt-reports__btn--accent" onClick={() => void createDraft()} disabled={busy || !payerId || time.length + expenses.length === 0 || Boolean(splitProblem)}>{busy ? 'Создание…' : splitOn ? `Создать ${payerIds.length} ${payerIds.length < 5 ? 'черновика' : 'черновиков'}` : 'Создать черновик'}</button>
            </div>
            <div className="tt-inv-combined__template">
                <label className="tt-inv-dialog__field">
                    <span className="tt-inv-dialog__label">Сохранить как шаблон</span>
                    <input className="tt-inv-dialog__control" value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="Имя для следующих счетов" />
                </label>
                <button type="button" className="tt-reports__btn tt-reports__btn--outline" onClick={persistTemplate}>Сохранить</button>
            </div>
            {preview ? (
                <CombinedInvoiceDocument
                    feeTitle={feeTitle}
                    layout={reportLayout}
                    payerName={clientName.get(payerId) ?? '—'}
                    from={from}
                    to={to}
                    currency={currency}
                    projects={selectedProjects}
                    time={time}
                    expenses={expenses}
                    shares={shares}
                    users={users}
                    totalHours={totalHours}
                    totalFees={totalFees}
                    totalExp={totalExp}
                    onClose={() => setPreview(false)}
                />
            ) : null}
        </section>
    );
}
