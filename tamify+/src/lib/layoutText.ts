/**
 * Tamil clean-up for PDF layout text: the same normalisation the main text
 * gets (legacy glyph slots, ordering repairs). English text stays untouched.
 */
import { normalizeTamilScript } from './tamilMorphology';
import type { PdfLayout } from './pdfLayout';

const fix = (t: string) => (/[஀-௿]/.test(t) ? normalizeTamilScript(t).normalized : t);

/**
 * Carry one accepted text correction into the PDF layout so the exact-layout
 * exporters keep working. `occurrence` is which match of `from` (0-based, in
 * reading order) the user corrected. Returns null when the layout cannot be
 * patched safely (the match count differs from the text's), in which case the
 * caller lets the layout lapse and exports fall back to the plain path.
 */
export function patchLayoutText(
  layout: PdfLayout,
  from: string,
  to: string,
  occurrence: number,
  textCount: number,
  newSignature: string
): PdfLayout | null {
  if (!from) return null;
  const count = (s: string) => s.split(from).length - 1;
  let total = 0;
  for (const p of layout.pages)
    for (const it of p.items)
      if (it.kind === 'line') for (const s of it.segs) total += count(s.text);
      else for (const c of it.cells) total += count(c.text);
  if (total !== textCount || occurrence >= total) return null;

  let seen = 0;
  const swap = (s: string) => {
    const n = count(s);
    if (seen + n <= occurrence || seen > occurrence) {
      seen += n;
      return s;
    }
    let idx = -1;
    for (let k = 0; k <= occurrence - seen; k++) idx = s.indexOf(from, idx + 1);
    seen += n;
    return s.slice(0, idx) + to + s.slice(idx + from.length);
  };
  return {
    ...layout,
    textSignature: newSignature,
    pages: layout.pages.map((p) => ({
      ...p,
      items: p.items.map((it) =>
        it.kind === 'line'
          ? { ...it, segs: it.segs.map((s) => ({ ...s, text: swap(s.text) })) }
          : { ...it, cells: it.cells.map((c) => ({ ...c, text: swap(c.text) })) }
      ),
    })),
  };
}

export function normaliseLayoutText(layout: PdfLayout, signature?: string): PdfLayout {
  return {
    ...layout,
    textSignature: signature,
    pages: layout.pages.map((p) => ({
      ...p,
      items: p.items.map((it) =>
        it.kind === 'line'
          ? { ...it, segs: it.segs.map((s) => ({ ...s, text: fix(s.text) })) }
          : { ...it, cells: it.cells.map((c) => ({ ...c, text: fix(c.text) })) }
      ),
    })),
  };
}
