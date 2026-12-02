/**
 * Deterministic Converters for Legacy Tamil Fonts & Encodings
 * Implements exhaustive, verified mapping tables from:
 * - Bamini / Windows-1252 Bamini (with full Grantha, உ/ஊ modifiers, and kombu reordering)
 * - Vanavil Avvaiyar (distinct from Bamini on extended ANSI glyphs)
 * - TVA TSCII 1.7, TAM, TAB, and TACE16 Private Use Area (U+E000 - U+F0FF)
 * - Mixed Unicode + Legacy artifact repair for partially-decoded PDF streams
 */
import { EncodingType } from '../types';

const PLAIN_ENGLISH_WORD_REGEX =
  /\b(?:male|female|grounds|compassionate|seniority|employment|tnpsc|selection|year|rank|number|service|date|birth|gender|mode|appointment|appointed|junior|assistant|elementary|secondary|high|higher|govt|government|boys|girls|school|district|code|staff|name|office|directorate|education|chennai|state|census|diet|scert|ceo|deo|beo|ghs|ghss|gghss|gbhss|original|sender|reader|letter|table|page|total|the|and|for|with|from|of|in|to|if|is|are|by|on|at)\b/i;
const ENGLISH_MONTH_DATE_REGEX =
  /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i;

/**
 * Returns true when text represents ordinary English/ASCII words, dates, identifiers,
 * or proper nouns without genuine legacy Tamil signatures (pulli `;`, non-ASCII legacy
 * Win-1252/PUA bytes, or Bamini extended symbols). Prevents false-positive Bamini decoding.
 */
export function isLikelyPlainEnglishText(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return true;
  if (/[\u0B80-\u0BFF\u0080-\u00FF\uE000-\uF8FF]/.test(trimmed)) return false;
  if (/[a-zA-Z\[\\\]\{\}`];/.test(trimmed) || /[\\`\[\]\{\}]/.test(trimmed)) return false;
  if (/^[\d\s.,:/()\-_+]+$/.test(trimmed)) return true;
  if (ENGLISH_MONTH_DATE_REGEX.test(trimmed)) return true;
  if (/[A-Za-z]+_[A-Za-z0-9_]+/.test(trimmed)) return true;
  if (/\bS\.?\s*No\.?\b/i.test(trimmed)) return true;
  if (PLAIN_ENGLISH_WORD_REGEX.test(trimmed)) return true;
  if (/\b[A-Z]{2,}(?:\s+[A-Z0-9.,()-]+)*$/.test(trimmed)) return true;
  if (/\b[A-Z]{3,}\b/.test(trimmed)) return true;
  const words = trimmed.split(/[\s.,/()-]+/).filter(Boolean);
  if (
    words.length > 0 &&
    words.every((w) => /^(?:[A-Z][a-z]+|[A-Z]{1,4}|\d+[a-z]*)$/.test(w))
  ) {
    return true;
  }
  return false;
}

