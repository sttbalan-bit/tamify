/**
 * Page layout for rendering a letter as images (JPEG / image-based PDF).
 * Pure: text measurement is injected, so pagination is testable in Node.
 * Roles follow documentBlocks (title/header centred bold, signature right,
 * labels bold, body wrapped), matching the Word export.
 */
import type { OCRProcessResult } from '../types';
import { buildDocumentBlocks } from './documentBlocks';

export interface PageSpec {
  width: number; // px
  height: number;
  margin: number;
  bodyPx: number; // body font size in px
  lineHeight: number; // multiple of font size
}

/** A4 at 150 dpi, 1-inch margins, 12 pt body. */
export const A4_150DPI: PageSpec = { width: 1240, height: 1754, margin: 150, bodyPx: 25, lineHeight: 1.6 };

export interface LaidLine {
  text: string;
  x: number; // left edge, px
  y: number; // baseline, px
  sizePx: number;
  bold: boolean;
  width: number; // measured width, px
}

export type Measure = (text: string, sizePx: number, bold: boolean) => number;

/** Greedy word wrap; words longer than the line are hard-split. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (measure(cand) <= maxWidth) {
      cur = cand;
      continue;
    }
    if (cur) lines.push(cur);
    if (measure(w) <= maxWidth) {
      cur = w;
    } else {
      // Hard-split by code points (very long tokens such as URLs).
      let piece = '';
      for (const ch of w) {
        if (measure(piece + ch) > maxWidth && piece) {
          lines.push(piece);
          piece = ch;
        } else piece += ch;
      }
      cur = piece;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function layoutLetterPages(result: OCRProcessResult, measure: Measure, spec: PageSpec = A4_150DPI): LaidLine[][] {
  const contentW = spec.width - spec.margin * 2;
  const bottom = spec.height - spec.margin;
  const pages: LaidLine[][] = [[]];
  let y = spec.margin;

  const newPage = () => {
    pages.push([]);
    y = spec.margin;
  };

  const placePara = (text: string, sizePx: number, bold: boolean, align: 'left' | 'center' | 'right', before: number, after: number) => {
    const lh = sizePx * spec.lineHeight;
    if (y > spec.margin) y += before;
    for (const line of wrapText(text, contentW, (s) => measure(s, sizePx, bold))) {
      if (y + lh > bottom) newPage();
      y += lh;
      const width = measure(line, sizePx, bold);
      const x =
        align === 'center' ? spec.margin + (contentW - width) / 2 : align === 'right' ? spec.margin + contentW - width : spec.margin;
      // Baseline sits ~0.28 of the line box above its bottom (room for Tamil descenders).
      pages[pages.length - 1].push({ text: line, x, y: y - lh * 0.28, sizePx, bold, width });
    }
    y += after;
  };

  for (const b of buildDocumentBlocks(result)) {
    if (b.kind === 'table') {
      const t = b.table;
      for (const row of [t.headers, ...t.rows]) {
        if (row?.length) placePara(row.join('   |   '), spec.bodyPx, row === t.headers, 'left', 0, 4);
      }
      y += spec.bodyPx * 0.6;
      continue;
    }
    const text = b.line.tamilText.replace(/\*\*/g, '').trim();
    if (!text) {
      y += spec.bodyPx * 0.6; // blank line in the source = paragraph gap
      continue;
    }
    const s = spec.bodyPx;
    switch (b.role) {
      case 'title':
        placePara(text, s * 1.3, true, 'center', s * 0.4, s * 0.6);
        break;
      case 'header':
        placePara(text, s * 1.08, true, 'center', s * 0.4, s * 0.3);
        break;
      case 'signature':
        placePara(text, s, true, 'right', s * 0.8, s * 0.2);
        break;
      case 'label':
        placePara(text, s, true, 'left', s * 0.3, s * 0.2);
        break;
      default:
        placePara(text, s, false, 'left', s * 0.2, s * 0.2);
    }
  }
  return pages.filter((p, i) => p.length || i === 0);
}
