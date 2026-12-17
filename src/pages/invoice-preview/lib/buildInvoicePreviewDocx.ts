import type { InvoicePreviewSessionV1 } from '@entities/time-tracking/model/invoicePreviewSession';
import {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    ImageRun,
    LineRuleType,
    Packer,
    type ParagraphChild,
    Paragraph,
    ShadingType,
    Table,
    TableBorders,
    TableCell,
    TableLayoutType,
    TableRow,
    TextRun,
    VerticalAlignTable,
    WidthType,
} from 'docx';
import {
    KOSTA_LEGAL_FIRM,
    coverFirmAddressLines,
    getCoverLetterLabels,
    resolveCoverSalutation,
    resolveCoverIntroParagraph,
    resolveCoverInvoiceParagraph,
    type InvoiceCoverLetterModel,
} from './invoiceCoverLetterModel';
import {
    type InvoicePreviewPackInput,
    packCurrencyCode,
    packInvoiceNumberDisplay,
    packResolveDueIso,
    packResolveIssueIso,
    packUppercaseRibbonDate,
    packZeroCommaAmount,
} from './invoicePreviewPackShared';
import { getInvoice } from '@entities/time-tracking';
import { ensureMehnatSeparatedPack, fixedFeeScopeText, mergeTimeReportPackPreferLiveExpenses, timeReportPackHasContent, trimTrailingEmptyDetailSlots, type InvoiceTimeReportDetailRow, type InvoiceTimeReportPack } from './invoiceTimeReportModel';
import { timeReportChunksForExport } from './invoiceTimeReportChunking';
import { rasterizeInvoiceLogoSvg } from './invoiceCoverLogoRaster';
import { loadCoverSignaturePng } from './invoiceCoverSignature';
import { withIssuedInvoiceTotals } from './issuedInvoiceTotals';
import { overlayExpenseAmountsFromRegistry, resolveInvoiceTimeReportPack } from './resolveInvoiceTimeReportPack';
import { combinedReportDocxChildren } from './combinedReportDocx';
import { planCombinedReportPreviewPages } from './combinedReportPreviewPages';
import { getTimeReportLabels, localizeTimeReportTaskLabel, timeReportHeading, timeReportServicesMonthYear } from './invoiceTimeReportI18n';
import { splitServiceInitiatorName } from './splitServiceInitiatorName';
import { getLegalInvoiceLabels, uppercaseLegalDateDisplay } from './invoiceLegalPageI18n';
import {
    invoicePreviewPageCount,
    legalBillToBankingRows,
    isBankingPlaceholderValue,
    resolveLegalCaseDetailLine,
    resolveLegalExtraExpensesAmount,
    resolveLegalExtraExpensesLabel,
    resolveLegalFirmBankingLines,
    resolveLegalOverrideText,
    resolveLegalPaymentDisclaimer,
    resolveLegalServiceLines,
    resolveLegalThanksLine,
    type InvoiceLegalPageOverrides,
} from './invoiceLegalPageModel';

const cellBorderNil = {
    top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const;

function h(pt: number): number {
    return Math.round(pt * 2);
}

const DOC_FONT = 'Calibri Light';
const DOC_FONT_REGULAR = 'Calibri';
const DOC_SIZE = h(8);
const DOC_LINE = 239;

function px(value: number): number {
    return Math.round(value * 15);
}

function gap(pixels: number): Paragraph {
    return new Paragraph({
        spacing: { before: 0, after: 0, line: Math.max(px(1), px(pixels)), lineRule: LineRuleType.EXACT },
        children: [new TextRun({ text: '\u200b', size: 2, font: DOC_FONT })],
    });
}

const NO_CELL_MARGINS = { top: 0, bottom: 0, left: 0, right: 0 } as const;

function solidBorders(color: string) {
    const side = { style: BorderStyle.SINGLE, size: 2, color };
    return { top: side, bottom: side, left: side, right: side };
}

function blankFooter(): Footer {
    return new Footer({ children: [new Paragraph({ children: [] })] });
}

function coverTextRuns(text: string, extra?: { bold?: boolean }): TextRun[] {
    const lines = String(text ?? '').split(/\r?\n/);
    return lines.map((line, index) => new TextRun({
        text: line.length > 0 ? line : '\u00a0',
        bold: extra?.bold,
        break: index > 0 ? 1 : undefined,
        size: DOC_SIZE,
        font: DOC_FONT,
    }));
}

function contactParagraph(text: string, spacingAfter = 20): Paragraph {
    return new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: spacingAfter, line: px(10.8), lineRule: LineRuleType.EXACT },
        children: [new TextRun({
            text,
            font: 'Gotham Pro',
            size: 12,
            color: '64748B',
        })],
    });
}

