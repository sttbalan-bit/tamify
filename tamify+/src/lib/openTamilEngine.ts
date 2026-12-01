/**
 * Open-Tamil Algorithmic Core & Tamil Script Standard Rules
 * Derived from legal, open-source Tamil computing standards:
 * - open-tamil (MIT License, Muthu Annamalai et al.)
 * - TVA (Tamil Virtual Academy) Unicode & TAM/TAB/TSCII specifications
 * - Thamizha / NHM Writer / e-Kalappai open mapping tables (GPL/MIT)
 * - Classical Nannul & Tholkappiyam Sandhi (புணர்ச்சி) rule sets
 */

// ==========================================
// 1. TAMIL SCRIPT CHARACTER CLASSIFICATIONS
// ==========================================

export const UYIR_LETTERS = ['அ', 'ஆ', 'இ', 'ஈ', 'உ', 'ஊ', 'எ', 'ஏ', 'ஐ', 'ஒ', 'ஓ', 'ஔ'];
export const AYUDHAM = 'ஃ';
export const MEI_LETTERS = [
  'க்', 'ங்', 'ச்', 'ஞ்', 'ட்', 'ண்',
  'த்', 'ந்', 'ப்', 'ம்', 'ய்', 'ர்',
  'ல்', 'வ்', 'ழ்', 'ள்', 'ற்', 'ன்'
];
export const BASE_CONSONANTS = [
  'க', 'ங', 'ச', 'ஞ', 'ட', 'ண',
  'த', 'ந', 'ப', 'ம', 'ய', 'ர',
  'ல', 'வ', 'ழ', 'ள', 'ற', 'ன'
];
export const GRANTHA_MEI = ['ஜ்', 'ஶ்', 'ஷ்', 'ஸ்', 'ஹ்', 'க்ஷ்'];
export const GRANTHA_BASE = ['ஜ', 'ஶ', 'ஷ', 'ஸ', 'ஹ', 'க்ஷ'];

export const VOWEL_SIGNS = [
  'ா', // aa
  'ி', // i
  'ீ', // ii
  'ு', // u
  'ூ', // uu
  'ெ', // e
  'ே', // ee
  'ை', // ai
  'ொ', // o
  'ோ', // oo
  'ௌ'  // au
];

export const VALLINAM = ['க்', 'ச்', 'ட்', 'த்', 'ப்', 'ற்'];
export const MELLINAM = ['ங்', 'ஞ்', 'ண்', 'ந்', 'ம்', 'ன்'];
export const IDAIYINAM = ['ய்', 'ர்', 'ல்', 'வ்', 'ழ்', 'ள்'];

// Tamil Numerals Table (0x0BE6 to 0x0BF2)
export const TAMIL_NUMERALS_MAP: Record<string, number> = {
  '௦': 0, '௧': 1, '௨': 2, '௩': 3, '௪': 4,
  '௫': 5, '௬': 6, '௭': 7, '௮': 8, '௯': 9,
  '௰': 10, '௱': 100, '௲': 1000
};

export const TAMIL_SYMBOLS_MAP: Record<string, string> = {
  '௳': 'நாள் (Day / Date)',
  '௴': 'மாதம் (Month)',
  '௵': 'வருடம் (Year)',
  '௶': 'பற்று (Debit)',
  '௷': 'வரவு (Credit)',
  '௸': 'மேற்படி (As above / Ditto)',
  '௹': 'ரூபாய் (Rupee)',
  '௺': 'எண் (Number)'
};

// ==========================================
// 2. SYLLABLE PARSER (அசை / எழுத்துப் பிரிப்பான்)
// ==========================================

export interface TamilSyllable {
  raw: string;
  type: 'UYIR' | 'MEI' | 'UYIRMEI' | 'AYUDHAM' | 'GRANTHA' | 'NON_TAMIL';
  base?: string;
  vowelSign?: string;
  iso: string;
}

/**
 * Splits Tamil text into discrete phonetic syllables according to open-tamil standard
 */
