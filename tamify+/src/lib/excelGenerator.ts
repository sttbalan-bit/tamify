/**
 * Excel (.xlsx) Workbook Generator for Tamify
 * Converts extracted Tamil OCR tables (bordered or borderless), structured lines,
 * and administrative metadata into a multi-sheet UTF-8 Excel (.xlsx) workbook
 * with auto-fitted column widths and clean numeric/date cell handling.
 */
// xlsx-js-style: drop-in SheetJS 0.18 fork that also writes cell styles.
import * as XLSXNs from 'xlsx-js-style';
// UMD bundle: Node ESM exposes it as `default`, Vite as the namespace.
const XLSX = ((XLSXNs as any).default ?? XLSXNs) as typeof XLSXNs;
type WorkSheet = import('xlsx-js-style').WorkSheet;
type WorkBook = import('xlsx-js-style').WorkBook;
type Range = import('xlsx-js-style').Range;
type RowInfo = import('xlsx-js-style').RowInfo;
type ColInfo = import('xlsx-js-style').ColInfo;
import { OCRProcessResult, TableBlock } from '../types';
import { buildDocumentBlocks, columnWeights } from './documentBlocks';
import { usableLayout } from './layoutModel';
import { buildLayoutWorkbook } from './layoutXlsx';

export function sanitizeSheetName(raw: string, existingNames: Set<string>): string {
  let base = (raw || 'Sheet')
    .replace(/[:\\/?*[\]]/g, '_')
    .trim()
    .slice(0, 28);
  if (!base) base = 'Sheet';

  let candidate = base;
  let counter = 2;
  while (existingNames.has(candidate)) {
    const suffix = `_${counter++}`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
  }
  existingNames.add(candidate);
  return candidate;
}

/**
 * Converts safe plain numbers to JS numbers for Excel numeric cells, while
 * preserving leading-zero IDs (e.g. '004'), dates ('12-05-1986'), and currency text.
 */
export function parseSpreadsheetCellValue(raw: string): string | number {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^0\d+$/.test(trimmed)) return trimmed; // preserve leading zeros
  const numericCandidate = trimmed.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(numericCandidate) && numericCandidate.length <= 15) {
    const num = Number(numericCandidate);
    if (Number.isFinite(num)) return num;
  }
  return trimmed;
}

/**
 * Extracts structured tables from OCR result, including fallback heuristics
 * for borderless multi-space, tab, or pipe-aligned PDF rows.
 */
export function extractSpreadsheetTables(result: OCRProcessResult): TableBlock[] {
  if (result.tables && result.tables.length > 0) {
    return result.tables;
  }

  const detectedTables: TableBlock[] = [];
  let currentRows: string[][] = [];

  for (const line of result.lines) {
    const text = line.tamilText.trim();
    if (!text) {
      if (currentRows.length >= 2) {
        detectedTables.push({
          id: `auto-tbl-${detectedTables.length + 1}`,
          caption: `Table ${detectedTables.length + 1}`,
          headers: currentRows[0],
          rows: currentRows.slice(1)
        });
      }
      currentRows = [];
      continue;
    }

    let cells: string[] = [];
    if (text.includes('|')) {
      cells = text.split('|').map((c) => c.trim()).filter(Boolean);
    } else if (text.includes('\t')) {
      cells = text.split('\t').map((c) => c.trim()).filter(Boolean);
    } else if (/\s{3,}/.test(text)) {
      // Borderless PDF columns separated by 3+ spaces
      cells = text.split(/\s{3,}/).map((c) => c.trim()).filter(Boolean);
    }

    if (cells.length >= 2 && !cells.every((c) => /^-+$/.test(c))) {
      currentRows.push(cells);
    } else {
      if (currentRows.length >= 2) {
        detectedTables.push({
          id: `auto-tbl-${detectedTables.length + 1}`,
          caption: `Table ${detectedTables.length + 1}`,
          headers: currentRows[0],
          rows: currentRows.slice(1)
        });
      }
      currentRows = [];
    }
  }

  if (currentRows.length >= 2) {
    detectedTables.push({
      id: `auto-tbl-${detectedTables.length + 1}`,
      caption: `Table ${detectedTables.length + 1}`,
      headers: currentRows[0],
      rows: currentRows.slice(1)
    });
  }

  return detectedTables;
}

