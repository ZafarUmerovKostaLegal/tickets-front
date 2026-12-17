import fontkit from '@pdf-lib/fontkit';
import type { InvoicePreviewSessionV1 } from '@entities/time-tracking/model/invoicePreviewSession';
import { getInvoice } from '@entities/time-tracking';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import dejavuSansBoldUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url';
import dejavuSansRegularUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import {
    type InvoicePreviewPackInput,
    packCurrencyCode,
    packInvoiceNumberDisplay,
    packResolveDueIso,
    packResolveIssueIso,
    packUppercaseRibbonDate,
    packZeroCommaAmount,
} from './invoicePreviewPackShared';
import { ensureMehnatSeparatedPack, findTimeReportRateMismatches, findTimeReportSummaryRateMismatches, InvoiceTimeReportMismatchError, fixedFeeScopeText, mergeTimeReportPackPreferLiveExpenses, timeReportPackHasContent, trimTrailingEmptyDetailSlots, trimTrailingEmptySummarySlots, type InvoiceTimeReportDetailRow, type InvoiceTimeReportPack } from './invoiceTimeReportModel';
import { wrapPdfCellLines } from './invoicePdfCellWrap';
import { withIssuedInvoiceTotals } from './issuedInvoiceTotals';
import { overlayExpenseAmountsFromRegistry, resolveInvoiceTimeReportPack } from './resolveInvoiceTimeReportPack';
import {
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
    invoicePreviewPageCount,
    type InvoiceLegalPageOverrides,
} from './invoiceLegalPageModel';
import { timeReportChunksForExport } from './invoiceTimeReportChunking';
import { COVER_LETTERHEAD_LOGO_ASPECT, LEGAL_VERT_LOGO_ASPECT, rasterizeInvoiceLogoSvg } from './invoiceCoverLogoRaster';
import { loadCoverSignaturePng } from './invoiceCoverSignature';
import { countCombinedReportPages, drawCombinedReportPages } from './drawCombinedFeesReportPdf';
import { planCombinedReportPreviewPages } from './combinedReportPreviewPages';
import { getTimeReportLabels, localizeTimeReportTaskLabel, timeReportHeading, timeReportServicesMonthYear } from './invoiceTimeReportI18n';
import { splitServiceInitiatorName } from './splitServiceInitiatorName';
import { getLegalInvoiceLabels, uppercaseLegalDateDisplay } from './invoiceLegalPageI18n';
import {
    KOSTA_LEGAL_FIRM,
    coverFirmAddressLines,
    getCoverLetterLabels,
    resolveCoverSalutation,
    resolveCoverIntroParagraph,
    resolveCoverInvoiceParagraph,
    type InvoiceCoverLetterModel,
} from './invoiceCoverLetterModel';

const W = 595.28;
const H = 841.89;

function mmToPt(mm: number): number {
    return (mm * 72) / 25.4;
}

const ML = mmToPt(30);
const MR = mmToPt(12);
const MT = mmToPt(20);
const MB = mmToPt(20);

const TR_RED = rgb(232 / 255, 51 / 255, 55 / 255);
const MUTED_TEXT = rgb(0.41, 0.44, 0.52);
const GRID_LINE = rgb(0.74, 0.77, 0.8);
const BODY = rgb(0.12, 0.14, 0.18);
const CORAL = rgb(232 / 255, 51 / 255, 55 / 255);
const FIRM_NAME = rgb(0.12, 0.16, 0.23);
const THANKS_TEXT = rgb(0.42, 0.45, 0.5);
const DISCLAIMER_TEXT = rgb(0.29, 0.33, 0.39);

const DOC_FS = 9;
const DOC_LH = DOC_FS * 1.45;
const CSS_REM_PT = 12;
const CELL_MUTED = rgb(0.28, 0.33, 0.41);
const CELL_PAD_X = 7;
const CELL_PAD_Y = 7;
const CELL_HEAD_PAD_Y = 7;
const CELL_FOOT_PAD_TOP = 8;
const TEXT_ASCENT_RATIO = 0.78;
const CELL_LINE_STEP = DOC_LH;
const TABLE_FOOTER_H = CELL_FOOT_PAD_TOP + DOC_FS + CELL_PAD_Y + 2;
const TR_TITLE_TABLE_GAP = CSS_REM_PT * 0.65;
const PAGE_FOOTER_ZONE_TOP = MB + 52;
const TR_SECTION_GAP = DOC_LH * 2.2;
const TR_SUMMARY_TITLE_GAP = DOC_LH * 1.15;

const COVER_LOGO_H_PT = 42;
const COVER_LOGO_W_PT = COVER_LOGO_H_PT * COVER_LETTERHEAD_LOGO_ASPECT;
const COVER_HEADER_MARGIN_BOTTOM = CSS_REM_PT * 1.85;
const COVER_CONTACT_FS = 6;
const COVER_CONTACT_LH = COVER_CONTACT_FS * 1.35;
const COVER_DATE_AFTER = CSS_REM_PT * 1.65;
const COVER_BLOCK_GAP = CSS_REM_PT * 1.25;
const COVER_SALUTE_GAP = CSS_REM_PT;
const COVER_PARA_GAP = CSS_REM_PT;
const COVER_CLOSING_BEFORE = CSS_REM_PT * 1.65;
const COVER_SIG_BEFORE = CSS_REM_PT * 2;
const LEGAL_LOGO_H_PT = 52;
const LEGAL_LOGO_W_PT = LEGAL_LOGO_H_PT * LEGAL_VERT_LOGO_ASPECT;
const LEGAL_MASTHEAD_MB = CSS_REM_PT * 0.85;
const LEGAL_RIBBON_MB = CSS_REM_PT * (0.75 + 0.55);
const LEGAL_PANELS_PT = CSS_REM_PT * 0.65;

type PdfRgb = ReturnType<typeof rgb>;

function wrapTextBlock(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    size: number,
    font: PDFFont,
    color: PdfRgb,
    lineGap: number,
): number {
    let cy = y;
    if (!text.trim())
        return cy;
    for (const line of splitTextLines(text, maxWidth, size, font)) {
        page.drawText(line, { x, y: cy, size, font, color });
        cy -= lineGap;
    }
    return cy;
}

function wrapTextBlockPreservingNewlines(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    size: number,
    font: PDFFont,
    color: PdfRgb,
    lineGap: number,
): number {
    const chunks = String(text ?? '').split(/\r?\n/);
    let cy = y;
    let drew = false;
    for (const chunk of chunks) {
        if (!chunk.trim()) {
            cy -= lineGap;
            drew = true;
            continue;
        }
        cy = wrapTextBlock(page, chunk.trim(), x, cy, maxWidth, size, font, color, lineGap);
        drew = true;
    }
    return drew ? cy : y;
}

function drawPdfLabelAndValue(
    page: PDFPage,
    label: string,
    value: string,
    x: number,
    y: number,
    maxWidth: number,
    font: PDFFont,
    fontBold: PDFFont,
    color: PdfRgb,
    lineGap: number,
): number {
    const labelText = `${label}:`;
    const gap = 4;
    const labelW = fontBold.widthOfTextAtSize(labelText, DOC_FS);
    page.drawText(labelText, { x, y, size: DOC_FS, font: fontBold, color });
    const valueStart = x + labelW + gap;
    const valueMax = Math.max(24, maxWidth - (valueStart - x));
    const shown = (value ?? '').trim() || '—';
    return wrapTextBlock(page, shown, valueStart, y, valueMax, DOC_FS, font, color, lineGap);
}

function splitTextLinesKeepingBreaks(text: string, maxWidth: number, size: number, font: PDFFont): string[] {
    const parts = text.replace(/\r\n/g, '\n').split('\n');
    const lines: string[] = [];
    for (const part of parts)
        lines.push(...splitTextLines(part, maxWidth, size, font));
    return lines.length ? lines : [''];
}

function breakLongWord(word: string, maxWidth: number, size: number, font: PDFFont): string[] {
    const parts: string[] = [];
    let rest = word;
    while (rest && font.widthOfTextAtSize(rest, size) > maxWidth) {
        let fit = 1;
        while (fit < rest.length && font.widthOfTextAtSize(rest.slice(0, fit + 1), size) <= maxWidth)
            fit += 1;
        let cut = fit;
        for (let i = fit; i > Math.floor(fit / 2); i -= 1) {
            if (/[._\-/,;:\])]/.test(rest[i - 1] ?? '')) {
                cut = i;
                break;
            }
        }
        parts.push(rest.slice(0, cut));
        rest = rest.slice(cut);
    }
    if (rest)
        parts.push(rest);
    return parts;
}

export function splitTextLines(text: string, maxWidth: number, size: number, font: PDFFont): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        const trial = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
            line = trial;
            continue;
        }
        if (line)
            lines.push(line);
        const pieces = breakLongWord(w, maxWidth, size, font);
        lines.push(...pieces.slice(0, -1));
        line = pieces[pieces.length - 1] ?? '';
    }
    if (line)
        lines.push(line);
    return lines.length ? lines : [''];
}