export function splitTamilSyllables(text: string): TamilSyllable[] {
  if (!text) return [];
  const syllables: TamilSyllable[] = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    const char = text[i];
    const nextChar = i + 1 < len ? text[i + 1] : '';

    // 1. Ayudham
    if (char === AYUDHAM) {
      syllables.push({ raw: char, type: 'AYUDHAM', iso: 'ḵ' });
      i++;
      continue;
    }

    // 2. Independent Vowel (உயிர்)
    if (UYIR_LETTERS.includes(char)) {
      syllables.push({ raw: char, type: 'UYIR', base: char, iso: getIsoForChar(char) });
      i++;
      continue;
    }

    // 3. Special Sri (ஸ்ரீ / ஶ்ரீ)
    if (char === 'ஸ்ரீ' || (char === 'ஸ' && nextChar === '்' && i + 2 < len && text[i + 2] === 'ரீ')) {
      syllables.push({ raw: 'ஸ்ரீ', type: 'GRANTHA', iso: 'śrī' });
      i += char === 'ஸ்ரீ' ? 1 : 3;
      continue;
    }

    // 4. Grantha Ksh (க்ஷ)
    if (char === 'க்' && nextChar === 'ஷ') {
      const third = i + 2 < len ? text[i + 2] : '';
      if (third === '்') {
        syllables.push({ raw: 'க்ஷ்', type: 'GRANTHA', iso: 'kṣ' });
        i += 3;
      } else if (VOWEL_SIGNS.includes(third)) {
        syllables.push({ raw: `க்ஷ${third}`, type: 'GRANTHA', base: 'க்ஷ', vowelSign: third, iso: `kṣ${getIsoForVowelSign(third)}` });
        i += 3;
      } else {
        syllables.push({ raw: 'க்ஷ', type: 'GRANTHA', base: 'க்ஷ', iso: 'kṣa' });
        i += 2;
      }
      continue;
    }

    // 5. Consonants (தமிழ் மெய் & உயிர்மெய்)
    if (BASE_CONSONANTS.includes(char) || GRANTHA_BASE.includes(char)) {
      if (nextChar === '்') {
        // Pure Consonant (மெய்)
        syllables.push({ raw: char + '்', type: GRANTHA_BASE.includes(char) ? 'GRANTHA' : 'MEI', base: char, iso: getIsoForConsonant(char) });
        i += 2;
      } else if (VOWEL_SIGNS.includes(nextChar)) {
        // Uyirmei with explicit vowel sign
        syllables.push({
          raw: char + nextChar,
          type: GRANTHA_BASE.includes(char) ? 'GRANTHA' : 'UYIRMEI',
          base: char,
          vowelSign: nextChar,
          iso: `${getIsoForConsonant(char)}${getIsoForVowelSign(nextChar)}`
        });
        i += 2;
      } else {
        // Inherent 'a' uyirmei
        syllables.push({
          raw: char,
          type: GRANTHA_BASE.includes(char) ? 'GRANTHA' : 'UYIRMEI',
          base: char,
          vowelSign: 'அ',
          iso: `${getIsoForConsonant(char)}a`
        });
        i++;
      }
      continue;
    }

    // Non-Tamil characters (spaces, punctuation, digits)
    syllables.push({ raw: char, type: 'NON_TAMIL', iso: char });
    i++;
  }

  return syllables;
}

// ==========================================
// 3. ARCHAIC SCRIPT REFORMER (பழைய எழுத்துச் சீர்திருத்தம்)
// ==========================================

/**
 * Modernizes archaic 19th and 20th century pre-Periyar Tamil ligatures
 * Converts old looped ணா, றா, னா, ணை, லை, ளை, னை to canonical Unicode.
 */
export function modernizeArchaicTamilGlyphs(text: string): { text: string; replacementsCount: number } {
  if (!text) return { text: '', replacementsCount: 0 };
  let res = text;
  let count = 0;

  // Replacement patterns for legacy scanned OCR artifacts
  const archaicReplacements: [RegExp, string][] = [
    [/ண\u0BBE/g, 'ணா'],
    [/ற\u0BBE/g, 'றா'],
    [/ன\u0BBE/g, 'னா'],
    [/ண\u0BC8/g, 'ணை'],
    [/ல\u0BC8/g, 'லை'],
    [/ள\u0BC8/g, 'ளை'],
    [/ன\u0BC8/g, 'னை'],
    // Old Grantha Sri variants
    [/ஸ\u0BCD\u0BB0\u0BC0/g, 'ஸ்ரீ'],
    [/ஶ\u0BCD\u0BB0\u0BC0/g, 'ஸ்ரீ'],
    // Attached modifier fixes (never collapse ெ + ள when ள takes pulli/vowel like வெள்ளி, வெள்ளூர்)
    [/([க-ஹ])\u0BC6\u0BBE/g, '$1ொ'],
    [/([க-ஹ])\u0BC7\u0BBE/g, '$1ோ'],
    [/([க-ஹ])\u0BC6\u0BD7/g, '$1ௌ'],
    [/([க-ஹ])\u0BC6ள(?![\u0BBE-\u0BCD])/g, '$1ௌ']
  ];

  for (const [pattern, repl] of archaicReplacements) {
    const matches = res.match(pattern);
    if (matches) {
      count += matches.length;
      res = res.replace(pattern, repl);
    }
  }

  return { text: res, replacementsCount: count };
}