function computeAutoColumnWidths(aoa: (string | number)[][]): ColInfo[] {
  const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
  const widths: ColInfo[] = [];

  for (let col = 0; col < maxCols; col++) {
    let maxLen = 10;
    for (const row of aoa) {
      const val = row[col] !== undefined && row[col] !== null ? String(row[col]) : '';
      // Give Tamil Unicode glyphs slightly generous width so Excel viewers avoid truncation
      const visualLen = Math.ceil(val.length * 1.15) + 3;
      if (visualLen > maxLen) maxLen = visualLen;
    }
    widths.push({ wch: Math.min(60, Math.max(12, maxLen)) });
  }
  return widths;
}

function isBlankSpreadsheetRow(row: (string | number)[]): boolean {
  return row.every((cell) => String(cell ?? '').trim() === '');
}

function normalizeSpreadsheetHeaderKey(cell: string): string {
  return (cell || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, '');
}

function isGenericSpreadsheetHeaders(headers: string[]): boolean {
  const nonEmpty = headers.map((h) => h.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return true;
  return nonEmpty.every((h) => /^(?:Col(?:umn)?\s*\d+|C\d+)$/i.test(h));
}

function looksLikeDataRowCells(cells: string[]): boolean {
  const trimmed = cells.map((c) => (c || '').trim());
  const nonEmpty = trimmed.filter(Boolean);
  if (nonEmpty.length === 0) return false;
  if (/^\d{1,6}(?:[.)]?$|\s+[A-Za-z])/.test(trimmed[0] || '') && nonEmpty.length >= 2) {
    return true;
  }
  const joined = nonEmpty.join(' ');
  return (
    /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(joined) ||
    /\b\d{7,12}\b/.test(joined) ||
    /\b(?:Male|Female)\b/.test(joined)
  );
}

/**
 * Consolidates all extracted tables into one unified grid with a single header row,
 * deduplicating repeated page headers and deleting all blank rows and empty placeholder columns.
 */
function consolidateTablesForSingleSheet(tables: TableBlock[]): {
  sheetNameHint: string;
  aoa: (string | number)[][];
} {
  const activeTables = tables.filter((t) => t.headers.length > 0 || t.rows.length > 0);
  if (activeTables.length === 0) {
    return { sheetNameHint: 'Consolidated_Data', aoa: [] };
  }

  let maxCols = 0;
  for (const tbl of activeTables) {
    if (tbl.headers.length > maxCols) maxCols = tbl.headers.length;
    for (const row of tbl.rows) {
      if (row.length > maxCols) maxCols = row.length;
    }
  }
  if (maxCols === 0) {
    return { sheetNameHint: 'Consolidated_Data', aoa: [] };
  }

  const headerSource =
    activeTables.find(
      (t) =>
        t.headers.some((h) => h.trim().length > 0) &&
        !isGenericSpreadsheetHeaders(t.headers) &&
        !looksLikeDataRowCells(t.headers)
    ) || activeTables[0];

  const masterHeaders: string[] = Array.from({ length: maxCols }, (_, idx) => {
    const h = (headerSource.headers[idx] || '').trim();
    return h || `Column_${idx + 1}`;
  });
  const masterHeaderSignature = masterHeaders.map(normalizeSpreadsheetHeaderKey).join('|');
  const rawAoa: (string | number)[][] = [masterHeaders];

  for (let tIdx = 0; tIdx < activeTables.length; tIdx++) {
    const tbl = activeTables[tIdx];

    if (tIdx > 0 && tbl.headers.some((h) => h.trim().length > 0)) {
      const paddedHeaders = Array.from({ length: maxCols }, (_, c) => (tbl.headers[c] || '').trim());
      const tblSig = paddedHeaders.map(normalizeSpreadsheetHeaderKey).join('|');
      if (
        tbl !== headerSource &&
        tblSig !== masterHeaderSignature &&
        !isGenericSpreadsheetHeaders(tbl.headers) &&
        looksLikeDataRowCells(tbl.headers)
      ) {
        const parsedHeaderAsRow = paddedHeaders.map((c) => parseSpreadsheetCellValue(c));
        if (!isBlankSpreadsheetRow(parsedHeaderAsRow)) {
          rawAoa.push(parsedHeaderAsRow);
        }
      }
    }

    for (const row of tbl.rows) {
      const paddedRaw = Array.from({ length: maxCols }, (_, c) => (row[c] ?? '').toString().trim());
      if (paddedRaw.every((c) => c === '')) continue;
      if (paddedRaw.map(normalizeSpreadsheetHeaderKey).join('|') === masterHeaderSignature) {
        continue;
      }
      const parsedRow = paddedRaw.map((c) => parseSpreadsheetCellValue(c));
      if (!isBlankSpreadsheetRow(parsedRow)) {
        rawAoa.push(parsedRow);
      }
    }
  }

  const keepColIndices: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    const isPlaceholderHeader = /^Column_\d+$/.test(String(rawAoa[0][c] ?? ''));
    let hasDataInCol = false;
    for (let r = 1; r < rawAoa.length; r++) {
      if (String(rawAoa[r][c] ?? '').trim() !== '') {
        hasDataInCol = true;
        break;
      }
    }
    if (hasDataInCol || !isPlaceholderHeader) {
      keepColIndices.push(c);
    }
  }

  const finalIndices =
    keepColIndices.length > 0 ? keepColIndices : Array.from({ length: maxCols }, (_, i) => i);
  const aoa = rawAoa
    .map((row) => finalIndices.map((c) => row[c] ?? ''))
    .filter((row) => !isBlankSpreadsheetRow(row));

  const captionHint =
    activeTables.find((t) => t.caption && t.caption.trim().length > 0)?.caption ||
    'Consolidated_Data';

  return { sheetNameHint: captionHint, aoa };
}

