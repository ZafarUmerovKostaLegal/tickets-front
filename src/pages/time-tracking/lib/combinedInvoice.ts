import type { InvoiceLineDto, TimeManagerClientProjectRow, UnbilledExpenseEntryDto, UnbilledTimeEntryDto } from '@entities/time-tracking';
import { fetchExpenseById } from '@entities/expenses/model/expensesApi';
import { asExpenseNumber } from '@entities/expenses/model/coerceExpense';
import { fetchTimeEntry } from '@entities/time-tracking/api/domains/timeEntries';
import { listProjectTasksCached } from '@entities/time-tracking/lib/projectTasksCache';
import { resolveReportEmployeeInitials } from '@entities/time-tracking/lib/reportEmployeeInitials';
import { parseTimeEntryDescription } from '@entities/time-tracking/lib/timesheetTimerPersist';

export type CombinedAllocation = 'hours' | 'equal';

export type CombinedInvoiceTemplate = {
    id: string;
    name: string;
    payerClientId: string;
    projectIds: string[];
    allocation: CombinedAllocation;
    feeTitle: string;
    splitPayers?: CombinedPayerShare[];
};

export type CombinedPayerShare = {
    clientId: string;
    percent: number;
};

export const MAX_SPLIT_PAYERS = 6;

export type CombinedTimeLine = UnbilledTimeEntryDto & { projectId: string };
export type CombinedExpenseLine = UnbilledExpenseEntryDto & { projectId: string };

export type CombinedShare = {
    projectId: string;
    projectName: string;
    clientName: string;
    percent: number;
    fees: number;
    expenses: number;
    total: number;
};

const STORAGE_KEY = 'kl-combined-invoice-templates-v1';

export function loadCombinedInvoiceTemplates(): CombinedInvoiceTemplate[] {
    if (typeof localStorage === 'undefined')
        return [];
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return [];
        const parsed = JSON.parse(raw) as CombinedInvoiceTemplate[];
        return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string') : [];
    }
    catch {
        return [];
    }
}