// ==========================================
// 4. RULE-BASED SANDHI VALIDATOR (நன்னூல் புணர்ச்சி விதிகள்)
// ==========================================

export interface SandhiCheckResult {
  hasIssue: boolean;
  ruleName: string;
  suggestion: string;
  originalSnippet: string;
  type: 'VALLINAM_MIKUTHAL' | 'VALLINAM_MIKAAMAI' | 'UDAMPADUMEI' | 'CORRECT';
}

/**
 * Validates Sandhi (வல்லினம் மிகுதல் / மிகாமை) rules across word boundaries
 * based on Nannul grammar formulas.
 */
export function validateTamilSandhi(phrase: string): SandhiCheckResult[] {
  const results: SandhiCheckResult[] = [];
  const words = phrase.split(/\s+/).filter(Boolean);

  for (let i = 0; i < words.length - 1; i++) {
    const w1 = words[i].replace(/[.,:;()'"\-[\]]/g, '');
    const w2 = words[i + 1].replace(/[.,:;()'"\-[\]]/g, '');
    if (!w1 || !w2) continue;

    const firstLetterOfW2 = w2[0];
    const isW2VallinamStart = ['க', 'ச', 'த', 'ப'].includes(firstLetterOfW2);

    if (!isW2VallinamStart) continue;

    const hardConsonant = firstLetterOfW2 === 'க' ? 'க்' :
                          firstLetterOfW2 === 'ச' ? 'ச்' :
                          firstLetterOfW2 === 'த' ? 'த்' : 'ப்';

    // Rule 1: சுட்டெழுத்து (அ, இ, எ) மற்றும் 'அந்த, இந்த, எந்த' பின் வல்லினம் மிகும்
    if (['அ', 'இ', 'எ', 'அந்த', 'இந்த', 'எந்த', 'அங்கு', 'இங்கு', 'எங்கு'].includes(w1)) {
      if (!w1.endsWith(hardConsonant) && !w2.startsWith(hardConsonant)) {
        results.push({
          hasIssue: true,
          ruleName: `சுட்டு/வினாப் பெயர் புணர்ச்சி (${w1} பின் வல்லினம் மிகும்)`,
          suggestion: `${w1}${hardConsonant} ${w2}`,
          originalSnippet: `${w1} ${w2}`,
          type: 'VALLINAM_MIKUTHAL'
        });
      }
    }

    // Rule 2: இரண்டாம் வேற்றுமை உருபு (ஐ) பின் வல்லினம் மிகும் (e.g. பாடலை + படித்தான் = பாடலைப் படித்தான்)
    if (w1.endsWith('ை') && w1.length > 2) {
      if (!w1.endsWith(`ை${hardConsonant}`) && !w2.startsWith(hardConsonant)) {
        // High likelihood of accusative case
        results.push({
          hasIssue: true,
          ruleName: `இரண்டாம் வேற்றுமை விரி (ஐ-கார ஈறு பின் ${hardConsonant} மிகும்)`,
          suggestion: `${w1}${hardConsonant} ${w2}`,
          originalSnippet: `${w1} ${w2}`,
          type: 'VALLINAM_MIKUTHAL'
        });
      }
    }

    // Rule 3: அது, இது, எது பின் வல்லினம் மிகாது (VALLINAM MIKAAMAI)
    if (['அது', 'இது', 'எது', 'அவை', 'இவை', 'எவை'].includes(w1)) {
      if (w2.startsWith(hardConsonant) || w1.endsWith(hardConsonant)) {
        const fixedW2 = w2.startsWith(hardConsonant) ? w2.slice(hardConsonant.length) : w2;
        const fixedW1 = w1.endsWith(hardConsonant) ? w1.slice(0, -hardConsonant.length) : w1;
        results.push({
          hasIssue: true,
          ruleName: `சுட்டுப் பெயர் மிகாமை (${w1} பின் வல்லினம் மிகக் கூடாது)`,
          suggestion: `${fixedW1} ${fixedW2}`,
          originalSnippet: `${w1} ${w2}`,
          type: 'VALLINAM_MIKAAMAI'
        });
      }
    }
  }

  return results;
}

// ==========================================
// 5. OCR DEGRADED SOUND-ALIKE & LIGATURE TRANSPOSITION CORRECTOR
// ==========================================

export interface ConfusionFix {
  original: string;
  corrected: string;
  reason: string;
}

/**
 * Fixes misplaced / transposed Kombu (ெ, ே, ை) and vowel modifier errors
 * commonly caused by visual OCR glyph ordering, 8-bit typewriter encoding, or typing flaws.
 * Examples:
 *   பறெுநர் -> பெறுநர்
 *   அனதை்துத் -> அனைத்துத்
 *   துறதை் -> துறைத்
 *   தலவைர்கள் -> தலைவர்கள்
 *   சயெ்து -> செய்து
 *   பொதுத்துறகை்கு -> பொதுத்துறைக்கு
 *   சயெலகப் -> செயலகப்
 *   வணே்டும் -> வேண்டும்
 */
export function fixTransposedTamilKombuAndLigatures(text: string): {
  text: string;
  fixesCount: number;
  fixes: ConfusionFix[];
} {
  if (!text) return { text: '', fixesCount: 0, fixes: [] };
  let res = text;
  const fixes: ConfusionFix[] = [];
  let count = 0;

  // 1. Transposition Pattern A: [Consonant 1] + [Consonant 2 (incl. க்ஷ)] + [ெ/ே/ை] + ்
  const patternA = /(க்ஷ|[க-ஹ])(க்ஷ|[க-ஹ])([ெேை])்/g;
  if (patternA.test(res)) {
    res = res.replace(patternA, (match, c1, c2, kombu) => {
      const fixed = `${c1}${kombu}${c2}்`;
      count++;
      fixes.push({
        original: match,
        corrected: fixed,
        reason: `இடம்பெயர்ந்த கொம்பு/புள்ளி இடமாற்றம் (${match} -> ${fixed})`
      });
      return fixed;
    });
  }

  // 2. Transposition Pattern B: [Consonant 1] + [Consonant 2] + [ெ/ே/ை] + [Vowel Sign 2: ா, ி, ீ, ு, ூ]
  const patternB = /(க்ஷ|[க-ஹ])(க்ஷ|[க-ஹ])([ெேை])([ாிீுூ])/g;
  if (patternB.test(res)) {
    res = res.replace(patternB, (match, c1, c2, kombu, v2) => {
      const fixed = `${c1}${kombu}${c2}${v2}`;
      count++;
      fixes.push({
        original: match,
        corrected: fixed,
        reason: `இரட்டை உயிர்க்குறி இடமாற்றம் (${match} -> ${fixed})`
      });
      return fixed;
    });
  }

  // 3. Transposition Pattern C: Word-level and cluster-level transposed Kombu/Ai-kombu
  //    e.g. தலவை -> தலைவ (தலவைர்கள் -> தலைவர்கள்)
  //         சயெ -> செய (சயெலகப் -> செயலகப், சயெலாளர் -> செயலாளர், சயெ்தி -> செய்தி)
  //         தலமை -> தலைமை (தலமைச் -> தலைமைச்)
  //         அமவை -> அமைவ (அமவைு -> அமைவு)
  //         நலிவை -> நிலைவ
  //         நலிமை -> நிலைமை
  const specificTranspositions: [RegExp, string, string][] = [
    [/தலவை/g, 'தலைவ', 'தலவை -> தலைவ (தலைவர்கள்/தலைவர்)'],
    [/தலமை/g, 'தலைமை', 'தலமை -> தலைமை (தலைமைச் செயலகம்)'],
    [/சயெல/g, 'செயல', 'சயெல -> செயல (செயலகப்/செயலாளர்)'],
    [/சயெ்தி/g, 'செய்தி', 'சயெ்தி -> செய்தி'],
    [/சயெ்/g, 'செய்', 'சயெ் -> செய்'],
    [/பறெுத/g, 'பெறுத', 'பறெுத -> பெறுத (பெறுதல்)'],
    [/பறெு/g, 'பெறு', 'பறெு -> பெறு (பெறுநர்)'],
    [/வணே்டு/g, 'வேண்டு', 'வணே்டு -> வேண்டு (வேண்டும்)'],
    [/நலிமை/g, 'நிலைமை', 'நலிமை -> நிலைமை'],
    [/அமவை/g, 'அமைவ', 'அமவை -> அமைவ'],
    [/மலிவாக/g, 'மலிவாக', 'மலிவாக'],
    [/விலவை/g, 'விலைவ', 'விலவை -> விலைவ']
  ];

  for (const [pat, repl, reason] of specificTranspositions) {
    if (pat.test(res)) {
      res = res.replace(pat, (m) => {
        count++;
        fixes.push({ original: m, corrected: repl, reason });
        return repl;
      });
    }
  }

  return { text: res, fixesCount: count, fixes };
}

/**
 * Fixes common Tamil OCR degradation confusions (e.g. ண vs ன, ர vs ற, ல vs ள vs ழ, ெ vs ே)
 * based on contextual government and administrative dictionary models.
 */
export function fixTamilSoundAlikeConfusions(text: string): { text: string; fixes: ConfusionFix[] } {
  let res = text;
  const fixes: ConfusionFix[] = [];

  // Run the systematic kombu / ligature transposition corrector first
  const transposed = fixTransposedTamilKombuAndLigatures(res);
  res = transposed.text;
  fixes.push(...transposed.fixes);

  const commonConfusionMap: [RegExp, string, string][] = [
    [/\bஅரசாணை\s*நிர்வாகம்\b/g, 'அரசாணை நிருவாகம்', 'Administrative spelling standard'],
    [/\bசெயளாளர்\b/g, 'செயலாளர்', 'Fix ள -> ல in செயலாளர்'],
    [/\bதலைமைசெயலகம்\b/g, 'தலைமைச் செயலகம்', 'Sandhi stop insertion'],
    [/\bசார்பதிவாலர\b/g, 'சார்பதிவாளர்', 'Fix ல -> ள in சார்பதிவாளர்'],
    [/\bகிரயபத்திரம்\b/g, 'கிரயப் பத்திரம்', 'Sandhi stop insertion in Deed'],
    [/\bநன்செய்\s*நிலம்\b/g, 'நன்செய் நிலம்', 'Standard land revenue term'],
    [/\bவிஸ்தீரனம்\b/g, 'விஸ்தீரணம்', 'Fix ன -> ண in விஸ்தீரணம்'],
    [/\bபார்வை\s*:\s*/g, 'பார்வை: ', 'Colon spacing standardization'],
    [/\bபொருள்\s*:\s*/g, 'பொருள்: ', 'Colon spacing standardization'],
    [/\bசுற்றறிக்கை\b/g, 'சுற்றறிக்கை', 'Standard administrative circular spelling'],
    // Domain-specific Education / Govt PDF dropped-glyph & spelling N-gram repairs
    [/\u0B85\u0BB5\u0B9A\u0BB0\u0BAE\u0BCD\s*\/\s*\u0BA4(?:\u0BA9\u0BBF)?\u0B95\u0BB5\u0BA9\u0BAE\u0BCD/g, '\u0B85\u0BB5\u0B9A\u0BB0\u0BAE\u0BCD/\u0BA4\u0BA9\u0BBF\u0B95\u0BB5\u0BA9\u0BAE\u0BCD', 'Restore Urgency banner spelling'],
    [/(ஆசிரியரல்லாத\s+)பயாளர்க/g, '$1பணியாளர்க', 'Restore பணியாளர்களுக்கு (dropped ணி glyph)'],
    [/பந்தப்?\s*ப+[ப்]*[டடு]+கிறது/g, 'பணிந்தனுப்பப்படுகிறது', 'Restore பணிந்தனுப்பப்படுகிறது (CC forwarding clause)'],
    [/அப்ப\s+இயலாத/g, 'அனுப்ப இயலாத', 'Restore அனுப்ப (dropped னு soft-hyphen)'],
    [/அப்பி\s+வைக்குமாறு/g, 'அனுப்பி வைக்குமாறு', 'Restore அனுப்பி (dropped னு soft-hyphen)'],
    [/இராமகி(?:ரு|±)[னிஷ]*ணா/g, 'இராமகிருஷ்ணா', 'Restore Grantha ஷ்ணா in இராமகிருஷ்ணா'],
    [/(?:ேட|டே)(?:\u00E8|ஷ்)ஷ(?:\u00E5|ன்)/g, 'டேனிஷ்மிஷன்', 'Restore Danish Mission school name'],
    [/டேனிஷ்\s*மிஷன்/g, 'டேனிஷ்மிஷன்', 'Standardize Danish Mission school name'],
    [/(பணியாளர்\s+)தாகுதி/g, '$1தொகுதி', 'Restore பணியாளர் தொகுதி (Personnel Wing)']
  ];

  for (const [pattern, repl, reason] of commonConfusionMap) {
    if (pattern.test(res)) {
      fixes.push({
        original: pattern.source,
        corrected: repl,
        reason
      });
      res = res.replace(pattern, repl);
    }
  }

  return { text: res, fixes };
}

/**
 * Strips PDF extraction debug labels (`Page X Table Y`, `****`), normalizes spacing after
 * commas and periods (preserving decimals, dates, URLs/extensions, and Tamil initials like ந.க.எண்),
 * predicts missing Tamil word boundaries after fused case/verb endings, and collapses excess whitespace.
 */
export function normalizeWhitespaceAndPunctuation(text: string): string {
  if (!text) return '';
  let out = text;

  // Strip debug table captions & asterisk separator lines
  out = out.replace(/(?:^|\n)[ \t]*Page\s+\d+\s+Table\s+\d+[ \t]*(?=\n|$)/gi, '\n');
  out = out.replace(/^[ \t]*\*{4,}[ \t]*$/gm, '');
  out = out.replace(/\*{4,}/g, ' ');

  // Fix spaces wrongly inserted BEFORE dots inside dates ("25 .11.2026" -> "25.11.2026")
  // or doubled dots in school abbreviations ("மே.நி..பள்ளி" -> "மே.நி.பள்ளி")
  out = out.replace(/(\d)\s+\.(\d{1,2}\.\d{2,4})/g, '$1.$2');
  out = out.replace(/([\u0B80-\u0BFF])\s+,/g, '$1,');
  out = out.replace(/([\u0B80-\u0BFF])\.{2,}(?=[\u0B80-\u0BFF])/g, '$1.');

  // Word-boundary predictor for tightly fused official Tamil phrases & digits
  out = out.replace(/மாறு(?=(?:கோர|கேட்|அனுப்ப|தெரிவி|வழங்க|நடவடிக்|சமர்ப்பி|கொள்ள))/g, 'மாறு ');
  out = out.replace(/முன்னிட்டு(?=(?:கேக்|[கசதப]))/g, 'முன்னிட்டு ');
  out = out.replace(/(\d{4})(?=(?:நாள்|மற்றும்|ஆண்டு|அரசாணை|மாவட்ட|கடித))/g, '$1 ');
  out = out.replace(/\)(?=[\u0B80-\u0BFF])/g, ') ');
  out = out.replace(/(ந\.க\.எண்)\.?(?=\d)/g, '$1. ');

  // Insert space after comma unless separating thousands digits (e.g., 4,500)
  out = out.replace(/(\D),(?=[^\s\n|"'”’)\]])/g, '$1, ');
  out = out.replace(/(\d),(?=[^\s\d\n|"'”’)\]])/g, '$1, ');

  // Insert space after period after numbered prefixes (e.g., "1.அரசாணை" -> "1. அரசாணை")
  out = out.replace(/(^|[\s(])(\d{1,3})\.(?=[\u0B80-\u0BFF])/gm, '$1$2. ');

  // Insert space after period ending a real 3+ syllable Tamil word (preserving initials like ஆர்.சி., ந.க.எண், அ.இஸ்மாயில்)
  out = out.replace(
    /((?:[\u0B85-\u0BB9][\u0BBE-\u0BCD]?){3,})\.(?=[\u0B80-\u0BFF]|[A-Za-z]{2,})/g,
    '$1. '
  );

  // Clean stray space right after opening bracket before Tamil text (e.g., "( இடைநிலை" -> "(இடைநிலை")
  out = out.replace(/\(\s+(?=[\u0B80-\u0BFF])/g, '(');

  // Normalize horizontal spaces per line
  out = out
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return out;
}

// ==========================================
// 6. TAMIL NUMERAL CONVERTER (எண்கள் மாற்றி)
// ==========================================

/**
 * Decodes Tamil numeral tokens (traditional additive multiplier + modern positional) into Arabic numbers.
 * Example: '௨௲௨௰௪ ஆம் ஆண்டு' -> '2024 ஆம் ஆண்டு', '௨௲௨௪' -> '2024'
 */
export function parseTamilNumerals(text: string): string {
  if (!text) return '';
  return text.replace(/[௦-௲]+/g, (token) => {
    const hasMultiplier = /[௰௱௲]/.test(token);
    if (!hasMultiplier) {
      return token
        .split('')
        .map((ch) => (TAMIL_NUMERALS_MAP[ch] !== undefined ? String(TAMIL_NUMERALS_MAP[ch]) : ch))
        .join('');
    }

    let total = 0;
    let current = 0;
    for (const ch of token) {
      const val = TAMIL_NUMERALS_MAP[ch];
      if (val === undefined) continue;
      if (val >= 10) {
        total += (current > 0 ? current : 1) * val;
        current = 0;
      } else {
        current = current * 10 + val;
      }
    }
    total += current;
    return String(total);
  });
}

/**
 * Converts standard integer to Tamil numerals (supporting traditional multiplier representation)
 */
export function numberToTamilNumerals(num: number, useTraditional: boolean = true): string {
  if (!useTraditional || num < 0 || !Number.isInteger(num)) {
    const digits = ['௦', '௧', '௨', '௩', '௪', '௫', '௬', '௭', '௮', '௯'];
    return String(num)
      .split('')
      .map((d) => (/[0-9]/.test(d) ? digits[parseInt(d, 10)] : d))
      .join('');
  }

  if (num === 0) return '௦';
  const digits = ['', '௧', '௨', '௩', '௪', '௫', '௬', '௭', '௮', '௯'];
  let res = '';
  let n = num;

  const thousands = Math.floor(n / 1000);
  if (thousands > 0) {
    res += (thousands > 1 ? digits[thousands] : '') + '௲';
    n %= 1000;
  }

  const hundreds = Math.floor(n / 100);
  if (hundreds > 0) {
    res += (hundreds > 1 ? digits[hundreds] : '') + '௱';
    n %= 100;
  }

  const tens = Math.floor(n / 10);
  if (tens > 0) {
    res += (tens > 1 ? digits[tens] : '') + '௰';
    n %= 10;
  }

  if (n > 0) {
    res += digits[n];
  }
  return res || '௦';
}

// ==========================================
// HELPER ISO UTILITIES
// ==========================================
function getIsoForChar(char: string): string {
  const map: Record<string, string> = {
    'அ': 'a', 'ஆ': 'ā', 'இ': 'i', 'ஈ': 'ī', 'உ': 'u', 'ஊ': 'ū',
    'எ': 'e', 'ஏ': 'ē', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'ō', 'ஔ': 'au', 'ஃ': 'ḵ'
  };
  return map[char] || char;
}

function getIsoForConsonant(cons: string): string {
  const map: Record<string, string> = {
    'க': 'k', 'ங': 'ṅ', 'ச': 'c', 'ஞ': 'ñ', 'ட': 'ṭ', 'ண': 'ṇ',
    'த': 't', 'ந': 'n', 'ப': 'p', 'ம': 'm', 'ய': 'y', 'ர': 'r',
    'ல': 'l', 'வ': 'v', 'ழ': 'ḻ', 'ள': 'ḷ', 'ற': 'ṟ', 'ன': 'ṉ',
    'ஜ': 'j', 'ஶ': 'ś', 'ஷ': 'ṣ', 'ஸ': 's', 'ஹ': 'h', 'க்ஷ': 'kṣ'
  };
  return map[cons] || cons;
}

function getIsoForVowelSign(sign: string): string {
  const map: Record<string, string> = {
    'ா': 'ā', 'ி': 'i', 'ீ': 'ī', 'ு': 'u', 'ூ': 'ū',
    'ெ': 'e', 'ே': 'ē', 'ை': 'ai', 'ொ': 'o', 'ோ': 'ō', 'ௌ': 'au'
  };
  return map[sign] || '';
}