function coverChildren(
    model: InvoiceCoverLetterModel,
    logoHeaderRuns: ParagraphChild[],
    signatureRuns: ParagraphChild[] = [],
): (Paragraph | Table)[] {
    const headerTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        margins: NO_CELL_MARGINS,
        borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        },
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderNil,
                        verticalAlign: VerticalAlignTable.TOP,
                        width: { size: 48, type: WidthType.PERCENTAGE },
                        children: [new Paragraph({
                            alignment: AlignmentType.LEFT,
                            spacing: { after: 0, line: px(36), lineRule: LineRuleType.AT_LEAST },
                            children: logoHeaderRuns.length
                                ? logoHeaderRuns
                                : [new TextRun({ text: '\u200b', size: DOC_SIZE, font: DOC_FONT })],
                        })],
                    }),
                    new TableCell({
                        borders: cellBorderNil,
                        verticalAlign: VerticalAlignTable.TOP,
                        width: { size: 52, type: WidthType.PERCENTAGE },
                        children: [
                            ...coverFirmAddressLines(model.coverLanguage).map((line) => (
                                contactParagraph(line, 0)
                            )),
                            contactParagraph(KOSTA_LEGAL_FIRM.phone, px(9.2)),
                            contactParagraph(KOSTA_LEGAL_FIRM.email, 0),
                            contactParagraph(KOSTA_LEGAL_FIRM.web, 0),
                        ],
                    }),
                ],
            }),
        ],
    });

    const body: (Paragraph | Table)[] = [
        headerTable,
        new Paragraph({
            spacing: { before: px(29), after: 0 },
            children: [new TextRun({ text: model.letterDateDisplay, size: DOC_SIZE, font: DOC_FONT })],
        }),
        new Paragraph({ spacing: { before: px(25) }, children: coverTextRuns(model.recipientCompany, { bold: true }) }),
        new Paragraph({ spacing: { before: px(3) }, children: coverTextRuns(model.recipientAddressLines[0]) }),
    ];

    const coverAddrExtra = String(model.recipientAddressLines[1] ?? '');
    if (coverAddrExtra) {
        body.push(new Paragraph({
            children: coverTextRuns(coverAddrExtra),
        }));
    }

    const labels = getCoverLetterLabels(model.coverLanguage);

    body.push(
        new Paragraph({ spacing: { before: px(19) }, children: coverTextRuns(`${labels.attention}: ${model.attentionName}`, { bold: true }) }),
        new Paragraph({ spacing: { before: px(2) }, children: coverTextRuns(model.attentionTitle) }),
        new Paragraph({ spacing: { before: px(20) }, children: coverTextRuns(`${resolveCoverSalutation(model)} ${model.attentionName},`) }),
        new Paragraph({
            spacing: { before: px(16) },
            children: coverTextRuns(resolveCoverIntroParagraph(model)),
        }),
        new Paragraph({
            spacing: { before: px(16) },
            children: coverTextRuns(resolveCoverInvoiceParagraph(model)),
        }),
        new Paragraph({ spacing: { before: px(26) }, children: [new TextRun({ text: labels.closing, size: DOC_SIZE, font: DOC_FONT })] }),
        new Paragraph({
            spacing: { before: px(signatureRuns.length ? 32 : 64), after: 0, line: px(80), lineRule: LineRuleType.AT_LEAST },
            children: signatureRuns.length
                ? signatureRuns
                : [new TextRun({ text: '\u200b', size: DOC_SIZE, font: DOC_FONT })],
        }),
        new Paragraph({
            spacing: { before: px(2), after: 0, line: px(1), lineRule: LineRuleType.EXACT },
            indent: { right: px(635 - 224) },
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C4C1F6', space: 0 } },
            children: [new TextRun({ text: '\u200b', size: 2, font: DOC_FONT })],
        }),
        new Paragraph({ spacing: { before: px(6) }, children: [new TextRun({ text: model.signatoryName, bold: true, size: DOC_SIZE, font: DOC_FONT })] }),
        new Paragraph({ children: coverTextRuns(model.signatoryTitle) }),
    );

    return body;
}

function mmToTwip(mm: number): number {
    return Math.round((mm * 72 / 25.4) * 20);
}

const PAGE_MARGIN_TWIPS = {
    top: mmToTwip(20),
    right: mmToTwip(12),
    bottom: mmToTwip(20),
    left: mmToTwip(30),
} as const;
const INV_RED = 'E83337';

const cellBorderGrid = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const;