const XL_FONT = 'TAU-Marutham';
const BORDER = { style: 'thin', color: { rgb: 'CBD5E0' } };
const BOX = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
const HEADER_STYLE = {
  font: { name: XL_FONT, sz: 12, bold: true, color: { rgb: '0F172A' } },
  fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: BOX,
};
const CELL_STYLE = {
  font: { name: XL_FONT, sz: 12, color: { rgb: '1E293B' } },
  alignment: { vertical: 'center', wrapText: true },
  border: BOX,
};

function headerSignature(headers: string[]): string {
  return headers.map((h) => normalizeSpreadsheetHeaderKey(h || '')).join('|');
}

/**
 * Consolidate into one data table only when the PDF has several pages and every
 * page table that carries a real header carries the SAME header (a table that
 * continues across pages). Otherwise the sheet mirrors the document layout.
 */
export function shouldConsolidateTables(result: OCRProcessResult, tables: TableBlock[]): boolean {
  if ((result.metadata?.pageCount ?? 1) < 2 || tables.length === 0) return false;
  const sigs = new Set(
    tables
      .filter(
        (t) =>
          t.headers.some((h) => h.trim()) &&
          !isGenericSpreadsheetHeaders(t.headers) &&
          !looksLikeDataRowCells(t.headers)
      )
      .map((t) => headerSignature(t.headers.filter((h) => h.trim())))
  );
  return sigs.size <= 1;
}

function styleConsolidatedSheet(ws: WorkSheet, aoa: (string | number)[][]) {
  aoa.forEach((row, r) =>
    row.forEach((_, c) => {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (ws[ref]) ws[ref].s = r === 0 ? HEADER_STYLE : CELL_STYLE;
    })
  );
}

/**
 * Layout sheet: the document as the preview / Word export shows it — title and
 * headings centred, labels bold, signature right, paragraphs wrapped across the
 * full width, tables with bold shaded bordered headers and content-sized columns.
 */
