/**
 * Page rules shared by the printed HTML and the hidden copy the preview measures.
 * Carlito is the font the server prints with; Calibri of the user's computer wraps text differently.
 */
export const INVOICE_EXPORT_PAGE_CSS = `
.tt-inv-export { --tt-inv-doc-font: Carlito, Calibri, 'Segoe UI', sans-serif !important; hyphens: manual !important; }
.tt-inv-export .tt-inv-tr td { hyphens: manual !important; }
.tt-inv-export .tt-inv-tr { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.tt-inv-export .tt-inv-tr { display: block !important; }
.tt-inv-export .tt-inv-tr tr, .tt-inv-export .tt-inv-tr thead { break-inside: avoid; }
.tt-inv-export .tt-inv-tr__subtitle { break-after: avoid; }
.tt-inv-export { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
.tt-inv-export .tt-inv-preview__pages { display: block !important; padding: 0 !important; gap: 0 !important; zoom: 1 !important; transform: none !important; }
.tt-inv-export .tt-inv-a4-page {
  width: 210mm !important;
  max-width: 210mm !important;
  min-height: 297mm !important;
  margin: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  break-after: page;
  page-break-after: always;
  break-inside: auto;
}
.tt-inv-export .tt-inv-a4-page:last-child { break-after: auto; page-break-after: auto; }
.tt-inv-export .tt-inv-a4-page--timerpt.tt-inv-a4-page--creport { height: 297mm !important; max-height: 297mm !important; }
`;