const cellBorderRow = {
    top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const;

const TR_HEAD_MARGINS = { top: px(6.4), bottom: px(6.4), left: px(5.6), right: px(5.6) } as const;
const TR_BODY_MARGINS = { top: px(6.72), bottom: px(6.72), left: px(7.2), right: px(7.2) } as const;
const TR_FOOT_MARGINS = { top: px(8), bottom: 0, left: px(5.6), right: px(5.6) } as const;

function pctWidths(weights: readonly number[]): number[] {
    const s = weights.reduce((a, b) => a + b, 0);
    const floored = weights.map((w) => Math.floor((100 * w) / s));
    const diff = 100 - floored.reduce((a, b) => a + b, 0);
    floored[floored.length - 1] = (floored[floored.length - 1] ?? 1) + diff;
    return floored;
}

function trHeadCell(txt: string, pct: number): TableCell {
    return new TableCell({
        borders: cellBorderNil,
        margins: TR_HEAD_MARGINS,
        width: { size: pct, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.SOLID, fill: INV_RED, color: INV_RED },
        verticalAlign: VerticalAlignTable.CENTER,
        children: [new Paragraph({
            children: [new TextRun({ text: txt, bold: true, color: 'FFFFFF', size: DOC_SIZE, font: DOC_FONT })],
        })],
    });
}

type DocParaAlign = (typeof AlignmentType)[keyof typeof AlignmentType];

function trBodyTextCell(txt: string, pct: number, align: DocParaAlign): TableCell {
    const t = txt.replace(/^\s+/, '');
    const lines = t.length ? t.split(/\r?\n/) : ['\u00a0'];
    return new TableCell({
        borders: cellBorderRow,
        margins: TR_BODY_MARGINS,
        width: { size: pct, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlignTable.TOP,
        children: lines.map((line) => new Paragraph({
            alignment: align,
            spacing: { before: 0, after: 0 },
            children: [
                new TextRun({
                    text: (line.length ? line : '\u00a0').replace(/[ \t]+$/g, (spaces) => '\u00A0'.repeat(spaces.length)),
                    size: DOC_SIZE,
                    font: DOC_FONT,
                    color: '475569',
                }),
            ],
        })),
    });
}

function trFootValueCell(txt: string, pct: number, align: DocParaAlign): TableCell {
    const t = txt.trim();
    return new TableCell({
        borders: cellBorderGrid,
        margins: TR_FOOT_MARGINS,
        width: { size: pct, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlignTable.TOP,
        children: [new Paragraph({
            alignment: align,
            children: [
                new TextRun({ text: t.length ? t : '\u00a0', bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT }),
            ],
        })],
    });
}

type TimeReportDocxChunkOpts = {
    continuation: boolean;
    pageNumStr: string;
    isLastChunk: boolean;
    showInitiatorName?: boolean;
};

function timeReportDocxSectionChildren(
    model: InvoiceCoverLetterModel,
    pack: InvoiceTimeReportPack,
    detailChunk: readonly InvoiceTimeReportDetailRow[],
    opts: TimeReportDocxChunkOpts,
): (Paragraph | Table)[] {
    const cur = packCurrencyCode(model);
    const labels = getTimeReportLabels(model.coverLanguage);
    const amountHdr = labels.amount(cur);
    const showName = opts.showInitiatorName === true;
    const DW = pctWidths(showName ? [10, 14, 10, 11, 11, 10, 17, 17] : [12, 16, 12, 14, 10, 18, 18]);
    const hoursI = showName ? 5 : 4;
    const rateI = showName ? 6 : 5;
    const amountI = showName ? 7 : 6;
    const totalSpan = showName ? 5 : 4;
    const detailCells = (r: InvoiceTimeReportDetailRow) => {
        const description = r.description;
        const split = showName ? splitServiceInitiatorName(description) : null;
        return [
            trBodyTextCell(r.date, DW[0]!, AlignmentType.LEFT),
            trBodyTextCell(r.initials, DW[1]!, AlignmentType.LEFT),
            trBodyTextCell(localizeTimeReportTaskLabel(r.task, model.coverLanguage), DW[2]!, AlignmentType.LEFT),
            trBodyTextCell(split ? split.note : description, DW[3]!, AlignmentType.LEFT),
            ...(showName ? [trBodyTextCell(split?.name ?? '', DW[4]!, AlignmentType.LEFT)] : []),
            trBodyTextCell(r.hours, DW[hoursI]!, AlignmentType.RIGHT),
            trBodyTextCell(r.hourlyRate, DW[rateI]!, AlignmentType.RIGHT),
            trBodyTextCell(r.amount, DW[amountI]!, AlignmentType.RIGHT),
        ];
    };
    const SW = pctWidths([22, 18, 18, 10, 16, 16]);

    const detailHeader = new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
            trHeadCell(labels.date, DW[0] ?? 12),
            trHeadCell(labels.initials, DW[1] ?? 10),
            trHeadCell(labels.task, DW[2] ?? 11),
            trHeadCell(labels.description, DW[3] ?? 22),
            ...(showName ? [trHeadCell(labels.initiatorName, DW[4] ?? 12)] : []),
            trHeadCell(labels.hours, DW[hoursI] ?? 9),
            trHeadCell(labels.rate, DW[rateI] ?? 14),
            trHeadCell(amountHdr, DW[amountI] ?? 22),
        ],
    });
    const detailBodyRows: TableRow[] = detailChunk.map((r) => new TableRow({
        cantSplit: true,
        children: detailCells(r),
    }));

    if (opts.isLastChunk) {
        detailBodyRows.push(new TableRow({
            children: [
                new TableCell({
                    borders: cellBorderGrid,
                    margins: TR_FOOT_MARGINS,
                    columnSpan: totalSpan,
                    children: [new Paragraph({
                        children: [new TextRun({ text: labels.total, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                    })],
                }),
                trFootValueCell(pack.detailTotalHoursDisplay, DW[hoursI]!, AlignmentType.RIGHT),
                trFootValueCell('—', DW[rateI]!, AlignmentType.RIGHT),
                trFootValueCell(pack.detailTotalAmountDisplay, DW[amountI]!, AlignmentType.RIGHT),
            ],
        }));
    }

    const tableOpts = {
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        margins: TR_BODY_MARGINS,
    };

    const detailTbl = new Table({
        ...tableOpts,
        rows: [detailHeader, ...detailBodyRows],
    });

    const confidentialRow = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        margins: NO_CELL_MARGINS,
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderNil,
                        width: { size: 86, type: WidthType.PERCENTAGE },
                        children: [new Paragraph({ children: [new TextRun({ text: '\u200b', size: h(2), font: DOC_FONT })] })],
                    }),
                    new TableCell({
                        borders: cellBorderNil,
                        width: { size: 14, type: WidthType.PERCENTAGE },
                        shading: { type: ShadingType.SOLID, fill: INV_RED, color: INV_RED },
                        margins: { top: px(5.6), bottom: px(5.6), left: px(8.8), right: px(8.8) },
                        children: [new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { line: px(13.2), lineRule: LineRuleType.EXACT },
                            children: [new TextRun({
                                text: labels.confidential,
                                allCaps: true,
                                characterSpacing: px(0.44),
                                bold: true,
                                color: 'FFFFFF',
                                size: DOC_SIZE,
                                font: DOC_FONT,
                            })],
                        })],
                    }),
                ],
            }),
        ],
    });

    const titleText = timeReportHeading({
        language: model.coverLanguage,
        servicesMonthYear: timeReportServicesMonthYear(pack, model.servicesMonthYear, model.coverLanguage),
        continuation: opts.continuation,
        reportTitle: pack.reportTitle,
        reportTitleContinued: pack.reportTitleContinued,
    });

    const out: (Paragraph | Table)[] = [
        confidentialRow,
        new Paragraph({
            spacing: { before: px(5), after: 0, line: px(1), lineRule: LineRuleType.EXACT },
            border: { bottom: { style: BorderStyle.SINGLE, color: INV_RED, size: 12, space: 0 } },
            children: [new TextRun({ text: '\u200b', size: 2, font: DOC_FONT })],
        }),
        ...titleText.split(/\r?\n/).map((line, index, lines) => new Paragraph({
            spacing: { before: index === 0 ? px(13) : 0, after: index === lines.length - 1 ? px(10) : 0, line: px(13.75), lineRule: LineRuleType.AT_LEAST },
            children: [new TextRun({
                text: line.length ? line : '\u00a0',
                allCaps: true,
                characterSpacing: px(0.66),
                bold: true,
                size: DOC_SIZE,
                font: DOC_FONT,
                color: INV_RED,
            })],
        })),
        detailTbl,
    ];

    if (opts.isLastChunk) {
        const mehnatRows = trimTrailingEmptyDetailSlots(pack.mehnatSlots ?? []);
        if (mehnatRows.length > 0) {
            const MW = pctWidths(showName ? [10, 14, 10, 11, 10, 14, 14, 17] : [12, 16, 11, 13, 15, 15, 18]);
            const mHoursI = showName ? 5 : 4;
            const mRateI = showName ? 6 : 5;
            const mAmountI = showName ? 7 : 6;
            const mehnatCells = (r: InvoiceTimeReportDetailRow) => {
                const description = r.description;
                const split = showName ? splitServiceInitiatorName(description) : null;
                return [
                    trBodyTextCell(r.date, MW[0]!, AlignmentType.LEFT),
                    trBodyTextCell(r.initials, MW[1]!, AlignmentType.LEFT),
                    trBodyTextCell(localizeTimeReportTaskLabel(r.task, model.coverLanguage), MW[2]!, AlignmentType.LEFT),
                    trBodyTextCell(split ? split.note : description, MW[3]!, AlignmentType.LEFT),
                    ...(showName ? [trBodyTextCell(split?.name ?? '', MW[4]!, AlignmentType.LEFT)] : []),
                    trBodyTextCell(r.hours, MW[mHoursI]!, AlignmentType.RIGHT),
                    trBodyTextCell(r.hourlyRate, MW[mRateI]!, AlignmentType.RIGHT),
                    trBodyTextCell(r.amount, MW[mAmountI]!, AlignmentType.RIGHT),
                ];
            };
            const mehnatHeader = new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: [
                    trHeadCell(labels.date, MW[0] ?? 13),
                    trHeadCell(labels.initials, MW[1] ?? 8),
                    trHeadCell(labels.task, MW[2] ?? 12),
                    trHeadCell(labels.description, MW[3] ?? 16),
                    ...(showName ? [trHeadCell(labels.initiatorName, MW[4] ?? 10)] : []),
                    trHeadCell(labels.perRecording, MW[mHoursI] ?? 18),
                    trHeadCell(labels.rate, MW[mRateI] ?? 15),
                    trHeadCell(amountHdr, MW[mAmountI] ?? 18),
                ],
            });
            const mehnatBodyRows: TableRow[] = mehnatRows.map((r) => new TableRow({
                cantSplit: true,
                children: mehnatCells(r),
            }));
            mehnatBodyRows.push(new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderGrid,
                        margins: TR_FOOT_MARGINS,
                        columnSpan: totalSpan,
                        children: [new Paragraph({
                            children: [new TextRun({ text: labels.total, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                        })],
                    }),
                    trFootValueCell(pack.mehnatTotalHoursDisplay, MW[mHoursI]!, AlignmentType.RIGHT),
                    trFootValueCell('—', MW[mRateI]!, AlignmentType.RIGHT),
                    trFootValueCell(pack.mehnatTotalAmountDisplay, MW[mAmountI]!, AlignmentType.RIGHT),
                ],
            }));
            out.push(
                new Paragraph({
                    spacing: { before: px(18), after: px(8) },
                    children: [new TextRun({ text: labels.mehnatTitle, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                }),
                new Table({
                    ...tableOpts,
                    rows: [mehnatHeader, ...mehnatBodyRows],
                }),
            );
        }

        const fixedFeeRows = trimTrailingEmptyDetailSlots(pack.fixedFeeSlots ?? []);
        if (fixedFeeRows.length > 0) {
            const FW = pctWidths([46, 24, 30]);
            const fixedFeeHeader = new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: [
                    trHeadCell(labels.fixedFeeScope, FW[0] ?? 46),
                    trHeadCell(labels.fixedFeeCol, FW[1] ?? 24),
                    trHeadCell(labels.fixedFeeAmount, FW[2] ?? 30),
                ],
            });
            const fixedFeeBodyRows: TableRow[] = fixedFeeRows.map((r) => new TableRow({
                cantSplit: true,
                children: [
                    trBodyTextCell(fixedFeeScopeText(r), FW[0]!, AlignmentType.LEFT),
                    trBodyTextCell(labels.fixedFeeCol, FW[1]!, AlignmentType.LEFT),
                    trBodyTextCell(r.amount, FW[2]!, AlignmentType.RIGHT),
                ],
            }));
            fixedFeeBodyRows.push(new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderGrid,
                        margins: TR_FOOT_MARGINS,
                        columnSpan: 2,
                        children: [new Paragraph({
                            children: [new TextRun({ text: labels.total, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                        })],
                    }),
                    trFootValueCell(pack.fixedFeeTotalAmountDisplay ?? '', FW[2]!, AlignmentType.RIGHT),
                ],
            }));
            out.push(
                new Paragraph({
                    spacing: { before: px(18), after: px(8) },
                    children: [new TextRun({ text: labels.fixedFeeTitle, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                }),
                new Table({
                    ...tableOpts,
                    rows: [fixedFeeHeader, ...fixedFeeBodyRows],
                }),
            );
        }

        const summaryHeader = new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
                trHeadCell(labels.initials, SW[0] ?? 9),
                trHeadCell(labels.name, SW[1] ?? 26),
                trHeadCell(labels.titleCol, SW[2] ?? 26),
                trHeadCell(labels.hours, SW[3] ?? 13),
                trHeadCell(labels.hourlyRate, SW[4] ?? 13),
                trHeadCell(labels.totalPrice(cur), SW[5] ?? 13),
            ],
        });
        const summaryDataRows: TableRow[] = pack.summarySlots.map((r) => new TableRow({
            cantSplit: true,
            children: [
                trBodyTextCell(r.initials, SW[0]!, AlignmentType.LEFT),
                trBodyTextCell(r.name, SW[1]!, AlignmentType.LEFT),
                trBodyTextCell(r.title, SW[2]!, AlignmentType.LEFT),
                trBodyTextCell(r.hours, SW[3]!, AlignmentType.RIGHT),
                trBodyTextCell(r.hourlyRate, SW[4]!, AlignmentType.RIGHT),
                trBodyTextCell(r.totalPrice, SW[5]!, AlignmentType.RIGHT),
            ],
        }));

        const sumGrandAmt = pack.summaryGrandAmountDisplay.trim().length ? pack.summaryGrandAmountDisplay : cur;

        summaryDataRows.push(new TableRow({
            children: [
                new TableCell({
                    borders: cellBorderGrid,
                    margins: TR_FOOT_MARGINS,
                    columnSpan: 3,
                    children: [new Paragraph({
                        children: [new TextRun({ text: labels.total, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                    })],
                }),
                trFootValueCell(pack.summaryGrandHoursDisplay, SW[3]!, AlignmentType.RIGHT),
                trFootValueCell('—', SW[4]!, AlignmentType.RIGHT),
                trFootValueCell(sumGrandAmt, SW[5]!, AlignmentType.RIGHT),
            ],
        }));

        const sumTbl = new Table({
            ...tableOpts,
            rows: [summaryHeader, ...summaryDataRows],
        });

        out.push(
            new Paragraph({
                spacing: { before: px(18), after: px(8) },
                children: [new TextRun({ text: labels.summaryTitle, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
            }),
            sumTbl,
        );

        const expenseRows = trimTrailingEmptyDetailSlots(pack.expenseSlots);
        if (expenseRows.length > 0) {
            const EW = pctWidths([18, 52, 30]);
            const expenseHeader = new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: [
                    trHeadCell(labels.date, EW[0] ?? 18),
                    trHeadCell(labels.description, EW[1] ?? 52),
                    trHeadCell(amountHdr, EW[2] ?? 30),
                ],
            });
            const expenseDataRows: TableRow[] = expenseRows.map((r) => new TableRow({
                cantSplit: true,
                children: [
                    trBodyTextCell(r.date, EW[0]!, AlignmentType.LEFT),
                    trBodyTextCell(r.description, EW[1]!, AlignmentType.LEFT),
                    trBodyTextCell(r.amount, EW[2]!, AlignmentType.RIGHT),
                ],
            }));
            expenseDataRows.push(new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderGrid,
                        margins: TR_FOOT_MARGINS,
                        columnSpan: 2,
                        children: [new Paragraph({
                            children: [new TextRun({ text: labels.total, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                        })],
                    }),
                    trFootValueCell(pack.expenseTotalAmountDisplay, EW[2]!, AlignmentType.RIGHT),
                ],
            }));
            out.push(
                new Paragraph({
                    spacing: { before: px(18), after: px(8) },
                    children: [new TextRun({ text: labels.expensesTitle, bold: true, color: INV_RED, size: DOC_SIZE, font: DOC_FONT })],
                }),
                new Table({
                    ...tableOpts,
                    rows: [expenseHeader, ...expenseDataRows],
                }),
            );
        }
    }

    return out;
}

