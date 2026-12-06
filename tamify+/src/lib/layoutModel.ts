/**
 * Paragraph model built from PDF page geometry (pdfLayout): the shape a Word
 * document needs to look like the PDF — same indents, tab positions, hanging
 * indents (பொருள் / பார்வை blocks), centred titles, vertical gaps and line
 * pitch, and ruled tables. Used by the exact-layout Word / Excel exporters,
 * the reply preview, and the department model-letter template.
 */
import type { LayoutLine, LayoutPage, LayoutTable, PdfLayout } from './pdfLayout';

export interface ParaSeg {
  x: number; // left edge in points from the page's left edge
  text: string;
  bold?: boolean;
}

export interface LetterPara {
  kind: 'para';
  top: number;
  size: number;
  bold: boolean;
  /** First-line segments; the last segment also holds the wrapped continuation text. */
  segs: ParaSeg[];
  /** Left edge of continuation lines (hanging / block indent). */
  contX: number;
  x1: number;
  lines: number;
  pitch: number;
  align: 'left' | 'center' | 'justify';
  /** Original PDF lines (kept so an unedited paragraph can keep its exact line breaks). */
  srcLines?: string[];
  /** Right edge of each original line (a line short of the block's edge ends a paragraph in the PDF). */
  srcX1?: number[];
  /** Free text (a filled-in or new paragraph): wraps freely inside contX..x1. */
  flow?: boolean;
  /** Gap above this paragraph in points (instead of its PDF position). */
  beforeGap?: number;
  /** Where the PDF's own layout resumes after this paragraph (end of a replaced region). */
  resumeAt?: number;
}

export interface LetterTableBlock {
  kind: 'table';
  top: number;
  table: LayoutTable;
}

export type LetterBlock = LetterPara | LetterTableBlock;

