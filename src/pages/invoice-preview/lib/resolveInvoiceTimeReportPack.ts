import type { InvoicePreviewSessionV1 } from '@entities/time-tracking/model/invoicePreviewSession';
import {
    fetchReportsUsersForFilter,
    fetchTimeEntry,
    fetchUnbilledExpenses,
    fetchUnbilledTimeEntries,
    getInvoice,
    isForbiddenError,
    listProjectTasksCached,
    listTimeTrackingUsers,
    type InvoiceLineDto,
    type TimeEntryRow,
    type TimeTrackingUserRow,
    type UnbilledExpenseEntryDto,
    type UnbilledTimeEntryDto,
    type HourlyRateRow,
    listHourlyRates,
    pickEffectiveBillableRateForProject,
    parseHourlyRateAmount,
} from '@entities/time-tracking';
import { getUsers, type User } from '@entities/user';
import { resolveReportEmployeeInitials } from '@entities/time-tracking/lib/reportEmployeeInitials';
import { parseTimeEntryDescription } from '@entities/time-tracking/lib/timesheetTimerPersist';
import { fetchAllTimeReportPagesForGroup, type TimeRowProjects } from '@entities/time-tracking/api/domains/reports';
import { fetchExpenseById, fetchExpenses } from '@entities/expenses/model/expensesApi';
import { asExpenseNumber } from '@entities/expenses/model/coerceExpense';
import { roundMoney2 } from '@entities/expenses/model/expenseCurrency';
import type { InvoiceCoverLetterModel } from './invoiceCoverLetterModel';
import { lockedExpenseUsdAmount } from './lockedExpenseUsdAmount';
import {
    buildProjectTaskNameByIdMap,
    resolveInvoiceTimeReportTaskLabel,
} from './resolveInvoiceTimeReportTaskLabel';
import { packCurrencyCode } from './invoicePreviewPackShared';
import {
    formatTimeReportDateDisplay,
    localizeTimeReportTaskLabel,
} from './invoiceTimeReportI18n';
import { normalizeCoverLanguage } from './invoiceCoverLetterI18n';
import {
    emptyInvoiceTimeReportPack,
    finalizeDetailSlots,
    formatTimeReportAmount,
    formatTimeReportHours,
    sumRoundedTimeReportHours,
    isMyMehnatTimeReportRow,
    orderTimeReportSummarySlots,
    parseTimeReportAmountDisplay,
    summaryRowsForOfficialRates,
    trimTrailingEmptyDetailSlots,
    type InvoiceTimeReportDetailRow,
    type InvoiceTimeReportPack,
    type InvoiceTimeReportSummaryRow,
} from './invoiceTimeReportModel';
import { summarizeBilledOverrideLines } from '@pages/time-tracking/lib/invoicePageShared';
import { rateMatchingShownHours } from './invoiceTimeReportRateFix';
import { roundTimeReportHours2 } from './invoiceTimeReportModel';

