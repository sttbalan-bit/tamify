/**
 * Repairs broken ToUnicode maps using the embedded font's own cmap.
 *
 * Microsoft Word + TAU-Marutham (and similar Tamil fonts) writes a ToUnicode
 * map that labels glyphs inside reordered clusters with a neighbour's letter:
 * in "செ" the kombu glyph is mapped to "ச" and the ச glyph to "ெ", so the
 * extracted text reads "பெந்தோமரை" for "செந்தாமரை" and "தரலரம" for "தலைமை".
 * The embedded TrueType font still knows which glyph is which letter (its
 * cmap: U+0B9A → glyph 64), so for Identity-H fonts we map each glyph ID back
 * to its letter whenever the PDF's label disagrees. The text is then in visual
 * order, which visualTamilOrder puts right.
 */
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream } from 'pdf-lib';

/** BaseFont name (e.g. "BCDEEE+TAU-Marutham") → glyph id → letter. */
export type FontGlyphLetters = Map<string, Map<number, string>>;

const isTamil = (cp: number) => cp >= 0x0b82 && cp <= 0x0bd7;

export async function readEmbeddedTamilCmaps(bytes: Uint8Array): Promise<FontGlyphLetters> {
  const out: FontGlyphLetters = new Map();
  const { default: fontkit } = await import('@pdf-lib/fontkit');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const seen = new Set<string>();
  for (const page of doc.getPages()) {
    const fonts = page.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fonts) continue;
    for (const [, ref] of fonts.entries()) {
      try {
        const f = doc.context.lookup(ref) as PDFDict;
        if (!(f instanceof PDFDict)) continue;
        if (f.get(PDFName.of('Subtype'))?.toString() !== '/Type0') continue;
        if (f.get(PDFName.of('Encoding'))?.toString() !== '/Identity-H') continue;
        const base = f.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') ?? '';
        if (!base || seen.has(base)) continue;
        seen.add(base);
        const descs = f.lookup(PDFName.of('DescendantFonts'));
        if (!(descs instanceof PDFArray)) continue;
        const cid = doc.context.lookup(descs.get(0)) as PDFDict;
        const map = cid.get(PDFName.of('CIDToGIDMap'));
        if (map && !(map.toString() === '/Identity')) continue; // only CID == GID
        const fd = cid.lookup(PDFName.of('FontDescriptor')) as PDFDict | undefined;
        const ff = fd?.lookup(PDFName.of('FontFile2'));
        if (!(ff instanceof PDFStream)) continue;
        const data = ff instanceof PDFRawStream ? decodePDFRawStream(ff).decode() : (ff as any).getContents();
        const font: any = fontkit.create(data as any);
        const letters = new Map<number, string>();
        const owners = new Map<number, number[]>();
        for (const cp of font.characterSet as number[]) {
          if (!isTamil(cp)) continue;
          const gid = font.glyphForCodePoint(cp)?.id;
          if (!gid) continue;
          owners.set(gid, [...(owners.get(gid) ?? []), cp]);
        }
        // Only glyphs owned by exactly one Tamil letter are unambiguous.
        for (const [gid, cps] of owners) if (cps.length === 1) letters.set(gid, String.fromCodePoint(cps[0]));
        if (letters.size) out.set(base, letters);
      } catch {
        // A font we cannot read keeps its ToUnicode text.
      }
    }
  }
  return out;
}

export interface GlyphFix {
  wrong: string;
  right: string;
}

/**
 * Glyph-by-glyph fixes for a page, in content order, from its operator list.
 * Returns null when nothing on the page needs fixing.
 */
export function pageGlyphFixes(opList: any, OPS: any, fontNameOf: (loadedName: string) => string | undefined, letters: FontGlyphLetters): GlyphFix[] | null {
  const fixes: GlyphFix[] = [];
  let current: Map<number, string> | undefined;
  let changed = false;
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    if (fn === OPS.setFont) {
      const base = fontNameOf(opList.argsArray[i][0]);
      current = base ? letters.get(base) : undefined;
    } else if (fn === OPS.showText) {
      for (const g of opList.argsArray[i][0] as any[]) {
        if (!g || typeof g !== 'object') continue;
        const wrong: string = g.unicode ?? '';
        const right = current && typeof g.originalCharCode === 'number' ? current.get(g.originalCharCode) : undefined;
        // Only trust the font when the PDF label is a single Tamil letter too (ligatures keep their label).
        const use = right && right !== wrong && [...wrong].length === 1 && isTamil(wrong.codePointAt(0)!) ? right : wrong;
        if (use !== wrong) changed = true;
        fixes.push({ wrong, right: use });
      }
    }
  }
  return changed ? fixes : null;
}

/**
 * Rewrites text items in place. Each item's characters (spaces ignored) are
 * located in the page's glyph sequence — text boxes and frames may be drawn
 * in a different order than they are read, so this is a substring search,
 * not a running pointer — and every glyph's label is swapped for its letter.
 */
export function applyGlyphFixes(items: Array<{ str?: string }>, fixes: GlyphFix[]): void {
  const glyphs = fixes
    .map((f) => ({ wrong: f.wrong.replace(/\s/g, ''), right: f.right }))
    .filter((g) => g.wrong);
  let seq = '';
  const glyphAt: number[] = []; // char offset in seq → glyph index
  glyphs.forEach((g, gi) => {
    for (let k = 0; k < g.wrong.length; k++) glyphAt.push(gi);
    seq += g.wrong;
  });
  const used = new Uint8Array(seq.length);
  let cursor = 0;

  const findFree = (key: string, from: number) => {
    let pos = seq.indexOf(key, from);
    while (pos >= 0 && used[pos]) pos = seq.indexOf(key, pos + 1);
    return pos;
  };

  for (const it of items) {
    const s = it.str;
    if (!s) continue;
    const key = s.replace(/\s/g, '');
    if (!key) continue;
    let pos = findFree(key, cursor);
    if (pos < 0) pos = findFree(key, 0);
    if (pos < 0) continue;
    // Must start on a glyph boundary.
    if (pos > 0 && glyphAt[pos] === glyphAt[pos - 1]) continue;
    let out = '';
    let gi = glyphAt[pos];
    let i = 0;
    while (i < s.length) {
      if (/\s/.test(s[i])) {
        out += s[i++];
        continue;
      }
      const g = glyphs[gi];
      if (!g || !s.startsWith(g.wrong, i)) {
        out += s.slice(i).replace(/\s+/g, (m) => m); // safety: keep the rest as is
        break;
      }
      out += g.right;
      i += g.wrong.length;
      gi++;
    }
    for (let k = pos; k < pos + key.length; k++) used[k] = 1;
    cursor = pos + key.length;
    it.str = out;
  }
}
