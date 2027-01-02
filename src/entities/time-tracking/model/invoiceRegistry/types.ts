export type InvoiceRegistryYearId = `${number}` | `${number}-system` | 'checklist';

export type InvoiceRegistryRow = {
    id: string;
} & Record<string, string>;

export type InvoiceRegistryColumnDef = {
    key: string;
    label: string;
    wide?: boolean;
    editor?: 'text' | 'status' | 'pdf' | 'note' | 'systemMoney';
};

export type InvoiceRegistrySheetMeta = {
    year: InvoiceRegistryYearId;
    sheetName: string;
    columns: InvoiceRegistryColumnDef[];
};
