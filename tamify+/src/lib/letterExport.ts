/**
 * "Save as" for the reply letter: Word, PDF, JPEG, Excel.
 *
 * Word / Excel reuse the document exporters (same formatting as the main
 * conversion). PDF / JPEG are rendered by the browser onto A4 canvases, because
 * only the browser shapes Tamil correctly (vowel signs, conjuncts). The PDF also
 * gets an invisible Unicode text layer, so its Tamil is selectable/searchable.
 */
import { PDFDocument } from 'pdf-lib';
import { runDeterministicOfflineOcr } from './clientOcrEngine';
import { generateTamilXlsxBlob } from './excelGenerator';
import { buildExportFilename } from './androidBridge';
import { generateReturnLetterDocxBlob, type ReturnLetterDraft } from './replyLetterGenerator';
import { A4_150DPI, LaidLine, layoutLetterPages } from './letterLayout';
import { applyReplyToTemplate } from './modelTemplate';
import { letterPagesToText, type LetterPage } from './layoutModel';
import { generateLayoutDocxBlob } from './layoutDocx';
import { ensureLayoutFonts, renderLetterPages } from './layoutRender';

/** A model-letter draft's finished pages (template + the edited reply content). */
export function templatePages(draft: ReturnLetterDraft): LetterPage[] | null {
  return draft.template ? applyReplyToTemplate(draft.template, draft.bodyText) : null;
}

/** The whole letter as plain text (copy / share / .txt). */
export function fullLetterText(draft: ReturnLetterDraft): string {
  const pages = templatePages(draft);
  return pages ? letterPagesToText(pages) : draft.bodyText;
}

const LAYOUT_PX_PER_PT = 150 / 72;

/** Canvases + text placements (points, bottom-left origin) for a model-letter reply. */
async function templateCanvases(pages: LetterPage[]) {
  await ensureLayoutFonts();
  const k = LAYOUT_PX_PER_PT;
  const { canvases, lines } = renderLetterPages(pages, k);
  const layers = lines.map((ls, pageIndex) => ({
    pageIndex,
    placements: ls.map((l) => ({
      text: l.text,
      x: l.x / k,
      baseline: pages[pageIndex].height - l.y / k,
      width: Math.max(1, l.width / k),
      fontSize: l.sizePx / k,
    })),
  }));
  return { canvases, layers, sizes: pages.map((p) => [p.width, p.height] as [number, number]) };
}

export type LetterFormat = 'docx' | 'pdf' | 'jpeg' | 'xlsx';

export const LETTER_FORMATS: Array<{ id: LetterFormat; label: string; tamil: string; ext: string; mime: string }> = [
  { id: 'docx', label: 'Word', tamil: 'வேர்டு', ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'pdf', label: 'PDF', tamil: 'பிடிஎஃப்', ext: '.pdf', mime: 'application/pdf' },
  { id: 'jpeg', label: 'JPEG image', tamil: 'படம்', ext: '.jpg', mime: 'image/jpeg' },
  { id: 'xlsx', label: 'Excel', tamil: 'எக்செல்', ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
];

const FONT_FAMILY = '"Noto Sans Tamil Variable", "Noto Sans Tamil", "Nirmala UI", "Latha", sans-serif';
const font = (px: number, bold: boolean) => `${bold ? 700 : 400} ${px}px ${FONT_FAMILY}`;

const toResult = (draft: ReturnLetterDraft) => runDeterministicOfflineOcr(draft.bodyText, 'UNICODE', draft.title);

async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([document.fonts.load(font(25, false), 'அ'), document.fonts.load(font(25, true), 'அ')]).catch(() => {});
}

function renderPages(draft: ReturnLetterDraft): { canvases: HTMLCanvasElement[]; pages: LaidLine[][] } {
  const spec = A4_150DPI;
  const probe = document.createElement('canvas').getContext('2d')!;
  const measure = (t: string, px: number, bold: boolean) => {
    probe.font = font(px, bold);
    return probe.measureText(t).width;
  };
  const pages = layoutLetterPages(toResult(draft), measure, spec);
  const canvases = pages.map((lines) => {
    const c = document.createElement('canvas');
    c.width = spec.width;
    c.height = spec.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#111827';
    ctx.textBaseline = 'alphabetic';
    for (const l of lines) {
      ctx.font = font(l.sizePx, l.bold);
      ctx.fillText(l.text, l.x, l.y);
    }
    return c;
  });
  return { canvases, pages };
}