function timeReportFooter(pageNumStr: string): Footer {
    return new Footer({
        children: [
            new Paragraph({
                indent: { left: -px(68) },
                spacing: { before: 0, after: px(8), line: px(1), lineRule: LineRuleType.EXACT },
                border: { bottom: { style: BorderStyle.SINGLE, color: INV_RED, size: 4, space: 0 } },
                children: [new TextRun({ text: '\u200b', size: 2, font: DOC_FONT })],
            }),
            new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 0, after: 0 },
                children: [new TextRun({
                    text: `\u00a0${pageNumStr}\u00a0`,
                    bold: true,
                    color: '1A0A0C',
                    size: DOC_SIZE,
                    font: DOC_FONT,
                    border: { style: BorderStyle.SINGLE, size: 4, color: INV_RED, space: 1 },
                    shading: { type: ShadingType.CLEAR, fill: 'FDF2F2', color: 'auto' },
                })],
            }),
        ],
    });
}

function invoiceRibbonTable(leftText: string, rightText: string): Table {
    const redCell = (widthPct: number, align: (typeof AlignmentType)[keyof typeof AlignmentType], text: string): TableCell =>
        new TableCell({
            borders: solidBorders(INV_RED),
            width: { size: widthPct, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.SOLID, fill: INV_RED, color: INV_RED },
            margins: { top: px(7), bottom: px(7), left: px(11), right: px(11) },
            children: [new Paragraph({
                alignment: align,
                children: [new TextRun({ text, allCaps: true, characterSpacing: px(0.495), bold: true, color: 'FFFFFF', size: DOC_SIZE, font: DOC_FONT })],
            })],
        });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        margins: NO_CELL_MARGINS,
        rows: [
            new TableRow({
                children: [
                    redCell(53, AlignmentType.LEFT, leftText),
                    redCell(47, AlignmentType.RIGHT, rightText),
                ],
            }),
        ],
    });
}

