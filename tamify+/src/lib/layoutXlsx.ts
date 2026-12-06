/**
 * Exact-layout Excel export from PDF geometry.
 *
 * Ruled tables are rebuilt cell for cell (merged cells, PDF column widths and
 * row heights). When a multi-page PDF repeats the same header on every page,
 * the pages are consolidated into ONE table on one sheet (header once, every
 * data row in order). A page without tables (a letter) is laid out by
 * position: each text block goes into the column where it starts.
 */
import * as XLSXNs from 'xlsx-js-style';
const XLSX = ((XLSXNs as any).default ?? XLSXNs) as typeof XLSXNs;
type WorkSheet = import('xlsx-js-style').WorkSheet;
type WorkBook = import('xlsx-js-style').WorkBook;
import type { LayoutCell, LayoutTable, PdfLayout } from './pdfLayout';

const FONT = 'Nirmala UI';
const THIN = { style: 'thin', color: { rgb: '000000' } };
const BOX = { top: THIN, bottom: THIN, left: THIN, right: THIN };
const PT_PER_CHAR = 5.6; // Excel column width unit ≈ one digit of the default font

const isNumberCell = (t: string) => /^\d{1,5}\.?$/.test(t.trim());

/** Rows of a table as arrays (merged cells occupy their first column). */
function tableRows(t: LayoutTable): LayoutCell[][] {
  const R = t.rowY.length - 1;
  const rows: LayoutCell[][] = Array.from({ length: R }, () => []);
  for (const c of t.cells) rows[c.r].push(c);
  rows.forEach((r) => r.sort((a, b) => a.c - b.c));
  return rows;
}

const C_OF = (t: LayoutTable) => t.colX.length - 1;

/** First data row: starts with a serial number. Everything above is title + header. */
function firstDataRow(rows: LayoutCell[][]): number {
  const i = rows.findIndex((r) => r.length >= 2 && isNumberCell(r[0]?.text ?? ''));
  return i < 0 ? rows.length : i;
}

/** Header rows = rows above the data that are not full-width title bands. */
function headerKey(t: LayoutTable): string {
  const rows = tableRows(t);
  const C = C_OF(t);
  return rows
    .slice(0, firstDataRow(rows))
    .filter((r) => !(r.length === 1 && r[0].cs === C))
    .map((r) => r.map((c) => c.text.replace(/\s+/g, '')).join('|'))
    .join('#');
}

function sameColumns(a: LayoutTable, b: LayoutTable): boolean {
  return a.colX.length === b.colX.length && a.colX.every((x, i) => Math.abs(x - b.colX[i]) <= 4);
}

function cellStyle(c: LayoutCell, header: boolean, band: boolean) {
  return {
    font: { name: FONT, sz: Math.max(8, Math.round(c.size ?? 10)), bold: header || band || !!c.bold },
    alignment: {
      horizontal: header || band ? 'center' : c.align === 'center' ? 'center' : c.align === 'right' ? 'right' : 'left',
      vertical: 'center',
      wrapText: true,
    },
    border: BOX,
    ...(header ? { fill: { patternType: 'solid', fgColor: { rgb: 'F1F5F9' } } } : {}),
  };
}

interface SheetBuild {
  aoa: string[][];
  styles: Map<string, any>;
  merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>;
  heights: number[];
  cols: number[];
}

function newBuild(): SheetBuild {
  return { aoa: [], styles: new Map(), merges: [], heights: [], cols: [] };
}

function putTableRows(b: SheetBuild, t: LayoutTable, rows: LayoutCell[][], headerUntil: number, colOffset = 0) {
  const C = C_OF(t);
  rows.forEach((row, ri) => {
    const r = b.aoa.length;
    const line: string[] = Array(colOffset + C).fill('');
    for (const c of row) {
      const band = c.cs === C && row.length === 1;
      line[colOffset + c.c] = c.text;
      b.styles.set(`${r},${colOffset + c.c}`, cellStyle(c, ri < headerUntil && !band, band));
      // Borders on every covered cell, so merged areas are boxed.
      for (let dr = 0; dr < c.rs; dr++)
        for (let dc = 0; dc < c.cs; dc++)
          if (dr || dc) b.styles.set(`${r + dr},${colOffset + c.c + dc}`, { border: BOX });
      if (c.cs > 1 || c.rs > 1) b.merges.push({ s: { r, c: colOffset + c.c }, e: { r: r + c.rs - 1, c: colOffset + c.c + c.cs - 1 } });
    }
    b.aoa.push(line);
    b.heights[r] = Math.round(t.rowY[ri + 1] - t.rowY[ri]);
  });
}