export function saveCombinedInvoiceTemplates(items: CombinedInvoiceTemplate[]): void {
    if (typeof localStorage === 'undefined')
        return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function roundMoney2(value: number): number {
    return Math.round(value * 100) / 100;
}

export function equalPayerPercents(count: number): number[] {
    const n = Math.max(1, Math.floor(count));
    const base = Math.floor(10000 / n) / 100;
    return Array.from({ length: n }, (_, index) => (index === n - 1 ? roundMoney2(100 - base * (n - 1)) : base));
}

export function splitAmountByPercents(total: number, percents: readonly number[]): number[] {
    const cents = Math.round(total * 100);
    const sum = percents.reduce((acc, value) => acc + value, 0);
    if (!percents.length || sum <= 0)
        return [];
    const parts = percents.map((value) => Math.floor((cents * value) / sum));
    let rest = cents - parts.reduce((acc, value) => acc + value, 0);
    for (let index = parts.length - 1; rest > 0; index = (index - 1 + parts.length) % parts.length) {
        parts[index]! += 1;
        rest -= 1;
    }
    return parts.map((value) => value / 100);
}

export function payerSplitProblem(payers: readonly CombinedPayerShare[]): string | null {
    if (payers.some((payer) => !payer.clientId))
        return 'Выберите компанию в каждой строке.';
    if (new Set(payers.map((payer) => payer.clientId)).size !== payers.length)
        return 'Одна компания выбрана дважды.';
    if (payers.some((payer) => !Number.isFinite(payer.percent) || payer.percent <= 0))
        return 'Доля каждой компании должна быть больше 0%.';
    const sum = payers.reduce((acc, payer) => acc + payer.percent, 0);
    if (Math.abs(sum - 100) > 0.011)
        return `Сумма долей ${roundMoney2(sum)}% — должно быть 100%.`;
    return null;
}

export function formatPayerSplitNote(input: {
    payers: ReadonlyArray<{ name: string; percent: number; amount: number }>;
    index: number;
    total: number;
    currency: string;
}): string {
    const own = input.payers[input.index];
    const lines = [
        `Split invoice ${input.index + 1} of ${input.payers.length}: ${own ? `${own.percent.toFixed(2)}% of the total ${input.currency} ${input.total.toFixed(2)}` : ''}`.trim(),
        ...input.payers.map((payer, index) => `${index + 1}. ${payer.name}: ${payer.percent.toFixed(2)}% · ${input.currency} ${payer.amount.toFixed(2)}`),
    ];
    return lines.join('\n');
}

export function combinedExpenseAmount(
    line: { equivalentAmount: number; amountUzs?: number | null },
    currency: string,
): number {
    const cur = (currency || '').trim().toUpperCase();
    if (cur === 'UZS') {
        const uzs = Number(line.amountUzs);
        if (Number.isFinite(uzs) && uzs > 0)
            return roundMoney2(uzs);
    }
    const usd = Number(line.equivalentAmount);
    return Number.isFinite(usd) ? usd : 0;
}

export async function withProjectCurrencyExpenseAmounts(
    lines: CombinedExpenseLine[],
    currency: string,
): Promise<CombinedExpenseLine[]> {
    if ((currency || '').trim().toUpperCase() !== 'UZS')
        return lines;
    return Promise.all(lines.map(async (line) => {
        if (Number(line.amountUzs) > 0)
            return line;
        try {
            const req = await fetchExpenseById(line.id);
            const uzs = asExpenseNumber(req.amountUzs);
            if (uzs > 0)
                return { ...line, amountUzs: uzs, exchangeRate: asExpenseNumber(req.exchangeRate) };
        }
        catch {
        }
        return line;
    }));
}

export function buildCombinedShares(
    projects: TimeManagerClientProjectRow[],
    clientNameById: ReadonlyMap<string, string>,
    time: CombinedTimeLine[],
    expenses: CombinedExpenseLine[],
    allocation: CombinedAllocation,
    currency = 'USD',
): CombinedShare[] {
    const fees = new Map<string, number>();
    const exp = new Map<string, number>();
    for (const line of time)
        fees.set(line.projectId, (fees.get(line.projectId) ?? 0) + line.billableAmount);
    for (const line of expenses)
        exp.set(line.projectId, (exp.get(line.projectId) ?? 0) + combinedExpenseAmount(line, currency));
    const totalFees = [...fees.values()].reduce((sum, value) => sum + value, 0);
    const totalExp = [...exp.values()].reduce((sum, value) => sum + value, 0);
    const count = Math.max(projects.length, 1);
    return projects.map((project) => {
        const ownFees = fees.get(project.id) ?? 0;
        const ownExp = exp.get(project.id) ?? 0;
        const percent = allocation === 'equal'
            ? 100 / count
            : (totalFees > 0 ? (ownFees / totalFees) * 100 : 100 / count);
        const shareFees = allocation === 'equal' ? totalFees / count : ownFees;
        const shareExp = allocation === 'equal' ? totalExp / count : ownExp;
        return {
            projectId: project.id,
            projectName: project.name,
            clientName: clientNameById.get(project.client_id) ?? '',
            percent,
            fees: shareFees,
            expenses: shareExp,
            total: shareFees + shareExp,
        };
    });
}

export type CombinedReportLayout = 'merged' | 'perProject';

export type CombinedReportLine = {
    date: string;
    user: string;
    initials?: string;
    task?: string;
    description: string;
    hours: number;
    rate?: number;
    amount: number;
    /** Fixed price per entry (My Mehnat registrations): shown in its own table, rate = price per entry. */
    flatFee?: boolean;
};

export function isFlatFeeLine(line: Pick<CombinedReportLine, 'flatFee' | 'task'>): boolean {
    return Boolean(line.flatFee) || /mehnat/i.test(line.task ?? '');
}

/** Rate actually charged on one line: the hourly rate, or the price of one entry for fixed-price tasks. */
export function combinedLineRate(line: CombinedReportLine): number {
    if (isFlatFeeLine(line))
        return line.amount;
    if (line.rate != null && Number.isFinite(line.rate) && line.rate > 0)
        return line.rate;
    return line.hours > 0 ? line.amount / line.hours : 0;
}

function sortLines(lines: CombinedReportLine[]): CombinedReportLine[] {
    return [...lines].sort((a, b) => a.date.localeCompare(b.date)
        || (a.initials || a.user).localeCompare(b.initials || b.user));
}

export function hourlyLines(lines: readonly CombinedReportLine[]): CombinedReportLine[] {
    return sortLines(lines.filter((line) => !isFlatFeeLine(line)));
}

export function flatFeeLines(lines: readonly CombinedReportLine[]): CombinedReportLine[] {
    return sortLines(lines.filter(isFlatFeeLine));
}

/** Title of the fixed-price table: the task name when all entries share it ("My Mehnat"). */
export function flatFeeTableTitle(lines: readonly CombinedReportLine[]): string {
    const tasks = [...new Set(lines.map((line) => (line.task ?? '').trim()).filter(Boolean))];
    if (tasks.length === 1 && /mehnat/i.test(tasks[0]!))
        return 'My Mehnat';
    return tasks.length === 1 ? tasks[0]! : 'Fixed-fee services';
}

function noteFromTimeDescription(raw: string | null | undefined): string {
    const { taskLine, notes } = parseTimeEntryDescription(raw);
    if (notes.trim())
        return notes.trim();
    return (raw ?? '').trim() || taskLine.trim();
}

export function combinedTimeTaskAndNotes(
    raw: string | null | undefined,
    taskName?: string | null,
): { task: string; description: string } {
    const linked = (taskName ?? '').trim();
    const note = noteFromTimeDescription(raw);
    if (linked) {
        const description = note.toLowerCase() === linked.toLowerCase() ? note : (note || '—');
        return { task: linked, description: description || '—' };
    }
    const { taskLine, notes } = parseTimeEntryDescription(raw);
    if (notes.trim())
        return { task: '', description: notes.trim() };
    return { task: '', description: (raw ?? '').trim() || taskLine.trim() || '—' };
}

export type LinkedTimeTaskHint = {
    workDate: string;
    hours: number;
    description: string | null;
    taskName: string;
};

function normTaskNote(raw: string | null | undefined): string {
    return noteFromTimeDescription(raw).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function applyLinkedTaskNames(
    report: CombinedReportSnapshot,
    hints: readonly LinkedTimeTaskHint[],
): CombinedReportSnapshot {
    if (!hints.length)
        return report;
    const used = new Set<number>();
    let changed = false;
    const projects = report.projects.map((project) => ({
        ...project,
        lines: project.lines.map((line) => {
            const lineDate = line.date.slice(0, 10);
            const lineNote = normTaskNote(line.description);
            let best = -1;
            let bestScore = 0;
            hints.forEach((hint, index) => {
                if (used.has(index))
                    return;
                if (hint.workDate.slice(0, 10) !== lineDate)
                    return;
                if (Math.abs(hint.hours - line.hours) > 0.02)
                    return;
                const hintNote = normTaskNote(hint.description);
                const notesMatch = Boolean(
                    hintNote && lineNote && (hintNote === lineNote || hintNote.includes(lineNote) || lineNote.includes(hintNote)),
                );
                if (!notesMatch)
                    return;
                const score = hintNote === lineNote ? 2 : 1;
                if (score > bestScore) {
                    bestScore = score;
                    best = index;
                }
            });
            if (best < 0)
                return line;
            used.add(best);
            const task = hints[best]!.taskName.trim();
            if (!task || task === (line.task ?? '').trim())
                return line;
            changed = true;
            return { ...line, task };
        }),
    }));
    return changed ? { ...report, projects } : report;
}

export type CombinedProjectSummaryRow = {
    initials: string;
    name: string;
    title: string;
    hours: number;
    rate: number;
    amount: number;
    /** Fixed-price entries in this row (hours are then 0 and rate is the price of one entry). */
    entries?: number;
};

const roundRate = (n: number) => Math.round(n * 100) / 100;

/**
 * One row per person and rate: somebody billed at two rates gets two rows, fixed-price entries
 * get their own row with the entry price as the rate — never an average of different rates.
 */
export function summaryRowsFromLines(
    lines: readonly CombinedReportLine[],
    titleOf: (line: CombinedReportLine) => string,
): CombinedProjectSummaryRow[] {
    const rows = new Map<string, CombinedProjectSummaryRow>();
    for (const line of lines) {
        const flat = isFlatFeeLine(line);
        const rate = roundRate(combinedLineRate(line));
        const key = `${line.initials || ''}|${line.user}|${flat ? 'flat' : 'hour'}|${rate}`;
        const row = rows.get(key) ?? {
            initials: line.initials || line.user,
            name: line.user,
            title: titleOf(line),
            hours: 0,
            rate,
            amount: 0,
            ...(flat ? { entries: 0 } : {}),
        };
        if (flat)
            row.entries = (row.entries ?? 0) + 1;
        else
            row.hours += line.hours;
        row.amount += line.amount;
        rows.set(key, row);
    }
    const personOrder = new Map<string, number>();
    for (const row of rows.values()) {
        if (!personOrder.has(row.name))
            personOrder.set(row.name, personOrder.size);
    }
    return [...rows.values()].sort((a, b) => (personOrder.get(a.name) ?? 0) - (personOrder.get(b.name) ?? 0)
        || (a.entries != null ? 1 : 0) - (b.entries != null ? 1 : 0)
        || b.rate - a.rate);
}

export function summaryRowHoursText(row: CombinedProjectSummaryRow, formatHours: (n: number) => string): string {
    return row.entries != null ? `${row.entries} × entry` : formatHours(row.hours);
}

export type CombinedReportSnapshot = {
    feeTitle: string;
    currency: string;
    layout?: CombinedReportLayout;
    projects: Array<{ name: string; pageTitle?: string; lines: CombinedReportLine[]; summary?: CombinedProjectSummaryRow[] }>;
    people: CombinedProjectSummaryRow[];
    expenses: Array<{ description: string; date: string; amount: number; projectName?: string }>;
    shares: Array<{ name: string; percent: number; expenses?: number; total: number }>;
    totalHours: number;
    totalFees: number;
    totalExpenses: number;
};

function initialsOf(name: string, stored: string | null | undefined): string {
    return resolveReportEmployeeInitials({ stored, displayName: name }) || '—';
}

function nameKey(value: string): string {
    return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

export function applyStoredUserInitials(
    report: CombinedReportSnapshot,
    users: ReadonlyArray<{ display_name?: string | null; email?: string | null; initials?: string | null }>,
): CombinedReportSnapshot {
    const byName = new Map<string, string>();
    for (const user of users) {
        const stored = resolveReportEmployeeInitials({
            stored: user.initials,
            displayName: user.display_name,
            email: user.email,
        });
        const saved = (user.initials ?? '').trim();
        if (!saved || !stored)
            continue;
        const name = user.display_name?.trim();
        if (name)
            byName.set(nameKey(name), stored);
    }
    if (byName.size === 0)
        return report;
    const codeFor = (name: string, current: string | undefined) => byName.get(nameKey(name)) ?? current;
    let changed = false;
    const projects = report.projects.map((project) => ({
        ...project,
        lines: project.lines.map((line) => {
            const initials = codeFor(line.user, line.initials);
            if (initials === line.initials)
                return line;
            changed = true;
            return { ...line, initials };
        }),
    }));
    const people = report.people.map((person) => {
        const initials = codeFor(person.name, person.initials);
        if (initials === person.initials)
            return person;
        changed = true;
        return { ...person, initials: initials || person.initials };
    });
    return changed ? { ...report, projects, people } : report;
}

export function buildCombinedReportSnapshot(input: {
    feeTitle: string;
    currency: string;
    layout?: CombinedReportLayout;
    projects: TimeManagerClientProjectRow[];
    time: CombinedTimeLine[];
    expenses: CombinedExpenseLine[];
    shares: CombinedShare[];
    users: Array<{ id: number; display_name?: string | null; email?: string | null; position?: string | null; initials?: string | null }>;
    totalHours: number;
    totalFees: number;
    totalExpenses: number;
}): CombinedReportSnapshot {
    const userById = new Map(input.users.map((user) => [user.id, user]));
    const titleByName = new Map<string, string>();
    const projects = input.projects.flatMap((project) => {
        const lines = input.time.filter((line) => line.projectId === project.id);
        if (lines.length === 0)
            return [];
        return [{
            name: project.name,
            lines: lines.map((line): CombinedReportLine => {
                const user = userById.get(line.authUserId);
                const name = user?.display_name?.trim() || user?.email?.trim() || String(line.authUserId);
                titleByName.set(name, user?.position?.trim() || '—');
                const split = combinedTimeTaskAndNotes(line.description, line.taskName);
                const hours = line.billableHours ?? line.hours;
                const amount = line.billableAmount;
                const flat = Boolean(line.flatFee) || /mehnat/i.test(split.task);
                return {
                    date: line.workDate.slice(0, 10),
                    user: name,
                    initials: initialsOf(name, user?.initials),
                    task: split.task,
                    description: split.description,
                    hours,
                    rate: flat ? amount : (hours > 0 ? amount / hours : 0),
                    amount,
                    ...(flat ? { flatFee: true } : {}),
                };
            }),
        }];
    });
    return {
        feeTitle: input.feeTitle.trim() || 'Fees for services',
        currency: input.currency || 'USD',
        layout: input.layout === 'perProject' ? 'perProject' : 'merged',
        projects,
        people: summaryRowsFromLines(projects.flatMap((project) => project.lines), (line) => titleByName.get(line.user) || '—'),
        expenses: input.expenses.map((line) => ({
            description: line.description?.trim() || '—',
            date: line.expenseDate.slice(0, 10),
            amount: combinedExpenseAmount(line, input.currency),
            projectName: input.projects.find((project) => project.id === line.projectId)?.name ?? '',
        })),
        shares: input.shares.map((share) => ({
            name: share.projectName,
            percent: share.percent,
            expenses: share.expenses,
            total: share.total,
        })),
        totalHours: input.totalHours,
        totalFees: input.totalFees,
        totalExpenses: input.totalExpenses,
    };
}

export function projectExpenseIndexes(report: CombinedReportSnapshot, projectIndex: number): number[] {
    const expenses = report.expenses ?? [];
    const name = (report.projects[projectIndex]?.name ?? '').trim();
    const tagged = expenses.some((line) => (line.projectName ?? '').trim().length > 0);
    if (tagged) {
        return expenses.flatMap((line, index) => (
            (line.projectName ?? '').trim() === name ? [index] : []
        ));
    }
    if (report.projects.length <= 1 || projectIndex === report.projects.length - 1)
        return expenses.map((_, index) => index);
    return [];
}

export function projectSummaryRows(report: CombinedReportSnapshot, projectIndex: number): CombinedProjectSummaryRow[] {
    const project = report.projects[projectIndex];
    if (!project)
        return [];
    if (project.summary && project.summary.length > 0 && !isAveragedSummary(project.summary, project.lines))
        return project.summary;
    return summaryRowsFromLines(project.lines, (line) => personTitle(report, line));
}

function personTitle(report: CombinedReportSnapshot, line: CombinedReportLine): string {
    return report.people.find((person) => person.initials === line.initials || person.name === line.user)?.title || '—';
}

/**
 * Snapshots saved before rates were split kept one row per person with an averaged rate
 * (e.g. 1 455 952.38 for 1 500 000 per hour plus a 230 000 registration). Such rows are rebuilt;
 * rows somebody edited by hand (their sums no longer match the lines) are kept as they are.
 */
function isAveragedSummary(rows: readonly CombinedProjectSummaryRow[], lines: readonly CombinedReportLine[]): boolean {
    if (rows.some((row) => row.entries != null))
        return false;
    const names = rows.map((row) => row.name);
    if (new Set(names).size !== names.length)
        return false;
    const split = summaryRowsFromLines(lines, () => '');
    if (split.length <= rows.length)
        return false;
    return rows.every((row) => {
        const own = lines.filter((line) => line.user === row.name);
        const amount = own.reduce((sum, line) => sum + line.amount, 0);
        const hours = own.reduce((sum, line) => sum + line.hours, 0);
        return own.length > 0 && Math.abs(amount - row.amount) < 0.5 && Math.abs(hours - row.hours) < 0.01;
    });
}

/** People table of the merged layout, with old averaged snapshots split by rate. */
export function combinedPeopleRows(report: CombinedReportSnapshot): CombinedProjectSummaryRow[] {
    const lines = report.projects.flatMap((project) => project.lines);
    if (!isAveragedSummary(report.people, lines))
        return report.people;
    return summaryRowsFromLines(lines, (line) => personTitle(report, line));
}

export function patchCombinedPeople(
    report: CombinedReportSnapshot,
    rowIndex: number,
    patch: Partial<CombinedProjectSummaryRow>,
): CombinedReportSnapshot {
    return {
        ...report,
        people: combinedPeopleRows(report).map((row, index) => (index === rowIndex ? { ...row, ...patch } : row)),
    };
}

export function patchProjectSummary(
    report: CombinedReportSnapshot,
    projectIndex: number,
    rowIndex: number,
    patch: Partial<CombinedProjectSummaryRow>,
): CombinedReportSnapshot {
    const rows = projectSummaryRows(report, projectIndex).map((row, index) => {
        if (index !== rowIndex)
            return row;
        const next = { ...row, ...patch };
        if ((patch.hours != null || patch.rate != null) && patch.amount == null)
            next.amount = (next.entries ?? next.hours) * next.rate;
        return next;
    });
    return {
        ...report,
        projects: report.projects.map((project, index) => (
            index === projectIndex ? { ...project, summary: rows } : project
        )),
    };
}

/** Hourly lines of every project (fixed-price entries go to their own table). */
export function combinedReportDetailLines(snapshot: CombinedReportSnapshot): CombinedReportLine[] {
    return hourlyLines(snapshot.projects.flatMap((project) => project.lines));
}

export function combinedReportFlatLines(snapshot: CombinedReportSnapshot): CombinedReportLine[] {
    return flatFeeLines(snapshot.projects.flatMap((project) => project.lines));
}

export function applyCombinedExpenseAmounts(
    report: CombinedReportSnapshot,
    amounts: readonly number[],
): CombinedReportSnapshot {
    if ((report.currency || '').trim().toUpperCase() !== 'UZS')
        return report;
    if (!report.expenses?.length || amounts.length !== report.expenses.length)
        return report;
    const snap = report.expenses.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
    const nextTotal = roundMoney2(amounts.reduce((sum, value) => sum + (Number(value) || 0), 0));
    if (!(nextTotal > snap * 10 && snap < 100_000 && nextTotal > 0))
        return report;
    const expenses = report.expenses.map((line, index) => ({
        ...line,
        amount: roundMoney2(Number(amounts[index]) || 0),
    }));
    const shares = report.shares.map((share) => {
        const oldExp = Number(share.expenses ?? 0);
        const fees = Number(share.total) - oldExp;
        const nextExp = report.shares.length === 1
            ? nextTotal
            : (snap > 0 ? nextTotal * (oldExp / snap) : nextTotal / report.shares.length);
        const expensesRounded = roundMoney2(nextExp);
        return { ...share, expenses: expensesRounded, total: roundMoney2(fees + expensesRounded) };
    });
    return { ...report, expenses, shares, totalExpenses: nextTotal };
}

export async function alignCombinedReportToProjectCurrency(
    report: CombinedReportSnapshot,
    lines: readonly InvoiceLineDto[],
): Promise<CombinedReportSnapshot> {
    const cur = (report.currency || '').trim().toUpperCase();
    if (cur !== 'UZS' || !report.expenses?.length)
        return report;
    const expenseLines = lines
        .filter((line) => (line.lineKind ?? '').toLowerCase() === 'expense')
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder);
    if (expenseLines.length !== report.expenses.length)
        return report;
    const amounts = await Promise.all(expenseLines.map(async (line, index) => {
        const billed = Number(line.lineTotal);
        const snap = Number(report.expenses[index]?.amount) || 0;
        const billedInSums = Number.isFinite(billed) && billed > snap * 10 && billed >= 1000;
        if (!billedInSums) {
            const id = (line.expenseRequestId ?? '').trim();
            if (id) {
                try {
                    const req = await fetchExpenseById(id);
                    const uzs = asExpenseNumber(req.amountUzs);
                    if (uzs > 0)
                        return roundMoney2(uzs);
                }
                catch {
                }
            }
        }
        return Number.isFinite(billed) ? roundMoney2(billed) : snap;
    }));
    return applyCombinedExpenseAmounts(report, amounts);
}

export function isCombinedReportSnapshot(raw: unknown): raw is CombinedReportSnapshot {
    if (!raw || typeof raw !== 'object')
        return false;
    const o = raw as Record<string, unknown>;
    return typeof o.feeTitle === 'string'
        && typeof o.currency === 'string'
        && Array.isArray(o.projects)
        && Array.isArray(o.people)
        && Array.isArray(o.shares);
}

export async function linkedTaskHintsForInvoiceLines(
    lines: readonly InvoiceLineDto[],
    clientId: string,
    projectId: string,
): Promise<LinkedTimeTaskHint[]> {
    const timeLines = lines.filter((line) => (line.lineKind ?? '').toLowerCase() === 'time' && line.timeEntryId);
    if (!timeLines.length)
        return [];
    const tasks = clientId.trim() && projectId.trim()
        ? await listProjectTasksCached(clientId, projectId).catch(() => [])
        : [];
    const nameById = new Map(tasks.map((task) => [task.id, task.name.trim()] as const));
    const hints: LinkedTimeTaskHint[] = [];
    await Promise.all(timeLines.map(async (line) => {
        let taskName = (line.timeEntryTaskName ?? '').trim();
        let description = line.description;
        let workDate = (line.timeEntryWorkDate ?? '').slice(0, 10);
        const hours = Number(line.quantity);
        const taskLooksLikeNote = Boolean(taskName) && normTaskNote(description) === taskName.trim().toLowerCase();
        if ((!taskName || taskLooksLikeNote) && line.timeAuthorAuthUserId != null && line.timeEntryId) {
            const entry = await fetchTimeEntry(line.timeAuthorAuthUserId, line.timeEntryId).catch(() => null);
            const fromMap = entry?.task_id ? (nameById.get(entry.task_id) ?? '') : '';
            const fromEntry = (entry?.taskName ?? entry?.task_name ?? '').trim();
            const linked = fromMap || (fromEntry && fromEntry.toLowerCase() !== normTaskNote(entry?.description) ? fromEntry : '');
            if (linked)
                taskName = linked;
            if (entry?.description)
                description = entry.description;
            const entryDate = (entry?.work_date ?? '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(entryDate))
                workDate = entryDate;
        }
        if (!taskName || !/^\d{4}-\d{2}-\d{2}$/.test(workDate) || !Number.isFinite(hours))
            return;
        hints.push({ workDate, hours, description, taskName });
    }));
    return hints;
}

export function formatCombinedShareNote(shares: CombinedShare[]): string {
    const lines = [
        'Shared amounts',
        ...shares.map((share) => {
            const client = share.clientName ? ` (${share.clientName})` : '';
            return `${share.projectName}${client}: ${share.percent.toFixed(2)}% · fees ${share.fees.toFixed(2)} · expenses ${share.expenses.toFixed(2)} · TO BE INVOICED ${share.total.toFixed(2)}`;
        }),
    ];
    return lines.join('\n');
}
