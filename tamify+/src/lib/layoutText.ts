/**
 * Tamil clean-up for PDF layout text: the same normalisation the main text
 * gets (legacy glyph slots, ordering repairs). English text stays untouched.
 */
import { normalizeTamilScript } from './tamilMorphology';
import type { PdfLayout } from './pdfLayout';

const fix = (t: string) => (/[஀-௿]/.test(t) ? normalizeTamilScript(t).normalized : t);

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
