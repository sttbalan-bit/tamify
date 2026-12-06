/**
 * Exact-layout Word export: one section per PDF page with the PDF's page size
 * and margins; paragraphs keep their indent, tab stops, hanging indent,
 * alignment, font size, bold, line pitch and the vertical gaps between
 * blocks; ruled tables keep their column widths, row heights and merges.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  LineRuleType,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
  HeightRule,
} from 'docx';
import type { LetterPage, LetterPara } from './layoutModel';
import type { LayoutTable } from './pdfLayout';

const TW = 20; // twips per point

function fontSpec(name: string) {
  return { name, ascii: name, hAnsi: name, cs: name, eastAsia: name };
}

export interface LayoutDocxOptions {
  font: string;
  title?: string;
  /** Keep the PDF's own line breaks inside paragraphs (only when the Word font matches the PDF font). */
  keepLineBreaks?: boolean;
}

/** Kept PDF lines are condensed a hair so Word never re-wraps them; justification re-stretches full lines. */
const CONDENSE = -3; // twentieths of a point per character

function lineRun(text: string, bold: boolean, size: number, font: string, brk: boolean, full: boolean) {
  return new TextRun({ text, bold, size, font: fontSpec(font), break: brk ? 1 : 0, characterSpacing: full ? CONDENSE : undefined });
}

/**
 * Runs for one paragraph piece. With kept line breaks, the last segment's text is the
 * given PDF lines; a line that reached the block's right edge is "full" (justified).
 */
function paraRuns(p: LetterPara, font: string, lines: string[] | null, fullFlags: boolean[], withSegs: boolean): TextRun[] {
  const size = Math.round(p.size * 2);
  const runs: TextRun[] = [];
  const segs = withSegs ? p.segs : [p.segs[p.segs.length - 1]];
  segs.forEach((s, k) => {
    const bold = !!(s.bold || p.bold);
    const isLast = k === segs.length - 1;
    if (k > 0) runs.push(new TextRun({ text: '\t', size, font: fontSpec(font) }));
    if (!isLast || !lines) runs.push(new TextRun({ text: s.text, bold, size, font: fontSpec(font) }));
    else lines.forEach((line, li) => runs.push(lineRun(line, bold, size, font, li > 0, fullFlags[li])));
  });
  return runs;
}

function buildParagraphs(p: LetterPara, page: LetterPage, beforePt: number, opts: LayoutDocxOptions): Paragraph[] {
  const left = page.marginLeft;
  const firstX = p.segs[0].x;
  const contX = p.lines > 1 || p.segs.length > 1 || p.flow ? p.contX : firstX;
  const indentLeft = Math.max(0, contX - left);
  const firstLineOffset = firstX - contX; // negative = hanging
  const lineHeight = paraLineHeight(p);
  const spacing = (before: number) => ({
    before: Math.max(0, Math.round(before * TW)),
    after: 0,
    line: Math.round(lineHeight * TW),
    lineRule: LineRuleType.EXACT,
  });
  const alignment = p.align === 'center' ? AlignmentType.CENTER : p.align === 'justify' ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;
  // Justified blocks end at their own right edge in the PDF (e.g. a பொருள் block narrower than the page).
  const pageRight = page.width - page.marginRight;
  const right = p.align === 'justify' && p.x1 < pageRight - 6 ? Math.round((pageRight - p.x1) * TW) : undefined;
  const firstIndent =
    p.align === 'center'
      ? undefined
      : firstLineOffset < 0
      ? { left: Math.round(indentLeft * TW), hanging: Math.round(-firstLineOffset * TW), right }
      : { left: Math.round(indentLeft * TW), firstLine: Math.round(firstLineOffset * TW), right };
  // A hanging indent already acts as a tab stop at the left indent; an explicit stop at the
  // same place makes Word misplace every tab on the line (and on following lines).
  const leftTw = Math.round(indentLeft * TW);
  const tabStops = p.segs
    .slice(1)
    .map((s) => ({ type: TabStopType.LEFT, position: Math.round((s.x - left) * TW) }))
    .filter((t) => !(firstLineOffset < 0 && Math.abs(t.position - leftTw) <= 20));

  // Word ignores custom tab stops on a justified line, so a line with tabbed segments
  // (பார்வை → 1. → text) is never justified.
  const tabbed = p.segs.length > 1;
  if (!opts.keepLineBreaks || !p.srcLines) {
    return [new Paragraph({ alignment: tabbed && alignment === AlignmentType.JUSTIFIED ? AlignmentType.LEFT : alignment, indent: firstIndent, tabStops, spacing: spacing(beforePt), children: paraRuns(p, opts.font, null, [], true) })];
  }
  // Pieces end at every line that stopped short of the right edge in the PDF: Word
  // justifies a line ending in a manual break but never a paragraph's last line.
  const full = p.srcLines.map((_, i) => (p.srcX1?.[i] ?? p.x1) >= p.x1 - p.size * 1.5);
  const out: Paragraph[] = [];
  let start = 0;
  for (let i = 0; i < p.srcLines.length; i++) {
    const first = start === 0;
    if (full[i] && i < p.srcLines.length - 1 && !(first && tabbed)) continue;
    out.push(
      new Paragraph({
        alignment: first && tabbed && alignment === AlignmentType.JUSTIFIED ? AlignmentType.LEFT : alignment,
        indent: first ? firstIndent : { left: Math.round(indentLeft * TW), right },
        tabStops: first ? tabStops : undefined,
        spacing: spacing(first ? beforePt : 0),
        // (Condensed spacing also throws Word's tab positions off: never on a tabbed line.)
        children: paraRuns(p, opts.font, p.srcLines.slice(start, i + 1), first && tabbed ? [false] : full.slice(start, i + 1), first),
      })
    );
    start = i + 1;
  }
  return out;
}