// ==========================================
// 1. EXHAUSTIVE BAMINI CONVERTER ENGINE
// ==========================================
const BAMINI_COMPREHENSIVE_MAP: Record<string, string> = {
  // Grantha & Special Ligatures (complete vowel + pulli matrix)
  'SRI': 'ஸ்ரீ', '`{': 'ஸ்ரீ', '\\~': 'ஸ்ரீ', '=;': 'ஸ்ரீ', 'ஸ்ரீ': 'ஸ்ரீ',
  'க்ஷ': 'க்ஷ',
  'N\\fs;': 'க்ஷௌ', 'n\\fs;': 'க்ஷௌ', 'N\\fh': 'க்ஷோ', 'n\\fh': 'க்ஷொ',
  'N\\f': 'க்ஷே', 'n\\f': 'க்ஷெ', 'iif\\f': 'க்ஷை', 'iif\\': 'க்ஷை', 'i\\f': 'க்ஷை', 'i\\': 'க்ஷை',
  '\\f;': 'க்ஷ்', '\\fh': 'க்ஷா', '\\fp': 'க்ஷி', '\\fP': 'க்ஷீ',
  '\\f[': 'க்ஷு', '\\f{': 'க்ஷூ', '\\f}': 'க்ஷூ', '\\f+': 'க்ஷு', '\\f~': 'க்ஷூ', '\\f': 'க்ஷ',
  '\\;': 'க்ஷ்', '\\': 'ஷ', '\\h': 'ஷா', '\\p': 'ஷி', '\\P': 'ஷீ',
  '\\[': 'ஷு', '\\{': 'ஷூ', '\\}': 'ஷூ', '\\+': 'ஷு',
  'N]s;': 'ஸௌ', 'n]s;': 'ஸௌ', 'N]h': 'ஸோ', 'n]h': 'ஸொ', 'N]': 'ஸே', 'n]': 'ஸெ', 'ii]': 'ஸை', 'i]': 'ஸை',
  '];': 'ஸ்', ']': 'ஸ', ']h': 'ஸா', ']p': 'ஸி', ']P': 'ஸீ', ']+': 'ஸு', ']}': 'ஸூ', ']~': 'ஸூ',
  'c;': 'ஸ்', 'ch': 'ஸா', 'cp': 'ஸி', 'cP': 'ஸீ', 'c[': 'ஸு', 'c{': 'ஸூ',
  'N`s;': 'ஹௌ', 'n`s;': 'ஹௌ', 'N`h': 'ஹோ', 'n`h': 'ஹொ', 'N`': 'ஹே', 'n`': 'ஹெ', 'ii`': 'ஹை', 'i`': 'ஹை',
  '`;': 'ஹ்', '`': 'ஹ', '`h': 'ஹா', '`p': 'ஹி', '`P': 'ஹீ', '`+': 'ஹு', '`}': 'ஹூ', '`~': 'ஹூ',

  // AU (கௌ ... னௌ)
  'nfs;': 'கௌ', 'nqs;': 'ஙௌ', 'nrs;': 'சௌ', 'n[s;': 'ஜௌ', 'nPs;': 'ஞௌ',
  'nls;': 'டௌ', 'nzs;': 'ணௌ', 'njs;': 'தௌ', 'nes;': 'நௌ', 'nds;': 'னௌ',
  'ngs;': 'பௌ', 'nks;': 'மௌ', 'nas;': 'யௌ', 'nus;': 'ரௌ', 'nys;': 'லௌ',
  'nss;': 'ளௌ', 'nts;': 'வௌ', 'nws;': 'ழௌ', 'nos;': 'ழௌ', 'nœs;': 'ழௌ', 'nWs;': 'றௌ',

  // SHORT O (கொ ... னொ) -> Kombu + Consonant + Kaal
  'nfh': 'கொ', 'nqh': 'ஙொ', 'nrh': 'சொ', 'n[h': 'ஜொ', 'nPh': 'ஞொ',
  'nlh': 'டொ', 'nzh': 'ணொ', 'njh': 'தொ', 'neh': 'நொ', 'ndh': 'னொ',
  'ngh': 'பொ', 'nkh': 'மொ', 'nah': 'யொ', 'nuh': 'ரொ', 'nyh': 'லொ',
  'nsh': 'ளொ', 'nth': 'வொ', 'nwh': 'ழொ', 'noh': 'ழொ', 'nœh': 'ழொ', 'nWh': 'றொ',

  // LONG OO (கோ ... னோ) -> Rettai Kombu + Consonant + Kaal
  'Nfh': 'கோ', 'Nqh': 'ஙோ', 'Nrh': 'சோ', 'N[h': 'ஜோ', 'NPh': 'ஞோ',
  'Nlh': 'டோ', 'Nzh': 'ணோ', 'Njh': 'தோ', 'Neh': 'நோ', 'Ndh': 'னோ',
  'Ngh': 'போ', 'Nkh': 'மோ', 'Nah': 'யோ', 'Nuh': 'ரோ', 'Nyh': 'லோ',
  'Nsh': 'ளோ', 'Nth': 'வோ', 'Nwh': 'ழோ', 'Noh': 'ழோ', 'Nœh': 'ழோ', 'NWh': 'றோ',

  // SHORT E (கெ ... னெ) -> Kombu + Consonant
  'nf': 'கெ', 'nq': 'ஙெ', 'nr': 'செ', 'n[': 'ஜெ', 'nP': 'ஞெ',
  'nl': 'டெ', 'nz': 'ணெ', 'nj': 'தெ', 'ne': 'நெ', 'nd': 'னெ',
  'ng': 'பெ', 'nk': 'மெ', 'na': 'யெ', 'nu': 'ரெ', 'ny': 'லெ',
  'ns': 'ளெ', 'nt': 'வெ', 'nw': 'ழெ', 'no': 'ழெ', 'nœ': 'ழெ', 'nW': 'றெ',

  // LONG EE (கே ... னே) -> Rettai Kombu + Consonant
  'Nf': 'கே', 'Nq': 'ஙே', 'Nr': 'சே', 'N[': 'ஜே', 'NP': 'ஞே',
  'Nl': 'டே', 'Nz': 'ணே', 'Nj': 'தே', 'Ne': 'நே', 'Nd': 'னே',
  'Ng': 'பே', 'Nk': 'மே', 'Na': 'யே', 'Nu': 'ரே', 'Ny': 'லே',
  'Ns': 'ளே', 'Nt': 'வே', 'Nw': 'ழே', 'No': 'ழே', 'Nœ': 'ழே', 'NW': 'றே',

  // AI COMBINATIONS (கை ... னை)
  'iif': 'கை', 'iiq': 'ஙை', 'iir': 'சை', 'ii[': 'ஜை', 'iiP': 'ஞை',
  'iil': 'டை', 'iiz': 'ணை', 'iij': 'தை', 'iie': 'நை', 'iid': 'னை',
  'iig': 'பை', 'iik': 'மை', 'iia': 'யை', 'iiu': 'ரை', 'iiy': 'லை',
  'iis': 'ளை', 'iit': 'வை', 'iiw': 'ழை', 'iio': 'ழை', 'iiœ': 'ழை', 'iiW': 'றை',
  'if': 'கை', 'iq': 'ஙை', 'ir': 'சை', 'i[': 'ஜை', 'iP': 'ஞை',
  'il': 'டை', 'iz': 'ணை', 'ij': 'தை', 'ie': 'நை', 'id': 'னை',
  'ig': 'பை', 'ik': 'மை', 'ia': 'யை', 'iu': 'ரை', 'iy': 'லை',
  'is': 'ளை', 'it': 'வை', 'iw': 'ழை', 'io': 'ழை', 'iœ': 'ழை', 'iW': 'றை',

  // PULLI (மெய்யெழுத்துக்கள்)
  'f;': 'க்', 'q;': 'ங்', 'r;': 'ச்', '[;': 'ஜ்', 'P;': 'ஞ்',
  'l;': 'ட்', 'z;': 'ண்', 'j;': 'த்', 'e;': 'ந்', 'd;': 'ன்',
  'g;': 'ப்', 'k;': 'ம்', 'a;': 'ய்', 'u;': 'ர்', 'y;': 'ல்',
  's;': 'ள்', 't;': 'வ்', 'w;': 'ற்', 'o;': 'ழ்', 'œ;': 'ழ்', 'W;': 'ற்', 'G;': 'ப்',

  // COMPLETE U / UU COMBINATIONS (கு..னூ + Grantha)
  'F': 'கு', 'f+': 'கு', 'f]': 'கு', 'T': 'கூ', 'F}': 'கூ', 'f~': 'கூ', 'f}': 'கூ',
  'q+': 'ஙு', 'q[': 'ஙு', 'q}': 'ஙூ', 'q~': 'ஙூ',
  'S': 'சு', 'r+': 'சு', 'r]': 'சு', 'R': 'சூ', 'r}': 'சூ', 'r~': 'சூ',
  '[+': 'ஜு', '[}': 'ஜூ', '[~': 'ஜூ',
  'Q': 'ஞு', 'P+': 'ஞு', 'Q}': 'ஞூ', 'Q~': 'ஞூ', 'P}': 'ஞூ',
  'L': 'டு', 'l+': 'டு', '^': 'டூ', 'L}': 'டூ', 'l}': 'டூ',
  'b': 'டி', 'B': 'டீ',
  'Z': 'ணு', 'z+': 'ணு', 'Z}': 'ணூ', 'z}': 'ணூ', 'Z~': 'ணூ', 'z~': 'ணூ',
  'J': 'து', 'j+': 'து', 'J}': 'தூ', 'J]': 'தூ', 'J~': 'தூ', 'j}': 'தூ',
  'E': 'நு', 'e+': 'நு', 'E}': 'நூ', 'E]': 'நூ', 'E~': 'நூ', 'e}': 'நூ',
  'D': 'னு', 'd+': 'னு', 'D}': 'னூ', 'D]': 'னூ', 'D~': 'னூ', 'd}': 'னூ',
  'G': 'பு', 'g+': 'பு', 'G}': 'பூ', 'G]': 'பூ', 'G~': 'பூ', 'g}': 'பூ',
  'K': 'மு', 'k+': 'மு', 'K}': 'மூ', 'K]': 'மூ', 'K~': 'மூ', 'k}': 'மூ',
  'A': 'யு', 'a+': 'யு', 'A}': 'யூ', 'A]': 'யூ', 'A~': 'யூ', 'a}': 'யூ',
  'U': 'ரு', 'u+': 'ரு', 'U}': 'ரூ', 'U]': 'ரூ', 'U~': 'ரூ', 'u}': 'ரூ',
  'Y': 'லு', 'y+': 'லு', 'Y}': 'லூ', 'Y]': 'லூ', 'Y~': 'லூ', 'y}': 'லூ',
  'S}': 'ளு', 's+': 'ளு', 's]': 'ளு', 'S~': 'ளூ', 's}': 'ளூ', 's~': 'ளூ',
  'T}': 'வு', 't+': 'வு', 't[': 'வு', 't]': 'வு', 'T~': 'வூ', 't}': 'வூ', 't~': 'வூ',
  'o+': 'ழு', 'o]': 'ழு', 'œ+': 'ழு', 'O': 'ழூ', 'o}': 'ழூ', 'o~': 'ழூ', 'œ}': 'ழூ', 'œ~': 'ழூ',
  'W': 'று', 'w+': 'று', 'W]': 'று', 'w}': 'றூ', 'W}': 'றூ', 'W~': 'றூ', 'w~': 'றூ',
  'கு': 'கு', 'கூ': 'கூ',

  // I / II COMBINATIONS (கி, கீ ... னி, னீ)
  'fp': 'கி', 'qp': 'ஙி', 'rp': 'சி', '[p': 'ஜி', 'Pp': 'ஞி',
  'lp': 'டி', 'zp': 'ணி', 'jp': 'தி', 'ep': 'நி', 'dp': 'னி',
  'gp': 'பி', 'kp': 'மி', 'ap': 'யி', 'up': 'ரி', 'yp': 'லி',
  'sp': 'ளி', 'tp': 'வி', 'wp': 'றி', 'op': 'ழி', 'œp': 'ழி', 'Wp': 'றி',

  'fP': 'கீ', 'qP': 'ஙீ', 'rP': 'சீ', '[P': 'ஜீ', 'PP': 'ஞீ',
  'lP': 'டீ', 'zP': 'ணீ', 'jP': 'தீ', 'eP': 'நீ', 'dP': 'னீ',
  'gP': 'பீ', 'kP': 'மீ', 'aP': 'யீ', 'uP': 'ரீ', 'yP': 'லீ',
  'sP': 'ளீ', 'tP': 'வீ', 'wP': 'றீ', 'oP': 'ழீ', 'œP': 'ழீ', 'WP': 'றீ',

  // VOWELS (உயிரெழுத்துக்கள்) - note 'c'/'C' = 'உ'/'ஊ' in Bamini
  'm/': 'ஃ', 'm': 'அ', 'M': 'ஆ', 'top;': 'ஈ', 'top': 'இ', 'c': 'உ', 'C': 'ஊ',
  'v': 'எ', 'V': 'ஏ', 'I': 'ஐ', 'x': 'ஒ', 'X': 'ஓ', 'xs;': 'ஔ', '/': 'ஃ',

  // BASE CONSONANTS
  'f': 'க', 'q': 'ங', 'r': 'ச', '[': 'ஜ', 'P': 'ஞ',
  'l': 'ட', 'z': 'ண', 'j': 'த', 'e': 'ந', 'd': 'ன',
  'g': 'ப', 'k': 'ம', 'a': 'ய', 'u': 'ர', 'y': 'ல',
  's': 'ள', 't': 'வ', 'w': 'ற', 'o': 'ழ', 'œ': 'ழ',

  // SUFFIXES
  'h': 'ா', 'p': 'ி', 'P_': 'ீ'
};

