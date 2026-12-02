/**
 * Rebuilds OCR page text from word positions so that side-by-side columns survive OCR
 * (e.g. அனுப்புநர் on the left and பெறுநர் on the right of an official letter).
 *
 * Words on the same visual row are joined; wide horizontal gaps become " | " (the same
 * column marker the PDF text extractor uses); paragraph gaps become blank lines.
 */
export interface OcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWordLike {
  text: string;
  bbox: OcrBox;
}

/** Tesseract.js `data.blocks` → laid-out text, or null when block data is unavailable. */
export function layoutTextFromBlocks(blocks: any[] | null | undefined): string | null {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  const lines: { words: OcrWordLike[]; box: OcrBox }[] = [];
  for (const b of blocks)
    for (const para of b?.paragraphs ?? [])
      for (const line of para?.lines ?? []) {
        const words: OcrWordLike[] = (line?.words ?? []).filter((w: any) => w?.text?.trim() && w?.bbox);
        if (words.length) lines.push({ words, box: line.bbox ?? words[0].bbox });
      }
  return layoutTextFromLines(lines);
}

export function layoutTextFromLines(lines: { words: OcrWordLike[]; box: OcrBox }[]): string | null {
  if (!lines.length) return null;

  const heights = lines.map((l) => l.box.y1 - l.box.y0).sort((a, b) => a - b);
  const lineH = heights[Math.floor(heights.length / 2)] || 20;
  const pageW = Math.max(...lines.map((l) => l.box.x1));

  // Group lines whose vertical centres align into one visual row
  // (Tesseract sometimes puts the two address columns in separate blocks).
  type Row = { words: OcrWordLike[]; top: number; bottom: number; mid: number };
  const rows: Row[] = [];
  const sorted = [...lines].sort((a, b) => a.box.y0 + a.box.y1 - (b.box.y0 + b.box.y1));
  for (const l of sorted) {
    const mid = (l.box.y0 + l.box.y1) / 2;
    const row = rows.find(
      (r) => Math.abs(r.mid - mid) < lineH * 0.55 && !r.words.some((w) => w.bbox.x0 < l.box.x1 && l.box.x0 < w.bbox.x1)
    );
    if (row) {
      row.words.push(...l.words);
      row.top = Math.min(row.top, l.box.y0);
      row.bottom = Math.max(row.bottom, l.box.y1);
    } else {
      rows.push({ words: [...l.words], top: l.box.y0, bottom: l.box.y1, mid });
    }
  }
  rows.sort((a, b) => a.top - b.top);

  const gapThreshold = Math.max(lineH * 2.2, pageW * 0.05);
  const out: string[] = [];
  let prevBottom: number | null = null;
  for (const r of rows) {
    if (prevBottom !== null && r.top - prevBottom > lineH * 1.1) out.push('');
    const ws = r.words.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    let text = ws[0].text;
    for (let i = 1; i < ws.length; i++) {
      const gap = ws[i].bbox.x0 - ws[i - 1].bbox.x1;
      text += (gap > gapThreshold ? ' | ' : ' ') + ws[i].text;
    }
    out.push(text);
    prevBottom = r.bottom;
  }
  return out.join('\n');
}