export function paraLineHeight(p: LetterPara): number {
  return p.lines > 1 || p.flow ? p.pitch : Math.max(p.size * 1.25, Math.min(p.pitch, p.size * 1.7));
}

const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };

function buildTable(t: LayoutTable, page: LetterPage, beforePt: number, font: string): (Paragraph | Table)[] {
  const C = t.colX.length - 1;
  const R = t.rowY.length - 1;
  const widths = Array.from({ length: C }, (_, c) => Math.round((t.colX[c + 1] - t.colX[c]) * TW));
  const out: (Paragraph | Table)[] = [];
  if (beforePt > 2) out.push(new Paragraph({ spacing: { before: 0, after: 0, line: Math.round(beforePt * TW), lineRule: LineRuleType.EXACT }, children: [] }));
  const byRow = new Map<number, typeof t.cells>();
  for (const c of t.cells) byRow.set(c.r, [...(byRow.get(c.r) ?? []), c]);
  const rows: TableRow[] = [];
  for (let r = 0; r < R; r++) {
    const cells = (byRow.get(r) ?? []).sort((a, b) => a.c - b.c);
    const children: TableCell[] = cells.map(
      (c) =>
        new TableCell({
          columnSpan: c.cs > 1 ? c.cs : undefined,
          rowSpan: c.rs > 1 ? c.rs : undefined,
          width: { size: widths.slice(c.c, c.c + c.cs).reduce((a, b) => a + b, 0), type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: { top: border, bottom: border, left: border, right: border },
          margins: { top: 0, bottom: 0, left: 30, right: 30 },
          children: [
            new Paragraph({
              alignment: c.align === 'center' ? AlignmentType.CENTER : c.align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT,
              // Exact line height: Tamil fonts' own line gap would double every row.
              spacing: { before: 0, after: 0, line: Math.round((c.size ?? 9) * 1.12 * TW), lineRule: LineRuleType.EXACT },
              indent: c.pad ? { left: Math.round(c.pad * TW) } : undefined,
              children: c.text
                ? [new TextRun({ text: c.text, bold: c.bold, size: Math.round((c.size ?? 9) * 2), font: fontSpec(font) })]
                : [],
            }),
          ],
        })
    );
    if (!children.length) continue;
    rows.push(
      new TableRow({
        height: { value: Math.round((t.rowY[r + 1] - t.rowY[r]) * TW), rule: HeightRule.ATLEAST },
        cantSplit: true,
        children,
      })
    );
  }
  out.push(
    new Table({
      rows,
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      indent: { size: Math.max(0, Math.round((t.x0 - page.marginLeft) * TW)), type: WidthType.DXA },
      width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    })
  );
  return out;
}

export function buildLayoutDocument(pages: LetterPage[], opts: LayoutDocxOptions): Document {
  const sections = pages.map((page) => {
    const children: (Paragraph | Table)[] = [];
    let cursor = page.marginTop; // y where the previous block ended
    for (const b of page.blocks) {
      if (b.kind === 'table') {
        children.push(...buildTable(b.table, page, b.top - cursor, opts.font));
        cursor = b.table.bottom;
      } else {
        // The PDF gives the glyph top; a line box starts a little above it.
        const lineHeight = paraLineHeight(b);
        const boxTop = b.top - (lineHeight - b.size) / 2;
        children.push(...buildParagraphs(b, page, b.beforeGap ?? boxTop - cursor, opts));
        cursor = b.resumeAt ?? boxTop + lineHeight * b.lines;
      }
    }
    if (!children.length) children.push(new Paragraph({ children: [] }));
    return {
      properties: {
        page: {
          size: { width: Math.round(page.width * TW), height: Math.round(page.height * TW) },
          margin: {
            top: Math.round(page.marginTop * TW),
            bottom: Math.round(18 * TW),
            left: Math.round(page.marginLeft * TW),
            right: Math.round(page.marginRight * TW),
            header: 0,
            footer: 0,
          },
        },
      },
      children,
    };
  });
  return new Document({
    title: opts.title || 'Tamify document',
    styles: { default: { document: { run: { font: fontSpec(opts.font), size: 22 } } } },
    sections,
  });
}

export async function generateLayoutDocxBlob(pages: LetterPage[], opts: LayoutDocxOptions): Promise<Blob> {
  return Packer.toBlob(buildLayoutDocument(pages, opts));
}