const BAMINI_SORTED_KEYS = Object.keys(BAMINI_COMPREHENSIVE_MAP).sort(
  (a, b) => b.length - a.length
);

// ==========================================
// 2. VANAVIL AVVAIYAR (வானவில் அவையார்) EXTENSIONS
// ==========================================
// Vanavil shares the base ASCII typewriter cluster family with Bamini, but encodes
// extended ANSI Windows-1252 glyphs & certain pulli/uyirmei compounds in 0x80-0xFF.
const VANAVIL_PRE_MAP: Record<string, string> = {
  'š': 'க்ஷ',
  '›': 'க்ஷ்',
  '„': 'ஸ்ரீ',
  'ˆ': 'ஜ',
  '‰': 'ஷ',
  'Š': 'ஸ',
  '‹': 'ஹ',
  'Œ': 'ஞ',
  'Ž': 'ழ',
  '‘': '‘',
  '’': '’',
  'œ': 'ழ',
  'Ý': 'ம்',
  'ß': 'ர்',
  'Æ': 'லூ',
  'å': 'ன்',
  '…': 'ரி',
  'è': 'னி'
};

/**
 * Shared post-mapping Tamil kombu & split vowel reordering pass.
 * Handles both single consonants ([க-ஹ]) and Grantha digraph க்ஷ.
 */
