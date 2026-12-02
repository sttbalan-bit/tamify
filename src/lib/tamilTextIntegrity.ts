/**
 * Detects a broken Tamil text layer in "digital" PDFs.
 *
 * Many Government letters are typed in TAU-Marutham (or similar) and exported from Word.
 * The PDF looks perfect, but the font's ToUnicode table maps several glyphs wrongly:
 * தலைமை → "தமலமம", மேல்நிலை → "மமல்நிமல", நாள் → "நோள்", பள்ளி → "ெள்ளி".
 * Different glyphs collapse onto the same character (both ே and ை become ம), so the
 * text cannot be repaired reliably. It must be re-read from the rendered page (OCR).
 *
 * Signals (both impossible / very unlikely in genuine Unicode Tamil):
 *  1. "Orphan" dependent signs: a vowel sign or pulli that does not follow a consonant
 *     (e.g. "ப்ெள்ளி", "பெோருள்", word-initial "ெமையூர்").
 *  2. ோ present but ா (by far the most common vowel sign) almost absent.
 */
export interface TamilIntegrityReport {
  broken: boolean;
  tamilChars: number;
  orphanSigns: number;
  aaCount: number;
  ooCount: number;
  reason?: string;
}

const TAMIL = /[஀-௿]/g;
// A dependent vowel sign (U+0BBE–U+0BCC) or pulli (U+0BCD) not preceded by a consonant.
const ORPHAN_SIGN = /(^|[^க-ஹ])[ா-்]/g;

export function assessTamilTextIntegrity(text: string): TamilIntegrityReport {
  const tamilChars = (text.match(TAMIL) || []).length;
  const orphanSigns = (text.match(ORPHAN_SIGN) || []).length;
  const aaCount = (text.match(/ா/g) || []).length;
  const ooCount = (text.match(/ோ/g) || []).length;
  const base = { tamilChars, orphanSigns, aaCount, ooCount };

  if (tamilChars < 60) return { ...base, broken: false };

  if (orphanSigns >= 4 && orphanSigns / tamilChars > 0.006) {
    return { ...base, broken: true, reason: `${orphanSigns} misplaced vowel signs` };
  }
  if (ooCount >= 5 && aaCount * 3 < ooCount) {
    return { ...base, broken: true, reason: `ோ (${ooCount}) used where ா (${aaCount}) expected` };
  }
  return { ...base, broken: false };
}