export function buildLayoutSheet(result: OCRProcessResult): WorkSheet {
  const blocks = buildDocumentBlocks(result);
  const tables = blocks.flatMap((b) => (b.kind === 'table' ? [b.table] : []));
  const colCount = Math.max(1, ...tables.map((t) => Math.max(t.headers.length, ...t.rows.map((r) => r.length))));

  // Column widths (characters): content-weighted from the widest table, ~95 total like an A4 page.
  const PAGE_WCH = 95;
  const widest = tables.reduce<TableBlock | null>(
    (best, t) => (!best || Math.max(t.headers.length, ...t.rows.map((r) => r.length)) > Math.max(best.headers.length, ...best.rows.map((r) => r.length)) ? t : best),
    null
  );
  const weights = widest ? columnWeights(widest, colCount) : [1];
  const cols = weights.map((w) => ({ wch: Math.max(6, Math.round(w * PAGE_WCH)) }));
  const totalWch = cols.reduce((a, c) => a + c.wch, 0);

  const aoa: (string | number)[][] = [];
  const styles: Record<string, any> = {};
  const merges: Range[] = [];
  const rowsMeta: RowInfo[] = [];
  const put = (r: number, c: number, s: any) => (styles[XLSX.utils.encode_cell({ r, c })] = s);
  const textRowHeight = (text: string, sz: number) => {
    const perLine = Math.max(1, Math.floor(totalWch * (12 / sz) / 1.15));
    return Math.max(1, Math.ceil(text.length / perLine)) * (sz + 8);
  };

  for (const b of blocks) {
    if (b.kind === 'line') {
      const raw = b.line.tamilText.trim();
      if (!raw) continue;
      const hasStrong = raw.includes('**');
      const text = raw.replace(/\*\*/g, '');
      const r = aoa.length;
      aoa.push([text, ...Array(colCount - 1).fill('')]);
      if (colCount > 1) merges.push({ s: { r, c: 0 }, e: { r, c: colCount - 1 } });
      const sz = b.role === 'title' ? 14 : b.role === 'header' ? 13 : 12;
      put(r, 0, {
        font: {
          name: XL_FONT,
          sz,
          bold: b.role !== 'body' || hasStrong || b.underline,
          underline: b.underline || undefined,
          color: { rgb: b.role === 'body' ? '1E293B' : '0F172A' },
        },
        alignment: {
          horizontal: b.role === 'title' || b.role === 'header' ? 'center' : b.role === 'signature' ? 'right' : 'left',
          vertical: 'top',
          wrapText: true,
        },
      });
      rowsMeta[r] = { hpt: textRowHeight(text, sz) };
      continue;
    }

    const t = b.table;
    if (t.caption && !/^Page\s+\d+\s+Table\s+\d+$/i.test(t.caption.trim())) {
      const r = aoa.length;
      aoa.push([t.caption, ...Array(colCount - 1).fill('')]);
      if (colCount > 1) merges.push({ s: { r, c: 0 }, e: { r, c: colCount - 1 } });
      put(r, 0, { font: { name: XL_FONT, sz: 12, bold: true }, alignment: { wrapText: true } });
    }
    const width = Math.max(t.headers.length, ...t.rows.map((x) => x.length));
    if (t.headers.length) {
      const r = aoa.length;
      aoa.push(Array.from({ length: colCount }, (_, c) => (c < width ? t.headers[c] ?? '' : '')));
      for (let c = 0; c < width; c++) put(r, c, HEADER_STYLE);
    }
    for (const row of t.rows) {
      const r = aoa.length;
      aoa.push(Array.from({ length: colCount }, (_, c) => (c < width ? parseSpreadsheetCellValue(row[c] ?? '') : '')));
      for (let c = 0; c < width; c++) put(r, c, CELL_STYLE);
      const tallest = Math.max(...row.map((cell, c) => Math.ceil(String(cell ?? '').length * 1.15 / Math.max(4, cols[c]?.wch ?? 10))));
      rowsMeta[r] = { hpt: Math.max(1, tallest) * 20 };
    }
    aoa.push(Array(colCount).fill('')); // spacing after a table, as in Word
  }
  while (aoa.length && aoa[aoa.length - 1].every((v) => v === '')) aoa.pop();
  if (!aoa.length) aoa.push(['']);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (const [ref, s] of Object.entries(styles)) {
    ws[ref] ??= { t: 's', v: '' };
    ws[ref].s = s;
  }
  ws['!cols'] = cols;
  ws['!merges'] = merges;
  ws['!rows'] = rowsMeta;
  return ws;
}

export function buildTamilXlsxWorkbook(result: OCRProcessResult): WorkBook {
  // Digital PDF, text unedited: the PDF's own tables and positions.
  const layout = usableLayout(result);
  if (layout) {
    const name = sanitizeSheetName(result.metadata?.documentTitle || 'Document', new Set());
    return buildLayoutWorkbook(layout, name);
  }
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const tables = extractSpreadsheetTables(result);

  if (shouldConsolidateTables(result, tables)) {
    const { sheetNameHint, aoa } = consolidateTablesForSingleSheet(tables);
    if (aoa.length > 0) {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = computeAutoColumnWidths(aoa);
      styleConsolidatedSheet(ws, aoa);
      XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetNameHint, usedNames));
      return wb;
    }
  }

  const sheetName = sanitizeSheetName(result.metadata?.documentTitle || 'Document', usedNames);
  XLSX.utils.book_append_sheet(wb, buildLayoutSheet(result), sheetName);
  return wb;
}

export function generateTamilXlsxArrayBuffer(result: OCRProcessResult): ArrayBuffer {
  const wb = buildTamilXlsxWorkbook(result);
  return XLSX.write(wb, {
    bookType: 'xlsx',
    type: 'array'
  }) as ArrayBuffer;
}

export async function generateTamilXlsxBlob(result: OCRProcessResult): Promise<Blob> {
  const buffer = generateTamilXlsxArrayBuffer(result);
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}
