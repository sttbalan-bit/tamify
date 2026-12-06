/**
 * Draws exact-layout letter pages (layoutModel) onto canvases: the reply
 * preview, and the PDF / JPEG exports of a model-letter reply. Same vertical
 * flow rules as the Word export (layoutDocx): gaps from the PDF, paragraphs
 * that were filled in wrap inside their own left/right edges.
 */
import type { LetterPage, LetterPara } from './layoutModel';
import { paraLineHeight } from './layoutDocx';

export interface DrawnLine {
  text: string;
  x: number; // px
  y: number; // baseline px
  width: number; // px
  sizePx: number;
}

const FONT_FAMILY = '"Noto Sans Tamil Variable", "Noto Sans Tamil", "Nirmala UI", "Latha", sans-serif';
export const layoutFont = (px: number, bold: boolean) => `${bold ? 700 : 400} ${px}px ${FONT_FAMILY}`;

type Measure = (text: string) => number;

/** Greedy word wrap; the first line may start further right (first-line / hanging indent). */
function wrap(text: string, firstWidth: number, width: number, measure: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const limit = out.length === 0 ? firstWidth : width;
    const next = line ? `${line} ${w}` : w;
    if (line && measure(next) > limit) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line || !out.length) out.push(line);
  return out;
}

/** Draws one line, spreading the gaps when it should be justified. */
function drawLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, justifyTo: number | null, out: DrawnLine[], sizePx: number) {
  const natural = ctx.measureText(text).width;
  const words = text.split(' ');
  if (justifyTo != null && words.length > 1 && justifyTo > natural && justifyTo - natural < natural * 0.35) {
    const extra = (justifyTo - natural) / (words.length - 1);
    let cx = x;
    for (const w of words) {
      ctx.fillText(w, cx, y);
      cx += ctx.measureText(w + ' ').width + extra;
    }
    out.push({ text, x, y, width: justifyTo, sizePx });
  } else {
    ctx.fillText(text, x, y);
    out.push({ text, x, y, width: natural, sizePx });
  }
}

/** Draws a page; returns the lines drawn (for a PDF text layer). `k` = px per point. */
export function drawLetterPage(ctx: CanvasRenderingContext2D, page: LetterPage, k: number): DrawnLine[] {
  const drawn: DrawnLine[] = [];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, page.width * k, page.height * k);
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#111827';
  ctx.textBaseline = 'alphabetic';
  const right = page.width - page.marginRight;
  let cursor = page.marginTop; // PDF-space end of the previous block
  let y = page.marginTop; // drawn end of the previous block

  for (const b of page.blocks) {
    if (b.kind === 'table') {
      const t = b.table;
      const top = y + Math.max(0, b.top - cursor);
      const dy = top - t.top;
      ctx.lineWidth = Math.max(1, k * 0.5);
      for (const c of t.cells) {
        const x0 = t.colX[c.c], x1 = t.colX[c.c + c.cs];
        const y0 = t.rowY[c.r] + dy, y1 = t.rowY[c.r + c.rs] + dy;
        ctx.strokeRect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
        if (!c.text) continue;
        const px = (c.size ?? 9) * k;
        ctx.font = layoutFont(px, !!c.bold);
        const lines = wrap(c.text, (x1 - x0 - 4) * k, (x1 - x0 - 4) * k, (s) => ctx.measureText(s).width);
        lines.forEach((ln, i) => {
          const w = ctx.measureText(ln).width;
          const lx = c.align === 'center' ? ((x0 + x1) / 2) * k - w / 2 : c.align === 'right' ? (x1 - 2) * k - w : (x0 + 2 + (c.pad ?? 0)) * k;
          drawLine(ctx, ln, lx, (y0 + 2) * k + px * (0.9 + i * 1.15), null, drawn, px);
        });
      }
      cursor = t.bottom;
      y = t.bottom + dy;
      continue;
    }
    const p: LetterPara = b;
    const lh = paraLineHeight(p);
    const boxTop = p.top - (lh - p.size) / 2;
    const before = p.beforeGap ?? Math.max(0, boxTop - cursor);
    let lineTop = y + before;
    const px = p.size * k;
    const baseline = (top: number) => (top + (lh + p.size * 0.7) / 2) * k;
    let count = 0;
    const lastIdx = p.segs.length - 1;
    const isJustify = p.align === 'justify';
    const blockRight = isJustify ? Math.min(right, p.x1) : right;

    if (p.align === 'center') {
      ctx.font = layoutFont(px, p.bold);
      const text = p.segs.map((s) => s.text).join(' ');
      const w = ctx.measureText(text).width;
      const mid = (p.segs[0].x + p.x1) / 2;
      drawLine(ctx, text, mid * k - w / 2, baseline(lineTop), null, drawn, px);
      count = 1;
    } else {
      // Leading segments (labels, columns) at their own x on the first line.
      for (let s = 0; s < lastIdx; s++) {
        ctx.font = layoutFont(px, !!(p.segs[s].bold || p.bold));
        drawLine(ctx, p.segs[s].text, p.segs[s].x * k, baseline(lineTop), null, drawn, px);
      }
      const last = p.segs[lastIdx];
      ctx.font = layoutFont(px, !!(last.bold || p.bold));
      const measure = (s: string) => ctx.measureText(s).width;
      const contX = p.lines > 1 || p.segs.length > 1 || p.flow ? p.contX : last.x;
      const lines =
        p.srcLines && !p.flow
          ? p.srcLines
          : wrap(last.text, (blockRight - last.x) * k, (blockRight - contX) * k, measure);
      lines.forEach((ln, i) => {
        const x = i === 0 ? last.x : contX;
        const full = p.srcLines && !p.flow ? (p.srcX1?.[i] ?? p.x1) >= p.x1 - p.size * 1.5 : i < lines.length - 1;
        drawLine(ctx, ln, x * k, baseline(lineTop + lh * i), isJustify && full ? (blockRight - x) * k : null, drawn, px);
      });
      count = lines.length;
    }
    y = lineTop + lh * Math.max(1, count);
    cursor = p.resumeAt ?? boxTop + lh * p.lines;
  }
  return drawn;
}

/** Renders every page to a canvas at `k` px per point. */
export function renderLetterPages(pages: LetterPage[], k: number): { canvases: HTMLCanvasElement[]; lines: DrawnLine[][] } {
  const canvases: HTMLCanvasElement[] = [];
  const lines: DrawnLine[][] = [];
  for (const page of pages) {
    const c = document.createElement('canvas');
    c.width = Math.round(page.width * k);
    c.height = Math.round(page.height * k);
    lines.push(drawLetterPage(c.getContext('2d')!, page, k));
    canvases.push(c);
  }
  return { canvases, lines };
}

export async function ensureLayoutFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([document.fonts.load(layoutFont(24, false), 'அ'), document.fonts.load(layoutFont(24, true), 'அ')]).catch(() => {});
}