async function fetchFontBytes(ttfModuleUrl: string): Promise<Uint8Array> {
    const res = await fetch(ttfModuleUrl);
    if (!res.ok)
        throw new Error(`Не удалось загрузить шрифт для PDF (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
}

function drawCoverPage(
    page: PDFPage,
    model: InvoiceCoverLetterModel,
    font: PDFFont,
    fontBold: PDFFont,
    logoImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null,
    signatureImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null,
): void {
    const logoTop = H - MT;
    let headerContentBottom = logoTop - COVER_LOGO_H_PT;

    if (logoImage) {
        const logoBottom = logoTop - COVER_LOGO_H_PT;
        page.drawImage(logoImage, {
            x: ML,
            y: logoBottom,
            width: COVER_LOGO_W_PT,
            height: COVER_LOGO_H_PT,
        });
        headerContentBottom = logoBottom;
    }

    const contactTop = [
        ...coverFirmAddressLines(model.coverLanguage),
        KOSTA_LEGAL_FIRM.phone,
    ];
    const contactBottom = [
        KOSTA_LEGAL_FIRM.email,
        KOSTA_LEGAL_FIRM.web,
    ];
    let cy = logoTop;
    const muted = rgb(0.22, 0.26, 0.34);
    for (const line of contactTop) {
        const tw = font.widthOfTextAtSize(line, COVER_CONTACT_FS);
        page.drawText(line, { x: W - MR - tw, y: cy, size: COVER_CONTACT_FS, font, color: muted });
        cy -= COVER_CONTACT_LH;
    }
    cy -= COVER_CONTACT_LH * 0.55;
    for (const line of contactBottom) {
        const tw = font.widthOfTextAtSize(line, COVER_CONTACT_FS);
        page.drawText(line, { x: W - MR - tw, y: cy, size: COVER_CONTACT_FS, font, color: muted });
        cy -= COVER_CONTACT_LH;
    }
    headerContentBottom = Math.min(headerContentBottom, cy);

    let y = headerContentBottom - COVER_HEADER_MARGIN_BOTTOM;

    const coverAddrW = W - ML - MR;
    y = wrapTextBlockPreservingNewlines(page, model.letterDateDisplay, ML, y, coverAddrW, DOC_FS, font, BODY, DOC_LH);

    y -= COVER_DATE_AFTER;
    y = wrapTextBlockPreservingNewlines(page, model.recipientCompany, ML, y, coverAddrW, DOC_FS, fontBold, BODY, DOC_LH);
    y = wrapTextBlockPreservingNewlines(
        page,
        model.recipientAddressLines[0],
        ML,
        y,
        coverAddrW,
        DOC_FS,
        font,
        BODY,
        DOC_LH,
    );
    if (model.recipientAddressLines[1]) {
        y = wrapTextBlockPreservingNewlines(
            page,
            model.recipientAddressLines[1],
            ML,
            y,
            coverAddrW,
            DOC_FS,
            font,
            BODY,
            DOC_LH,
        );
    }

    y -= COVER_BLOCK_GAP;
    const labels = getCoverLetterLabels(model.coverLanguage);
    y = wrapTextBlockPreservingNewlines(page, `${labels.attention}: ${model.attentionName}`, ML, y, coverAddrW, DOC_FS, fontBold, BODY, DOC_LH);
    y = wrapTextBlockPreservingNewlines(page, model.attentionTitle, ML, y, coverAddrW, DOC_FS, font, BODY, DOC_LH);

    y -= COVER_BLOCK_GAP;
    y = wrapTextBlockPreservingNewlines(page, `${resolveCoverSalutation(model)} ${model.attentionName},`, ML, y, coverAddrW, DOC_FS, font, BODY, DOC_LH);

    y -= COVER_SALUTE_GAP;
    const p1 = resolveCoverIntroParagraph(model);
    const maxW = W - ML - MR;
    y = wrapTextBlockPreservingNewlines(page, p1, ML, y, maxW, DOC_FS, font, BODY, COVER_PARA_GAP);

    y -= COVER_PARA_GAP;
    const p2 = resolveCoverInvoiceParagraph(model);
    y = wrapTextBlockPreservingNewlines(page, p2, ML, y, maxW, DOC_FS, font, BODY, COVER_PARA_GAP);

    y -= COVER_CLOSING_BEFORE;
    page.drawText(labels.closing, { x: ML, y, size: DOC_FS, font, color: BODY });

    y -= COVER_SIG_BEFORE * 0.45;
    const sigLineW = 200;
    if (signatureImage) {
        const maxSigH = 54;
        const aspect = signatureImage.width / Math.max(1, signatureImage.height);
        let sigW = sigLineW;
        let sigH = sigW / aspect;
        if (sigH > maxSigH) {
            sigH = maxSigH;
            sigW = sigH * aspect;
        }
        page.drawImage(signatureImage, {
            x: ML,
            y: y - sigH,
            width: sigW,
            height: sigH,
        });
        y -= sigH + 6;
    }
    else {
        y -= COVER_SIG_BEFORE * 0.55;
    }

    page.drawLine({ start: { x: ML, y }, end: { x: ML + sigLineW, y }, thickness: 0.5, color: rgb(0.35, 0.38, 0.45) });
    y -= DOC_LH * 1.6;

    page.drawText(model.signatoryName, { x: ML, y, size: DOC_FS, font: fontBold, color: BODY });
    y -= DOC_LH;
    y = wrapTextBlockPreservingNewlines(page, model.signatoryTitle, ML, y, coverAddrW, DOC_FS, font, BODY, DOC_LH);
}

function colLayout(tableLeft: number, tableW: number, weights: readonly number[]) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / sum) * tableW);
    const xs: number[] = [];
    let x = tableLeft;
    for (const cw of widths) {
        xs.push(x);
        x += cw;
    }
    return { widths, xs };
}

function clipPdfCellText(txt: string, maxW: number, font: PDFFont, size: number): string {
    const t = txt.trim();
    if (!t || maxW <= 2)
        return '';
    if (font.widthOfTextAtSize(t, size) <= maxW)
        return t;
    const ell = '\u2026';
    let n = t.length;
    while (n > 0 && font.widthOfTextAtSize(`${t.slice(0, n)}${ell}`, size) > maxW)
        n--;
    return n > 0 ? `${t.slice(0, n)}${ell}` : ell;
}

function drawRightFitPdfBold(
    page: PDFPage,
    text: string,
    xCellLeft: number,
    cellW: number,
    yBaseline: number,
    fontBold: PDFFont,
): void {
    const t = text.trim();
    if (!t.length)
        return;
    const maxW = Math.max(4, cellW - CELL_PAD_X * 2);
    const minSize = DOC_FS * 0.68;
    // A total is never cut: when it does not fit, the currency code goes first (the column header names it).
    const bare = t.replace(/^[A-Z]{3}\s+(?=[-−\d])/, '');
    const fitted = fontBold.widthOfTextAtSize(t, minSize) <= maxW || bare === t
        ? fitPdfCellText(t, maxW, fontBold, DOC_FS, minSize)
        : fitPdfCellText(bare, maxW, fontBold, DOC_FS, minSize);
    if (!fitted.text)
        return;
    const tw = fontBold.widthOfTextAtSize(fitted.text, fitted.size);
    page.drawText(fitted.text, {
        x: xCellLeft + cellW - CELL_PAD_X - tw,
        y: yBaseline,
        size: fitted.size,
        font: fontBold,
        color: TR_RED,
    });
}

function fitPdfCellText(txt: string, maxW: number, font: PDFFont, preferSize: number, minSize = 8): { text: string; size: number } {
    const t = txt.trim();
    if (!t || maxW <= 2)
        return { text: '', size: preferSize };
    let fs = preferSize;
    while (fs >= minSize) {
        if (font.widthOfTextAtSize(t, fs) <= maxW)
            return { text: t, size: fs };
        fs -= 0.5;
    }
    return { text: clipPdfCellText(t, maxW, font, minSize), size: minSize };
}

function wrapCellLines(text: string, maxW: number, font: PDFFont, size: number): string[] {
    return wrapPdfCellLines(text, maxW, (s) => font.widthOfTextAtSize(s, size));
}

function textAscent(font: PDFFont, size: number): number {
    return font.heightAtSize(size) * TEXT_ASCENT_RATIO;
}

function bodyRowHeight(maxLines: number): number {
    const lines = Math.max(maxLines, 1);
    return CELL_PAD_Y * 2 + (lines - 1) * CELL_LINE_STEP + DOC_FS * 1.1;
}

function computeBodyRowLayouts(
    bodyTexts: readonly (readonly string[])[],
    bodyRows: number,
    widths: readonly number[],
    font: PDFFont,
    wrapCols: ReadonlySet<number>,
    fixedFsCols: ReadonlySet<number> = new Set(),
): { rowHeights: number[]; cellLines: string[][][] } {
    const rowHeights: number[] = [];
    const cellLines: string[][][] = [];
    for (let r = 0; r < bodyRows; r++) {
        const cols = bodyTexts[r] ?? [];
        const rowCellLines: string[][] = [];
        let maxLines = 1;
        for (let c = 0; c < widths.length; c++) {
            const original = String(cols[c] ?? '');
            const raw = original.trim();
            const maxW = Math.max(8, widths[c]! - CELL_PAD_X * 2);
            let lines: string[];
            if (!raw) {
                lines = [];
            }
            else if (wrapCols.has(c)) {
                lines = wrapCellLines(original.replace(/^\s+/, ''), maxW, font, DOC_FS);
            }
            else if (fixedFsCols.has(c)) {
                lines = [raw];
            }
            else {
                const fitted = fitPdfCellText(raw, maxW, font, DOC_FS, DOC_FS * 0.72);
                lines = fitted.text ? [fitted.text] : [];
            }
            rowCellLines.push(lines);
            maxLines = Math.max(maxLines, Math.max(lines.length, 1));
        }
        cellLines.push(rowCellLines);
        rowHeights.push(bodyRowHeight(maxLines));
    }
    return { rowHeights, cellLines };
}

function paintTimeReportBody(
    page: PDFPage,
    cellLines: string[][][],
    rowHeights: readonly number[],
    yHeaderBot: number,
    xs: readonly number[],
    widths: readonly number[],
    font: PDFFont,
    rightAlignedCols: ReadonlySet<number>,
    wrapCols: ReadonlySet<number>,
    fixedFsCols: ReadonlySet<number> = new Set(),
): void {
    let yRowTop = yHeaderBot;
    for (let r = 0; r < cellLines.length; r++) {
        const rowH = rowHeights[r] ?? bodyRowHeight(1);
        const cols = cellLines[r]!;
        yRowTop -= rowH;
        const cellTop = yRowTop + rowH;
        for (let c = 0; c < cols.length && c < xs.length; c++) {
            const lines = cols[c]!;
            if (!lines.length)
                continue;
            const maxW = Math.max(8, widths[c]! - CELL_PAD_X * 2);
            let yLine = cellTop - CELL_PAD_Y - textAscent(font, DOC_FS);
            for (const ln of lines) {
                const fitted = wrapCols.has(c) || fixedFsCols.has(c)
                    ? (font.widthOfTextAtSize(ln, DOC_FS) <= maxW + 0.75
                        ? { text: ln, size: DOC_FS }
                        : fitPdfCellText(ln, maxW, font, DOC_FS, DOC_FS * 0.72))
                    : fitPdfCellText(ln, maxW, font, DOC_FS, DOC_FS * 0.72);
                if (!fitted.text)
                    continue;
                const tw = font.widthOfTextAtSize(fitted.text, fitted.size);
                let xDraw = xs[c]! + CELL_PAD_X;
                if (rightAlignedCols.has(c))
                    xDraw = xs[c]! + widths[c]! - CELL_PAD_X - tw;
                page.drawText(fitted.text, {
                    x: xDraw,
                    y: yLine,
                    size: fitted.size,
                    font,
                    color: CELL_MUTED,
                });
                yLine -= CELL_LINE_STEP;
            }
        }
    }
}

function estimateGridTableHeight(
    tableW: number,
    colWeights: readonly number[],
    headers: readonly string[],
    bodyTexts: readonly (readonly string[])[],
    wrapCols: ReadonlySet<number>,
    font: PDFFont,
    fontBold: PDFFont,
    withFooter: boolean,
    fixedFsCols: ReadonlySet<number> = new Set(),
): number {
    const { widths } = colLayout(ML, tableW, colWeights);
    const { headerH } = computeHeaderLayouts(headers, widths, fontBold);
    const { rowHeights } = computeBodyRowLayouts(bodyTexts, bodyTexts.length, widths, font, wrapCols, fixedFsCols);
    const bodyH = rowHeights.reduce((s, h) => s + h, 0);
    return headerH + bodyH + (withFooter ? TABLE_FOOTER_H : 0);
}

function estimateTimeReportTableTop(continuation: boolean, model: InvoiceCoverLetterModel, fontBold: PDFFont, pack?: InvoiceTimeReportPack): number {
    let yTop = H - MT - 4;
    yTop -= 18;
    yTop -= 14;
    const title = timeReportHeading({
        language: model.coverLanguage,
        servicesMonthYear: pack
            ? timeReportServicesMonthYear(pack, model.servicesMonthYear, model.coverLanguage)
            : model.servicesMonthYear,
        continuation,
        reportTitle: pack?.reportTitle,
        reportTitleContinued: pack?.reportTitleContinued,
    });
    const titleLines = splitTextLinesKeepingBreaks(title, W - ML - MR, DOC_FS, fontBold);
    yTop -= Math.max(titleLines.length, 1) * DOC_LH;
    return yTop - TR_TITLE_TABLE_GAP;
}

type PdfTimeReportPagePlan = {
    slice: InvoiceTimeReportDetailRow[];
    continuation: boolean;
    showDetailTotals: boolean;
    showSummarySection: boolean;
    showDetailGrid: boolean;
    /** Expense rows [from, to) drawn on this page; a long list continues on the next pages. */
    expenseFrom?: number;
    expenseTo?: number;
    showExpenseTotal?: boolean;
};

const EXPENSE_FIXED_FS_COLS = new Set([2]);
const EXPENSE_WRAP_COLS = new Set([1]);
/** Expense-only pages start the title a line below the band so it never touches the header. */
const EXPENSE_PAGE_TOP_PAD = DOC_FS;

function expenseTableHeight(
    rows: readonly InvoiceTimeReportDetailRow[],
    model: InvoiceCoverLetterModel,
    font: PDFFont,
    fontBold: PDFFont,
    withFooter: boolean,
): number {
    const labels = getTimeReportLabels(model.coverLanguage);
    const headers = [labels.date, labels.description, labels.amount(packCurrencyCode(model))];
    const body = rows.map((r) => [r.date, r.description, r.amount]);
    return estimateGridTableHeight(
        W - ML - MR,
        TIME_REPORT_PDF_EXPENSE_WEIGHTS,
        headers,
        body.length ? body : [['', '', '']],
        EXPENSE_WRAP_COLS,
        font,
        fontBold,
        withFooter,
        EXPENSE_FIXED_FS_COLS,
    );
}

/** How many expense rows starting at ``from`` fit into ``avail`` points (title included). */
function fitExpenseRows(
    rows: readonly InvoiceTimeReportDetailRow[],
    from: number,
    avail: number,
    leadGap: number,
    model: InvoiceCoverLetterModel,
    font: PDFFont,
    fontBold: PDFFont,
): number {
    let take = 0;
    for (let n = 1; from + n <= rows.length; n++) {
        const last = from + n === rows.length;
        const h = leadGap + TR_SUMMARY_TITLE_GAP + expenseTableHeight(rows.slice(from, from + n), model, font, fontBold, last);
        if (h <= avail)
            take = n;
        else
            break;
    }
    return take;
}

function paginateDetailRowsForPdf(
    rows: readonly InvoiceTimeReportDetailRow[],
    model: InvoiceCoverLetterModel,
    pack: InvoiceTimeReportPack,
    font: PDFFont,
    fontBold: PDFFont,
    showInitiatorName = false,
): PdfTimeReportPagePlan[] {
    const trimmed = trimTrailingEmptyDetailSlots(rows);
    const tableW = W - ML - MR;
    const labels = getTimeReportLabels(model.coverLanguage);
    const cur = packCurrencyCode(model);
    const detailWeights = showInitiatorName ? TIME_REPORT_PDF_DETAIL_NAME_WEIGHTS : TIME_REPORT_PDF_DETAIL_WEIGHTS;
    const detailWrap = showInitiatorName ? TR_DETAIL_NAME_WRAP_COLS : TR_DETAIL_WRAP_COLS;
    const detailFixed = showInitiatorName ? TR_DETAIL_NAME_FIXED_FS_COLS : TR_DETAIL_FIXED_FS_COLS;
    const detailHeaders = showInitiatorName
        ? [labels.date, labels.initials, labels.task, labels.description, labels.initiatorName, labels.hours, labels.rate, labels.amount(cur)]
        : [labels.date, labels.initials, labels.task, labels.description, labels.hours, labels.rate, labels.amount(cur)];
    const summaryHeaders = [labels.initials, labels.name, labels.titleCol, labels.hours, labels.hourlyRate, labels.totalPrice(cur)] as const;
    const summaryBody = trimTrailingEmptySummarySlots(pack.summarySlots)
        .map((r) => [r.initials, r.name, r.title, r.hours, r.hourlyRate, r.totalPrice] as const);
    const summaryOnlyReserve = TR_SECTION_GAP + TR_SUMMARY_TITLE_GAP
        + estimateGridTableHeight(
            tableW,
            TIME_REPORT_PDF_SUMMARY_WEIGHTS,
            summaryHeaders,
            summaryBody.length ? summaryBody : [['', '', '', '', '', '']],
            TR_SUMMARY_WRAP_COLS,
            font,
            fontBold,
            true,
        );
    const fixedFeeRows = trimTrailingEmptyDetailSlots(pack.fixedFeeSlots ?? []);
    const fixedFeeHeaders = [labels.fixedFeeScope, labels.fixedFeeCol, labels.fixedFeeAmount];
    const fixedFeeReserve = fixedFeeRows.length === 0
        ? 0
        : TR_SECTION_GAP + TR_SUMMARY_TITLE_GAP + estimateGridTableHeight(
            tableW,
            TIME_REPORT_PDF_FIXED_FEE_WEIGHTS,
            fixedFeeHeaders,
            fixedFeeRows.map((r) => [fixedFeeScopeText(r), labels.fixedFeeCol, r.amount]),
            new Set([0]),
            font,
            fontBold,
            true,
            new Set([2]),
        );
    const mehnatRows = trimTrailingEmptyDetailSlots(pack.mehnatSlots ?? []);
    const mehnatHoursIndex = showInitiatorName ? 5 : 4;
    const mehnatReserve = mehnatRows.length === 0
        ? 0
        : TR_SECTION_GAP + TR_SUMMARY_TITLE_GAP + estimateGridTableHeight(
            tableW,
            showInitiatorName ? TIME_REPORT_PDF_MEHNAT_NAME_WEIGHTS : TIME_REPORT_PDF_MEHNAT_WEIGHTS,
            detailHeaders.map((header, index) => (index === mehnatHoursIndex ? labels.perRecording : header)),
            mehnatRows.map((r) => detailPdfRowCells(r, showInitiatorName, model.coverLanguage)),
            detailWrap,
            font,
            fontBold,
            true,
            detailFixed,
        );
    const summaryReserve = summaryOnlyReserve + fixedFeeReserve + mehnatReserve;

    if (trimmed.length === 0) {
        const emptyPage: PdfTimeReportPagePlan = {
            slice: [{ date: '', initials: '', task: '', description: '', hours: '', hourlyRate: '', amount: '' }],
            continuation: false,
            showDetailTotals: true,
            showSummarySection: true,
            showDetailGrid: true,
        };
        return withExpensePages([emptyPage], emptyPage.slice, model, pack, font, fontBold, showInitiatorName, summaryReserve);
    }

    const pages: PdfTimeReportPagePlan[] = [];
    let i = 0;
    let pageIndex = 0;

    while (i < trimmed.length) {
        const continuation = pageIndex > 0;
        const yGridTop = estimateTimeReportTableTop(continuation, model, fontBold, pack);
        const maxH = yGridTop - PAGE_FOOTER_ZONE_TOP;
        const remaining = trimmed.length - i;

        const heightFor = (count: number, withFooter: boolean) => {
            const body = trimmed.slice(i, i + count).map((r) => detailPdfRowCells(r, showInitiatorName, model.coverLanguage));
            return estimateGridTableHeight(
                tableW,
                detailWeights,
                detailHeaders,
                body,
                detailWrap,
                font,
                fontBold,
                withFooter,
                detailFixed,
            );
        };

        let takeWithSummary = 0;
        for (let n = 1; n <= remaining; n++) {
            if (heightFor(n, true) <= maxH - summaryReserve)
                takeWithSummary = n;
            else
                break;
        }

        if (takeWithSummary === remaining) {
            pages.push({
                slice: trimmed.slice(i),
                continuation,
                showDetailTotals: true,
                showSummarySection: true,
                showDetailGrid: true,
            });
            break;
        }

        let take = 0;
        for (let n = 1; n <= remaining; n++) {
            if (heightFor(n, false) <= maxH)
                take = n;
            else
                break;
        }
        if (take < 1)
            take = 1;

        if (take >= remaining) {
            const detailH = heightFor(remaining, true);
            const roomForSummary = detailH + summaryReserve <= maxH;
            pages.push({
                slice: trimmed.slice(i),
                continuation,
                showDetailTotals: true,
                showSummarySection: roomForSummary,
                showDetailGrid: true,
            });
            if (!roomForSummary) {
                pages.push({
                    slice: [],
                    continuation: true,
                    showDetailTotals: false,
                    showSummarySection: true,
                    showDetailGrid: false,
                });
            }
            break;
        }

        pages.push({
            slice: trimmed.slice(i, i + take),
            continuation,
            showDetailTotals: false,
            showSummarySection: false,
            showDetailGrid: true,
        });
        i += take;
        pageIndex++;
    }

    if (!pages.some((p) => p.showSummarySection)) {
        const lastDetail = [...pages].reverse().find((p) => p.showDetailGrid && p.slice.some((r) => r.date || r.description || r.hours));
        if (lastDetail)
            lastDetail.showDetailTotals = true;
        pages.push({
            slice: [],
            continuation: pages.length > 0,
            showDetailTotals: false,
            showSummarySection: true,
            showDetailGrid: false,
        });
    }

    return withExpensePages(pages, trimmed, model, pack, font, fontBold, showInitiatorName, summaryReserve);
}

function withExpensePages(
    pages: PdfTimeReportPagePlan[],
    detailRows: readonly InvoiceTimeReportDetailRow[],
    model: InvoiceCoverLetterModel,
    pack: InvoiceTimeReportPack,
    font: PDFFont,
    fontBold: PDFFont,
    showInitiatorName: boolean,
    summaryReserve: number,
): PdfTimeReportPagePlan[] {
    const expenses = trimTrailingEmptyDetailSlots(pack.expenseSlots);
    const summaryAt = pages.findIndex((p) => p.showSummarySection);
    if (expenses.length === 0 || summaryAt < 0)
        return pages;
    const tableW = W - ML - MR;
    const labels = getTimeReportLabels(model.coverLanguage);
    const cur = packCurrencyCode(model);
    const summaryPage = pages[summaryAt]!;
    let used = summaryReserve;
    if (summaryPage.showDetailGrid && detailRows.length > 0) {
        const detailHeaders = showInitiatorName
            ? [labels.date, labels.initials, labels.task, labels.description, labels.initiatorName, labels.hours, labels.rate, labels.amount(cur)]
            : [labels.date, labels.initials, labels.task, labels.description, labels.hours, labels.rate, labels.amount(cur)];
        const body = summaryPage.slice.map((r) => detailPdfRowCells(r, showInitiatorName, model.coverLanguage));
        used += estimateGridTableHeight(
            tableW,
            showInitiatorName ? TIME_REPORT_PDF_DETAIL_NAME_WEIGHTS : TIME_REPORT_PDF_DETAIL_WEIGHTS,
            detailHeaders,
            body.length ? body : [['', '', '', '', '', '', '']],
            showInitiatorName ? TR_DETAIL_NAME_WRAP_COLS : TR_DETAIL_WRAP_COLS,
            font,
            fontBold,
            summaryPage.showDetailTotals,
            showInitiatorName ? TR_DETAIL_NAME_FIXED_FS_COLS : TR_DETAIL_FIXED_FS_COLS,
        );
    }
    const summaryMax = estimateTimeReportTableTop(summaryPage.continuation, model, fontBold, pack) - PAGE_FOOTER_ZONE_TOP;
    let from = 0;
    const firstTake = fitExpenseRows(expenses, 0, summaryMax - used, TR_SECTION_GAP, model, font, fontBold);
    const out = [...pages];
    if (firstTake > 0) {
        out[summaryAt] = { ...summaryPage, expenseFrom: 0, expenseTo: firstTake, showExpenseTotal: firstTake === expenses.length };
        from = firstTake;
    }
    const contMax = estimateTimeReportTableTop(true, model, fontBold, pack) - PAGE_FOOTER_ZONE_TOP - EXPENSE_PAGE_TOP_PAD;
    const extra: PdfTimeReportPagePlan[] = [];
    while (from < expenses.length) {
        const take = Math.max(1, fitExpenseRows(expenses, from, contMax, 0, model, font, fontBold));
        const to = Math.min(expenses.length, from + take);
        extra.push({
            slice: [],
            continuation: true,
            showDetailTotals: false,
            showSummarySection: false,
            showDetailGrid: false,
            expenseFrom: from,
            expenseTo: to,
            showExpenseTotal: to === expenses.length,
        });
        from = to;
    }
    out.splice(summaryAt + 1, 0, ...extra);
    return out;
}

function computeHeaderLayouts(
    headers: readonly string[],
    widths: readonly number[],
    fontBold: PDFFont,
): { headerCells: { text: string; size: number }[]; headerH: number } {
    const headerCells: { text: string; size: number }[] = [];
    let maxSize = DOC_FS;
    for (let i = 0; i < headers.length; i++) {
        const cw = Math.max(8, widths[i]! - CELL_PAD_X * 2);
        const fitted = fitPdfCellText(headers[i] ?? '', cw, fontBold, DOC_FS, DOC_FS * 0.72);
        headerCells.push({ text: fitted.text, size: fitted.size });
        maxSize = Math.max(maxSize, fitted.size);
    }
    return {
        headerCells,
        headerH: CELL_HEAD_PAD_Y * 2 + maxSize + 4,
    };
}

function drawTimeReportGridTable(
    page: PDFPage,
    opts: {
        yTopPdf: number;
        tableLeft: number;
        tableW: number;
        colWeights: readonly number[];
        headers: readonly string[];
        bodyRows: number;
        footerKind: 'detail' | 'summary';
        summaryCurrency: string | null;
        font: PDFFont;
        fontBold: PDFFont;

        bodyTexts?: readonly (readonly string[])[] | null;
        rightAlignedBodyCols?: ReadonlySet<number>;
        wrapBodyCols?: ReadonlySet<number>;
        fixedFsBodyCols?: ReadonlySet<number>;
        footerTotals?: {
            detail?: { hours: string; amount: string };
            summary?: { hours: string; hourly: string; amount: string };
        } | null;

        showInnerTotal?: boolean;
        totalLabel?: string;
    },
): number {
    const {
        yTopPdf,
        tableLeft,
        tableW,
        colWeights,
        headers,
        bodyRows,
        footerKind,
        summaryCurrency,
        fontBold,
        font,
        bodyTexts,
        rightAlignedBodyCols,
        wrapBodyCols,
        fixedFsBodyCols,
        footerTotals,
        showInnerTotal,
        totalLabel = 'Total',
    } = opts;
    const { xs, widths } = colLayout(tableLeft, tableW, colWeights);
    const { headerCells, headerH } = computeHeaderLayouts(headers, widths, fontBold);
    const footerH = TABLE_FOOTER_H;
    const yHeaderBot = yTopPdf - headerH;
    const innerFootLines = footerKind === 'detail'
        ? (showInnerTotal !== false ? 1 : 0)
        : 1;

    const bodyData = bodyTexts?.length ? bodyTexts : null;
    const { rowHeights, cellLines } = bodyData
        ? computeBodyRowLayouts(bodyData, bodyRows, widths, font, wrapBodyCols ?? new Set(), fixedFsBodyCols ?? new Set())
        : { rowHeights: Array.from({ length: bodyRows }, () => bodyRowHeight(1)), cellLines: [] as string[][][] };
    const bodyHeight = rowHeights.reduce((s, h) => s + h, 0);
    const tableBottom = yHeaderBot - bodyHeight - (innerFootLines > 0 ? footerH : 0);

    page.drawRectangle({
        x: tableLeft,
        y: yHeaderBot,
        width: tableW,
        height: headerH,
        color: TR_RED,
    });

    for (let i = 0; i < headerCells.length; i++) {
        const { text, size } = headerCells[i]!;
        if (!text)
            continue;
        const rightAlign = rightAlignedBodyCols?.has(i)
            ?? (footerKind === 'detail' ? i >= colWeights.length - 3 : i >= 3);
        const tw = fontBold.widthOfTextAtSize(text, size);
        let xDraw = xs[i]! + CELL_PAD_X;
        if (rightAlign)
            xDraw = xs[i]! + widths[i]! - CELL_PAD_X - tw;
        const yLine = yHeaderBot + headerH - CELL_HEAD_PAD_Y - textAscent(fontBold, size);
        page.drawText(text, {
            x: xDraw,
            y: yLine,
            size,
            font: fontBold,
            color: rgb(1, 1, 1),
        });
    }

    page.drawRectangle({
        x: tableLeft,
        y: tableBottom,
        width: tableW,
        height: yTopPdf - tableBottom,
        borderWidth: 0.45,
        borderColor: GRID_LINE,
    });

    let yLine = yHeaderBot;
    for (const rh of rowHeights) {
        yLine -= rh;
        page.drawLine({
            start: { x: tableLeft, y: yLine },
            end: { x: tableLeft + tableW, y: yLine },
            thickness: 0.35,
            color: GRID_LINE,
        });
    }
    if (innerFootLines > 0) {
        page.drawLine({
            start: { x: tableLeft, y: tableBottom },
            end: { x: tableLeft + tableW, y: tableBottom },
            thickness: 0.35,
            color: GRID_LINE,
        });
    }

    for (let j = 1; j < xs.length; j++) {
        page.drawLine({
            start: { x: xs[j]!, y: yHeaderBot },
            end: { x: xs[j]!, y: tableBottom },
            thickness: 0.35,
            color: GRID_LINE,
        });
    }

    if (cellLines.length) {
        paintTimeReportBody(
            page,
            cellLines,
            rowHeights,
            yHeaderBot,
            xs,
            widths,
            font,
            rightAlignedBodyCols ?? new Set(),
            wrapBodyCols ?? new Set(),
            fixedFsBodyCols ?? new Set(),
        );
    }

    const yFoot = tableBottom + CELL_FOOT_PAD_TOP + Math.max(0, (footerH - CELL_FOOT_PAD_TOP - DOC_FS - CELL_PAD_Y) / 2);
    if (innerFootLines > 0) {
        page.drawText(totalLabel, {
            x: xs[0]! + CELL_PAD_X,
            y: yFoot,
            size: DOC_FS,
            font: fontBold,
            color: TR_RED,
        });

        if (footerKind === 'detail' && footerTotals?.detail) {
            const { hours, amount } = footerTotals.detail;
            if (colWeights.length <= 3) {
                const ai = colWeights.length - 1;
                if (amount?.trim())
                    drawRightFitPdfBold(page, amount, xs[ai]!, widths[ai]!, yFoot, fontBold);
            }
            else {
                const hi = colWeights.length - 3;
                const ai = colWeights.length - 1;
                if (hours?.trim())
                    drawRightFitPdfBold(page, hours, xs[hi]!, widths[hi]!, yFoot, fontBold);
                if (amount?.trim())
                    drawRightFitPdfBold(page, amount, xs[ai]!, widths[ai]!, yFoot, fontBold);
            }
        }

        if (footerKind === 'summary' && footerTotals?.summary) {
            const { hours, hourly, amount } = footerTotals.summary;
            const hci = 3;
            const rci = 4;
            const aci = 5;

            if (hours?.trim())
                drawRightFitPdfBold(page, hours, xs[hci]!, widths[hci]!, yFoot, fontBold);
            if (hourly?.trim())
                drawRightFitPdfBold(page, hourly, xs[rci]!, widths[rci]!, yFoot, fontBold);

            let amtDraw = amount?.trim();
            if (!amtDraw && summaryCurrency)
                amtDraw = summaryCurrency;

            if (amtDraw?.trim())
                drawRightFitPdfBold(page, amtDraw, xs[aci]!, widths[aci]!, yFoot, fontBold);
        }

        if (footerKind === 'summary' && !footerTotals?.summary?.amount?.trim() && summaryCurrency) {
            const lastI = xs.length - 1;
            const lastW = widths[lastI]!;
            drawRightFitPdfBold(page, summaryCurrency, xs[lastI]!, lastW, yFoot, fontBold);
        }
    }

    return tableBottom;
}

const TIME_REPORT_PDF_DETAIL_WEIGHTS = [12, 16, 12, 14, 10, 18, 18] as const;
const TIME_REPORT_PDF_DETAIL_NAME_WEIGHTS = [10, 14, 10, 11, 11, 10, 17, 17] as const;
const TIME_REPORT_PDF_MEHNAT_WEIGHTS = [12, 16, 11, 13, 15, 15, 18] as const;
const TIME_REPORT_PDF_MEHNAT_NAME_WEIGHTS = [10, 14, 10, 11, 10, 14, 14, 17] as const;
const TIME_REPORT_PDF_FIXED_FEE_WEIGHTS = [46, 24, 30] as const;
const TIME_REPORT_PDF_EXPENSE_WEIGHTS = [18, 52, 30] as const;
const TIME_REPORT_PDF_SUMMARY_WEIGHTS = [12, 18, 15, 10, 21, 24] as const;
const TR_DETAIL_WRAP_COLS = new Set([2, 3, 5, 6]);
const TR_DETAIL_NAME_WRAP_COLS = new Set([2, 3, 4, 6, 7]);
const TR_SUMMARY_WRAP_COLS = new Set([1, 2, 4, 5]);
const TR_DETAIL_FIXED_FS_COLS = new Set([0, 1, 4]);
const TR_DETAIL_NAME_FIXED_FS_COLS = new Set([0, 1, 5]);

function detailPdfRowCells(
    row: InvoiceTimeReportDetailRow,
    showInitiatorName: boolean,
    lang?: InvoiceCoverLetterModel['coverLanguage'],
): string[] {
    const description = row.description;
    const task = localizeTimeReportTaskLabel(row.task, lang);
    if (!showInitiatorName)
        return [row.date, row.initials, task, description, row.hours, row.hourlyRate, row.amount];
    const split = splitServiceInitiatorName(description);
    return [row.date, row.initials, task, split.note, split.name, row.hours, row.hourlyRate, row.amount];
}
const TR_SUMMARY_FIXED_FS_COLS = new Set([0, 3]);

function drawTimeReportBandHeader(page: PDFPage, model: InvoiceCoverLetterModel, fontBold: PDFFont, continuation: boolean, pack?: InvoiceTimeReportPack): number {
    let yTop = H - MT - 4;
    const labels = getTimeReportLabels(model.coverLanguage);
    const confLabel = labels.confidential;
    const fsConf = DOC_FS;
    const cw = fontBold.widthOfTextAtSize(confLabel, fsConf);
    const padConfX = 6;
    const padConfY = 4;
    const boxW = cw + padConfX * 2;
    const boxH = fsConf + padConfY * 2;
    const boxX = W - MR - boxW;
    const boxBottom = yTop - boxH + 4;
    page.drawRectangle({
        x: boxX,
        y: boxBottom,
        width: boxW,
        height: boxH,
        color: TR_RED,
    });
    page.drawText(confLabel, {
        x: boxX + padConfX,
        y: boxBottom + padConfY - 1,
        size: fsConf,
        font: fontBold,
        color: rgb(1, 1, 1),
    });
    yTop -= 18;
    page.drawLine({
        start: { x: ML, y: yTop + 6 },
        end: { x: W - MR, y: yTop + 6 },
        thickness: 0.6,
        color: TR_RED,
    });
    yTop -= 14;
    const title = timeReportHeading({
        language: model.coverLanguage,
        servicesMonthYear: pack
            ? timeReportServicesMonthYear(pack, model.servicesMonthYear, model.coverLanguage)
            : model.servicesMonthYear,
        continuation,
        reportTitle: pack?.reportTitle,
        reportTitleContinued: pack?.reportTitleContinued,
    });
    let yAfterTitle = yTop;
    for (const part of title.replace(/\r\n/g, '\n').split('\n')) {
        if (!part.trim()) {
            yAfterTitle -= DOC_LH;
            continue;
        }
        yAfterTitle = wrapTextBlock(page, part, ML, yAfterTitle, W - ML - MR, DOC_FS, fontBold, TR_RED, DOC_LH);
    }
    return yAfterTitle - TR_TITLE_TABLE_GAP;
}

function drawTimeReportBandFooter(page: PDFPage, fontBold: PDFFont, pageTag: number): void {
    const footerLine = MB + 28;
    page.drawLine({
        start: { x: ML, y: footerLine },
        end: { x: W - MR, y: footerLine },
        thickness: 0.55,
        color: TR_RED,
    });
    const box = 13;
    const bx = W - MR - box;
    page.drawRectangle({
        x: bx,
        y: footerLine - box - 2,
        width: box,
        height: box,
        borderColor: TR_RED,
        borderWidth: 1,
        color: rgb(1, 1, 1),
    });
    const tag = String(pageTag);
    page.drawText(tag, {
        x: bx + (box / 2 - fontBold.widthOfTextAtSize(tag, DOC_FS) / 2),
        y: footerLine - box + 1,
        size: DOC_FS,
        font: fontBold,
        color: TR_RED,
    });
}

function drawSingleTimeReportPdfPage(
    page: PDFPage,
    model: InvoiceCoverLetterModel,
    pack: InvoiceTimeReportPack,
    font: PDFFont,
    fontBold: PDFFont,
    pageTag: number,
    slice: InvoiceTimeReportDetailRow[],
    opts: {
        continuation: boolean;
        showDetailTotals: boolean;
        showSummarySection: boolean;
        showDetailGrid?: boolean;
        showInitiatorName?: boolean;
        expenseFrom?: number;
        expenseTo?: number;
        showExpenseTotal?: boolean;
    },
): void {
    const showInitiatorName = opts.showInitiatorName === true;
    const yGridTop = drawTimeReportBandHeader(page, model, fontBold, opts.continuation, pack);
    const tableW = W - ML - MR;
    const cur = packCurrencyCode(model);
    const labels = getTimeReportLabels(model.coverLanguage);
    const amountHdr = labels.amount(cur);
    const detailWeights = showInitiatorName ? TIME_REPORT_PDF_DETAIL_NAME_WEIGHTS : TIME_REPORT_PDF_DETAIL_WEIGHTS;
    const detailWrap = showInitiatorName ? TR_DETAIL_NAME_WRAP_COLS : TR_DETAIL_WRAP_COLS;
    const detailFixed = showInitiatorName ? TR_DETAIL_NAME_FIXED_FS_COLS : TR_DETAIL_FIXED_FS_COLS;
    const detailRight = showInitiatorName ? new Set([5, 6, 7]) : new Set([4, 5, 6]);
    const emptyDetail = showInitiatorName ? [['', '', '', '', '', '', '', '']] : [['', '', '', '', '', '', '']];
    const detailHeaders = showInitiatorName
        ? [labels.date, labels.initials, labels.task, labels.description, labels.initiatorName, labels.hours, labels.rate, amountHdr]
        : [labels.date, labels.initials, labels.task, labels.description, labels.hours, labels.rate, amountHdr];
    const summaryHeaders = [labels.initials, labels.name, labels.titleCol, labels.hours, labels.hourlyRate, labels.totalPrice(cur)] as const;

    const trimmedSummary = trimTrailingEmptySummarySlots(pack.summarySlots);
    const summaryBody = trimmedSummary.map((r) => [r.initials, r.name, r.title, r.hours, r.hourlyRate, r.totalPrice] as const);
    const summaryRows = Math.max(summaryBody.length, 1);

    const showDetailGrid = opts.showDetailGrid !== false;
    // The page plan already decided what fits; every row it gives is drawn, none is dropped here.
    const detailSlice = slice;
    const allExpenses = trimTrailingEmptyDetailSlots(pack.expenseSlots);
    const expenseFrom = opts.expenseFrom ?? 0;
    const expenseTo = opts.expenseTo ?? 0;
    const pageExpenses = allExpenses.slice(expenseFrom, expenseTo);
    const drawExpenses = (yTitle: number) => {
        page.drawText(labels.expensesTitle, {
            x: ML,
            y: yTitle,
            size: DOC_FS,
            font: fontBold,
            color: TR_RED,
        });
        drawTimeReportGridTable(page, {
            tableLeft: ML,
            tableW,
            yTopPdf: yTitle - TR_SUMMARY_TITLE_GAP,
            colWeights: TIME_REPORT_PDF_EXPENSE_WEIGHTS,
            headers: [labels.date, labels.description, amountHdr],
            bodyRows: Math.max(pageExpenses.length, 1),
            footerKind: 'detail',
            summaryCurrency: null,
            font,
            fontBold,
            bodyTexts: pageExpenses.length ? pageExpenses.map((r) => [r.date, r.description, r.amount]) : [['', '', '']],
            rightAlignedBodyCols: new Set([2]),
            wrapBodyCols: EXPENSE_WRAP_COLS,
            fixedFsBodyCols: EXPENSE_FIXED_FS_COLS,
            showInnerTotal: opts.showExpenseTotal === true,
            totalLabel: labels.total,
            footerTotals: opts.showExpenseTotal
                ? { detail: { hours: '', amount: pack.expenseTotalAmountDisplay } }
                : null,
        });
    };

    let yAfterDetail = yGridTop;
    if (showDetailGrid) {
        const detailBody = detailSlice.map((r) => detailPdfRowCells(r, showInitiatorName, model.coverLanguage));
        const nRows = Math.max(detailSlice.length, 1);

        yAfterDetail = drawTimeReportGridTable(page, {
            tableLeft: ML,
            tableW,
            yTopPdf: yGridTop,
            colWeights: detailWeights,
            headers: detailHeaders,
            bodyRows: nRows,
            footerKind: 'detail',
            summaryCurrency: null,
            font,
            fontBold,
            bodyTexts: detailBody.length ? detailBody : emptyDetail,
            rightAlignedBodyCols: detailRight,
            wrapBodyCols: detailWrap,
            fixedFsBodyCols: detailFixed,
            showInnerTotal: opts.showDetailTotals,
            totalLabel: labels.total,
            footerTotals: opts.showDetailTotals
                ? {
                    detail: {
                        hours: pack.detailTotalHoursDisplay,
                        amount: pack.detailTotalAmountDisplay,
                    },
                }
                : null,
        });
    }

    if (!opts.showSummarySection) {
        if (!showDetailGrid && pageExpenses.length > 0)
            drawExpenses(yGridTop - EXPENSE_PAGE_TOP_PAD);
        drawTimeReportBandFooter(page, fontBold, pageTag);
        return;
    }

    let yMid = yAfterDetail - TR_SECTION_GAP;

    const mehnatRows = trimTrailingEmptyDetailSlots(pack.mehnatSlots ?? []);
    if (mehnatRows.length > 0) {
        page.drawText(labels.mehnatTitle, {
            x: ML,
            y: yMid,
            size: DOC_FS,
            font: fontBold,
            color: TR_RED,
        });
        yMid -= TR_SUMMARY_TITLE_GAP;
        const mehnatBody = mehnatRows.map((r) => detailPdfRowCells(r, showInitiatorName, model.coverLanguage));
        const mehnatHoursIndex = showInitiatorName ? 5 : 4;
        const mehnatHeaders = detailHeaders.map((header, index) => (index === mehnatHoursIndex ? labels.perRecording : header));
        yMid = drawTimeReportGridTable(page, {
            tableLeft: ML,
            tableW,
            yTopPdf: yMid,
            colWeights: showInitiatorName ? TIME_REPORT_PDF_MEHNAT_NAME_WEIGHTS : TIME_REPORT_PDF_MEHNAT_WEIGHTS,
            headers: mehnatHeaders,
            bodyRows: Math.max(mehnatBody.length, 1),
            footerKind: 'detail',
            summaryCurrency: null,
            font,
            fontBold,
            bodyTexts: mehnatBody.length ? mehnatBody : emptyDetail,
            rightAlignedBodyCols: detailRight,
            wrapBodyCols: detailWrap,
            fixedFsBodyCols: detailFixed,
            showInnerTotal: true,
            totalLabel: labels.total,
            footerTotals: {
                detail: {
                    hours: pack.mehnatTotalHoursDisplay,
                    amount: pack.mehnatTotalAmountDisplay,
                },
            },
        });
        yMid -= TR_SECTION_GAP;
    }

    const fixedFeeRows = trimTrailingEmptyDetailSlots(pack.fixedFeeSlots ?? []);
    if (fixedFeeRows.length > 0) {
        page.drawText(labels.fixedFeeTitle, {
            x: ML,
            y: yMid,
            size: DOC_FS,
            font: fontBold,
            color: TR_RED,
        });
        yMid -= TR_SUMMARY_TITLE_GAP;
        const fixedFeeHeaders = [labels.fixedFeeScope, labels.fixedFeeCol, labels.fixedFeeAmount];
        const fixedFeeBody = fixedFeeRows.map((r) => [fixedFeeScopeText(r), labels.fixedFeeCol, r.amount]);
        yMid = drawTimeReportGridTable(page, {
            tableLeft: ML,
            tableW,
            yTopPdf: yMid,
            colWeights: TIME_REPORT_PDF_FIXED_FEE_WEIGHTS,
            headers: fixedFeeHeaders,
            bodyRows: Math.max(fixedFeeBody.length, 1),
            footerKind: 'detail',
            summaryCurrency: null,
            font,
            fontBold,
            bodyTexts: fixedFeeBody.length ? fixedFeeBody : [['', '', '']],
            rightAlignedBodyCols: new Set([2]),
            wrapBodyCols: new Set([0]),
            fixedFsBodyCols: new Set([2]),
            showInnerTotal: true,
            totalLabel: labels.total,
            footerTotals: {
                detail: {
                    hours: '',
                    amount: pack.fixedFeeTotalAmountDisplay ?? '',
                },
            },
        });
        yMid -= TR_SECTION_GAP;
    }

    page.drawText(labels.summaryTitle, {
        x: ML,
        y: yMid,
        size: DOC_FS,
        font: fontBold,
        color: TR_RED,
    });
    yMid -= TR_SUMMARY_TITLE_GAP;

    yMid = drawTimeReportGridTable(page, {
        tableLeft: ML,
        tableW,
        yTopPdf: yMid,
        colWeights: TIME_REPORT_PDF_SUMMARY_WEIGHTS,
        headers: summaryHeaders,
        bodyRows: summaryRows,
        footerKind: 'summary',
        summaryCurrency: cur,
        font,
        fontBold,
        bodyTexts: summaryBody.length ? summaryBody : [['', '', '', '', '', '']],
        rightAlignedBodyCols: new Set([3, 4, 5]),
        wrapBodyCols: TR_SUMMARY_WRAP_COLS,
        fixedFsBodyCols: TR_SUMMARY_FIXED_FS_COLS,
        totalLabel: labels.total,
        footerTotals: {
            summary: {
                hours: pack.summaryGrandHoursDisplay,
                hourly: '—',
                amount: pack.summaryGrandAmountDisplay || cur,
            },
        },
    });

    if (pageExpenses.length > 0) {
        yMid -= TR_SECTION_GAP;
        drawExpenses(yMid);
    }

    drawTimeReportBandFooter(page, fontBold, pageTag);
}

function drawLegalInvoicePdfPage(
    page: PDFPage,
    model: InvoiceCoverLetterModel,
    session: InvoicePreviewSessionV1 | null,
    font: PDFFont,
    fontBold: PDFFont,
    logoImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null,
    legalOverrides?: InvoiceLegalPageOverrides,
): void {
    const issueIso = packResolveIssueIso(session);
    const dueIso = packResolveDueIso(session, issueIso);
    const labels = getLegalInvoiceLabels(model.coverLanguage);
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
    const firmAddress = resolveLegalOverrideText(legalOverrides?.firmAddress, KOSTA_LEGAL_FIRM.addressLine);
    const caseLine = resolveLegalCaseDetailLine(session, legalOverrides, model.coverLanguage);
    const cur = packCurrencyCode(model);
    const serviceLines = resolveLegalServiceLines(model, legalOverrides);
    const showItemNo = serviceLines.length > 1;
    const paymentDisclaimer = resolveLegalPaymentDisclaimer(legalOverrides, model.coverLanguage);
    const thanksLine = resolveLegalThanksLine(legalOverrides, model.coverLanguage);
    const totalText = model.totalFormatted;
    const servicesText = model.servicesAmountFormatted?.trim() || totalText;

    const contentW = W - ML - MR;
    let y = H - MT;

    let logoBottom = y;
    if (logoImage) {
        const logoBottomY = y - LEGAL_LOGO_H_PT;
        logoBottom = logoBottomY;
        page.drawImage(logoImage, {
            x: W - MR - LEGAL_LOGO_W_PT,
            y: logoBottomY,
            width: LEGAL_LOGO_W_PT,
            height: LEGAL_LOGO_H_PT,
        });
    }

    const blurbW = contentW * 0.62;
    const leftBlurb = resolveLegalFirmBankingLines(cur, legalOverrides, model.coverLanguage);
    const extendedFirmRequisites = Boolean(
        legalOverrides?.recipientName?.trim()
        || legalOverrides?.oked?.trim()
        || legalOverrides?.correspondentBik?.trim(),
    );
    let yBlurb = y;
    if (!extendedFirmRequisites) {
        page.drawText(`${KOSTA_LEGAL_FIRM.brandName} LF`, {
            x: ML,
            y,
            size: DOC_FS,
            font: fontBold,
            color: FIRM_NAME,
        });
        yBlurb = y - DOC_LH * 1.15;
        yBlurb = wrapTextBlockPreservingNewlines(page, firmAddress, ML, yBlurb, blurbW, DOC_FS, font, MUTED_TEXT, DOC_LH * 0.92);
    }
    for (const ln of leftBlurb) {
        yBlurb = wrapTextBlock(page, ln, ML, yBlurb, blurbW, DOC_FS, font, MUTED_TEXT, DOC_LH * 0.92);
    }

    y = Math.min(yBlurb, logoBottom) - LEGAL_MASTHEAD_MB;

    const ribbonPad = DOC_FS * 0.38;
    const ribbonH = DOC_FS + ribbonPad * 2;
    page.drawRectangle({
        x: ML,
        y: y - ribbonH,
        width: contentW,
        height: ribbonH,
        color: CORAL,
    });
    const ribbonTextY = y - ribbonH + ribbonPad + 1;
    page.drawText(labels.invoiceNo(invNo), {
        x: ML + 6,
        y: ribbonTextY,
        size: DOC_FS,
        font: fontBold,
        color: rgb(1, 1, 1),
    });
    const ribbonDateW = fontBold.widthOfTextAtSize(ribbonIssue, DOC_FS);
    page.drawText(ribbonIssue, {
        x: ML + contentW - 6 - ribbonDateW,
        y: ribbonTextY,
        size: DOC_FS,
        font: fontBold,
        color: rgb(1, 1, 1),
    });
    y -= ribbonH + LEGAL_RIBBON_MB;

    const splitX = ML + contentW * 0.52;
    const rightColW = W - MR - splitX - 8;
    const leftColW = Math.max(80, splitX - ML - 8);
    const billLineGap = DOC_LH * 0.92;
    const panelsTop = y - textAscent(fontBold, DOC_FS);

    page.drawText(labels.billTo, { x: ML, y: panelsTop, size: DOC_FS, font: fontBold, color: FIRM_NAME });
    page.drawText(labels.caseDetails, { x: splitX, y: panelsTop, size: DOC_FS, font: fontBold, color: FIRM_NAME });

    const headsRuleY = panelsTop - DOC_LH * 0.55;
    page.drawLine({
        start: { x: ML, y: headsRuleY },
        end: { x: ML + contentW, y: headsRuleY },
        thickness: 1.1,
        color: rgb(0.2, 0.25, 0.33),
    });

    let yLeft = headsRuleY - DOC_LH * 0.95;
    const companyLines = splitTextLines(model.recipientCompany, leftColW, DOC_FS, fontBold);
    for (const ln of companyLines) {
        page.drawText(ln, { x: ML, y: yLeft, size: DOC_FS, font: fontBold, color: BODY });
        yLeft -= DOC_LH;
    }
    page.drawText(`${labels.address}:`, { x: ML, y: yLeft, size: DOC_FS, font: fontBold, color: MUTED_TEXT });
    yLeft -= billLineGap;
    const addressBlock = [model.recipientAddressLines[0], model.recipientAddressLines[1]]
        .map((s) => String(s ?? '').trim())
        .filter(Boolean)
        .join('\n');
    yLeft = wrapTextBlockPreservingNewlines(
        page,
        addressBlock,
        ML,
        yLeft,
        leftColW,
        DOC_FS,
        font,
        MUTED_TEXT,
        billLineGap,
    );
    for (const row of legalBillToBankingRows(legalOverrides, model.coverLanguage, { omitPlaceholders: true })) {
        if (isBankingPlaceholderValue(row.value))
            continue;
        yLeft = drawPdfLabelAndValue(
            page,
            row.label,
            row.value,
            ML,
            yLeft,
            leftColW,
            font,
            fontBold,
            MUTED_TEXT,
            billLineGap,
        );
    }

    const yRight = wrapTextBlock(page, caseLine, splitX, headsRuleY - DOC_LH * 0.95, rightColW, DOC_FS, font, BODY, DOC_LH);

    y = Math.min(yLeft, yRight) - LEGAL_PANELS_PT;

    const noColW = showItemNo ? DOC_FS * 2.4 : 0;
    const amtColW = contentW * 0.28;
    const descColW = contentW - noColW - amtColW;
    const headH = DOC_FS + 10;
    const yHeadTop = y;
    const yHeadBot = yHeadTop - headH;
    page.drawRectangle({
        x: ML,
        y: yHeadBot,
        width: contentW,
        height: headH,
        color: rgb(0.1, 0.1, 0.1),
    });
    if (showItemNo) {
        page.drawText(labels.itemNo, {
            x: ML + 6,
            y: yHeadBot + 5,
            size: DOC_FS,
            font: fontBold,
            color: rgb(1, 1, 1),
        });
    }
    page.drawText(labels.description, {
        x: ML + noColW + 6,
        y: yHeadBot + 5,
        size: DOC_FS,
        font: fontBold,
        color: rgb(1, 1, 1),
    });
    const th2 = labels.total(cur);
    const th2W = fontBold.widthOfTextAtSize(th2, DOC_FS);
    page.drawText(th2, {
        x: ML + contentW - 6 - th2W,
        y: yHeadBot + 5,
        size: DOC_FS,
        font: fontBold,
        color: rgb(1, 1, 1),
    });

    const rowPad = 8;
    let yRowTop = yHeadBot;
    for (let i = 0; i < serviceLines.length; i += 1) {
        const row = serviceLines[i]!;
        const wrapped = splitTextLines(row.description, descColW - 10, DOC_FS, font);
        const rowH = Math.max(DOC_LH, wrapped.length * DOC_LH) + rowPad;
        const yRowBot = yRowTop - rowH;
        page.drawLine({
            start: { x: ML, y: yRowBot },
            end: { x: ML + contentW, y: yRowBot },
            thickness: 0.6,
            color: CORAL,
        });
        const textTop = yRowTop - rowPad - DOC_FS;
        if (showItemNo) {
            const noText = String(i + 1);
            const noW = font.widthOfTextAtSize(noText, DOC_FS);
            page.drawText(noText, {
                x: ML + (noColW - noW) / 2,
                y: textTop,
                size: DOC_FS,
                font,
                color: BODY,
            });
        }
        let svcY = textTop;
        for (const ln of wrapped) {
            page.drawText(ln, {
                x: ML + noColW + 5,
                y: svcY,
                size: DOC_FS,
                font,
                color: BODY,
            });
            svcY -= DOC_LH;
        }
        const amtText = row.amountFormatted || (serviceLines.length === 1 ? servicesText : '');
        const totW = fontBold.widthOfTextAtSize(amtText, DOC_FS);
        page.drawText(amtText, {
            x: ML + contentW - 6 - totW,
            y: textTop,
            size: DOC_FS,
            font: fontBold,
            color: BODY,
        });
        yRowTop = yRowBot;
    }

    y = yRowTop - DOC_LH;

    const rightX = ML + contentW;
    const valueGap = 12;
    const totalsValues = [
        totalText,
        vatAmount,
        extraExpensesAmount,
    ];
    const maxValW = Math.max(
        ...totalsValues.map((v) => fontBold.widthOfTextAtSize(v, DOC_FS)),
        fontBold.widthOfTextAtSize('EUR 0.00', DOC_FS),
    );
    const valueReserve = maxValW + valueGap;
    const totalsW = Math.min(contentW, Math.max(contentW * 0.46, valueReserve + contentW * 0.28));
    const totalsLeft = rightX - totalsW;
    const labelMaxW = Math.max(48, totalsW - valueReserve);

    const drawTotalRow = (label: string, value: string, due = false) => {
        const labelColor = due ? CORAL : BODY;
        const valueColor = BODY;
        const valW = fontBold.widthOfTextAtSize(value, DOC_FS);
        const labelStartY = y - DOC_FS + 1;
        if (due) {
            const maxLabelW = Math.max(48, rightX - valW - valueGap - totalsLeft);
            const labelLines = splitTextLines(label, maxLabelW, DOC_FS, fontBold);
            const blockH = Math.max(labelLines.length, 1) * (DOC_LH * 0.95);
            let labelY = labelStartY;
            for (const ln of labelLines) {
                page.drawText(ln, {
                    x: totalsLeft,
                    y: labelY,
                    size: DOC_FS,
                    font: fontBold,
                    color: labelColor,
                });
                labelY -= DOC_LH * 0.95;
            }
            page.drawText(value, {
                x: rightX - valW,
                y: labelStartY,
                size: DOC_FS,
                font: fontBold,
                color: valueColor,
            });
            y -= blockH + 3;
            return;
        }
        const labelLines = splitTextLines(label, labelMaxW, DOC_FS, fontBold);
        const blockH = Math.max(labelLines.length, 1) * (DOC_LH * 0.95);
        let labelY = labelStartY;
        for (const ln of labelLines) {
            page.drawText(ln, {
                x: totalsLeft,
                y: labelY,
                size: DOC_FS,
                font: fontBold,
                color: labelColor,
            });
            labelY -= DOC_LH * 0.95;
        }
        page.drawText(value, {
            x: rightX - valW,
            y: labelStartY,
            size: DOC_FS,
            font: fontBold,
            color: valueColor,
        });
        y -= blockH + 1;
    };

    drawTotalRow(labels.subtotal, servicesText);
    drawTotalRow(labels.vat, vatAmount);
    drawTotalRow(resolveLegalExtraExpensesLabel(legalOverrides?.extraExpensesLabel, labels.extraExpenses), extraExpensesAmount);
    drawTotalRow(labels.totalDueBy(dueBanner), totalText, true);
    y -= DOC_LH * 3.1;

    const thanks = thanksLine;
    const thanksW = font.widthOfTextAtSize(thanks.replace(/\r?\n/g, ' '), DOC_FS);
    if (!thanks.includes('\n') && thanksW <= contentW) {
        page.drawText(thanks, {
            x: ML + (contentW - thanksW) / 2,
            y,
            size: DOC_FS,
            font,
            color: THANKS_TEXT,
        });
        y -= DOC_LH * 1.15;
    }
    else {
        y = wrapTextBlock(page, thanks, ML, y, contentW, DOC_FS, font, THANKS_TEXT, DOC_LH);
    }

    if (!legalOverrides?.paymentDisclaimerHidden)
        wrapTextBlock(page, paymentDisclaimer, ML, y, contentW, DOC_FS, font, DISCLAIMER_TEXT, DOC_LH);
}

function remapPreviewPageSelectionToPdf(
    selectedPreview: Set<number> | null,
    previewPageCount: number,
    pdfPageCount: number,
): Set<number> | null {
    if (!selectedPreview)
        return null;
    const out = new Set<number>();
    if (selectedPreview.has(1))
        out.add(1);

    const previewTr = Math.max(0, previewPageCount - 2);
    const pdfTr = Math.max(0, pdfPageCount - 2);
    for (let i = 0; i < previewTr; i++) {
        if (!selectedPreview.has(2 + i))
            continue;
        if (pdfTr <= 0)
            continue;
        if (pdfTr === previewTr) {
            out.add(2 + i);
            continue;
        }
        const start = Math.floor((i * pdfTr) / previewTr);
        let end = Math.floor(((i + 1) * pdfTr) / previewTr);
        if (end <= start)
            end = Math.min(pdfTr, start + 1);
        for (let j = start; j < end && j < pdfTr; j++)
            out.add(2 + j);
    }

    if (selectedPreview.has(previewPageCount))
        out.add(pdfPageCount);
    return out;
}

export async function buildInvoicePreviewPdfBlob(rawInput: InvoicePreviewPackInput): Promise<Blob> {
    const input = await withIssuedInvoiceTotals(rawInput);
    const { model, session, timeReportPack: timeReportOverride, legalOverrides, selectedPageNumbers } = input;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const [regularBytes, boldBytes] = await Promise.all([
        fetchFontBytes(dejavuSansRegularUrl),
        fetchFontBytes(dejavuSansBoldUrl),
    ]);
    const font = await doc.embedFont(regularBytes, { subset: true });
    const fontBold = await doc.embedFont(boldBytes, { subset: true });

    let coverLogoImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    let legalLogoImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    let coverSignatureImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    if (typeof window !== 'undefined') {
        const [coverRaster, legalRaster, signatureRaster] = await Promise.all([
            rasterizeInvoiceLogoSvg(500, 'cover'),
            rasterizeInvoiceLogoSvg(180, 'legal'),
            loadCoverSignaturePng(model.signatoryInitials || model.signatoryName),
        ]);
        if (coverRaster?.png.length) {
            try {
                coverLogoImage = await doc.embedPng(coverRaster.png);
            }
            catch {
                coverLogoImage = null;
            }
        }
        if (legalRaster?.png.length) {
            try {
                legalLogoImage = await doc.embedPng(legalRaster.png);
            }
            catch {
                legalLogoImage = null;
            }
        }
        if (signatureRaster?.png.length) {
            try {
                coverSignatureImage = await doc.embedPng(signatureRaster.png);
            }
            catch {
                coverSignatureImage = null;
            }
        }
    }

    if (input.combinedReport) {
        const shots = input.combinedReportPagePngs?.filter((png) => png.length > 0) ?? [];
        const reportPages = shots.length > 0
            ? shots.length
            : Math.max(1, countCombinedReportPages(input.combinedReport, font, fontBold));
        const pdfPageCount = 2 + reportPages;
        const previewPageCount = 2 + Math.max(1, planCombinedReportPreviewPages(input.combinedReport).length);
        const selectedPreview = selectedPageNumbers?.length ? new Set(selectedPageNumbers) : null;
        const selectedPdf = remapPreviewPageSelectionToPdf(selectedPreview, previewPageCount, pdfPageCount);
        const includePage = (n: number) => !selectedPdf || selectedPdf.has(n);
        if (includePage(1)) {
            const p1 = doc.addPage([W, H]);
            drawCoverPage(p1, model, font, fontBold, coverLogoImage, coverSignatureImage);
        }
        if (shots.length > 0) {
            for (let i = 0; i < shots.length; i += 1) {
                if (!includePage(2 + i))
                    continue;
                const page = doc.addPage([W, H]);
                const image = await doc.embedPng(shots[i]!);
                page.drawImage(image, { x: 0, y: 0, width: W, height: H });
            }
        }
        else if (Array.from({ length: reportPages }, (_, i) => 2 + i).some((n) => includePage(n)))
            drawCombinedReportPages(doc, font, fontBold, coverLogoImage, input.combinedReport);
        if (includePage(pdfPageCount)) {
            const pInv = doc.addPage([W, H]);
            drawLegalInvoicePdfPage(pInv, model, session, font, fontBold, legalLogoImage, legalOverrides);
        }
        const bytes = await doc.save();
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return new Blob([copy], { type: 'application/pdf' });
    }

    const liveTimeReport = await resolveInvoiceTimeReportPack(session, model);
    const timeReportRaw = (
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
    const timeReport = ensureMehnatSeparatedPack(
        await overlayExpenseAmountsFromRegistry(timeReportRaw, projectId, { trustCurrent: session?.mode === 'existing' }),
    );
    if (input.verifyTimeReportRates) {
        const bad = [
            ...findTimeReportRateMismatches([...timeReport.detailSlots, ...(timeReport.mehnatSlots ?? [])]),
            ...findTimeReportSummaryRateMismatches(timeReport.summarySlots),
        ];
        if (bad.length)
            throw new InvoiceTimeReportMismatchError(bad);
    }
    const showInitiatorName = input.showServiceInitiatorName === true;
    const detailPlans = paginateDetailRowsForPdf(timeReport.detailSlots, model, timeReport, font, fontBold, showInitiatorName);
    const pdfPageCount = 2 + detailPlans.length;
    const previewTrChunks = timeReportChunksForExport(timeReport.detailSlots, input.timeReportChunkSizes);
    const previewPageCount = invoicePreviewPageCount(previewTrChunks.length);
    const selectedPreview = selectedPageNumbers?.length ? new Set(selectedPageNumbers) : null;
    const selectedPdf = remapPreviewPageSelectionToPdf(selectedPreview, previewPageCount, pdfPageCount);
    const includePage = (n: number) => !selectedPdf || selectedPdf.has(n);

    if (includePage(1)) {
        const p1 = doc.addPage([W, H]);
        drawCoverPage(p1, model, font, fontBold, coverLogoImage, coverSignatureImage);
    }

    let trPageTag = 1;
    for (let i = 0; i < detailPlans.length; i++) {
        const pageNum = 2 + i;
        if (!includePage(pageNum))
            continue;
        const plan = detailPlans[i]!;
        const pTr = doc.addPage([W, H]);
        drawSingleTimeReportPdfPage(pTr, model, timeReport, font, fontBold, trPageTag, plan.slice, {
            continuation: plan.continuation,
            showDetailTotals: plan.showDetailTotals,
            showSummarySection: plan.showSummarySection,
            showDetailGrid: plan.showDetailGrid,
            showInitiatorName,
            expenseFrom: plan.expenseFrom,
            expenseTo: plan.expenseTo,
            showExpenseTotal: plan.showExpenseTotal,
        });
        trPageTag++;
    }

    if (includePage(pdfPageCount)) {
        const pInv = doc.addPage([W, H]);
        drawLegalInvoicePdfPage(pInv, model, session, font, fontBold, legalLogoImage, legalOverrides);
    }

    const bytes = await doc.save();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new Blob([copy], { type: 'application/pdf' });
}

export async function buildCoverLetterOnlyPdfBlob(model: InvoiceCoverLetterModel): Promise<Blob> {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const [regularBytes, boldBytes] = await Promise.all([
        fetchFontBytes(dejavuSansRegularUrl),
        fetchFontBytes(dejavuSansBoldUrl),
    ]);
    const font = await doc.embedFont(regularBytes, { subset: true });
    const fontBold = await doc.embedFont(boldBytes, { subset: true });

    let coverLogoImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    let coverSignatureImage: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
    if (typeof window !== 'undefined') {
        const [coverRaster, signatureRaster] = await Promise.all([
            rasterizeInvoiceLogoSvg(500, 'cover'),
            loadCoverSignaturePng(model.signatoryInitials || model.signatoryName),
        ]);
        if (coverRaster?.png.length) {
            try {
                coverLogoImage = await doc.embedPng(coverRaster.png);
            }
            catch {
                coverLogoImage = null;
            }
        }
        if (signatureRaster?.png.length) {
            try {
                coverSignatureImage = await doc.embedPng(signatureRaster.png);
            }
            catch {
                coverSignatureImage = null;
            }
        }
    }

    const page = doc.addPage([W, H]);
    drawCoverPage(page, model, font, fontBold, coverLogoImage, coverSignatureImage);

    const bytes = await doc.save();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new Blob([copy], { type: 'application/pdf' });
}

/** Lays out the time-report pages exactly as the download does (used by tests). */
export function layoutTimeReportPagesForTests(
    doc: PDFDocument,
    model: InvoiceCoverLetterModel,
    pack: InvoiceTimeReportPack,
    font: PDFFont,
    fontBold: PDFFont,
): { plans: PdfTimeReportPagePlan[]; pages: PDFPage[]; bodyBottomLimit: number } {
    const plans = paginateDetailRowsForPdf(pack.detailSlots, model, pack, font, fontBold, false);
    const pages = plans.map((plan, index) => {
        const page = doc.addPage([W, H]);
        drawSingleTimeReportPdfPage(page, model, pack, font, fontBold, 2 + index, plan.slice, {
            continuation: plan.continuation,
            showDetailTotals: plan.showDetailTotals,
            showSummarySection: plan.showSummarySection,
            showDetailGrid: plan.showDetailGrid,
            expenseFrom: plan.expenseFrom,
            expenseTo: plan.expenseTo,
            showExpenseTotal: plan.showExpenseTotal,
        });
        return page;
    });
    return { plans, pages, bodyBottomLimit: MB + 30 };
}