function legalInvoiceDocxBlocks(
    model: InvoiceCoverLetterModel,
    session: InvoicePreviewSessionV1 | null,
    logoRuns: ParagraphChild[],
    legalOverrides?: InvoiceLegalPageOverrides,
): (Paragraph | Table)[] {
    const labels = getLegalInvoiceLabels(model.coverLanguage);
    const issueIso = packResolveIssueIso(session);
    const dueIso = packResolveDueIso(session, issueIso);
    const zeroFallback = packZeroCommaAmount(model);
    const ribbonIssue = uppercaseLegalDateDisplay(
        resolveLegalOverrideText(
            legalOverrides?.issueDateDisplay,
            packUppercaseRibbonDate(issueIso, model.coverLanguage),
        ),
        model.coverLanguage,
    );
    const dueBanner = uppercaseLegalDateDisplay(
        resolveLegalOverrideText(
            legalOverrides?.dueDateDisplay,
            packUppercaseRibbonDate(dueIso, model.coverLanguage),
        ),
        model.coverLanguage,
    );
    const invNo = resolveLegalOverrideText(legalOverrides?.invoiceNumber, packInvoiceNumberDisplay(session));
    const vatAmount = resolveLegalOverrideText(legalOverrides?.vatAmount, zeroFallback);
    const extraExpensesAmount = resolveLegalExtraExpensesAmount(
        legalOverrides?.extraExpensesAmount,
        model.extraFixedFeeFormatted,
        zeroFallback,
    );
    const servicesAmount = model.servicesAmountFormatted?.trim() || model.totalFormatted;
    const firmAddress = resolveLegalOverrideText(legalOverrides?.firmAddress, KOSTA_LEGAL_FIRM.addressLine);
    const caseLine = resolveLegalCaseDetailLine(session, legalOverrides, model.coverLanguage);
    const cur = packCurrencyCode(model);
    const serviceLines = resolveLegalServiceLines(model, legalOverrides);
    const showItemNo = serviceLines.length > 1;
    const paymentDisclaimer = resolveLegalPaymentDisclaimer(legalOverrides, model.coverLanguage);
    const thanksLine = resolveLegalThanksLine(legalOverrides, model.coverLanguage);

    const firmBankLines = resolveLegalFirmBankingLines(cur, legalOverrides, model.coverLanguage);
    const extendedFirmRequisites = Boolean(
        legalOverrides?.recipientName?.trim()
        || legalOverrides?.oked?.trim()
        || legalOverrides?.correspondentBik?.trim(),
    );
    const firmParas = [
        ...(extendedFirmRequisites
            ? []
            : [
                new Paragraph({
                    spacing: { after: px(4) },
                    children: [new TextRun({ text: `${KOSTA_LEGAL_FIRM.brandName} LF`, allCaps: true, characterSpacing: px(0.66), bold: true, color: '1E293B', size: DOC_SIZE, font: DOC_FONT })],
                }),
            ]),
        ...(extendedFirmRequisites ? firmBankLines : [firmAddress, ...firmBankLines]).map((txt) =>
            new Paragraph({
                spacing: { after: 0 },
                children: [new TextRun({ text: txt, color: '64748B', size: DOC_SIZE, font: DOC_FONT })],
            })),
    ];

    const masthead = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TableBorders.NONE,
        margins: NO_CELL_MARGINS,
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderNil,
                        width: { size: 55, type: WidthType.PERCENTAGE },
                        children: firmParas,
                    }),
                    new TableCell({
                        borders: cellBorderNil,
                        verticalAlign: VerticalAlignTable.TOP,
                        width: { size: 45, type: WidthType.PERCENTAGE },
                        children: [new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: logoRuns.length ? logoRuns : [new TextRun({ text: '\u200b', size: DOC_SIZE, font: DOC_FONT })],
                        })],
                    }),
                ],
            }),
        ],
    });

    const ribbon = invoiceRibbonTable(labels.invoiceNo(invNo), ribbonIssue);

    const billChildren: Paragraph[] = [
        new Paragraph({
            spacing: { after: px(11) },
            border: { bottom: { style: BorderStyle.SINGLE, color: '334155', size: 12, space: 4 } },
            children: [new TextRun({ text: labels.billTo, allCaps: true, characterSpacing: px(0.88), bold: true, color: '1E293B', size: DOC_SIZE, font: DOC_FONT })],
        }),
        new Paragraph({
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: model.recipientCompany, bold: true, color: '0F172A', size: DOC_SIZE, font: DOC_FONT })],
        }),
        new Paragraph({
            spacing: { before: px(6), after: 0 },
            children: [new TextRun({ text: `${labels.address}:`, allCaps: true, characterSpacing: px(0.44), bold: true, color: '64748B', size: DOC_SIZE, font: DOC_FONT })],
        }),
    ];
    const billAddressLines = [model.recipientAddressLines[0], model.recipientAddressLines[1]]
        .flatMap((s) => String(s ?? '').split(/\r?\n/))
        .map((s) => s.trim())
        .filter(Boolean);
    billAddressLines.forEach((line) => {
        billChildren.push(new Paragraph({
            spacing: { after: 0 },
            children: [new TextRun({ text: line, color: '64748B', size: DOC_SIZE, font: DOC_FONT })],
        }));
    });
    const billBankRows = legalBillToBankingRows(legalOverrides, model.coverLanguage, { omitPlaceholders: true })
        .filter((row) => !isBankingPlaceholderValue(row.value));
    billBankRows.forEach((row) => {
        billChildren.push(new Paragraph({
            spacing: { after: 0 },
            children: [
                new TextRun({ text: `${row.label}: `, color: '707784', size: DOC_SIZE, font: DOC_FONT }),
                new TextRun({ text: row.value, color: '707784', size: DOC_SIZE, font: DOC_FONT }),
            ],
        }));
    });

    const caseChildren: Paragraph[] = [
        new Paragraph({
            spacing: { after: px(11) },
            border: { bottom: { style: BorderStyle.SINGLE, color: '334155', size: 12, space: 4 } },
            children: [new TextRun({ text: labels.caseDetails, allCaps: true, characterSpacing: px(0.88), bold: true, color: '1E293B', size: DOC_SIZE, font: DOC_FONT })],
        }),
        new Paragraph({
            spacing: { before: 0 },
            children: [new TextRun({ text: caseLine, size: DOC_SIZE, font: DOC_FONT })],
        }),
    ];

    const panels = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        margins: NO_CELL_MARGINS,
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: cellBorderNil,
                        margins: { top: 0, bottom: 0, left: 0, right: px(29) },
                        width: { size: 52, type: WidthType.PERCENTAGE },
                        children: billChildren,
                    }),
                    new TableCell({
                        borders: cellBorderNil,
                        width: { size: 48, type: WidthType.PERCENTAGE },
                        children: caseChildren,
                    }),
                ],
            }),
        ],
    });

    const svcHeadBorders = solidBorders('1A1A1A');
    const descWidth = showItemNo ? 42 : 50;
    const noWidth = showItemNo ? 8 : 0;
    const svcHead = new TableRow({
        children: [
            ...(showItemNo
                ? [new TableCell({
                    borders: svcHeadBorders,
                    width: { size: noWidth, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.SOLID, fill: '1A1A1A', color: '1A1A1A' },
                    verticalAlign: VerticalAlignTable.CENTER,
                    children: [new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: labels.itemNo, bold: true, allCaps: true, characterSpacing: px(0.66), color: 'FFFFFF', size: DOC_SIZE, font: DOC_FONT_REGULAR })],
                    })],
                })]
                : []),
            new TableCell({
                borders: svcHeadBorders,
                width: { size: descWidth, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.SOLID, fill: '1A1A1A', color: '1A1A1A' },
                verticalAlign: VerticalAlignTable.CENTER,
                children: [new Paragraph({
                    children: [new TextRun({ text: labels.description, bold: true, allCaps: true, characterSpacing: px(0.66), color: 'FFFFFF', size: DOC_SIZE, font: DOC_FONT_REGULAR })],
                })],
            }),
            new TableCell({
                borders: svcHeadBorders,
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.SOLID, fill: '1A1A1A', color: '1A1A1A' },
                verticalAlign: VerticalAlignTable.CENTER,
                children: [new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [new TextRun({ text: labels.total(cur), bold: true, allCaps: true, characterSpacing: px(0.66), color: 'FFFFFF', size: DOC_SIZE, font: DOC_FONT_REGULAR })],
                })],
            }),
        ],
    });
    const svcBodyBorders = {
        top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: INV_RED, space: 0 },
        left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    };
    const svcBodyRows = serviceLines.map((row, idx) => new TableRow({
        children: [
            ...(showItemNo
                ? [new TableCell({
                    borders: svcBodyBorders,
                    width: { size: noWidth, type: WidthType.PERCENTAGE },
                    verticalAlign: VerticalAlignTable.BOTTOM,
                    margins: { top: px(8.8), bottom: px(7.2), left: px(8.8), right: px(8.8) },
                    children: [new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: String(idx + 1), size: DOC_SIZE, font: DOC_FONT_REGULAR, color: '334155' })],
                    })],
                })]
                : []),
            new TableCell({
                borders: svcBodyBorders,
                width: { size: descWidth, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlignTable.BOTTOM,
                margins: { top: px(8.8), bottom: px(7.2), left: px(8.8), right: px(8.8) },
                children: [new Paragraph({
                    children: [new TextRun({ text: row.description, size: DOC_SIZE, font: DOC_FONT_REGULAR, color: '334155' })],
                })],
            }),
            new TableCell({
                borders: svcBodyBorders,
                width: { size: 50, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlignTable.BOTTOM,
                margins: { top: px(8.8), bottom: px(7.2), left: px(8.8), right: px(8.8) },
                children: [new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [new TextRun({
                        text: row.amountFormatted || (serviceLines.length === 1 ? servicesAmount : ''),
                        color: '334155',
                        size: DOC_SIZE,
                        font: DOC_FONT_REGULAR,
                    })],
                })],
            }),
        ],
    }));
    const svcTbl = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TableBorders.NONE,
        margins: { top: px(6.4), bottom: px(6.4), left: px(8.8), right: px(8.8) },
        rows: [svcHead, ...svcBodyRows],
    });

    type TotalsBorders = {
        top: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string; space?: number };
        bottom: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string; space?: number };
        left: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string; space?: number };
        right: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string; space?: number };
    };
    const totalsNil: TotalsBorders = {
        top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
        right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
    };
    const mkTotalRow = (label: string, value: string, due: boolean, borders: TotalsBorders) => new TableRow({
        children: [
            new TableCell({
                borders,
                width: { size: 70, type: WidthType.PERCENTAGE },
                children: [new Paragraph({
                    children: [new TextRun({
                        text: label,
                        allCaps: true,
                        characterSpacing: px(0.44),
                        bold: true,
                        color: due ? INV_RED : '334155',
                        size: DOC_SIZE,
                        font: DOC_FONT_REGULAR,
                    })],
                })],
            }),
            new TableCell({
                borders,
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [new TextRun({
                        text: value,
                        bold: true,
                        color: '1E293B',
                        size: DOC_SIZE,
                        font: DOC_FONT_REGULAR,
                    })],
                })],
            }),
        ],
    });
    const totalsTbl = new Table({
        width: { size: 56, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        alignment: AlignmentType.RIGHT,
        borders: TableBorders.NONE,
        margins: { top: 0, bottom: px(3), left: 0, right: 0 },
        rows: [
            mkTotalRow(labels.subtotal, servicesAmount, false, totalsNil),
            mkTotalRow(labels.vat, vatAmount, false, totalsNil),
            mkTotalRow(resolveLegalExtraExpensesLabel(legalOverrides?.extraExpensesLabel, labels.extraExpenses), extraExpensesAmount, false, totalsNil),
            mkTotalRow(labels.totalDueBy(dueBanner), model.totalFormatted, true, totalsNil),
        ],
    });

    return [
        masthead,
        gap(13),
        ribbon,
        gap(20),
        panels,
        gap(29),
        svcTbl,
        gap(18),
        totalsTbl,
        new Paragraph({
            spacing: { before: px(66), after: 0 },
            alignment: AlignmentType.CENTER,
            children: [new TextRun({
                text: thanksLine,
                italics: true,
                size: DOC_SIZE,
                font: 'Georgia',
                color: '6B7280',
            })],
        }),
        ...(legalOverrides?.paymentDisclaimerHidden ? [] : [new Paragraph({
            spacing: { before: px(23), line: px(17.05), lineRule: LineRuleType.AT_LEAST },
            alignment: AlignmentType.LEFT,
            children: [new TextRun({
                text: paymentDisclaimer,
                size: DOC_SIZE,
                font: DOC_FONT_REGULAR,
                color: '4B5563',
            })],
        })]),
    ];
}

