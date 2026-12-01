/**
 * Excel (.xlsx) Workbook Generator for Tamify
 * Converts extracted Tamil OCR tables (bordered or borderless), structured lines,
 * and administrative metadata into a multi-sheet UTF-8 Excel (.xlsx) workbook
 * with auto-fitted column widths and clean numeric/date cell handling.
 */
import * as XLSX from 'xlsx';
import { OCRProcessResult, TableBlock } from '../types';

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

function computeAutoColumnWidths(aoa: (string | number)[][]): XLSX.ColInfo[] {
  const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
  const widths: XLSX.ColInfo[] = [];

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

export function buildTamilXlsxWorkbook(result: OCRProcessResult): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const tables = extractSpreadsheetTables(result);

  if (tables.length > 0) {
    const { sheetNameHint, aoa } = consolidateTablesForSingleSheet(tables);
    if (aoa.length > 0) {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = computeAutoColumnWidths(aoa);
      const sheetName = sanitizeSheetName(sheetNameHint, usedNames);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      return wb;
    }
  }

  // Fallback for non-table documents: single consolidated worksheet with single header and zero blank rows
  const docAoa: (string | number)[][] = [
    ['Line #', 'Section Type', 'Tamil Unicode Text / தமிழ் உரை', 'Word Count']
  ];

  result.lines.forEach((line, idx) => {
    const text = line.tamilText.trim();
    if (text) {
      docAoa.push([
        idx + 1,
        line.type || 'PARAGRAPH',
        text,
        text.split(/\s+/).filter(Boolean).length
      ]);
    }
  });

  const summarySheet = XLSX.utils.aoa_to_sheet(docAoa);
  summarySheet['!cols'] = computeAutoColumnWidths(docAoa);
  const summaryName = sanitizeSheetName(
    result.metadata?.documentTitle || 'Consolidated_Data',
    usedNames
  );
  XLSX.utils.book_append_sheet(wb, summarySheet, summaryName);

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
