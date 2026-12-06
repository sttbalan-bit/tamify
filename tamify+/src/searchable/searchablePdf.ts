/**
 * Phase 3 — write an invisible Unicode text layer onto existing PDF pages.
 *
 * Tamil is encoded one glyph per code point (no shaping) with the full Noto
 * Sans Tamil font embedded (subset: false). Every cmap glyph then appears in
 * the ToUnicode CMap, so copy/search returns the exact OCR string in logical
 * order. Shaping would reorder pre-base vowels (ெ ே ை) and break search; the
 * layer is invisible (render mode 3), so unshaped glyphs are never seen.
 */
import {
  PDFDocument,
  PDFHexString,
  TextRenderingMode,
  beginText,
  concatTransformationMatrix,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { Placement, displayToUserMatrix } from './textLayerLayout';

export interface PageLayer {
  /** 0-based page index. */
  pageIndex: number;
  placements: Placement[];
}

export interface BuildReport {
  pagesWritten: number;
  /** Text runs written (one per word where word gaps were found). */
  runsWritten: number;
  /** Characters the font has no glyph for (not searchable). */
  droppedChars: number;
}

export async function buildSearchablePdf(
  src: Uint8Array,
  layers: PageLayer[],
  fontBytes: Uint8Array
): Promise<{ bytes: Uint8Array; report: BuildReport }> {
  const doc = await PDFDocument.load(src, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: false });
  const fk = (font as any).embedder.font as {
    unitsPerEm: number;
    glyphForCodePoint(cp: number): { id: number; advanceWidth: number };
    hasGlyphForCodePoint(cp: number): boolean;
  };

  const report: BuildReport = { pagesWritten: 0, runsWritten: 0, droppedChars: 0 };
  const pages = doc.getPages();

  for (const layer of layers) {
    const page = pages[layer.pageIndex];
    if (!page || !layer.placements.length) continue;
    // Isolate the original content in q…Q so an unbalanced graphics state in
    // it cannot skew the text layer's coordinates.
    page.node.normalize();
    page.node.wrapContentStreams(
      doc.context.register(doc.context.contentStream([pushGraphicsState()])),
      doc.context.register(doc.context.contentStream([popGraphicsState()]))
    );
    const key = page.node.newFontDictionary(font.name, font.ref);
    const ops = [
      pushGraphicsState(),
      concatTransformationMatrix(...displayToUserMatrix(page.getRotation().angle, page.getCropBox())),
      beginText(),
      setTextRenderingMode(TextRenderingMode.Invisible),
    ];
    for (const p of layer.placements) {
      let hex = '';
      let advance = 0;
      for (const ch of p.text) {
        const cp = ch.codePointAt(0)!;
        if (!fk.hasGlyphForCodePoint(cp)) {
          report.droppedChars++;
          continue;
        }
        const g = fk.glyphForCodePoint(cp);
        hex += g.id.toString(16).padStart(4, '0');
        advance += g.advanceWidth;
      }
      if (!hex) continue;
      const natural = (advance / fk.unitsPerEm) * p.fontSize;
      const squeeze = natural > 0 ? Math.min(1000, Math.max(10, (p.width / natural) * 100)) : 100;
      ops.push(
        setFontAndSize(key, p.fontSize),
        setCharacterSqueeze(squeeze),
        setTextMatrix(1, 0, 0, 1, p.x, p.baseline),
        showText(PDFHexString.of(hex))
      );
      report.runsWritten++;
    }
    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
    report.pagesWritten++;
  }

  return { bytes: await doc.save(), report };
}