function timeReportDescriptionText(raw: string | null | undefined): string {
    const { notes } = parseTimeEntryDescription(raw);
    const text = (notes.trim() ? notes : (raw ?? ''))
        .replace(/[ \t]*\n+[ \t]*/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
    return text || '—';
}

function lineKind(ln: InvoiceLineDto): string {
    const k = (ln.lineKind ?? '').toLowerCase().trim();
    if (k === 'time' || Boolean(ln.timeEntryId))
        return 'time';
    if (k === 'expense' || Boolean(ln.expenseRequestId))
        return 'expense';
    if (k === 'manual')
        return 'manual';
    return k || 'other';
}

function normalizeStoredInitials(raw: string | null | undefined): string {
    return (raw ?? '').trim().toUpperCase().replace(/Ё/g, 'Е');
}

function buildAuthInitialsLookup(
    authUsers: User[],
    filterUsers: { id: number; initials?: string | null; displayName?: string; email?: string }[],
    ttUsers: TimeTrackingUserRow[],
): Map<number, string> {
    const out = new Map<number, string>();
    for (const u of ttUsers) {
        const ini = normalizeStoredInitials(u.initials);
        if (ini)
            out.set(u.id, ini);
    }
    for (const u of filterUsers) {
        const ini = normalizeStoredInitials(u.initials);
        if (ini && Number.isFinite(u.id) && u.id > 0)
            out.set(u.id, ini);
    }
    for (const u of authUsers) {
        const ini = normalizeStoredInitials(u.initials);
        if (ini && Number.isFinite(u.id) && u.id > 0)
            out.set(u.id, ini);
    }
    return out;
}

function initialsForAuthUser(
    authId: number,
    users: TimeTrackingUserRow[],
    initialsByAuthId: ReadonlyMap<number, string>,
): string {
    const u = users.find((row) => row.id === authId) ?? null;
    const stored = initialsByAuthId.get(authId) ?? u?.initials ?? null;
    return resolveReportEmployeeInitials({
        stored,
        displayName: u?.display_name,
        email: u?.email,
    }) || '—';
}

function initialsFromUser(u: TimeTrackingUserRow, initialsByAuthId?: ReadonlyMap<number, string>): string {
    return resolveReportEmployeeInitials({
        stored: initialsByAuthId?.get(u.id) ?? u.initials,
        displayName: u.display_name,
        email: u.email,
    }) || '—';
}

function readEntryRateSource(entry: TimeEntryRow | null | undefined): number | null {
    if (!entry)
        return null;
    const raw = entry.rate_source_amount ?? entry.rateSourceAmount;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
}

function resolveDetailHourlyRate(opts: {
    unitAmount?: number | null;
    rateSource?: number | null;
    hours: number;
    amount: number;
}): number {
    const src = Number(opts.rateSource);
    if (Number.isFinite(src) && src > 0)
        return Math.round(src * 100) / 100;
    const unit = Number(opts.unitAmount);
    if (Number.isFinite(unit) && unit > 0)
        return Math.round(unit * 100) / 100;
    // Сумма считается по часам, округлённым до 0.01 (как в отчёте) — делим на них же, иначе ставка «плывёт».
    const shownHours = roundTimeReportHours2(opts.hours);
    if (shownHours > 0 && Number.isFinite(opts.amount) && opts.amount !== 0)
        return Math.round((opts.amount / shownHours) * 100) / 100;
    return 0;
}

function formatDetailHourlyRate(rate: number, currency: string): string {
    if (!Number.isFinite(rate) || rate <= 0)
        return '';
    return formatTimeReportAmount(rate, currency);
}

function displayUserName(u: TimeTrackingUserRow): string {
    return (u.display_name ?? '').trim() || u.email || '—';
}

function userTitle(u: TimeTrackingUserRow): string {
    return (u.position ?? '').trim() || (u.role ?? '').trim() || '—';
}

function userByAuthId(users: TimeTrackingUserRow[], authId: number): TimeTrackingUserRow | null {
    return users.find((u) => u.id === authId) ?? null;
}

function workIsoFromRaw(raw: string | null | undefined): string | null {
    const day = String(raw ?? '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

async function stampOfficialBillableRates(
    details: BuildingDetail[],
    projectId: string,
    currency: string,
): Promise<void> {
    const ids = [...new Set(
        details
            .filter((d) => d.rowKind === 'time' && d.authId != null)
            .map((d) => d.authId!),
    )];
    const byUser = new Map<number, HourlyRateRow[]>();
    await Promise.all(ids.map(async (id) => {
        try {
            byUser.set(id, await listHourlyRates(id, 'billable'));
        }
        catch {
            byUser.set(id, []);
        }
    }));
    const pid = projectId.trim();
    for (const detail of details) {
        if (detail.rowKind !== 'time' || detail.authId == null || !detail.workIso)
            continue;
        const rows = byUser.get(detail.authId) ?? [];
        const when = new Date(`${detail.workIso}T12:00:00Z`);
        const pick = pickEffectiveBillableRateForProject(rows, pid, currency, when);
        const amount = pick ? parseHourlyRateAmount(pick.row) : NaN;
        if (!Number.isFinite(amount) || amount <= 0)
            continue;
        detail.cardRate = Math.round(amount * 100) / 100;
        detail.cardFrom = String(pick?.row.valid_from ?? '').slice(0, 10);
    }
}

function dateDisplayFromIso(
    iso: string | undefined | null,
    lang: ReturnType<typeof normalizeCoverLanguage>,
): string {
    return formatTimeReportDateDisplay(iso, lang);
}

function numHoursFromLine(ln: InvoiceLineDto): number {
    const q = Number(ln.quantity);
    return Number.isFinite(q) ? q : 0;
}

function lineAmount(ln: InvoiceLineDto): number {
    const t = Number(ln.lineTotal);
    return Number.isFinite(t) ? t : 0;
}

function reportLineAmount(ln: InvoiceLineDto, billedOverride: boolean): number {
    const billed = lineAmount(ln);
    if (!billedOverride || Math.abs(billed) > 1e-9)
        return billed;
    const src = Number(ln.sourceAmount);
    if (Number.isFinite(src) && Math.abs(src) > 1e-9)
        return roundMoney2(src);
    return 0;
}

function expenseAmountForInvoiceCurrency(
    currency: string,
    req: { amountUzs?: number | null; exchangeRate?: number | null; equivalentAmount?: number | null } | null,
): number | null {
    const cur = (currency || '').trim().toUpperCase();
    if (cur === 'UZS' && req) {
        const uzs = asExpenseNumber(req.amountUzs);
        if (uzs > 0)
            return roundMoney2(uzs);
        return null;
    }
    if (!req)
        return null;
    return lockedExpenseUsdAmount({
        amountUzs: asExpenseNumber(req.amountUzs),
        exchangeRate: asExpenseNumber(req.exchangeRate),
        equivalentAmount: asExpenseNumber(req.equivalentAmount),
    });
}

function preferExpenseUsdForInvoice(currency: string, ln: InvoiceLineDto, lockedUsd: number | null): number {
    const cur = (currency || '').trim().toUpperCase();
    const line = lineAmount(ln);
    if (cur === 'UZS')
        return line;
    if (lockedUsd != null && lockedUsd > 0 && lockedUsd < 1_000_000)
        return lockedUsd;
    if (cur !== 'USD')
        return line;

    const srcCur = (ln.sourceCurrency ?? '').trim().toUpperCase();
    const srcAmt = Number(ln.sourceAmount);
    const fx = Number(ln.fxRate);
    if (srcCur === 'USD' && Number.isFinite(srcAmt) && srcAmt > 0 && srcAmt < 1_000_000)
        return roundMoney2(srcAmt);
    if (srcCur === 'UZS' && Number.isFinite(srcAmt) && srcAmt > 0 && fx >= 100 && fx <= 200_000) {
        const converted = roundMoney2(srcAmt / fx);
        if (converted > 0 && converted < 1_000_000)
            return converted;
    }
    return line;
}

type BuildingDetail = InvoiceTimeReportDetailRow & {
    authId: number | null;
    hoursNum: number;
    amtNum: number;
    rateNum: number;
    rowKind: 'time' | 'expense' | 'other' | 'fixed_fee';
    workIso?: string | null;
    cardRate?: number;
    cardFrom?: string;
};

/** Ставка в строке должна давать сумму на показанных часах; иначе — ставка из карточки (см. rateMatchingShownHours). */
function alignRatesWithShownHours(details: BuildingDetail[], currency: string): void {
    for (const detail of details) {
        const rate = rateMatchingShownHours(detail);
        if (rate === detail.rateNum)
            continue;
        detail.rateNum = rate;
        detail.hourlyRate = formatDetailHourlyRate(rate, currency);
    }
}

function applyCardRatesWhereAmountMissing(details: BuildingDetail[], currency: string): void {
    for (const detail of details) {
        if (detail.rowKind !== 'time' || Math.abs(detail.amtNum) > 1e-9)
            continue;
        const rate = detail.cardRate;
        if (rate == null || !(rate > 0))
            continue;
        const hours = sumRoundedTimeReportHours([detail.hoursNum]);
        if (!(hours > 0))
            continue;
        detail.rateNum = rate;
        detail.hourlyRate = formatDetailHourlyRate(rate, currency);
        detail.amtNum = roundMoney2(hours * rate);
        detail.amount = formatTimeReportAmount(detail.amtNum, currency);
    }
}

async function reportTaskNameByEntryId(projectId: string, dateFrom: string, dateTo: string): Promise<Map<string, string>> {
    const pid = projectId.trim();
    const from = dateFrom.trim().slice(0, 10);
    const to = dateTo.trim().slice(0, 10);
    if (!pid || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
        return new Map();
    try {
        const rows = await fetchAllTimeReportPagesForGroup<TimeRowProjects>('projects', {
            dateFrom: from,
            dateTo: to,
            project_id: pid,
        });
        const map = new Map<string, string>();
        for (const row of rows) {
            for (const user of row.users ?? []) {
                for (const entry of user.entries ?? []) {
                    const id = String(entry.time_entry_id || entry.id || '').trim();
                    const name = String(entry.task_name || '').trim();
                    if (id && name)
                        map.set(id, name);
                }
            }
        }
        return map;
    }
    catch {
        return new Map();
    }
}

async function loadProjectTaskNameById(clientId: string, projectId: string): Promise<Map<string, string>> {
    const cid = clientId.trim();
    const pid = projectId.trim();
    if (!cid || !pid)
        return new Map();
    try {
        const tasks = await listProjectTasksCached(cid, pid);
        return buildProjectTaskNameByIdMap(tasks);
    }
    catch {
        return new Map();
    }
}

function toPublicRow(d: BuildingDetail): InvoiceTimeReportDetailRow {
    return {
        date: d.date,
        initials: d.initials,
        task: d.task,
        description: d.description,
        hours: d.hours,
        hourlyRate: d.hourlyRate,
        amount: d.amount,
    };
}

function pickSummaryHourlyRate(rateByHours: Map<number, number>, totalHours: number, totalAmount: number): number {
    let bestRate = 0;
    let bestHours = -1;
    for (const [rate, hours] of rateByHours) {
        if (hours > bestHours) {
            bestHours = hours;
            bestRate = rate;
        }
    }
    if (bestRate > 0)
        return bestRate;
    return totalHours > 0 ? totalAmount / totalHours : 0;
}

function buildSummaryAndTotals(
    details: BuildingDetail[],
    users: TimeTrackingUserRow[],
    currency: string,
    initialsByAuthId: ReadonlyMap<number, string>,
): Pick<InvoiceTimeReportPack, 'summarySlots' | 'summaryGrandHoursDisplay' | 'summaryGrandAmountDisplay' | 'detailTotalHoursDisplay' | 'detailTotalAmountDisplay'> {
    const timeLike = details.filter((d) => d.rowKind !== 'expense');
    const agg = new Map<number, {
        hours: number;
        amount: number;
        u: TimeTrackingUserRow | null;
        rateByHours: Map<number, number>;
        cardBuckets: Map<number, { hours: number; amount: number; validFrom: string }>;
    }>();
    let otherAmount = 0;
    for (const d of timeLike) {
        if (d.authId != null) {
            const cur = agg.get(d.authId) ?? {
                hours: 0,
                amount: 0,
                u: userByAuthId(users, d.authId),
                rateByHours: new Map<number, number>(),
                cardBuckets: new Map<number, { hours: number; amount: number; validFrom: string }>(),
            };
            const lineHours = sumRoundedTimeReportHours([d.hoursNum]);
            cur.hours += lineHours;
            cur.amount += d.amtNum;
            cur.u = cur.u ?? userByAuthId(users, d.authId);
            if (d.rateNum > 0 && d.hoursNum > 0) {
                const key = Math.round(d.rateNum * 100) / 100;
                cur.rateByHours.set(key, (cur.rateByHours.get(key) ?? 0) + d.hoursNum);
            }
            const sliceRate = d.rateNum > 0 ? d.rateNum : (d.cardRate ?? 0);
            if (sliceRate > 0 && lineHours > 0) {
                const key = Math.round(sliceRate * 100) / 100;
                const bucket = cur.cardBuckets.get(key) ?? { hours: 0, amount: 0, validFrom: d.cardFrom ?? '' };
                bucket.hours += lineHours;
                bucket.amount += d.amtNum;
                if ((d.cardFrom ?? '') > bucket.validFrom)
                    bucket.validFrom = d.cardFrom ?? '';
                cur.cardBuckets.set(key, bucket);
            }
            agg.set(d.authId, cur);
        }
        else if (d.amtNum !== 0)
            otherAmount += d.amtNum;
    }

    const summaryRows: InvoiceTimeReportSummaryRow[] = [...agg.entries()]
        .flatMap(([uid, v]) => {
            const u = v.u ?? userByAuthId(users, uid);
            return summaryRowsForOfficialRates({
                initials: initialsForAuthUser(uid, users, initialsByAuthId),
                name: u ? displayUserName(u) : `User ${uid}`,
                title: u ? userTitle(u) : '—',
                currency,
                hours: v.hours,
                amount: v.amount,
                fallbackRate: pickSummaryHourlyRate(v.rateByHours, v.hours, v.amount),
                slices: [...v.cardBuckets.entries()].map(([rate, bucket]) => ({
                    rate,
                    hours: bucket.hours,
                    amount: bucket.amount,
                    validFrom: bucket.validFrom,
                })),
            });
        });

    if (otherAmount !== 0) {
        summaryRows.push({
            initials: '—',
            name: 'Other charges',
            title: '—',
            hours: '',
            hourlyRate: '—',
            totalPrice: formatTimeReportAmount(otherAmount, currency),
        });
    }

    const totalH = sumRoundedTimeReportHours(timeLike.map((d) => d.hoursNum));
    const totalA = timeLike.reduce((s, d) => s + d.amtNum, 0);
    const sumH = sumRoundedTimeReportHours([...agg.values()].map((v) => v.hours));
    const sumA = [...agg.values()].reduce((s, v) => s + v.amount, 0) + otherAmount;

    return {
        detailTotalHoursDisplay: formatTimeReportHours(totalH),
        detailTotalAmountDisplay: formatTimeReportAmount(totalA, currency),
        summaryGrandHoursDisplay: formatTimeReportHours(sumH),
        summaryGrandAmountDisplay: formatTimeReportAmount(sumA, currency),
        summarySlots: orderTimeReportSummarySlots(summaryRows),
    };
}

function packFromDetails(
    details: BuildingDetail[],
    users: TimeTrackingUserRow[],
    currency: string,
    initialsByAuthId: ReadonlyMap<number, string>,
): InvoiceTimeReportPack {
    const allTime = details.filter((d) => d.rowKind !== 'expense');
    const fixedFeeRows = allTime.filter((d) => d.rowKind === 'fixed_fee');
    const timed = allTime.filter((d) => d.rowKind !== 'fixed_fee');
    const mehnatRows = timed.filter((d) => isMyMehnatTimeReportRow(d));
    const timeRows = timed.filter((d) => !isMyMehnatTimeReportRow(d));
    const expenseRows = details.filter((d) => d.rowKind === 'expense');
    const expenseTotal = expenseRows.reduce((s, d) => s + roundMoney2(d.amtNum), 0);
    const mehnatHours = sumRoundedTimeReportHours(mehnatRows.map((d) => d.hoursNum));
    const mehnatTotal = mehnatRows.reduce((s, d) => s + d.amtNum, 0);
    const fixedFeeTotal = fixedFeeRows.reduce((s, d) => s + d.amtNum, 0);
    const tail = buildSummaryAndTotals(details, users, currency, initialsByAuthId);
    const timeHours = sumRoundedTimeReportHours(timeRows.map((d) => d.hoursNum));
    const timeTotal = timeRows.reduce((s, d) => s + d.amtNum, 0);
    return {
        currency,
        detailSlots: timeRows.length ? finalizeDetailSlots(timeRows.map(toPublicRow)) : [],
        expenseSlots: expenseRows.length ? finalizeDetailSlots(expenseRows.map(toPublicRow)) : [],
        mehnatSlots: mehnatRows.length ? finalizeDetailSlots(mehnatRows.map(toPublicRow)) : [],
        fixedFeeSlots: fixedFeeRows.length ? finalizeDetailSlots(fixedFeeRows.map(toPublicRow)) : [],
        expenseTotalAmountDisplay: expenseRows.length ? formatTimeReportAmount(expenseTotal, currency) : '',
        mehnatTotalHoursDisplay: mehnatRows.length ? formatTimeReportHours(mehnatHours) : '',
        mehnatTotalAmountDisplay: mehnatRows.length ? formatTimeReportAmount(mehnatTotal, currency) : '',
        fixedFeeTotalAmountDisplay: fixedFeeRows.length ? formatTimeReportAmount(fixedFeeTotal, currency) : '',
        ...tail,
        detailTotalHoursDisplay: formatTimeReportHours(timeHours),
        detailTotalAmountDisplay: formatTimeReportAmount(timeTotal, currency),
    };
}

function normalizeExpenseDesc(raw: string): string {
    return (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function overlayExpenseAmountsFromRegistry(
    pack: InvoiceTimeReportPack,
    projectId: string | null | undefined,
    options: { trustCurrent?: boolean } = {},
): Promise<InvoiceTimeReportPack> {
    const pid = (projectId ?? '').trim();
    const slots = trimTrailingEmptyDetailSlots(pack.expenseSlots ?? []);
    if (!pid || slots.length === 0)
        return pack;
    let items: Awaited<ReturnType<typeof fetchExpenses>>['items'];
    try {
        items = (await fetchExpenses({ projectId: pid, limit: 500 })).items;
    }
    catch {
        return pack;
    }
    if (!items.length)
        return pack;

    const cur = (pack.currency || 'USD').trim().toUpperCase() || 'USD';
    let changed = false;
    const next = slots.map((slot) => {
        const desc = normalizeExpenseDesc(slot.description);
        if (!desc)
            return slot;
        const match = items.find((r) => {
            const rd = normalizeExpenseDesc(r.description || r.businessPurpose || '');
            return Boolean(rd) && (rd === desc || desc.includes(rd) || rd.includes(desc));
        });
        if (!match)
            return slot;
        if (cur === 'UZS' && !options.trustCurrent) {
            const uzs = roundMoney2(asExpenseNumber(match.amountUzs));
            if (!(uzs > 0))
                return slot;
            const currentUzs = roundMoney2(parseTimeReportAmountDisplay(slot.amount));
            if (Math.abs(currentUzs - uzs) < 0.001)
                return slot;
            changed = true;
            return { ...slot, amount: formatTimeReportAmount(uzs, cur) };
        }
        const locked = lockedExpenseUsdAmount(match);
        if (locked == null || locked <= 0 || locked >= 1_000_000)
            return slot;
        const current = roundMoney2(parseTimeReportAmountDisplay(slot.amount));
        if (!options.trustCurrent && current > 0 && locked >= current && locked <= current * 2 + 0.05) {
            changed = true;
            return { ...slot, amount: formatTimeReportAmount(locked, cur) };
        }
        if (current <= 0 || current >= 1_000_000) {
            changed = true;
            return { ...slot, amount: formatTimeReportAmount(locked, cur) };
        }
        return slot;
    });
    if (!changed)
        return pack;
    const total = next.reduce((s, r) => s + roundMoney2(parseTimeReportAmountDisplay(r.amount)), 0);
    return {
        ...pack,
        expenseSlots: finalizeDetailSlots(next),
        expenseTotalAmountDisplay: formatTimeReportAmount(total, cur),
    };
}

export type ResolveInvoiceTimeReportPackOptions = {

    onPartnerConfirmationBlocked?: (message: string) => void;
};

export async function resolveInvoiceTimeReportPack(
    session: InvoicePreviewSessionV1 | null,
    model: InvoiceCoverLetterModel,
    options?: ResolveInvoiceTimeReportPackOptions,
): Promise<InvoiceTimeReportPack> {
    const currency = packCurrencyCode(model);
    const lang = normalizeCoverLanguage(model.coverLanguage);
    const empty = emptyInvoiceTimeReportPack(currency);

    if (!session)
        return empty;

    const localizeTask = (raw: string) => localizeTimeReportTaskLabel(raw, lang);
    const expenseTask = localizeTask('Expense');
    const manualTask = localizeTask('Manual');
    const otherTask = localizeTask('Other');

    try {
        const [ttUsers, filterUsers, authUsers] = await Promise.all([
            listTimeTrackingUsers().catch(() => [] as TimeTrackingUserRow[]),
            fetchReportsUsersForFilter().catch(() => [] as Awaited<ReturnType<typeof fetchReportsUsersForFilter>>),
            getUsers(true).catch(() => [] as User[]),
        ]);
        const users = ttUsers;
        const initialsByAuthId = buildAuthInitialsLookup(authUsers, filterUsers, ttUsers);

        if (session.mode === 'create') {
            const f = session.form;
            const pid = f.createProjectId?.trim();
            if (!pid)
                return empty;

            let timeRows: UnbilledTimeEntryDto[];
            let expRows: UnbilledExpenseEntryDto[];
            try {
                [timeRows, expRows] = await Promise.all([
                    fetchUnbilledTimeEntries({
                        projectId: pid,
                        dateFrom: f.unbilledFrom.slice(0, 10),
                        dateTo: f.unbilledTo.slice(0, 10),
                    }),
                    fetchUnbilledExpenses({
                        projectId: pid,
                        dateFrom: f.unbilledFrom.slice(0, 10),
                        dateTo: f.unbilledTo.slice(0, 10),
                    }),
                ]);
            }
            catch (e: unknown) {
                if (isForbiddenError(e)) {
                    const fallback = 'Для этого проекта и периода нет полного подтверждения партнёров. Сначала завершите подписание отчёта партнёрами.';
                    const msg = e instanceof Error && e.message.trim().length ? e.message.trim() : fallback;
                    options?.onPartnerConfirmationBlocked?.(msg);
                    return empty;
                }
                throw e;
            }

            const selT = new Set(f.selTime);
            const selE = new Set(f.selExp);
            const details: BuildingDetail[] = [];
            const clientId = f.createClientId.trim();
            const taskNameById = await loadProjectTaskNameById(clientId, pid);
            const reportTaskByEntryId = await reportTaskNameByEntryId(pid, f.unbilledFrom, f.unbilledTo);

            const selectedTimeRows = timeRows.filter((x) => selT.has(x.id));
            const entryById = new Map<string, TimeEntryRow | null>();
            await Promise.all(selectedTimeRows.map(async (e) => {
                const row = await fetchTimeEntry(e.authUserId, e.id).catch(() => null);
                entryById.set(e.id, row);
            }));

            for (const e of selectedTimeRows) {
                const hrs = Number(e.hours);
                const h = Number.isFinite(hrs) ? hrs : 0;
                const amt = Number(e.billableAmount);
                const a = Number.isFinite(amt) ? amt : 0;
                const entry = entryById.get(e.id) ?? null;
                const taskLabel = localizeTask(resolveInvoiceTimeReportTaskLabel({
                    entry,
                    invoiceLineDescription: e.description,
                    taskNameById,
                    storedTaskName: reportTaskByEntryId.get(e.id) || e.taskName,
                }));
                const rate = resolveDetailHourlyRate({
                    rateSource: readEntryRateSource(entry),
                    hours: h,
                    amount: a,
                });
                details.push({
                    date: dateDisplayFromIso(e.workDate, lang),
                    initials: initialsForAuthUser(e.authUserId, users, initialsByAuthId),
                    task: taskLabel,
                    description: timeReportDescriptionText(entry?.description ?? e.description),
                    hours: formatTimeReportHours(h),
                    hourlyRate: formatDetailHourlyRate(rate, currency),
                    amount: formatTimeReportAmount(a, currency),
                    authId: e.authUserId,
                    hoursNum: h,
                    amtNum: a,
                    rateNum: rate,
                    workIso: workIsoFromRaw(e.workDate),
                    rowKind: 'time',
                });
            }

            for (const e of expRows.filter((x) => selE.has(x.id))) {
                let a = 0;
                const unbilledEq = Number(e.equivalentAmount);
                const unbilledRounded = Number.isFinite(unbilledEq) && unbilledEq > 0 && unbilledEq < 1_000_000
                    ? roundMoney2(unbilledEq)
                    : 0;
                try {
                    const req = await fetchExpenseById(e.id);
                    const fromRegistry = expenseAmountForInvoiceCurrency(currency, req);
                    if (fromRegistry != null && fromRegistry > 0)
                        a = fromRegistry;
                }
                catch {
                    a = currency.trim().toUpperCase() === 'UZS' ? 0 : unbilledRounded;
                }
                if (!(a > 0) && currency.trim().toUpperCase() !== 'UZS')
                    a = unbilledRounded;
                details.push({
                    date: dateDisplayFromIso(e.expenseDate, lang),
                    initials: '—',
                    task: expenseTask,
                    description: (e.description ?? '').trim() || '—',
                    hours: '',
                    hourlyRate: '',
                    amount: formatTimeReportAmount(a, currency),
                    authId: null,
                    hoursNum: 0,
                    amtNum: a,
                    rateNum: 0,
                    rowKind: 'expense',
                });
            }

            await stampOfficialBillableRates(details, pid, currency);
            applyCardRatesWhereAmountMissing(details, currency);
            alignRatesWithShownHours(details, currency);
            return overlayExpenseAmountsFromRegistry(
                packFromDetails(details, users, currency, initialsByAuthId),
                pid,
            );
        }

        const inv = await getInvoice(session.invoiceId, true);
        const lines = [...(inv.lines ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
        const billedOverride = summarizeBilledOverrideLines(lines, inv.currency ?? currency).isBilledOverride;
        const details: BuildingDetail[] = [];
        const taskNameById = await loadProjectTaskNameById(inv.clientId, inv.projectId ?? '');
        const entryDates = (inv.lines ?? [])
            .map((line) => String(line.timeEntryWorkDate ?? '').slice(0, 10))
            .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
            .sort();
        const reportTaskByEntryId = await reportTaskNameByEntryId(
            inv.projectId ?? '',
            entryDates[0] ?? '',
            entryDates[entryDates.length - 1] ?? '',
        );

        const entryCache = new Map<string, TimeEntryRow | null>();
        async function getEntry(id: string | null | undefined, preferredAuthUserId: number | null): Promise<TimeEntryRow | null> {
            const k = (id ?? '').trim();
            if (!k)
                return null;
            if (entryCache.has(k))
                return entryCache.get(k) ?? null;
            const hint = preferredAuthUserId != null && Number.isFinite(preferredAuthUserId)
                ? Math.trunc(preferredAuthUserId)
                : null;
            let found: TimeEntryRow | null = null;
            if (hint != null)
                found = await fetchTimeEntry(hint, k).catch(() => null);
            entryCache.set(k, found);
            return found;
        }

        type ExpenseLineSnap = {
            dateIso: string | null;
            amount: number | null;
        };
        const expenseSnapByRequestId = new Map<string, ExpenseLineSnap>();
        let projectExpenseById: Map<string, Awaited<ReturnType<typeof fetchExpenseById>>> | null = null;
        async function loadProjectExpenses(): Promise<Map<string, Awaited<ReturnType<typeof fetchExpenseById>>>> {
            if (projectExpenseById)
                return projectExpenseById;
            const map = new Map<string, Awaited<ReturnType<typeof fetchExpenseById>>>();
            const pid = (inv.projectId ?? '').trim();
            if (!pid) {
                projectExpenseById = map;
                return map;
            }
            try {
                const listed = await fetchExpenses({ projectId: pid, limit: 500 });
                for (const item of listed.items)
                    map.set(item.id, item);
            }
            catch {
            }
            projectExpenseById = map;
            return map;
        }
        async function resolveExpenseLineSnap(ln: InvoiceLineDto): Promise<ExpenseLineSnap> {
            const embedded = ln.expenseDate?.trim().slice(0, 10);
            const embeddedOk = embedded && /^\d{4}-\d{2}-\d{2}$/.test(embedded) ? embedded : null;
            const rid = ln.expenseRequestId?.trim();
            if (!rid) {
                const byProject = await loadProjectExpenses();
                const desc = (ln.description ?? '').trim().toLowerCase();
                const wantDate = embeddedOk;
                let matched: Awaited<ReturnType<typeof fetchExpenseById>> | null = null;
                for (const req of byProject.values()) {
                    const rd = (req.description ?? req.businessPurpose ?? '').trim().toLowerCase();
                    const iso = req.expenseDate?.trim().slice(0, 10) ?? '';
                    const dateOk = !wantDate || iso === wantDate;
                    if (!dateOk || !rd || !desc)
                        continue;
                    if (rd === desc || desc.includes(rd) || rd.includes(desc)) {
                        matched = req;
                        break;
                    }
                }
                if (!matched && wantDate) {
                    const sameDay = [...byProject.values()].filter((req) => (
                        (req.expenseDate?.trim().slice(0, 10) ?? '') === wantDate
                    ));
                    if (sameDay.length === 1)
                        matched = sameDay[0] ?? null;
                }
                if (matched) {
                    const iso = matched.expenseDate?.trim().slice(0, 10) ?? '';
                    const ok = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
                    return {
                        dateIso: embeddedOk ?? ok,
                        amount: expenseAmountForInvoiceCurrency(currency, matched),
                    };
                }
                return { dateIso: embeddedOk, amount: null };
            }
            const cached = expenseSnapByRequestId.get(rid);
            if (cached) {
                return {
                    dateIso: embeddedOk ?? cached.dateIso,
                    amount: cached.amount,
                };
            }
            let req: Awaited<ReturnType<typeof fetchExpenseById>> | null = null;
            try {
                req = await fetchExpenseById(rid);
            }
            catch {
                const byProject = await loadProjectExpenses();
                req = byProject.get(rid) ?? null;
            }
            if (!req) {
                const snap: ExpenseLineSnap = { dateIso: null, amount: null };
                expenseSnapByRequestId.set(rid, snap);
                return { dateIso: embeddedOk, amount: null };
            }
            const iso = req.expenseDate?.trim().slice(0, 10) ?? '';
            const ok = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
            const snap: ExpenseLineSnap = {
                dateIso: ok,
                amount: expenseAmountForInvoiceCurrency(currency, req),
            };
            expenseSnapByRequestId.set(rid, snap);
            return {
                dateIso: embeddedOk ?? snap.dateIso,
                amount: snap.amount,
            };
        }

        for (const ln of lines) {
            const kind = lineKind(ln);
            const desc = (ln.description ?? '').trim() || '—';
            if (billedOverride && kind !== 'time' && kind !== 'expense')
                continue;
            const amt = reportLineAmount(ln, billedOverride);

            if (kind === 'time') {
                const embeddedIso = ln.timeEntryWorkDate?.trim().slice(0, 10);
                let workIso = embeddedIso && /^\d{4}-\d{2}-\d{2}$/.test(embeddedIso) ? embeddedIso : null;
                let authId =
                    ln.timeAuthorAuthUserId != null && Number.isFinite(Number(ln.timeAuthorAuthUserId))
                        ? Math.trunc(Number(ln.timeAuthorAuthUserId))
                        : null;

                let entry: TimeEntryRow | null = null;
                if (ln.timeEntryId?.trim())
                    entry = await getEntry(ln.timeEntryId, authId);
                if (authId == null && entry?.auth_user_id != null)
                    authId = entry.auth_user_id;
                const fromEntry = entry?.work_date?.trim().slice(0, 10) ?? '';
                if (!workIso && /^\d{4}-\d{2}-\d{2}$/.test(fromEntry))
                    workIso = fromEntry;

                const u = authId != null ? userByAuthId(users, authId) : null;
                const hours = numHoursFromLine(ln);
                const taskLabel = localizeTask(resolveInvoiceTimeReportTaskLabel({
                    entry,
                    invoiceLineDescription: desc,
                    taskNameById,
                    storedTaskName: (ln.timeEntryId ? reportTaskByEntryId.get(ln.timeEntryId.trim()) : '') || ln.timeEntryTaskName,
                    taskId: ln.timeEntryTaskId,
                }));
                const rate = resolveDetailHourlyRate({
                    unitAmount: ln.unitAmount,
                    rateSource: readEntryRateSource(entry),
                    hours,
                    amount: amt,
                });
                details.push({
                    date: workIso ? dateDisplayFromIso(workIso, lang) : '—',
                    initials: authId != null
                        ? initialsForAuthUser(authId, users, initialsByAuthId)
                        : (u ? initialsFromUser(u, initialsByAuthId) : '—'),
                    task: taskLabel,
                    description: timeReportDescriptionText(entry?.description ?? desc),
                    hours: hours > 0 ? formatTimeReportHours(hours) : '',
                    hourlyRate: formatDetailHourlyRate(rate, currency),
                    amount: formatTimeReportAmount(amt, currency),
                    authId,
                    hoursNum: hours,
                    amtNum: amt,
                    rateNum: rate,
                    workIso,
                    rowKind: 'time',
                });
            }
            else if (kind === 'expense') {
                const snap = await resolveExpenseLineSnap(ln);
                const expenseAmt = snap.amount != null && snap.amount > 0
                    ? snap.amount
                    : (billedOverride && Math.abs(amt) > 1e-9
                        ? amt
                        : preferExpenseUsdForInvoice(currency, ln, null));
                details.push({
                    date: snap.dateIso ? dateDisplayFromIso(snap.dateIso, lang) : '—',
                    initials: '—',
                    task: expenseTask,
                    description: desc,
                    hours: '',
                    hourlyRate: '',
                    amount: formatTimeReportAmount(expenseAmt, currency),
                    authId: null,
                    hoursNum: 0,
                    amtNum: expenseAmt,
                    rateNum: 0,
                    rowKind: 'expense',
                });
            }
            else {
                const fixedFee = kind === 'fixed_fee';
                const taskLabel = kind === 'manual' ? manualTask : otherTask;
                details.push({
                    date: '—',
                    initials: '—',
                    task: taskLabel,
                    description: desc,
                    hours: '',
                    hourlyRate: '',
                    amount: formatTimeReportAmount(amt, currency),
                    authId: null,
                    hoursNum: 0,
                    amtNum: amt,
                    rateNum: 0,
                    rowKind: fixedFee ? 'fixed_fee' : 'other',
                });
            }
        }

        await stampOfficialBillableRates(details, inv.projectId ?? '', currency);
        applyCardRatesWhereAmountMissing(details, currency);
        alignRatesWithShownHours(details, currency);
        return overlayExpenseAmountsFromRegistry(
            packFromDetails(details, users, currency, initialsByAuthId),
            inv.projectId,
            { trustCurrent: true },
        );
    }
    catch (err) {
        console.error('resolveInvoiceTimeReportPack failed', err);
        return empty;
    }
}


export function alignExpenseSlotsToInvoiceLines(
    pack: InvoiceTimeReportPack,
    lines: ReadonlyArray<{ lineKind?: string | null; lineTotal?: number | string | null; sortOrder?: number }>,
): InvoiceTimeReportPack {
    const slots = trimTrailingEmptyDetailSlots(pack.expenseSlots ?? []);
    const billed = [...lines]
        .filter((line) => String(line.lineKind ?? '').toLowerCase() === 'expense' && Math.abs(Number(line.lineTotal) || 0) > 1e-9)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((line) => roundMoney2(Number(line.lineTotal) || 0));
    if (!slots.length || slots.length !== billed.length)
        return pack;
    const cur = (pack.currency || 'USD').trim().toUpperCase() || 'USD';
    let changed = false;
    const next = slots.map((slot, index) => {
        const amount = billed[index]!;
        if (Math.abs(roundMoney2(parseTimeReportAmountDisplay(slot.amount)) - amount) < 0.005)
            return slot;
        changed = true;
        return { ...slot, amount: formatTimeReportAmount(amount, cur) };
    });
    if (!changed)
        return pack;
    const total = billed.reduce((sum, value) => sum + value, 0);
    return {
        ...pack,
        expenseSlots: finalizeDetailSlots(next),
        expenseTotalAmountDisplay: formatTimeReportAmount(total, cur),
    };
}