export function reorderTamilVowelSigns(input: string): string {
  if (!input) return '';
  let text = input;

  // 1. Pre-existing split Bamini ASCII prefixes before already-converted Tamil consonants
  text = text.replace(/n(க்ஷ|[க-ஹ])ா/g, '$1ொ');
  text = text.replace(/N(க்ஷ|[க-ஹ])ா/g, '$1ோ');
  text = text.replace(/n(க்ஷ|[க-ஹ])ள/g, '$1ௌ');
  text = text.replace(/n(க்ஷ|[க-ஹ])/g, '$1ெ');
  text = text.replace(/N(க்ஷ|[க-ஹ])/g, '$1ே');
  text = text.replace(/ii(க்ஷ|[க-ஹ])/g, '$1ை');
  text = text.replace(/i(க்ஷ|[க-ஹ])/g, '$1ை');

  // 2. Preposed Unicode kombu before Tamil consonant + trailing kaal/au-mark -> O/Oo/Au
  //    Only trigger when the preposed kombu is NOT already attached as a valid vowel sign to a preceding base consonant
  text = text.replace(/(^|[\s.,:;()[\]{}/'"\-0-9\u0B85-\u0B94\u0BBE-\u0BCD\u0BD7])ெ(க்ஷ|[க-ஹ])ா/g, '$1$2ொ');
  text = text.replace(/(^|[\s.,:;()[\]{}/'"\-0-9\u0B85-\u0B94\u0BBE-\u0BCD\u0BD7])ே(க்ஷ|[க-ஹ])ா/g, '$1$2ோ');
  text = text.replace(/(^|[\s.,:;()[\]{}/'"\-0-9\u0B85-\u0B94\u0BBE-\u0BCD\u0BD7])ெ(க்ஷ|[க-ஹ])ள(?![\u0BBE-\u0BCD])/g, '$1$2ௌ');

  // 3. Reorder remaining preposed Unicode kombu signs (ெ/ே/ை) when preceded by non-consonant boundary
  //    (space, punctuation, digit, independent vowel, pulli, or another dependent vowel sign)
  text = text.replace(
    /(^|[\s.,:;()[\]{}/'"\-0-9\u0B85-\u0B94\u0BBE-\u0BCD\u0BD7])([ெேை])(க்ஷ|[க-ஹ])/g,
    '$1$3$2'
  );

  // 4. Recompose split post-consonant O / Oo / Au ligatures (never corrupt வெள் -> வௌ்!)
  text = text.replace(/(க்ஷ|[க-ஹ])ொ/g, '$1ொ');
  text = text.replace(/(க்ஷ|[க-ஹ])ோ/g, '$1ோ');
  text = text.replace(/(க்ஷ|[க-ஹ])ெள(?![\u0BBE-\u0BCD])/g, '$1ௌ');

  return text;
}

export function convertBaminiToUnicode(input: string): string {
  if (!input) return '';
  let text = input;

  for (const k of BAMINI_SORTED_KEYS) {
    if (text.includes(k)) {
      const reg = new RegExp(escapeRegex(k), 'g');
      text = text.replace(reg, BAMINI_COMPREHENSIVE_MAP[k]);
    }
  }

  // Shifted-comma in Bamini ('>' between Tamil glyphs/digits) -> ','
  text = text.replace(/([\u0B80-\u0BFF0-9])>/g, '$1,');

  // Run kombu reordering strictly after full glyph replacement
  text = reorderTamilVowelSigns(text);

  // Strip stray Bamini glyph markers (~, `, \, ^) or internal mid-word semicolons
  text = text.replace(/([\u0B80-\u0BFF])(?:~|`|\\|\^)+/g, '$1');
  text = text.replace(/([\u0B80-\u0BFF]);(?=[\u0B80-\u0BFF])/g, '$1');

  return text;
}

// ==========================================
// 3. TVA TSCII 1.7 STANDARD TABLE (0x80 - 0xFF)
// ==========================================
const TSCII_FULL_TABLE: Record<number, string> = {
  0x80: 'ஸ்ரீ', 0x81: '–',
  0x82: 'ா', 0x83: 'ி', 0x84: 'ீ', 0x85: 'ு', 0x86: 'ூ',
  0x87: 'ெ', 0x88: 'ே', 0x89: 'ை', 0x8A: '்', 0x8B: 'ொ',
  0x8C: 'ோ', 0x8D: 'ௌ',
  0x8E: 'க்ஷ', 0x8F: 'க்ஷி', 0x90: 'க்ஷீ', 0x91: 'க்ஷு', 0x92: 'க்ஷூ',
  0x93: 'க்ஷெ', 0x94: 'க்ஷே', 0x95: 'க்ஷை', 0x96: 'க்ஷொ', 0x97: 'க்ஷோ',
  0x98: 'க்ஷௌ', 0x99: 'க்ஷ்', 0x9A: 'ஜ', 0x9B: 'ஜா', 0x9C: 'ஜி',
  0x9D: 'ஜீ', 0x9E: 'ஜு', 0x9F: 'ஜூ', 0xA0: ' ',

  0xA1: 'ஃ', 0xA2: 'அ', 0xA3: 'ஆ', 0xA4: 'இ', 0xA5: 'ஈ',
  0xA6: 'உ', 0xA7: 'ஊ', 0xA8: 'எ', 0xA9: 'ஏ', 0xAA: 'ஐ',
  0xAB: 'ஒ', 0xAC: 'ஓ', 0xAD: 'ஔ', 0xAE: 'ஔ', 0xAF: 'ஜ',

  0xB0: 'ஜெ', 0xB1: 'ஜே', 0xB2: 'ஜை', 0xB3: 'ஜொ', 0xB4: 'ஜோ',
  0xB5: 'ஜௌ', 0xB6: 'ஜ்', 0xB7: '©', 0xB8: 'க்', 0xB9: 'க',
  0xBA: 'கா', 0xBB: 'கி', 0xBC: 'கீ', 0xBD: 'கு', 0xBE: 'கூ',
  0xBF: 'ங', 0xC0: 'ங்', 0xC1: 'ச', 0xC2: 'சா', 0xC3: 'சி',
  0xC4: 'சீ', 0xC5: 'சு', 0xC6: 'சூ', 0xC7: 'ச்', 0xC8: 'ஞ',
  0xC9: 'ஞ்', 0xCA: 'ட', 0xCB: 'டா', 0xCC: 'டி', 0xCD: 'டீ',
  0xCE: 'டு', 0xCF: 'டூ', 0xD0: 'ட்', 0xD1: 'ண', 0xD2: 'ணா',
  0xD3: 'ணி', 0xD4: 'ணீ', 0xD5: 'ணு', 0xD6: 'ணூ', 0xD7: 'ண்',
  0xD8: 'த', 0xD9: 'தா', 0xDA: 'தி', 0xDB: 'தீ', 0xDC: 'து',
  0xDD: 'தூ', 0xDE: 'த்', 0xDF: 'ந', 0xE0: 'நா', 0xE1: 'நி',
  0xE2: 'நீ', 0xE3: 'நு', 0xE4: 'நூ', 0xE5: 'ந்', 0xE6: 'ப',
  0xE7: 'பா', 0xE8: 'பி', 0xE9: 'பீ', 0xEA: 'பு', 0xEB: 'பூ',
  0xEC: 'ப்', 0xED: 'ம', 0xEE: 'மா', 0xEF: 'மி', 0xF0: 'மீ',
  0xF1: 'மு', 0xF2: 'மூ', 0xF3: 'ம்', 0xF4: 'ய', 0xF5: 'யா',
  0xF6: 'யி', 0xF7: 'யீ', 0xF8: 'யு', 0xF9: 'யூ', 0xFA: 'ய்',
  0xFB: 'ர', 0xFC: 'ரா', 0xFD: 'ரி', 0xFE: 'ரீ', 0xFF: 'ரு'
};

export function convertTsciiToUnicode(input: string): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (TSCII_FULL_TABLE[code]) {
      out += TSCII_FULL_TABLE[code];
    } else {
      out += input[i];
    }
  }
  return reorderTamilVowelSigns(out);
}

// ==========================================
// 4. TAM / TAB MONOLINGUAL & BILINGUAL STANDARDS
// ==========================================
const TAM_TAB_MAP: Record<string, string> = {
  // Extended Win-1252 / TAB supplemental slots (0x80-0x9F)
  '€': 'ர்', '‚': 'ல', 'ƒ': 'லா', '„': 'லி', '…': 'லீ', '†': 'லு', '‡': 'லூ',
  'ˆ': 'வ்', '‰': 'வ', 'Š': 'வா', '‹': 'வி', 'Œ': 'வீ', 'Ž': 'வு',
  '‘': 'வூ', '’': 'ழ்', '“': 'ழ', '”': 'ழா', '•': 'ழி', '–': 'ழீ',
  '—': 'ழு', '˜': 'ழூ', '™': 'ள்', 'š': 'ள', '›': 'ளா', 'œ': 'ளி', 'ž': 'ளீ', 'Ÿ': 'ளு',
  // Standard TAM/TAB Latin-1 range (0xA1-0xFF)
  '¡': '்', '¢': 'ா', '£': 'ி', '¤': 'ீ', '¥': 'ு', '¦': 'ூ', '§': 'ெ', '¨': 'ே', '©': 'ை', 'ª': 'ஸ்ரீ',
  '«': 'அ', '¬': 'ஆ', '®': 'இ', '¯': 'ஈ', '°': 'உ', '±': 'ஊ',
  '²': 'எ', '³': 'ஏ', '´': 'ஐ', 'µ': 'ஒ', '¶': 'ஓ', '·': 'ஔ', '¸': 'ஃ',
  '¹': 'க்', 'º': 'க', '»': 'கா', '¼': 'கி', '½': 'கீ', '¾': 'கு', '¿': 'கூ',
  'À': 'ங்', 'Á': 'ங', 'Â': 'ச்', 'Ã': 'ச', 'Ä': 'சா', 'Å': 'சி', 'Æ': 'சீ',
  'Ç': 'சு', 'È': 'சூ', 'É': 'ஞ்', 'Ê': 'ஞ', 'Ë': 'ட்', 'Ì': 'ட', 'Í': 'டா',
  'Î': 'டி', 'Ï': 'டீ', 'Ð': 'டு', 'Ñ': 'டூ', 'Ò': 'ண்', 'Ó': 'ண', 'Ô': 'ணா',
  'Õ': 'ணி', 'Ö': 'ணீ', '×': 'ணு', 'Ø': 'ணூ', 'Ù': 'த்', 'Ú': 'த', 'Û': 'தா',
  'Ü': 'தி', 'Ý': 'தீ', 'Þ': 'து', 'ß': 'தூ', 'à': 'ந்', 'á': 'ந', 'â': 'நா',
  'ã': 'நி', 'ä': 'நீ', 'å': 'நு', 'æ': 'நூ', 'ç': 'ப்', 'è': 'ப', 'é': 'பா',
  'ê': 'பி', 'ë': 'பீ', 'ì': 'பு', 'í': 'பூ', 'î': 'ம்', 'ï': 'ம', 'ð': 'மா',
  'ñ': 'மி', 'ò': 'மீ', 'ó': 'மு', 'ô': 'மூ', 'õ': 'ய்', 'ö': 'ய', '÷': 'யா',
  'ø': 'யி', 'ù': 'யீ', 'ú': 'யு', 'û': 'யூ', 'ü': 'ர்', 'ý': 'ர', 'þ': 'ரா',
  'ÿ': 'ரி'
};

export function convertTamToUnicode(input: string): string {
  if (!input) return '';
  let text = input;
  const keys = Object.keys(TAM_TAB_MAP).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    if (text.includes(k)) {
      text = text.split(k).join(TAM_TAB_MAP[k]);
    }
  }
  return reorderTamilVowelSigns(text);
}

// ==========================================
// 5. VAANAVIL AVVAIYAR & TACE16 (TAU PUA)
// ==========================================
export function convertVaanavilToUnicode(input: string): string {
  if (!input) return '';
  let text = input;
  for (const [k, v] of Object.entries(VANAVIL_PRE_MAP)) {
    if (text.includes(k)) {
      text = text.split(k).join(v);
    }
  }
  text = convertBaminiToUnicode(text);
  return reorderTamilVowelSigns(text);
}

const TACE16_VOWELS: Record<number, string> = {
  0xE100: 'அ', 0xE101: 'ஆ', 0xE102: 'இ', 0xE103: 'ஈ', 0xE104: 'உ', 0xE105: 'ஊ',
  0xE106: 'எ', 0xE107: 'ஏ', 0xE108: 'ஐ', 0xE109: 'ஒ', 0xE10A: 'ஓ', 0xE10B: 'ஔ',
  0xE10C: 'ஃ', 0xE10D: 'ஸ்ரீ'
};
const TACE16_BASES = [
  'க', 'ங', 'ச', 'ஞ', 'ட', 'ண', 'த', 'ந', 'ப', 'ம',
  'ய', 'ர', 'ல', 'வ', 'ழ', 'ள', 'ற', 'ன', 'ஜ', 'ஶ', 'ஷ', 'ஸ', 'ஹ', 'க்ஷ'
];
const TACE16_SIGNS = ['்', '', 'ா', 'ி', 'ீ', 'ு', 'ூ', 'ெ', 'ே', 'ை', 'ொ', 'ோ', 'ௌ'];

export function convertTace16PuaToUnicode(input: string): string {
  if (!input || !/[\uE000-\uF8FF]/.test(input)) return input;
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (TACE16_VOWELS[code]) {
      out += TACE16_VOWELS[code];
    } else if (code >= 0xE110 && code <= 0xE3FF) {
      const offset = code - 0xE110;
      const baseIdx = Math.floor(offset / TACE16_SIGNS.length);
      const signIdx = offset % TACE16_SIGNS.length;
      if (baseIdx < TACE16_BASES.length) {
        out += TACE16_BASES[baseIdx] + TACE16_SIGNS[signIdx];
      } else {
        out += input[i];
      }
    } else {
      out += input[i];
    }
  }
  return out;
}

// ==========================================
// 6. SHREELIPI & MIXED-ARTIFACT REPAIR ENGINE
// ==========================================
const SHREELIPI_MAP: Record<string, string> = {
  'A': 'அ', 'B': 'ஆ', 'C': 'இ', 'D': 'ஈ', 'E': 'உ', 'F': 'ஊ',
  'G': 'எ', 'H': 'ஏ', 'I': 'ஐ', 'J': 'ஒ', 'K': 'ஓ', 'x': 'ஔ', 'q': 'ஃ',
  'k': 'க', 'g': 'ச', 'j': 'ட', 't': 'த', 'p': 'ப', 'r': 'ர',
  'm': 'ம', 'y': 'ய', 'l': 'ல', 'v': 'வ', 'z': 'ழ', 'L': 'ள',
  'R': 'ற', 'n': 'ன', 'N': 'ண', 'w': 'ஞ', 'W': 'ங'
};

export function convertShreelipiToUnicode(input: string): string {
  if (!input) return '';
  let text = input;
  for (const [k, v] of Object.entries(SHREELIPI_MAP)) {
    text = text.split(k).join(v);
  }
  return reorderTamilVowelSigns(text);
}

/**
 * Exhaustive TN-Govt / Senthamil / Vanavil-Hybrid C0/C1/Latin-1 Ligature Map (0x78 - 0xEA).
 * Many TN Education & Revenue PDFs map base consonants/vowels to Unicode via ToUnicode CMaps
 * while storing Pulli, இ/ஈ, and உ/ஊ compound glyphs in slots 0x78-0xEA (+ Win-1252 aliases).
 */
const EXTENDED_TAMIL_LIGATURE_C1_HIGH: Record<string, string> = {
  // இ-series (C1 / Win-1252 printable equivalents & 0x7F DEL)
  '\u007F': 'தி',
  '\u0080': 'நி', '\u20AC': 'நி', // €
  '\u0081': 'னி',
  '\u0082': 'பி', '\u201A': 'பி', // ‚
  '\u0083': 'மி', '\u0192': 'மி', // ƒ
  '\u0084': 'யி', '\u201E': 'யி', // „
  '\u0085': 'ரி', '\u2026': 'ரி', // …
  '\u0086': 'றி', '\u2020': 'றி', // †
  '\u0087': 'லி', '\u2021': 'லி', // ‡
  '\u0088': 'ளி', '\u02C6': 'ளி', // ˆ
  '\u0089': 'ழி', '\u2030': 'ழி', // ‰
  '\u008A': 'வி', '\u0160': 'வி', // Š
  '\u008B': 'ஷி',
  '\u008C': 'ஸி',
  '\u008D': 'ஹி',

  // ஈ-series (offset +0x16 from இ-series)
  '\u008E': 'கீ', '\u017D': 'கீ', // Ž
  '\u008F': 'ஙீ',
  '\u0090': 'சீ',
  '\u0091': 'ஜீ', // ஆ.\u0091வா -> ஆ.ஜீவா
  '\u0093': 'டீ', '\u201C': 'டீ',
  '\u0094': 'ணீ', '\u201D': 'ணீ',
  '\u0095': 'தீ', '\u2022': 'தீ', // •
  '\u0096': 'நீ',
  '\u0097': 'னீ',
  '\u0098': 'பீ',
  '\u0099': 'மீ',
  '\u009A': 'யீ',
  '\u009B': 'ரீ',
  '\u009C': 'றீ',
  '\u009D': 'லீ',
  '\u009E': 'ளீ',
  '\u009F': 'ழீ',

  // உ-series (0xA4 - 0xB6)
  '\u00A4': 'கு',
  '\u00A5': 'ஙு',
  '\u00A6': 'சு',
  '\u00A7': 'ஞு',
  '\u00A9': 'டு',
  '\u00AA': 'ணு',
  '\u00AB': 'து',
  '\u00AC': 'நு',
  '\u00AD': 'னு', // Soft-hyphen slot in TN-Govt PDFs (e.g. அ\u00ADÜ -> அனுப்பி)
  '\u00AE': 'பு',
  '\u00AF': 'மு',
  '\u00B0': 'யு',
  '\u00B1': 'ரு',
  '\u00B2': 'று',
  '\u00B3': 'லு',
  '\u00B4': 'ளு',
  '\u00B5': 'ழு',
  '\u03BC': 'ழு', // pdf.js NFKC-normalises the µ slot to Greek mu
  '\u00B6': 'வு',

  // ஊ-series (0xB7 - 0xC9)
  '\u00B7': 'கூ',
  '\u00B8': 'ஙூ',
  '\u00B9': 'சூ',
  '\u00BA': 'ஞூ',
  '\u00BB': 'ஜூ',
  '\u00BC': 'டூ',
  '\u00BD': 'ணூ',
  '\u00BE': 'தூ',
  '\u00BF': 'நூ',
  '\u00C0': 'னூ',
  '\u00C1': 'பூ',
  '\u00C2': 'மூ',
  '\u00C3': 'யூ',
  '\u00C4': 'ரூ',
  '\u00C5': 'றூ',
  '\u00C6': 'லூ',
  '\u00C7': 'ளூ',
  '\u00C8': 'ழூ',
  '\u00C9': 'வூ',

  // மெய் / Pulli-series (0xD4 - 0xEA)
  '\u00D4': 'க்',
  '\u00D5': 'ங்',
  '\u00D6': 'ச்',
  '\u00D7': 'ஞ்',
  '\u00D8': 'ட்',
  '\u00D9': 'ண்',
  '\u00DA': 'த்',
  '\u00DB': 'ந்',
  '\u00DC': 'ப்',
  '\u00DD': 'ம்',
  '\u00DE': 'ய்',
  '\u00DF': 'ர்',
  '\u00E0': 'ல்',
  '\u00E1': 'வ்',
  '\u00E2': 'ழ்',
  '\u00E3': 'ள்',
  '\u00E4': 'ற்',
  '\u00E5': 'ன்',
  '\u00E6': 'ஸ்',
  '\u00E7': 'ஜ்',
  '\u00E8': 'ஷ்',
  '\u00E9': 'ஜ்', // கனகராé -> கனகராஜ்
  '\u00EA': 'சி', // êவகÕைக -> சிவகங்கை
  '\u00EB': 'ணி', // பëயாளß -> பணியாளர்
  '\u00ED': 'ச்', // தØடíசß -> தட்டச்சர்
  '\u00EE': 'ஞ்', // காîê®ரÝ -> காஞ்சிபுரம்
  '\u00D0': 'ஸ்ரீ', // Ðவாசå -> ஸ்ரீனிவாசன்
  '\u00A1': 'ஷீ', // ¡பா -> ஷீபா
  '\u0153;': 'ழ்',
  '\u0153': 'ழ',

  // Unassigned Tamil-block slots used by a second TN-Govt font (seen in seniority lists):
  // பத௳ உயர்௵க்கான \u0BDAன்\u0BD1ரிமைப் -> பதவி உயர்வுக்கான முன்னுரிமைப்
  '\u0BC4': 'டு',
  '\u0BD1': 'னு',
  '\u0BD6': 'பு',
  '\u0BDA': 'மு',
  '\u0BDC': 'யி',
  '\u0BE0': 'ரு',
  '\u0BF3': 'வி',
  '\u0BF5': 'வு'
};

const EXTENDED_ASCII_LIGATURE_MAP: Record<string, string> = {
  'x': 'கி',
  'y': 'ஙி',
  'z': 'சி',
  '{': 'ஜி', // பாலா{ -> பாலாஜி
  '}': 'டி',
  '~': 'ணி'
};

/**
 * TN-Govt fonts store னு in the U+00AD (soft hyphen) slot, which pdf.js discards, so
 * அனுப்பி arrives as அப்பி. Restore the common office words this breaks; real words such
 * as அப்பா / அப்படி / அப்புறம் are left alone.
 */
function restoreDroppedNuGlyph(text: string): string {
  return text
    .replace(/(^|[^\u0B80-\u0BFF])அப்ப(?=ி|ப்ப|ுத|ும|ுவ|ுக|ுங|ுமா)/g, '$1அனுப்ப')
    .replace(/முன்ரிமை/g, 'முன்னுரிமை')
    .replace(/(^|[^\u0B80-\u0BFF])அமதி/g, '$1அனுமதி')
    .replace(/ஏதேமிருப்/g, 'ஏதேனுமிருப்')
    .replace(/(^|[^\u0B80-\u0BFF])அபவ/g, '$1அனுபவ');
}

/**
 * Visual-order fonts store the left-side vowel signs (ெ ே ை) BEFORE their consonant, so
 * "தலைமை" arrives as "த ைல ைம". When a page is known to be visual-order, every such sign
 * belongs to the consonant that follows it. Apply only to text that is still in raw font
 * order (not to output that was already converted to logical Unicode).
 */
export function fixVisualKombuOrder(input: string): string {
  if (!input) return input;
  return input.replace(/([\u0BC6\u0BC7\u0BC8]) ?(க்ஷ|[\u0B95-\u0BB9])/g, '$2$1').normalize('NFC');
}

/** True when raw PDF strings put vowel signs at word starts — impossible in logical Unicode. */
export function looksLikeVisualKombuOrder(rawStrings: string[]): boolean {
  let hits = 0;
  for (const s of rawStrings) {
    const m = s.match(/(?:^|[\s(/.,:;\-])[\u0BC6\u0BC7\u0BC8][\u0B95-\u0BB9]/g);
    if (m) hits += m.length;
    if (hits >= 3) return true;
  }
  return false;
}

/**
 * Repairs partially-decoded mixed Tamil Unicode + residual legacy/Win-1252/C1 glyphs
 * (e.g. 0x78-0xEA glyphs from TN-Govt PDFs, TACE16 PUA glyphs) while strictly
 * protecting English words, German strings, URLs, and file extensions.
 */
export function repairMixedLegacyArtifacts(input: string, opts: { assumeHybrid?: boolean } = {}): string {
  if (!input) return '';
  let text = convertTace16PuaToUnicode(input);

  const hasTamilContext =
    /[\u0B80-\u0BFF]/.test(text) ||
    /[\u007F-\u009F\u00A1-\u00EE\u03BC\u0153\u0160\u017D\u2026\u2020\u2021\u20AC\u201A\u0192\u201E\u02C6\u2030]/.test(
      text
    );

  if (!hasTamilContext) {
    return text;
  }

  // 1. Multi-pass decode for C1 / Latin-1 / Win-1252 Tamil ligatures adjacent to or co-occurring with Tamil text.
  //    Safe guards for symbols that also have mathematical or Latin meanings ('©', '×', 'µ', '•', quotes).
  const safeDirectUnicodeOrExt = new Set([
    '\u007F', '\u0080', '\u0081', '\u0082', '\u0083', '\u0084', '\u0085', '\u0086', '\u0087', '\u0088',
    '\u0089', '\u008A', '\u008E', '\u008F', '\u0090', '\u0093', '\u0094', '\u0095', '\u0096', '\u0097',
    '\u0098', '\u0099', '\u009A', '\u009B', '\u009C', '\u009D', '\u009E', '\u009F',
    '\u2026', '\u2020', '\u2021', '\u0160', '\u0153;', '\u0153',
    '\u00A4', '\u00A6', '\u00AB', '\u00AF', '\u00B1', '\u00B2', '\u00B3',
    '\u00B4', '\u00B7', '\u00BE', '\u00C1', '\u00C2', '\u00C3', '\u00C6', '\u00C7', '\u00C9',
    '\u00D4', '\u00D5', '\u00D6', '\u00D8', '\u00D9', '\u00DA', '\u00DB', '\u00DC', '\u00DD', '\u00DE',
    '\u00DF', '\u00E0', '\u00E1', '\u00E2', '\u00E3', '\u00E4', '\u00E5', '\u00E6', '\u00E8',
    '\u00E9', '\u00EA', '\u00EB', '\u00ED', '\u00EE', '\u00D0', '\u00A1', '\u00AE', '\u00B9',
    '\u008B', '\u008C', '\u008D', '\u0091',
    '\u0BC4', '\u0BD1', '\u0BD6', '\u0BDA', '\u0BDC', '\u0BE0', '\u0BF3', '\u0BF5'
  ]);

  const extendedPattern = /[\u007F-\u00EE\u03BC\u0BC4\u0BD1\u0BD6\u0BDA\u0BDC\u0BE0\u0BF3\u0BF5\u0153\u0160\u017D\u2026\u2020\u2021\u20AC\u201A\u0192\u201E\u02C6\u2030\u201C\u201D\u2022]/;

  const hadLegacyGlyphs = extendedPattern.test(text);
  if (hadLegacyGlyphs || /[\u0B80-\u0BFF][xyz{}~]|[xyz{}~][\u0B80-\u0BFF]/.test(text)) {
    for (let pass = 0; pass < 4; pass++) {
      const before = text;

      // Replace Win-1252 / C1 / Latin-1 Tamil glyphs when either adjacent to Tamil/extended chars
      // OR unambiguously Tamil-only extended bytes (such as ¤ ¦ ¯ ± ² ³ ´ · Ô Ø Ù Ú Û Ü Ý Þ ß à á â ã ä å æ è)
      for (const [glyph, tamil] of Object.entries(EXTENDED_TAMIL_LIGATURE_C1_HIGH)) {
        if (!text.includes(glyph)) continue;
        const escaped = escapeRegex(glyph);
        if (glyph === '\u201C') {
          // “ is டீ only when it continues a word (…ப“ -> …படீ); an opening quote follows a space.
          text = text.replace(/([\u0B80-\u0BFF])\u201C/g, `$1${tamil}`);
        } else if (glyph === '\u201D') {
          // ” is ணீ only when a letter follows (த”ß -> தணீர்); a closing quote ends the word.
          text = text.replace(/\u201D(?=[\u0B80-\u0BFF])/g, tamil);
        } else if (safeDirectUnicodeOrExt.has(glyph) && (opts.assumeHybrid || /[\u0B80-\u0BFF]/.test(text))) {
          text = text.replace(new RegExp(escaped, 'g'), tamil);
        } else {
          text = text.replace(new RegExp(`([\u0B80-\u0BFF])${escaped}`, 'g'), `$1${tamil}`);
          text = text.replace(new RegExp(`${escaped}([\u0B80-\u0BFF])`, 'g'), `${tamil}$1`);
        }
      }

      // Decode ASCII slots x/y/z/{/}/~ ONLY when directly embedded inside or touching a Tamil token
      for (const [asciiKey, tamil] of Object.entries(EXTENDED_ASCII_LIGATURE_MAP)) {
        if (!text.includes(asciiKey)) continue;
        const escaped = escapeRegex(asciiKey);
        text = text.replace(new RegExp(`([\u0B80-\u0BFF])${escaped}`, 'g'), `$1${tamil}`);
        text = text.replace(new RegExp(`${escaped}([\u0B80-\u0BFF])`, 'g'), `${tamil}$1`);
        // Handle dot-separated Tamil abbreviations like "ஆர்.z." -> "ஆர்.சி."
        text = text.replace(new RegExp(`([\u0B80-\u0BFF]\\.)\\s*${escaped}(?=\\.|\\s|$)`, 'g'), `$1${tamil}`);
      }

      if (text === before) break;
    }
  }

  if (hadLegacyGlyphs) text = restoreDroppedNuGlyph(text);

  // Same font: real vowel-sign code points used where a vowel sign cannot stand.
  // ௌ at a word start / after pulli is து (ௌறை -> துறை); ூ after pulli is டி (பட்ூயல் -> பட்டியல்).
  text = text.replace(/(^|[\s(\u0BCD])\u0BCC/g, '$1து').replace(/\u0BCD\u0BC2/g, '\u0BCDடி');

  // 2. Decode genuine isolated Bamini tokens ONLY if they carry unmistakable Bamini pulli semicolons
  //    or canonical Bamini triggers — NEVER trigger on plain English words like "Original" or "Sender".
  text = text.replace(/\b[A-Za-z[\]\\`;~{}œ]+\b/g, (token) => {
    if (
      /[fqrlzjedgkaytswœ`\\];|top;|xUq;|murhiz|jkpo;|mwpf;if/.test(token) &&
      !/^(?:http|https|unique|pdf|docx|xlsx|table|page|govt|tamil|unicode|original|sender)$/i.test(token)
    ) {
      return convertBaminiToUnicode(token);
    }
    return token;
  });

  // 3. Final cleanup for residual Bamini markers strictly inside Tamil words
  text = text.replace(/([\u0B80-\u0BFF])(?:\\|`|\^|~)+/g, '$1');
  text = text.replace(/([\u0B80-\u0BFF]);(?=[\u0B80-\u0BFF])/g, '$1');

  // 4. Reorder preposed kombus and split two-part vowel signs
  return reorderTamilVowelSigns(text);
}

// ==========================================
// 7. ENCODING AUTO-DETECTION ENGINE
// ==========================================
export interface DetectionResult {
  detectedEncoding: EncodingType;
  confidence: number;
  breakdown: Record<EncodingType, number>;
  reason: string;
}

export function detectEncoding(sampleText: string): DetectionResult {
  if (!sampleText || sampleText.trim().length === 0) {
    return {
      detectedEncoding: 'UNICODE',
      confidence: 1.0,
      breakdown: {
        AUTO_DETECT: 0,
        BAMINI: 0,
        TAM: 0,
        TAB: 0,
        TSCII: 0,
        SHREELIPI: 0,
        SOFTVIEW: 0,
        UNICODE: 1.0,
        SCANNED_IMAGE_OCR: 0
      },
      reason: 'Empty text; default to Unicode'
    };
  }

  const tamilUnicodeMatches = sampleText.match(/[\u0B80-\u0BFF]/g) || [];
  const unicodeRatio = tamilUnicodeMatches.length / sampleText.length;

  const hasExtendedHybridTamil =
    tamilUnicodeMatches.length > 0 &&
    /[\u007F-\u009F\u00A4-\u00EA]/.test(sampleText);

  const baminiStrongPatterns = [
    /[fqrlzjedgkaytswœ`\\];/g,
    /[a-zA-Z\[\\\]\{\}`];/g,
    /\btop\b|top;/g,
    /iif/g,
    /[\\`\[\]\{\}]/g
  ];
  let baminiStrongHits = 0;
  for (const p of baminiStrongPatterns) {
    const m = sampleText.match(p);
    if (m) baminiStrongHits += m.length;
  }

  const baminiWeakPatterns = [
    /n[fqr[Pzjedgkaytwso`]/g,
    /N[fqr[Pzjedgkaytwso`]/g
  ];
  let baminiWeakHits = 0;
  for (const p of baminiWeakPatterns) {
    const m = sampleText.match(p);
    if (m) baminiWeakHits += m.length;
  }

  const hasNonAsciiLegacyBytes = /[\u0080-\u00FF\uE000-\uF8FF]/.test(sampleText);
  const plainEnglish = !hasNonAsciiLegacyBytes && unicodeRatio === 0 && isLikelyPlainEnglishText(sampleText);
  const baminiHits =
    plainEnglish || (baminiStrongHits === 0 && !hasNonAsciiLegacyBytes && baminiWeakHits < 3)
      ? 0
      : baminiStrongHits * 2 + (plainEnglish ? 0 : baminiWeakHits);

  // If text already contains Tamil Unicode characters alongside hybrid ligatures (0x78-0xEA),
  // keep it as UNICODE so repairMixedLegacyArtifacts runs instead of misapplying TSCII/TAM.
  if (hasExtendedHybridTamil || (unicodeRatio > 0.15 && baminiHits < 5)) {
    return {
      detectedEncoding: 'UNICODE',
      confidence: Math.min(1.0, 0.78 + unicodeRatio * 0.22),
      breakdown: {
        AUTO_DETECT: 0,
        BAMINI: baminiHits > 0 ? 0.25 : 0.05,
        TAM: 0.02,
        TAB: 0.02,
        TSCII: 0.01,
        SHREELIPI: 0.01,
        SOFTVIEW: 0.01,
        UNICODE: 0.99,
        SCANNED_IMAGE_OCR: 0
      },
      reason: `Found ${tamilUnicodeMatches.length} Tamil Unicode glyphs${hasExtendedHybridTamil ? ' with hybrid PDF ligatures' : ''}`
    };
  }

  let tsciiHits = 0;
  for (let i = 0; i < sampleText.length; i++) {
    const code = sampleText.charCodeAt(i);
    if (code >= 0x80 && code <= 0xFF && TSCII_FULL_TABLE[code]) {
      tsciiHits++;
    }
  }

  let tamHits = 0;
  for (let i = 0; i < sampleText.length; i++) {
    if (TAM_TAB_MAP[sampleText[i]]) {
      tamHits++;
    }
  }

  const scores: Record<EncodingType, number> = {
    AUTO_DETECT: 0,
    BAMINI: Math.min(1.0, baminiHits / (sampleText.length * 0.1 || 1)),
    TAM: Math.min(1.0, tamHits / (sampleText.length * 0.15 || 1)),
    TAB: Math.min(1.0, (tamHits * 0.9) / (sampleText.length * 0.15 || 1)),
    TSCII: Math.min(1.0, tsciiHits / (sampleText.length * 0.15 || 1)),
    SHREELIPI: 0.1,
    SOFTVIEW: 0.08,
    UNICODE: unicodeRatio,
    SCANNED_IMAGE_OCR: 0.05
  };

  let bestType: EncodingType = 'UNICODE';
  let maxScore = scores.UNICODE;

  if (scores.BAMINI > maxScore && scores.BAMINI > 0.2) {
    bestType = 'BAMINI';
    maxScore = scores.BAMINI;
  }
  if (scores.TSCII > maxScore && scores.TSCII > 0.25) {
    bestType = 'TSCII';
    maxScore = scores.TSCII;
  }
  if (scores.TAM > maxScore && scores.TAM > 0.25) {
    bestType = 'TAM';
    maxScore = scores.TAM;
  }

  return {
    detectedEncoding: bestType,
    confidence: Math.min(0.99, Math.max(0.7, maxScore)),
    breakdown: scores,
    reason: `Detected signature tokens for ${bestType} (confidence ${(maxScore * 100).toFixed(0)}%)`
  };
}

export function convertLegacyToUnicode(text: string, encoding: EncodingType): string {
  switch (encoding) {
    case 'BAMINI':
      return convertBaminiToUnicode(text);
    case 'TSCII':
      return convertTsciiToUnicode(text);
    case 'TAM':
    case 'TAB':
      return convertTamToUnicode(text);
    case 'SHREELIPI':
      return convertShreelipiToUnicode(text);
    case 'SOFTVIEW':
      return convertVaanavilToUnicode(text);
    case 'UNICODE':
    default:
      return repairMixedLegacyArtifacts(text);
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