export interface LetterPage {
  width: number;
  height: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  blocks: LetterBlock[];
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

/** A line that opens with a short label and a colon (பொருள் :, பார்வை :, Sub:, Ref:). */
const LABEL_START = /^[^\s:：]{1,14}\s*[:：]\s*\S/;

function contentBounds(page: LayoutPage) {
  const xs0 = page.items.map((i) => i.x0);
  const xs1 = page.items.map((i) => i.x1);
  return {
    left: xs0.length ? Math.min(...xs0) : 72,
    right: xs1.length ? Math.max(...xs1) : page.width - 72,
  };
}

/** Groups wrapped PDF lines back into paragraphs. */
export function toLetterPage(page: LayoutPage): LetterPage {
  const { left, right } = contentBounds(page);
  const blocks: LetterBlock[] = [];
  const lines = page.items;
  let i = 0;
  while (i < lines.length) {
    const it = lines[i];
    if (it.kind === 'table') {
      blocks.push({ kind: 'table', top: it.top, table: it });
      i++;
      continue;
    }
    const first = it as LayoutLine;
    const group: LayoutLine[] = [first];
    // Continuation lines start where the first line's last segment starts (hanging) or at the
    // common left edge, follow at a regular pitch, and the previous line reached the right edge.
    const lastSeg = first.segs[first.segs.length - 1];
    let contX: number | null = null;
    while (i + group.length < lines.length) {
      const prev = group[group.length - 1];
      const next = lines[i + group.length];
      if (next.kind !== 'line' || next.segs.length !== 1) break;
      const gap = next.top - prev.top;
      const pitchOk = gap > 0 && gap <= prev.size * 2.3 && (group.length < 2 || near(gap, group[1].top - group[0].top, 2.5));
      // Filled to the right margin, or (ragged-right blocks) a long line at least as long as the next.
      const filled =
        prev.x1 >= right - Math.max(24, prev.size * 3.2) ||
        (prev.x1 - prev.x0 >= (right - left) * 0.55 && prev.x1 >= next.x1 - prev.size * 1.5);
      const sameSize = near(next.size, prev.size, 0.8);
      const wantX = contX ?? (first.segs.length > 1 ? lastSeg.x0 : null);
      // "பொருள் : text…" with the wrapped lines under the text: a label hanging indent.
      const labelHang =
        contX == null &&
        first.segs.length === 1 &&
        LABEL_START.test(first.segs[0].text) &&
        next.x0 > first.x0 + 16 &&
        next.x0 < first.x0 + 220;
      const xOk = labelHang
        ? true
        : wantX != null
        ? near(next.x0, wantX, 3)
        : next.x0 <= first.x0 + 2 || near(next.x0, left, 3); // first-line indent or block
      if (!(pitchOk && filled && sameSize && xOk)) break;
      contX = next.x0;
      group.push(next);
    }
    const lineCount = group.length;
    const pitch = lineCount > 1 ? (group[lineCount - 1].top - group[0].top) / (lineCount - 1) : first.size * 1.6;
    const segs: ParaSeg[] = first.segs.map((s) => ({ x: s.x0, text: s.text, bold: s.bold }));
    if (lineCount > 1) segs[segs.length - 1].text = [segs[segs.length - 1].text, ...group.slice(1).map((l) => l.segs[0].text)].join(' ');
    const x1 = Math.max(...group.map((l) => l.x1));
    const mid = (first.x0 + first.x1) / 2;
    // Centred: a lone line around the page middle whose left edge lines up with neither neighbour.
    const prevLine = blocks.length ? lines[i - 1] : undefined;
    const nextLine = lines[i + group.length];
    const alignedWith = (o?: (typeof lines)[number]) => o?.kind === 'line' && near(o.x0, first.x0, 3);
    const centered =
      lineCount === 1 &&
      first.segs.length === 1 &&
      near(mid, (left + right) / 2, 8) &&
      first.x0 > left + 24 &&
      !alignedWith(prevLine) &&
      !alignedWith(nextLine);
    blocks.push({
      kind: 'para',
      top: first.top,
      size: first.size,
      bold: first.bold,
      segs,
      contX: contX ?? segs[segs.length - 1].x,
      x1,
      lines: lineCount,
      pitch,
      align: centered ? 'center' : lineCount > 1 ? 'justify' : 'left',
      srcLines: lineCount > 1 ? group.map((l) => (l === first ? first.segs[first.segs.length - 1].text : l.segs[0].text)) : undefined,
      srcX1: lineCount > 1 ? group.map((l) => l.x1) : undefined,
    });
    i += group.length;
  }
  const tops = page.items.map((it) => it.top);
  return {
    width: page.width,
    height: page.height,
    marginLeft: Math.max(18, Math.min(left, page.width / 3)),
    marginRight: Math.max(18, page.width - right),
    marginTop: Math.max(18, tops.length ? Math.min(...tops) - 4 : 72),
    blocks,
  };
}

export function toLetterPages(layout: PdfLayout): LetterPage[] {
  return layout.pages.filter((p) => p.items.length).map(toLetterPage);
}

/** Plain text of a page set (tabs between segments, blank line at big gaps). */
export function letterPagesToText(pages: LetterPage[]): string {
  const out: string[] = [];
  for (const p of pages) {
    let prevBottom: number | null = null;
    for (const b of p.blocks) {
      if (prevBottom != null && b.top - prevBottom > 14) out.push('');
      if (b.kind === 'table') {
        const t = b.table;
        const rows = t.rowY.length - 1;
        for (let r = 0; r < rows; r++) out.push(t.cells.filter((c) => c.r === r).map((c) => c.text).join(' | '));
        prevBottom = t.bottom;
      } else {
        out.push(b.segs.map((s) => s.text).join('\t'));
        prevBottom = b.top + b.pitch * b.lines;
      }
    }
    out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Whether a result's PDF layout still describes its (unedited) text. */
export function usableLayout(result: {
  pdfLayout?: PdfLayout;
  fullUnicodeText: string;
  tables?: Array<{ headers?: unknown[]; rows?: unknown[] }>;
}): PdfLayout | null {
  const l = result.pdfLayout;
  if (!l || !l.pages.some((p) => p.items.length)) return null;
  if (l.textSignature != null && l.textSignature !== result.fullUnicodeText) return null;
  // Data tables found from text positions alone (no ruling lines) are only in the table
  // extractor; a letter's two-column address block is not such a table.
  const dataTable = (result.tables ?? []).some((t) => (t.headers?.length ?? 0) >= 3 && (t.rows?.length ?? 0) >= 1);
  if (dataTable && !l.pages.some((p) => p.items.some((i) => i.kind === 'table'))) return null;
  return l;
}
