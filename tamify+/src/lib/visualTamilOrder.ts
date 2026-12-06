/**
 * Visual-order Tamil in PDFs (Word / TN-Govt fonts without proper ToUnicode).
 *
 * Such PDFs store glyphs in drawing order, so the pre-base vowel signs
 * ெ ே ை come BEFORE their consonant: "தலைமை" is stored as த ை ல ை ம.
 * The old repair only moved a sign that followed a space/punctuation, so
 * "ைல" after "த" stayed as "தைல" (தைலைம, வைர instead of தலைமை, வரை) and
 * two-part vowels (பொ = ெ ப ா) came out wrong mid-word.
 *
 * Unicode text in logical order never has a pre-base sign at the start of a
 * word, and visual-order text has many — that decides the mode for the whole
 * document; then every pre-base sign is moved after its base glyph.
 */

const PREBASE = 'ெேை'; // ெ ே ை
const WORD_START_PREBASE = new RegExp(`(?:^|[\\s(\\[/"'.,:;\\-–])[${PREBASE}]`, 'gu');
// A pre-base sign followed by a space / punctuation / end can only be logical order (…வரை, …தலைமை).
const WORD_END_PREBASE = new RegExp(`[\\u0B95-\\u0BB9][${PREBASE}](?=$|[\\s.,:;)\\]/"'\\-–0-9])`, 'gu');

export interface VisualOrderStats {
  wordStart: number;
  wordEnd: number;
}

export function countPrebaseEvidence(text: string): VisualOrderStats {
  return {
    wordStart: (text.match(WORD_START_PREBASE) ?? []).length,
    wordEnd: (text.match(WORD_END_PREBASE) ?? []).length,
  };
}

/** Visual order when word-initial pre-base signs are common and word-final ones rare. */
export function looksVisualOrder(s: VisualOrderStats): boolean {
  return s.wordStart >= 2 && s.wordStart > s.wordEnd * 3;
}

/**
 * A base glyph: a Tamil consonant (or க்ஷ), or a not-yet-decoded legacy glyph
 * code (Latin-1 / C1 / Win-1252 range) that the converter maps later.
 */
const BASE = '(?:க்ஷ|[க-ஹ]|[\u0080-ÿŒœŠšŸŽƒˆ–-™])';
const SWAP = new RegExp(`([${PREBASE}])(${BASE})`, 'gu');

/** Moves every pre-base vowel sign after the base glyph that follows it. */
export function visualToLogical(text: string): string {
  return text.replace(SWAP, '$2$1');
}

/**
 * Fixes a page's text runs in place order. A run that ends with a pre-base
 * sign hands it to the next run on the same line (the consonant is there).
 */
export function fixVisualOrderRuns<T extends { text: string; y: number; height: number }>(runs: T[]): T[] {
  const out = runs.map((r) => ({ ...r }));
  for (let i = 0; i < out.length; i++) {
    let t = out[i].text;
    const m = t.match(new RegExp(`[${PREBASE}]+\\s*$`, 'u'));
    const next = out[i + 1];
    if (m && next && Math.abs(next.y - out[i].y) < Math.max(2, out[i].height * 0.5)) {
      const signs = m[0].trim();
      t = t.slice(0, t.length - m[0].length);
      const nt = next.text.replace(/^\s+/, '');
      const head = nt.match(new RegExp(`^${BASE}`, 'u'));
      next.text = head ? head[0] + signs + nt.slice(head[0].length) : signs + nt;
    }
    out[i].text = visualToLogical(t);
  }
  return out;
}
