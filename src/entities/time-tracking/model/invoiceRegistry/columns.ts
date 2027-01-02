import type { InvoiceRegistryColumnDef, InvoiceRegistrySheetMeta, InvoiceRegistryYearId } from './types';
import { isManualRegistryYear, isSystemRegistryYear, registryCalendarYear } from './years';

export const INVOICE_REGISTRY_USD_COLUMN = 'amountUsd';

const USD_COLUMN: InvoiceRegistryColumnDef = { key: INVOICE_REGISTRY_USD_COLUMN, label: 'Сумма в $' };

const PARTNER_NOTE_COLUMN: InvoiceRegistryColumnDef = {
    key: 'partnerNote',
    label: 'Примечание для партнера',
    wide: true,
    editor: 'note',
};

function withAmountUsd(columns: InvoiceRegistryColumnDef[]): InvoiceRegistryColumnDef[] {
    const out: InvoiceRegistryColumnDef[] = [];
    for (const column of columns) {
        out.push(column);
        if (column.key === 'amount')
            out.push(USD_COLUMN);
    }
    return out;
}

const SYSTEM_LABELS: Readonly<Record<string, string>> = {
    billedTo: 'Клиент',
    dueOrPayment: 'Срок оплаты',
    clientNumber: 'Номер инвойса',
};

const SYSTEM_PAID_COLUMN: InvoiceRegistryColumnDef = { key: 'advanceFee', label: 'Фактическая оплата', editor: 'systemMoney' };

const SYSTEM_BANK_COMMISSION_COLUMN: InvoiceRegistryColumnDef = { key: 'bankCommission', label: 'Банк комиссия', editor: 'systemMoney' };

const COL_ACTIVE: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'billedTo', label: 'Кому выставлено', wide: true },
    { key: 'currency', label: 'Валюта' },
    { key: 'amount', label: 'Выставленная сумма' },
    { key: 'details', label: 'Детали (краткое описание за какую работу этот инвойс)', wide: true },
    { key: 'partner', label: 'Партнёр' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Предполагаемая дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер инвойса для Клиента' },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
    { key: 'advanceFee', label: 'Пред.вознаграждение', wide: true },
    { key: 'balance', label: 'Остаток' },
]);

const COL_2025: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'billedTo', label: 'Кому выставлено', wide: true },
    { key: 'currency', label: 'Валюта' },
    { key: 'amount', label: 'Выставленная сумма' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'partner', label: 'Партнёр' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
    { key: 'advanceFee', label: 'Пред.вознаграждение', wide: true },
    { key: 'balance', label: 'Остаток' },
]);

const COL_2024: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'billedTo', label: 'Кому выставлено', wide: true },
    { key: 'currency', label: 'Валюта' },
    { key: 'amount', label: 'Сумма' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
    { key: 'advanceFee', label: 'Пред.вознаграждение', wide: true },
    { key: 'balance', label: 'Остаток' },
]);

const COL_2023: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'billedTo', label: 'Клиент', wide: true },
    { key: 'amount', label: 'Сумма' },
    { key: 'currency', label: 'Валюта' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
]);

const COL_2022: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'billedTo', label: 'Клиент', wide: true },
    { key: 'amount', label: 'Сумма' },
    { key: 'currency', label: 'Валюта' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
]);

const COL_2021: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'billedTo', label: 'Клиент', wide: true },
    { key: 'amount', label: 'Сумма' },
    { key: 'currency', label: 'Валюта' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'uzbSia', label: 'UZB/SIA' },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
]);

const COL_2020: InvoiceRegistryColumnDef[] = withAmountUsd([
    { key: 'seqNo', label: '№' },
    { key: 'issueDate', label: 'Дата выставления' },
    { key: 'dueOrPayment', label: 'Дата оплаты', wide: true },
    { key: 'clientNumber', label: 'Номер' },
    { key: 'billedTo', label: 'Клиент', wide: true },
    { key: 'amount', label: 'Сумма' },
    { key: 'currency', label: 'Валюта' },
    { key: 'details', label: 'Детали', wide: true },
    { key: 'uzbSia', label: 'UZB/SIA' },
    { key: 'statusNote', label: 'Статус', editor: 'status' },
]);

const COL_CHECKLIST: InvoiceRegistryColumnDef[] = [
    { key: 'seqNo', label: '№' },
    { key: 'billedTo', label: 'Client', wide: true },
    { key: 'proposal', label: 'Proposal' },
    { key: 'contractDraft', label: 'Contract Draft' },
    { key: 'contractSigned', label: 'Contract signed' },
    { key: 'addAgreement', label: 'Доп согл', wide: true },
    { key: 'invoice', label: 'Invoice' },
    { key: 'actStamp', label: 'Счет фактура печать/подпись', wide: true },
    { key: 'issued', label: 'Выставлено' },
    { key: 'received', label: 'Получено' },
    { key: 'comments', label: 'КОММЕНТАРИИ', wide: true },
];

const COL_SYSTEM: InvoiceRegistryColumnDef[] = [
    ...COL_ACTIVE.filter((col) => col.key !== 'details').flatMap((col) => (
        col.key === 'amount' ? [{ ...col, editor: 'systemMoney' as const }]
            : col.key === INVOICE_REGISTRY_USD_COLUMN ? [col, PARTNER_NOTE_COLUMN]
            : col.key === 'advanceFee' ? [SYSTEM_PAID_COLUMN, SYSTEM_BANK_COMMISSION_COLUMN]
                : [SYSTEM_LABELS[col.key] ? { ...col, label: SYSTEM_LABELS[col.key]! } : col]
    )),
    { key: 'invoicePdf', label: 'PDF', editor: 'pdf' },
    { key: 'details', label: 'Внутреннее примечание', wide: true, editor: 'note' },
];

/** Sheets up to 2025 differ in columns; from 2026 on all years share them, see getInvoiceRegistrySheet. */
export const INVOICE_REGISTRY_SHEETS: InvoiceRegistrySheetMeta[] = [
    { year: '2025', sheetName: 'Инвойс 2025', columns: COL_2025 },
    { year: '2024', sheetName: 'Инвойс 2024', columns: COL_2024 },
    { year: '2023', sheetName: 'Инвойс 2023', columns: COL_2023 },
    { year: '2022', sheetName: 'Инвойс 2022', columns: COL_2022 },
    { year: '2021', sheetName: 'Инвойс 2021', columns: COL_2021 },
    { year: '2020', sheetName: 'Инвойс 2020', columns: COL_2020 },
    { year: 'checklist', sheetName: 'check list', columns: COL_CHECKLIST },
];

export function getInvoiceRegistrySheet(year: InvoiceRegistryYearId): InvoiceRegistrySheetMeta {
    if (isSystemRegistryYear(year))
        return { year, sheetName: `${registryCalendarYear(year)} (система)`, columns: COL_SYSTEM };
    if (isManualRegistryYear(year))
        return { year, sheetName: `Инвойс ${year}`, columns: COL_ACTIVE };
    return INVOICE_REGISTRY_SHEETS.find((s) => s.year === year) ?? INVOICE_REGISTRY_SHEETS[0]!;
}