const canvasBlob = (c: HTMLCanvasElement, quality = 0.92) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image encoding failed'))), 'image/jpeg', quality));

/** One JPEG; a multi-page letter is stacked vertically with a thin page gap. */
async function letterJpeg(draft: ReturnLetterDraft): Promise<Blob> {
  const tp = templatePages(draft);
  let canvases: HTMLCanvasElement[];
  if (tp) canvases = (await templateCanvases(tp)).canvases;
  else {
    await ensureFonts();
    canvases = renderPages(draft).canvases;
  }
  if (canvases.length === 1) return canvasBlob(canvases[0]);
  const gap = 24;
  const out = document.createElement('canvas');
  out.width = canvases[0].width;
  out.height = canvases.reduce((h, c) => h + c.height, 0) + gap * (canvases.length - 1);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#d1d5db';
  ctx.fillRect(0, 0, out.width, out.height);
  canvases.reduce((y, c) => (ctx.drawImage(c, 0, y), y + c.height + gap), 0);
  return canvasBlob(out);
}

async function letterPdf(draft: ReturnLetterDraft): Promise<Blob> {
  const A4: [number, number] = [595.28, 841.89];
  const k = A4[0] / A4_150DPI.width; // px -> pt
  const tp = templatePages(draft);
  let canvases: HTMLCanvasElement[];
  let sizes: Array<[number, number]>;
  let layers: Array<{ pageIndex: number; placements: Array<{ text: string; x: number; baseline: number; width: number; fontSize: number }> }>;
  if (tp) {
    ({ canvases, layers, sizes } = await templateCanvases(tp));
  } else {
    await ensureFonts();
    const r = renderPages(draft);
    canvases = r.canvases;
    sizes = canvases.map(() => A4);
    layers = r.pages.map((lines, pageIndex) => ({
      pageIndex,
      placements: lines.map((l) => ({
        text: l.text,
        x: l.x * k,
        baseline: A4[1] - l.y * k,
        width: Math.max(1, l.width * k),
        fontSize: l.sizePx * k,
      })),
    }));
  }
  const doc = await PDFDocument.create();
  doc.setTitle(draft.title || 'Reply letter');
  doc.setCreator('Tamify');
  for (let i = 0; i < canvases.length; i++) {
    const img = await doc.embedJpg(new Uint8Array(await (await canvasBlob(canvases[i], 0.9)).arrayBuffer()));
    const [w, h] = sizes[i];
    doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  const imageOnly = await doc.save();
  // Invisible text layer at the exact positions drawn above (search / copy).
  try {
    const [{ buildSearchablePdf }, { loadTamilFont }] = await Promise.all([
      import('../searchable/searchablePdf'),
      import('../searchable/browserDeps'),
    ]);
    const { bytes } = await buildSearchablePdf(imageOnly, layers, await loadTamilFont());
    return new Blob([bytes], { type: 'application/pdf' });
  } catch {
    return new Blob([imageOnly], { type: 'application/pdf' }); // still a correct-looking PDF
  }
}

export async function exportReplyLetter(
  draft: ReturnLetterDraft,
  format: LetterFormat,
  wordFont: import('./tamilFonts').TamilWordFont = 'TAU-Marutham'
): Promise<{ blob: Blob; filename: string }> {
  const meta = LETTER_FORMATS.find((f) => f.id === format)!;
  const filename = buildExportFilename(draft.title || 'Tamify_Reply_Letter', meta.ext);
  switch (format) {
    case 'docx': {
      const tp = templatePages(draft);
      return {
        blob: tp
          ? await generateLayoutDocxBlob(tp, { font: wordFont, title: draft.title, keepLineBreaks: true })
          : await generateReturnLetterDocxBlob(draft, wordFont),
        filename,
      };
    }
    case 'xlsx':
      return { blob: await generateTamilXlsxBlob(toResult({ ...draft, bodyText: fullLetterText(draft) })), filename };
    case 'jpeg':
      return { blob: await letterJpeg(draft), filename };
    case 'pdf':
      return { blob: await letterPdf(draft), filename };
  }
}