function toSheet(b: SheetBuild): WorkSheet {
  const width = Math.max(1, ...b.aoa.map((r) => r.length));
  const aoa = b.aoa.map((r) => [...r, ...Array(width - r.length).fill('')]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (const [key, style] of b.styles) {
    const [r, c] = key.split(',').map(Number);
    const ref = XLSX.utils.encode_cell({ r, c });
    if (!ws[ref]) ws[ref] = { t: 's', v: '' };
    ws[ref].s = style;
  }
  if (b.merges.length) ws['!merges'] = b.merges;
  ws['!rows'] = b.heights.map((h) => (h ? { hpt: Math.max(12, h) } : {}));
  ws['!cols'] = b.cols.map((pt) => ({ wch: Math.max(3, Math.round(pt / PT_PER_CHAR)) }));
  return ws;
}

/** Lines outside tables: each segment in the column where it starts (letters, titles). */
function putLines(b: SheetBuild, lines: Array<{ segs: Array<{ x0: number; text: string; bold?: boolean }>; size: number; bold: boolean; top: number }>, colX: number[]) {
  let prevTop: number | null = null;
  for (const l of lines) {
    if (prevTop != null && l.top - prevTop > l.size * 2.4) {
      b.aoa.push([]);
    }
    prevTop = l.top;
    const r = b.aoa.length;
    const row: string[] = [];
    for (const s of l.segs) {
      let c = 0;
      while (c + 1 < colX.length - 1 && colX[c + 1] <= s.x0 + 2) c++;
      row[c] = row[c] ? `${row[c]} ${s.text}` : s.text;
      b.styles.set(`${r},${c}`, { font: { name: FONT, sz: Math.max(8, Math.round(l.size)), bold: !!(s.bold || l.bold) }, alignment: { vertical: 'top' } });
    }
    b.aoa.push(Array.from({ length: row.length }, (_, i) => row[i] ?? ''));
  }
}

/** Column grid for letters: boundaries where text blocks start. */
function letterColumns(xs: number[], left: number, right: number): number[] {
  const s = [...new Set(xs.map((x) => Math.round(x)))].sort((a, b) => a - b);
  const cols: number[] = [];
  for (const x of s) if (!cols.length || x - cols[cols.length - 1] > 14) cols.push(x);
  if (!cols.length || cols[0] > left + 2) cols.unshift(left);
  cols.push(Math.max(right, cols[cols.length - 1] + 40));
  return cols;
}

export function buildLayoutWorkbook(layout: PdfLayout, sheetName = 'Document'): WorkBook {
  const wb = XLSX.utils.book_new();
  const tables = layout.pages.flatMap((p) => p.items.filter((i): i is LayoutTable => i.kind === 'table'));
  const multiPage = layout.pages.filter((p) => p.items.length).length >= 2;

  // One continuing table across pages → one consolidated sheet.
  if (multiPage && tables.length >= 2 && tables.every((t) => sameColumns(t, tables[0]))) {
    const keys = tables.map(headerKey).filter(Boolean);
    if (keys.length && keys.every((k) => k === keys[0])) {
      const b = newBuild();
      const first = tables[0];
      b.cols = first.colX.slice(1).map((x, i) => x - first.colX[i]);
      // Text above the first table (page title lines) as full-width rows.
      const page1 = layout.pages.find((p) => p.items.includes(first))!;
      const before = page1.items.filter((i) => i.kind === 'line' && i.bottom <= first.top) as any[];
      for (const l of before) {
        const r = b.aoa.length;
        b.aoa.push([l.segs.map((s: any) => s.text).join('    ')]);
        b.styles.set(`${r},0`, { font: { name: FONT, sz: Math.round(l.size), bold: true }, alignment: { horizontal: 'center', wrapText: true } });
        b.merges.push({ s: { r, c: 0 }, e: { r, c: C_OF(first) - 1 } });
      }
      tables.forEach((t, ti) => {
        const rows = tableRows(t);
        const dataAt = firstDataRow(rows);
        if (ti === 0) putTableRows(b, t, rows, dataAt);
        else {
          // Later pages: drop their repeated header, keep section bands and data.
          const C = C_OF(t);
          const keep = rows.filter((r, i) => i >= dataAt || (r.length === 1 && r[0].cs === C && !before.some((l: any) => l.segs.map((s: any) => s.text).join('') === r[0].text)));
          putTableRows(b, { ...t, rowY: t.rowY }, keep, 0);
        }
      });
      const ws = toSheet(b);
      XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Table');
      return wb;
    }
  }

  // Otherwise: the document as laid out, page by page on one sheet.
  const b = newBuild();
  const allX = layout.pages.flatMap((p) =>
    p.items.flatMap((i) => (i.kind === 'line' ? i.segs.map((s) => s.x0) : i.colX.slice(0, -1)))
  );
  const left = Math.min(...allX, 72);
  const right = Math.max(...layout.pages.flatMap((p) => p.items.map((i) => i.x1)), left + 200);
  const colX = letterColumns(allX, left, right);
  b.cols = colX.slice(1).map((x, i) => x - colX[i]);
  layout.pages.forEach((p, pi) => {
    if (pi > 0 && p.items.length) b.aoa.push([]);
    let pending: any[] = [];
    const flush = () => {
      if (pending.length) putLines(b, pending, colX);
      pending = [];
    };
    for (const it of p.items) {
      if (it.kind === 'line') pending.push(it);
      else {
        flush();
        // Place the table at the letter column where it starts.
        let off = 0;
        while (off + 1 < colX.length - 1 && colX[off + 1] <= it.x0 + 2) off++;
        const rows = tableRows(it);
        putTableRows(b, it, rows, firstDataRow(rows), off);
      }
    }
    flush();
  });
  XLSX.utils.book_append_sheet(wb, toSheet(b), sheetName.slice(0, 31) || 'Document');
  return wb;
}