export async function buildInvoicePreviewDocxBlob(rawInput: InvoicePreviewPackInput): Promise<Blob> {
    const input = await withIssuedInvoiceTotals(rawInput);
    const { model, session, timeReportPack: timeReportOverride, legalOverrides, selectedPageNumbers } = input;
    const coverLogoRuns: ParagraphChild[] = [];
    const legalLogoRuns: ParagraphChild[] = [];
    const coverSignatureRuns: ParagraphChild[] = [];
    if (typeof window !== 'undefined') {
        const [coverRaster, legalRaster, signatureRaster] = await Promise.all([
            rasterizeInvoiceLogoSvg(420, 'cover'),
            rasterizeInvoiceLogoSvg(160, 'legal'),
            loadCoverSignaturePng(model.signatoryInitials || model.signatoryName),
        ]);
        if (coverRaster?.png.length && coverRaster.widthPx > 0) {
            const tw = 72;
            const th = Math.max(1, Math.round((coverRaster.heightPx / coverRaster.widthPx) * tw));
            coverLogoRuns.push(new ImageRun({
                type: 'png',
                data: coverRaster.png,
                transformation: { width: tw, height: th },
            }));
        }
        if (legalRaster?.png.length && legalRaster.widthPx > 0) {
            const th = 94;
            const tw = Math.max(1, Math.round((legalRaster.widthPx / legalRaster.heightPx) * th));
            legalLogoRuns.push(new ImageRun({
                type: 'png',
                data: legalRaster.png,
                transformation: { width: tw, height: th },
            }));
        }
        if (signatureRaster?.png.length && signatureRaster.widthPx > 0) {
            const maxW = 160;
            const maxH = 80;
            const aspect = signatureRaster.widthPx / Math.max(1, signatureRaster.heightPx);
            let tw = maxW;
            let th = Math.max(1, Math.round(tw / aspect));
            if (th > maxH) {
                th = maxH;
                tw = Math.max(1, Math.round(th * aspect));
            }
            coverSignatureRuns.push(new ImageRun({
                type: 'png',
                data: signatureRaster.png,
                transformation: { width: tw, height: th },
            }));
        }
    }

    const liveTimeReport = await resolveInvoiceTimeReportPack(session, model);
    const timeReportPackRaw = (
        timeReportOverride
        && timeReportPackHasContent(timeReportOverride)
    )
        ? mergeTimeReportPackPreferLiveExpenses(timeReportOverride, liveTimeReport)
        : liveTimeReport;
    let projectId: string | null = session?.mode === 'create'
        ? (session.form.createProjectId?.trim() || null)
        : null;
    if (!projectId && session?.mode === 'existing') {
        try {
            const inv = await getInvoice(session.invoiceId, false);
            projectId = inv.projectId?.trim() || null;
        }
        catch {
            projectId = null;
        }
    }
    const timeReportPack = ensureMehnatSeparatedPack(
        await overlayExpenseAmountsFromRegistry(timeReportPackRaw, projectId, { trustCurrent: session?.mode === 'existing' }),
    );
    const trChunks = timeReportChunksForExport(timeReportPack.detailSlots, input.timeReportChunkSizes);
    const combinedPreviewPages = input.combinedReport
        ? Math.max(1, planCombinedReportPreviewPages(input.combinedReport).length)
        : 0;
    const pageCount = input.combinedReport
        ? 2 + combinedPreviewPages
        : invoicePreviewPageCount(trChunks.length);
    const selected = selectedPageNumbers?.length ? new Set(selectedPageNumbers) : null;
    const includePage = (n: number) => !selected || selected.has(n);

    const sectionPage = {
        properties: {
            page: {
                margin: { ...PAGE_MARGIN_TWIPS, footer: px(42), header: px(42) },
            },
        },
    };

    const sections: { properties: typeof sectionPage.properties; footers?: { default: Footer }; children: (Paragraph | Table)[] }[] = [];

    if (includePage(1)) {
        sections.push({
            ...sectionPage,
            footers: { default: blankFooter() },
            children: coverChildren(model, coverLogoRuns, coverSignatureRuns),
        });
    }

    if (input.combinedReport) {
        const reportIncluded = Array.from({ length: combinedPreviewPages }, (_, index) => includePage(2 + index)).some(Boolean);
        if (reportIncluded) {
            sections.push({
                ...sectionPage,
                footers: { default: blankFooter() },
                children: combinedReportDocxChildren(input.combinedReport),
            });
        }
    }
    else {
        let reportPageNum = 0;
        trChunks.forEach((chunk, i) => {
            const pageNum = 2 + i;
            if (!includePage(pageNum))
                return;
            reportPageNum += 1;
            sections.push({
                ...sectionPage,
                footers: { default: timeReportFooter(String(reportPageNum)) },
                children: timeReportDocxSectionChildren(model, timeReportPack, chunk, {
                    continuation: i > 0,
                    pageNumStr: String(reportPageNum),
                    isLastChunk: i === trChunks.length - 1,
                    showInitiatorName: input.showServiceInitiatorName === true,
                }),
            });
        });
    }

    if (includePage(pageCount)) {
        sections.push({
            ...sectionPage,
            footers: { default: blankFooter() },
            children: legalInvoiceDocxBlocks(model, session, legalLogoRuns, legalOverrides),
        });
    }

    const doc = new Document({
        styles: {
            default: {
                document: {
                    run: {
                        font: DOC_FONT,
                        size: DOC_SIZE,
                    },
                    paragraph: {
                        spacing: { before: 0, after: 0, line: DOC_LINE, lineRule: LineRuleType.AT_LEAST },
                    },
                },
            },
        },
        sections,
    });
    return Packer.toBlob(doc);
}
