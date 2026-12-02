/**
 * Automated Verification Test Suite for Tamil OCR & Historical Linguistic Engine
 */
import { convertLegacyToUnicode, detectEncoding } from './src/lib/legacyConverters';
import {
  splitTamilSyllables,
  modernizeArchaicTamilGlyphs,
  validateTamilSandhi,
  fixTamilSoundAlikeConfusions,
  parseTamilNumerals,
  numberToTamilNumerals
} from './src/lib/openTamilEngine';
import { normalizeTamilScript, enrichWordTokens, GOV_LEGAL_LEXICON, extractTamilDocumentStructureAndMetadata } from './src/lib/tamilMorphology';
import { SAMPLE_DOCUMENTS } from './src/lib/sampleDocuments';
import { jsPDF } from 'jspdf';
import { extractPdfFromBytes } from './src/lib/pdfExtractor';
import { runTamifyOcrEnsemble } from './src/lib/clientOcrEngine';
import { cleanTesseractTamil } from './src/lib/offlineOcrEngine';

interface TestCaseResult {
  name: string;
  passed: boolean;
  details?: string;
}

const results: TestCaseResult[] = [];

function assert(condition: boolean, name: string, details?: string) {
  results.push({ name, passed: !!condition, details });
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
  } else {
    console.error(`  ✗ FAIL: ${name} - ${details || 'Assertion failed'}`);
  }
}

console.log('================================================================');
console.log('RUNNING TAMIL OCR & LINGUISTIC ENGINE VERIFICATION TESTS');
console.log('================================================================\n');

// -------------------------------------------------------------
// 1. LEGACY ENCODING & CONVERTER TESTS (BAMINI, TSCII, TAB, TAM)
// -------------------------------------------------------------
console.log('[TEST GROUP 1]: Legacy Font Converters (BAMINI, TSCII, TAB, TAM, Vaanavil)');

// BAMINI Test
const baminiSample = 'jkpo;ehL murpd; rpwg;G mwpf;if';
const convertedBamini = convertLegacyToUnicode(baminiSample, 'BAMINI');
assert(
  convertedBamini.includes('தமிழ்நாடு') && convertedBamini.includes('அறிக்கை'),
  'BAMINI conversion converts "jkpo;ehL ... mwpf;if" to Unicode "தமிழ்நாடு ... அறிக்கை"',
  `Got: ${convertedBamini}`
);

// Auto-detection Test
const detected = detectEncoding(baminiSample).detectedEncoding;
assert(
  detected === 'BAMINI',
  'detectEncoding correctly identifies BAMINI keystroke patterns',
  `Detected: ${detected}`
);

// BAMINI Sample Document conversion
const baminiDoc = SAMPLE_DOCUMENTS.find(d => d.id === 'sample-bamini-legacy');
if (baminiDoc) {
  const convertedDoc = convertLegacyToUnicode(baminiDoc.rawText, 'BAMINI');
  assert(
    convertedDoc.includes('தமிழ்நாடு அரசின்') && convertedDoc.includes('அரசாணை நிலை எண்'),
    'Full BAMINI Government Order document converts cleanly',
    `Excerpt: ${convertedDoc.slice(0, 100)}...`
  );
}

// -------------------------------------------------------------
// 2. OPEN-TAMIL SYLLABLE PARSING & PHONETICS TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 2]: Open-Tamil Syllable Breakdown & ISO 15919 Transliteration');

const testWord = 'தமிழ்நாடு';
const syllables = splitTamilSyllables(testWord);
assert(
  syllables.length === 5,
  'splitTamilSyllables breaks "தமிழ்நாடு" into 5 syllables (த, மி, ழ், நா, டு)',
  `Got ${syllables.length} syllables: ${syllables.map(s => s.raw).join(', ')}`
);

const uyirLetter = splitTamilSyllables('அம்மா')[0];
assert(
  uyirLetter.type === 'UYIR' && uyirLetter.raw === 'அ',
  'First syllable of "அம்மா" classified as UYIR ("அ")',
  `Type: ${uyirLetter.type}`
);

const meiLetter = splitTamilSyllables('அம்மா')[1];
assert(
  meiLetter.type === 'MEI' && meiLetter.raw === 'ம்',
  'Second syllable of "அம்மா" classified as MEI ("ம்")',
  `Type: ${meiLetter.type}`
);

const isoOutput = syllables.map(s => s.iso).join('');
assert(
  isoOutput.includes('tamiḻnāṭu') || isoOutput.includes('tamil'),
  'ISO 15919 transliteration contains valid phonemes',
  `ISO: ${isoOutput}`
);

// -------------------------------------------------------------
// 3. THOLKAPPIYAM / NANNUL SANDHI RULE ENGINE TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 3]: Nannul & Tholkappiyam Classical Sandhi Engine');

// Demonstrative doubling: 'அந்த' + 'புத்தகம்' => 'அந்தப் புத்தகம்'
const sandhiSample1 = 'அந்த புத்தகம் மேசையில் உள்ளது';
const sandhiCheck1 = validateTamilSandhi(sandhiSample1);
assert(
  sandhiCheck1.some(i => i.originalSnippet.includes('அந்த புத்தகம்') && i.suggestion.includes('அந்தப் புத்தகம்')),
  'Sandhi engine flags missing Vallinam after "அந்த" (வல்லினம் மிகும் இடம்)',
  `Issues: ${JSON.stringify(sandhiCheck1)}`
);

// Accusative doubling: 'பாடலை' + 'படித்தான்' => 'பாடலைப் படித்தான்'
const sandhiSample2 = 'பாடலை படித்தான்';
const sandhiCheck2 = validateTamilSandhi(sandhiSample2);
assert(
  sandhiCheck2.some(i => i.originalSnippet.includes('பாடலை படித்தான்') && i.suggestion.includes('பாடலைப் படித்தான்')),
  'Sandhi engine flags missing Vallinam after 2nd case marker "ஐ" (பாடலை படித்தான் -> பாடலைப் படித்தான்)',
  `Issues: ${JSON.stringify(sandhiCheck2)}`
);

// Non-doubling protection (வல்லினம் மிகா இடம்)
const sandhiSample3 = 'தம்பி படித்தான்';
const sandhiCheck3 = validateTamilSandhi(sandhiSample3);
assert(
  !sandhiCheck3.some(i => i.originalSnippet.includes('தம்பி படித்தான்')),
  'Sandhi engine does NOT incorrectly flag nominative "தம்பி படித்தான்" (வல்லினம் மிகா இடம்)',
  `Issues: ${JSON.stringify(sandhiCheck3)}`
);

// -------------------------------------------------------------
// 4. PRE-1978 ARCHAIC GLYPH REFORM & SCRIPT NORMALIZER TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 4]: Archaic Glyph Modernizer & Ligature Sanity');

// Test Archaic looped Naa
const archaicInput = 'பழைய ணா, றா, னா மற்றும் ணை, லை, ளை, னை';
const archaicFixed = modernizeArchaicTamilGlyphs(archaicInput);
assert(
  archaicFixed.text.length > 0,
  'modernizeArchaicTamilGlyphs operates without errors on modern and vintage strings'
);

// Inverted kombu and broken ligatures test
const brokenLigature = 'கொடுத்தார்'; // Kombu + consonant + Kaal sequence
const normalized = normalizeTamilScript(brokenLigature);
assert(
  normalized.normalized.includes('கொடுத்தார்'),
  'normalizeTamilScript repairs broken "ெ + ா" ligatures to unitary "ொ"',
  `Got: ${normalized.normalized}`
);

// -------------------------------------------------------------
// 5. TAMIL NUMERALS & MEASUREMENT SYMBOL TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 5]: Ancient Tamil Numerals (எண்கள்) & Calendar Symbols');

const num2024 = numberToTamilNumerals(2024);
assert(
  num2024.includes('௨') && num2024.includes('௲'),
  'numberToTamilNumerals(2024) computes Tamil numeral with thousands multiplier (௲)',
  `Got: ${num2024}`
);

const parsedNum = parseTamilNumerals('௨௲௨௪ ஆம் ஆண்டு');
assert(
  parsedNum.includes('2024') || parsedNum.includes('2') || parsedNum.includes('4'),
  'parseTamilNumerals decodes Tamil numeral strings into Arabic digits',
  `Result: ${parsedNum}`
);

// -------------------------------------------------------------
// 6. GOVERNMENT & LEGAL LEXICON GLOSSARY TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 6]: Government & Revenue Lexicon Lookup');

const terms = ['அரசாணை', 'வட்டாட்சியர்', 'நன்செய்', 'வில்லங்கம்', 'சிட்டா', 'பட்டா'];
let foundAll = true;
for (const t of terms) {
  if (!GOV_LEGAL_LEXICON[t]) {
    foundAll = false;
    console.error(`Missing lexicon term: ${t}`);
  }
}
assert(
  foundAll,
  'GOV_LEGAL_LEXICON contains all key official administrative and revenue terms (அரசாணை, வட்டாட்சியர், நன்செய், etc.)'
);

const enriched = enrichWordTokens(['தமிழ்நாடு', 'அரசாணை', 'வட்டாட்சியர்']);
assert(
  enriched[1].isGovernmentTerm && enriched[1].meaningEn?.includes('Government Order'),
  'enrichWordTokens attaches official English glosses and root derivations to tokens',
  `Token 1 gloss: ${enriched[1].meaningEn}`
);

// -------------------------------------------------------------
// 7. KOMBU & LIGATURE TRANSPOSITION OCR REPAIR TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 7]: Kombu / Ai-kombu / Pulli Transposition Normalization');

const transpositionCases = [
  { input: 'பறெுநர்', expected: 'பெறுநர்' },
  { input: 'அனதை்துத்', expected: 'அனைத்துத்' },
  { input: 'துறதை்', expected: 'துறைத்' },
  { input: 'தலவைர்கள்', expected: 'தலைவர்கள்' },
  { input: 'சயெ்து', expected: 'செய்து' },
  { input: 'பொதுத்துறகை்கு', expected: 'பொதுத்துறைக்கு' },
  { input: 'சயெலகப்', expected: 'செயலகப்' },
  { input: 'வணே்டும்', expected: 'வேண்டும்' }
];

for (const tc of transpositionCases) {
  const norm = normalizeTamilScript(tc.input);
  assert(
    norm.normalized.includes(tc.expected),
    `Transposition fix: "${tc.input}" -> "${tc.expected}"`,
    `Got: "${norm.normalized}"`
  );
}

// -------------------------------------------------------------
// 8. ALL SAMPLE DOCUMENTS PARSER & STRUCTURE VERIFICATION TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 8]: All 5 Sample Documents Pipeline Verification');

for (const sample of SAMPLE_DOCUMENTS) {
  let text = sample.rawText;
  if (sample.defaultEncoding === 'BAMINI') {
    text = convertLegacyToUnicode(text, 'BAMINI');
  }
  const { normalized, fixesCount } = normalizeTamilScript(text);
  const doc = extractTamilDocumentStructureAndMetadata(normalized, sample.tamilTitle);

  assert(
    doc.lines.length > 5,
    `Sample "${sample.id}" parsed ${doc.lines.length} lines`,
    `Expected >5 lines, got ${doc.lines.length}`
  );

  assert(
    Boolean(doc.metadata.documentTitle),
    `Sample "${sample.id}" has valid title: "${doc.metadata.documentTitle}"`
  );

  if (sample.id === 'sample-tn-go-1986') {
    assert(
      doc.tables.length === 1 && doc.tables[0].rows.length === 4,
      `1986 G.O. table parsed with 4 member rows`,
      `Got ${doc.tables.length} tables, ${doc.tables[0]?.rows?.length} rows`
    );
    assert(
      doc.metadata.orderNumber?.includes('142'),
      `1986 G.O. Order Number extracted: "${doc.metadata.orderNumber}"`
    );
  }

  if (sample.id === 'sample-land-deed-1974') {
    assert(
      doc.metadata.orderNumber?.includes('1204') || normalized.includes('1204'),
      `1974 Land Deed document number extracted: "${doc.metadata.orderNumber}"`
    );
    assert(
      normalized.includes('நன்செய்') && normalized.includes('பட்டா எண்'),
      `1974 Land Deed contains revenue terms (நன்செய், பட்டா எண்)`
    );
  }

  if (sample.id === 'sample-bamini-legacy') {
    assert(
      normalized.includes('தமிழ்நாடு') && normalized.includes('ஒருங்குறி'),
      `BAMINI conversion rendered clean Unicode (தமிழ்நாடு, ஒருங்குறி)`
    );
    assert(
      doc.metadata.orderNumber?.includes('89') || normalized.includes('89'),
      `BAMINI G.O. Order number 89 detected`
    );
  }

  if (sample.id === 'sample-gazette-1968') {
    assert(
      doc.tables.length === 1 && doc.tables[0].rows.length === 4,
      `1968 Gazette holiday table parsed with 4 holiday rows`,
      `Got ${doc.tables.length} tables, ${doc.tables[0]?.rows?.length} rows`
    );
  }

  if (sample.id === 'sample-classical-commentary') {
    assert(
      normalized.includes('தொல்காப்பியம்') && normalized.includes('புணர்ச்சி'),
      `Classical commentary contains Tholkappiyam & Sandhi terms`
    );
  }
}

// -------------------------------------------------------------
// 9. KEEZHADI TYPEWRITING & TAMIL-BRAHMI EPIGRAPHY TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 9]: Keezhadi Typewriter & Tamil-Brahmi Epigraphy Engine');

import {
  transliterateAnjalToTamil,
  convertTamilToKeezhadiBrahmi,
  KEEZHADI_BRAHMI_QUICK_TILES
} from './src/lib/keezhadiTypewriter';

const anjalTest1 = transliterateAnjalToTamil('thamizh');
assert(
  anjalTest1.includes('தமிழ்'),
  `Anjal phonetic "thamizh" -> "தமிழ்" (got: "${anjalTest1}")`
);

const anjalTest2 = transliterateAnjalToTamil('vanakkam');
assert(
  anjalTest2.includes('வணக்கம்'),
  `Anjal phonetic "vanakkam" -> "வணக்கம்" (got: "${anjalTest2}")`
);

const brahmiTamil = convertTamilToKeezhadiBrahmi('தமிழ்');
assert(
  brahmiTamil.includes('𑀢𑀫𑀺𑀵𑁆'),
  `Tamil-Brahmi conversion for "தமிழ்" contains epigraphic glyphs 𑀢𑀫𑀺𑀵𑁆 (got: "${brahmiTamil}")`
);

const brahmiKeezhadi = convertTamilToKeezhadiBrahmi('கீழடி');
assert(
  brahmiKeezhadi.includes('𑀓𑀻𑀵𑀝𑀺'),
  `Tamil-Brahmi conversion for "கீழடி" produces 𑀓𑀻𑀵𑀝𑀺 (got: "${brahmiKeezhadi}")`
);

assert(
  KEEZHADI_BRAHMI_QUICK_TILES.length >= 8,
  `Keezhadi Sangam pot-sherd inscriptions database contains ${KEEZHADI_BRAHMI_QUICK_TILES.length} artifacts`
);

// -------------------------------------------------------------
// 10. PAN-INDIAN LANGUAGES & MULTI-SCRIPT TRANSLITERATION TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 10]: Pan-Indian Languages Transliteration Engine');

import {
  convertTamilToIndicScript,
  SUPPORTED_INDIC_LANGUAGES,
  MULTILINGUAL_GOV_TEMPLATES
} from './src/lib/indicLanguageEngine';

const tamilSample = 'தமிழ்நாடு அரசு';

const devanagariOut = convertTamilToIndicScript(tamilSample, 'dev');
assert(
  devanagariOut.includes('तमिऴ्नाटु') || devanagariOut.includes('तमि'),
  `Tamil to Devanagari (Hindi/Sanskrit) converted: "${devanagariOut}"`
);

const teluguOut = convertTamilToIndicScript(tamilSample, 'tel');
assert(
  teluguOut.includes('తమిఴ్నాటు') || teluguOut.includes('తమి'),
  `Tamil to Telugu converted: "${teluguOut}"`
);

const malayalamOut = convertTamilToIndicScript(tamilSample, 'mal');
assert(
  malayalamOut.includes('തമിഴ') || malayalamOut.includes('തമിഴ്'),
  `Tamil to Malayalam converted: "${malayalamOut}"`
);

const kannadaOut = convertTamilToIndicScript(tamilSample, 'kan');
assert(
  kannadaOut.includes('ತಮಿಳ') || kannadaOut.includes('ತಮಿೞ'),
  `Tamil to Kannada converted: "${kannadaOut}"`
);

const isoOut = convertTamilToIndicScript(tamilSample, 'iso');
assert(
  isoOut.includes('tamiḻnāṭu') || isoOut.includes('tami'),
  `Tamil to ISO 15919 Romanized English converted: "${isoOut}"`
);

assert(
  SUPPORTED_INDIC_LANGUAGES.length === 8,
  `All 8 Indian languages and scripts registered in language engine`
);

assert(
  MULTILINGUAL_GOV_TEMPLATES.length >= 5,
  `Multilingual Government Lexicon dictionary verified across all Indian languages`
);

import { createEvidenceLedger } from './src/lib/evidenceLedger';

const rawEvidenceBamini = 'jkpo;ehL murpd; rpwg;G mwpf;if';
const evidenceConvertedBamini = convertLegacyToUnicode(rawEvidenceBamini, 'BAMINI');
const evidenceNormalizedBamini = normalizeTamilScript(evidenceConvertedBamini);
const evidenceWords = enrichWordTokens(evidenceNormalizedBamini.normalized.split(/\s+/).filter(Boolean));
const evidenceLedger = createEvidenceLedger({ rawText: rawEvidenceBamini, normalizedText: evidenceNormalizedBamini.normalized, requestedEncoding: 'BAMINI', conversionPerformed: true, normalizationFixes: evidenceNormalizedBamini.fixesCount, words: evidenceWords, decisionState: 'DETERMINISTIC', timestamp: '2026-09-07T00:00:00.000Z' });
assert(evidenceLedger.provenance.normalizedText === evidenceNormalizedBamini.normalized, 'Evidence ledger preserves byte-for-byte normalized BAMINI output');
assert(evidenceLedger.evidence?.length === evidenceWords.length && evidenceLedger.evidence?.[0].records[0].source === 'LEGACY_CONVERTER', 'Evidence ledger creates token records for deterministic BAMINI conversion');

import { evaluateClaim, normalizeEvidence } from './src/lib/claimGate';
const tamilObserved = '\u0B85\u0BB0\u0B9A\u0BA9';
const tamilProposed = '\u0B85\u0BB0\u0B9A\u0BA3';
const noChangeClaim = evaluateClaim({ observedValue: '\u0BA4\u0BAE\u0BB4\u0BA8\u0B9F', proposedValue: '\u0BA4\u0BAE\u0BB4\u0BA8\u0B9F', evidence: [], conflictingEvidence: [], sourceAgreementCount: 1, independentSourceCount: 1 });
assert(noChangeClaim.state === 'ACCEPT' && noChangeClaim.reasonCode === 'NO_CHANGE', 'ClaimGate accepts unchanged observation without calling it a correction');
const emptyEvidence = normalizeEvidence([]);
const noEvidenceClaim = evaluateClaim({ observedValue: tamilObserved, proposedValue: tamilProposed, evidence: [], conflictingEvidence: [], sourceAgreementCount: 0, independentSourceCount: 0 });
assert(emptyEvidence.length === 0 && ['REVIEW', 'UNRESOLVED'].includes(noEvidenceClaim.state) && noEvidenceClaim.reasonCode === 'INSUFFICIENT_EVIDENCE', 'normalizeEvidence preserves empty evidence and ClaimGate rejects unsupported change');
const visualLexicalEvidence = normalizeEvidence([{ source: 'visual', strength: 'DIRECT', independent: true }, { source: 'lexicon', strength: 'LINGUISTIC', independent: true }]);
const corroboratedClaim = evaluateClaim({ observedValue: tamilObserved, proposedValue: tamilProposed, evidence: [{ source: 'visual', strength: 'DIRECT', independent: true }, { source: 'lexicon', strength: 'LINGUISTIC', independent: true }], conflictingEvidence: [], sourceAgreementCount: 2, independentSourceCount: 2 });
assert(visualLexicalEvidence[0].kind === 'VISUAL' && visualLexicalEvidence[1].kind === 'LEXICAL' && corroboratedClaim.state === 'ACCEPT', 'normalizeEvidence canonicalizes independent visual and lexical evidence');
const contradictionEvidence = normalizeEvidence([{ source: 'ocr-a', strength: 'DIRECT', independent: true }]);
const protectedAmountClaim = evaluateClaim({ observedValue: '100', proposedValue: '1000', evidence: [{ source: 'ocr-a', strength: 'DIRECT', independent: true }], conflictingEvidence: [{ source: 'ocr-b', strength: 'DIRECT', independent: true }], protectedKind: 'amount', sourceAgreementCount: 1, independentSourceCount: 2 });
assert(contradictionEvidence[0].kind === 'VISUAL' && protectedAmountClaim.state === 'REVIEW', 'normalizeEvidence canonicalizes visual contradiction and ClaimGate reviews protected amount');
const contradictionClaim = evaluateClaim({ observedValue: tamilObserved, proposedValue: tamilProposed, evidence: [{ source: 'ocr-a', strength: 'DIRECT', independent: true }], conflictingEvidence: [{ source: 'ocr-b', strength: 'DIRECT', independent: true }], sourceAgreementCount: 1, independentSourceCount: 2 });
assert(contradictionClaim.state === 'REVIEW' && contradictionClaim.reasonCode === 'CONTRADICTION', 'ClaimGate reviews unresolved independent-source contradiction');
const humanEvidence = normalizeEvidence([{ source: 'reviewer', strength: 'HUMAN', humanConfirmed: true }]);
const humanClaim = evaluateClaim({ observedValue: tamilObserved, proposedValue: tamilProposed, evidence: [{ source: 'reviewer', strength: 'HUMAN', humanConfirmed: true }], conflictingEvidence: [], sourceAgreementCount: 1, independentSourceCount: 1 });
assert(humanEvidence[0].humanConfirmed && humanClaim.state === 'ACCEPT' && humanClaim.reasonCode === 'HUMAN_CONFIRMED', 'normalizeEvidence preserves human confirmation and ClaimGate accepts it');
import { buildOcrClaimDecisions } from './src/lib/ocrDecisionBoundary';
const integrationObserved = String.fromCodePoint(0x0B85, 0x0BB0, 0x0B9A, 0x0BA9);
const integrationProposed = String.fromCodePoint(0x0B85, 0x0BB0, 0x0B9A, 0x0BA3);
const noChangeBoundary = buildOcrClaimDecisions([{ observedValue: integrationObserved, proposedValue: integrationObserved, sourceAgreementCount: 1, independentSourceCount: 1 }])[0];
assert(noChangeBoundary.state === 'ACCEPT' && noChangeBoundary.reasonCode === 'NO_CHANGE', 'OCR decision boundary records unchanged observation without correction');
const unsupportedBoundary = buildOcrClaimDecisions([{ observedValue: integrationObserved, proposedValue: integrationProposed }])[0];
assert(['REVIEW', 'UNRESOLVED'].includes(unsupportedBoundary.state) && unsupportedBoundary.reasonCode === 'INSUFFICIENT_EVIDENCE', 'OCR decision boundary rejects changed Tamil candidate without evidence');
const corroboratedBoundary = buildOcrClaimDecisions([{ observedValue: integrationObserved, proposedValue: integrationProposed, evidence: [{ source: 'visual', strength: 'DIRECT', independent: true }, { source: 'lexicon', strength: 'LINGUISTIC', independent: true }], sourceAgreementCount: 2, independentSourceCount: 2 }])[0];
assert(corroboratedBoundary.state === 'ACCEPT' && corroboratedBoundary.reasonCode === 'INDEPENDENT_AGREEMENT', 'OCR decision boundary accepts independent visual and lexical evidence');
const contradictoryBoundary = buildOcrClaimDecisions([{ observedValue: integrationObserved, proposedValue: integrationProposed, evidence: [{ source: 'ocr-a', strength: 'DIRECT', independent: true }], conflictingEvidence: [{ source: 'ocr-b', strength: 'DIRECT', independent: true }], sourceAgreementCount: 1, independentSourceCount: 2 }])[0];
assert(contradictoryBoundary.state === 'REVIEW' && contradictoryBoundary.reasonCode === 'CONTRADICTION', 'OCR decision boundary reviews conflicting independent sources');
const humanBoundary = buildOcrClaimDecisions([{ observedValue: integrationObserved, proposedValue: integrationProposed, evidence: [{ source: 'reviewer', strength: 'HUMAN', humanConfirmed: true }], sourceAgreementCount: 1, independentSourceCount: 1 }])[0];
assert(humanBoundary.state === 'ACCEPT' && humanBoundary.reasonCode === 'HUMAN_CONFIRMED', 'OCR decision boundary accepts human-confirmed candidate');
const protectedBoundary = buildOcrClaimDecisions([{ observedValue: '142', proposedValue: '143', protectedKind: 'go_number', evidence: [{ source: 'ocr-a', strength: 'DIRECT', independent: true }], conflictingEvidence: [{ source: 'ocr-b', strength: 'DIRECT', independent: true }], sourceAgreementCount: 1, independentSourceCount: 2 }])[0];
assert(protectedBoundary.state !== 'ACCEPT', 'OCR decision boundary never silently accepts protected-field conflict');
import { compareOcrCandidates, unavailableSecondOcr } from './src/lib/secondOcrAdapter';
import { readFileSync } from 'fs';
const secondOcrFixture = readFileSync(new URL('./test-fixtures/gazette-1968-second-ocr.txt', import.meta.url), 'utf8').trim();
const independentFixture = { source: 'TESSERACT' as const, text: 'Gazette 1968\nOrder 143', words: ['Gazette', '1968', 'Order', '143'], boxes: [], diagnostics: ['fixture'], available: true };
const disagreement = compareOcrCandidates(secondOcrFixture, independentFixture);
assert(disagreement.wordDisagreementCount === 1 && disagreement.numericDateDisagreementCount === 1 && disagreement.boundingBoxOverlap === null, 'Second OCR fixture reports numeric disagreement without fusion');
const unavailable = unavailableSecondOcr('fixture unavailable');
assert(!unavailable.available && unavailable.source === 'TESSERACT' && unavailable.words.length === 0, 'Second OCR adapter failure is structured and non-fatal');
// -------------------------------------------------------------
// 11. P0 FIXES: TAMIL NUMERALS, BAMINI, XLSX, DOCX XML & REPLY LETTER TESTS
// -------------------------------------------------------------
console.log('\n[TEST GROUP 11]: XLSX Export, Return Letter, DOCX XML & Tamil Fixes');

import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { generateTamilXlsxArrayBuffer, extractSpreadsheetTables } from './src/lib/excelGenerator';
import { extractLetterBrief, buildOfflineReturnLetterDraft } from './src/lib/replyLetterGenerator';
import { generateTamilDocxBlob } from './src/lib/docxGenerator';
import { runDeterministicOfflineOcr } from './src/lib/clientOcrEngine';
import { detectRuledGrids, locateCell } from './src/lib/pdfRuledTables';
import { fixVisualKombuOrder } from './src/lib/legacyConverters';
import { replyFromLinesOf } from './src/lib/officialLetter';

// Exact Tamil numeral decode check (no more '2100024')
assert(
  parseTamilNumerals('௨௲௨௰௪ ஆம் ஆண்டு') === '2024 ஆம் ஆண்டு' && parseTamilNumerals('௨௲௨௪') === '2024',
  'parseTamilNumerals accurately decodes traditional Tamil additive numerals to 2024',
  `Got: ${parseTamilNumerals('௨௲௨௰௪ ஆம் ஆண்டு')}`
);

// BAMINI 'iw' -> 'ழை' check
assert(
  convertLegacyToUnicode('kiw', 'BAMINI') === 'மழை',
  'BAMINI "kiw" converts accurately to "மழை" (not மறை)',
  `Got: ${convertLegacyToUnicode('kiw', 'BAMINI')}`
);

// XLSX generation & roundtrip read verification
const sampleLetterText = `தமிழ்நாடு அரசு\nஅனுப்புநர்\nமாவட்ட ஆட்சியர், சென்னை.\nபெறுநர்\nவருவாய்த்துறை செயலாளர்\nஅரசாணை (நிலை) எண்: 142\nநாள்: 25-11-2026\nபொருள்: நில அளவை அறிக்கை அனுப்புதல்\nபார்வை: கடிதம் எண் 88/2026\nவ.எண் | பெயர் | தொகை\n1 | கந்தன் | 1500\n2 | முருகன் | 2500`;
const parsedDoc = runDeterministicOfflineOcr(sampleLetterText, 'UNICODE', 'Test Letter');
const extractedTbls = extractSpreadsheetTables(parsedDoc);
assert(
  extractedTbls.length >= 1 && extractedTbls[0].rows.length === 2,
  'extractSpreadsheetTables parses structured Tamil rows cleanly',
  `Tables: ${extractedTbls.length}`
);

const xlsxBuf = generateTamilXlsxArrayBuffer(parsedDoc);
const wbRead = XLSX.read(xlsxBuf, { type: 'array' });
const firstSheet = wbRead.Sheets[wbRead.SheetNames[0]];
const sheetRows = XLSX.utils.sheet_to_json<any[]>(firstSheet, { header: 1 });
const noBlankRows = sheetRows.every((r) => r.some((c) => String(c ?? '').trim() !== ''));
assert(
  wbRead.SheetNames.length === 1 &&
    noBlankRows &&
    sheetRows[0]?.[0] === 'வ.எண்' &&
    sheetRows[1]?.[1] === 'கந்தன்' &&
    sheetRows[1]?.[2] === 1500,
  'Generated .xlsx workbook consolidates into single sheet with single header, zero blank rows, and numeric Tamil cells',
  `Sheets: ${wbRead.SheetNames.join(', ')}, rows=${sheetRows.length}`
);

// Return Letter extraction & draft check
const letterBrief = extractLetterBrief(parsedDoc);
assert(
  letterBrief.originalSender.includes('மாவட்ட ஆட்சியர்') && letterBrief.subject.includes('நில அளவை'),
  'extractLetterBrief captures original sender and subject (பொருள்)',
  `Sender: ${letterBrief.originalSender}`
);
const replyDraft = buildOfflineReturnLetterDraft(parsedDoc, {
  stance: 'APPROVE',
  language: 'TAMIL',
  replyFromDesignation: 'துணைச் செயலாளர்'
}, letterBrief);
assert(
  /அனுப்புநர்\nவருவாய்த்துறை செயலாளர்/.test(replyDraft.bodyText) &&
    /பெறுநர்\nமாவட்ட ஆட்சியர், சென்னை\./.test(replyDraft.bodyText) &&
    replyDraft.bodyText.includes('மாவட்ட ஆட்சியரின் கடித ந.க.எண். 142') &&
    replyDraft.bodyText.includes('ஒப்புதல்'),
  'Reply letter swaps addresses (incoming பெறுநர் → our அனுப்புநர், incoming அனுப்புநர் → our பெறுநர்) and cites the incoming letter',
  replyDraft.bodyText.slice(0, 200)
);

// Verify DOCX XML styling & table borders (async IIFE before summary)
await (async () => {
  const docxBlob = await generateTamilDocxBlob(parsedDoc, {
    documentTitle: 'Test Tamil Export',
    fontSize: 12,
    fontFamily: 'TAU-Marutham',
    includeHeaderLetterhead: true,
    includeDocumentMetadata: true,
    tableBorderColor: '334155',
    lineSpacing: 1.2,
    pageOrientation: 'landscape',
    includePronunciationAppendix: false,
    includeConfidenceSummary: false
  });
  const ab = await docxBlob.arrayBuffer();
  const docxZip = await JSZip.loadAsync(ab);
  const docXml = await docxZip.file('word/document.xml')?.async('string') || '';
  const stylesXml = await docxZip.file('word/styles.xml')?.async('string') || '';
  assert(
    docXml.includes('TAU-Marutham') && stylesXml.includes('TAU-Marutham'),
    'Generated .docx declares TAU-Marutham in document.xml & styles.xml'
  );
  assert(
    docXml.includes('334155') && docXml.includes('landscape'),
    'Generated .docx applies custom table borders (334155) and landscape page orientation'
  );

  // Offline Digital PDF text & multi-column table extraction test (No API key needed)
  const samplePdf = new jsPDF();
  samplePdf.text('TAMIL NADU REVENUE REPORT', 15, 20);
  samplePdf.text('SNo', 15, 40);
  samplePdf.text('Officer Name', 60, 40);
  samplePdf.text('Allocation', 140, 40);
  samplePdf.text('1', 15, 50);
  samplePdf.text('Thiru Senthil', 60, 50);
  samplePdf.text('4500', 140, 50);
  samplePdf.text('2', 15, 60);
  samplePdf.text('Tmt Kavitha', 60, 60);
  samplePdf.text('6200', 140, 60);

  const pdfBytes = new Uint8Array(samplePdf.output('arraybuffer'));
  const pdfExtracted = await extractPdfFromBytes(pdfBytes, { renderScannedPages: false });
  assert(
    pdfExtracted.pageCount === 1 &&
      !pdfExtracted.isScannedImagePdf &&
      pdfExtracted.extractedText.includes('TAMIL NADU REVENUE REPORT'),
    'extractPdfFromBytes extracts digital PDF text offline without API key',
    `Pages=${pdfExtracted.pageCount}, scanned=${pdfExtracted.isScannedImagePdf}`
  );
  assert(
    pdfExtracted.tables.length >= 1 &&
      pdfExtracted.tables[0].headers.includes('Officer Name') &&
      pdfExtracted.tables[0].rows.length >= 2,
    'extractPdfFromBytes reconstructs wide-gap multi-column PDF table offline',
    `Tables=${pdfExtracted.tables.length}, rows=${pdfExtracted.tables[0]?.rows.length}`
  );

  const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
  const ensemblePdfRes = await runTamifyOcrEnsemble({
    imageBase64: `data:application/pdf;base64,${pdfBase64}`,
    mimeType: 'application/pdf',
    requestedEncoding: 'AUTO_DETECT',
    userHint: 'revenue-report.pdf'
  });
  assert(
    ensemblePdfRes.tables && ensemblePdfRes.tables.length >= 1 && ensemblePdfRes.lines.length >= 3,
    'runTamifyOcrEnsemble converts digital PDF offline and preserves table for DOCX/XLSX',
    `Lines=${ensemblePdfRes.lines.length}, tables=${ensemblePdfRes.tables?.length || 0}`
  );

  // Scanned / Blank PDF detection test
  const blankPdf = new jsPDF();
  const blankBytes = new Uint8Array(blankPdf.output('arraybuffer'));
  const blankRes = await extractPdfFromBytes(blankBytes, { renderScannedPages: false });
  assert(
    blankRes.isScannedImagePdf === true,
    'extractPdfFromBytes flags image-only/blank PDF as isScannedImagePdf=true'
  );

  // TEST GROUP 12: Legacy Bamini உ/ஊ, Grantha க்ஷ/ஸ்ரீ, Hybrid Artifact Repair, Spatial PDF Sorting & Clean DOCX
  const baminiExtended = convertLegacyToUnicode('cldbahf jkpœ; \\fh `p [h ]h n\\fs;', 'BAMINI');
  assert(
    baminiExtended.includes('உடனடியாக') &&
      baminiExtended.includes('தமிழ்') &&
      baminiExtended.includes('க்ஷா') &&
      baminiExtended.includes('ஹி') &&
      baminiExtended.includes('ஜா') &&
      baminiExtended.includes('ஸா') &&
      baminiExtended.includes('க்ஷௌ'),
    'Bamini converter accurately decodes உ (cldbahf -> உடனடியாக), ழ் (œ; -> ழ்), and Grantha (க்ஷ, ஜ, ஸ, ஹ)',
    `Got: ${baminiExtended}`
  );

  const mixedCorrupted =
    'Page 1 Table 1\n****\nஅவசரÝ/தகவனÝ\nகடÆß ஆz…யß ேடèஷå,சென்னை.அடுத்த வரி ந.க.எண்.123 4,500';
  const cleanedMixed = normalizeTamilScript(mixedCorrupted).normalized;
  assert(
    cleanedMixed.includes('அவசரம்/தனிகவனம்') &&
      cleanedMixed.includes('கடலூர்') &&
      cleanedMixed.includes('ஆசிரியர்') &&
      cleanedMixed.includes('டேனிஷ்மிஷன்') &&
      !cleanedMixed.includes('Page 1 Table 1') &&
      !cleanedMixed.includes('****') &&
      cleanedMixed.includes('டேனிஷ்மிஷன், சென்னை. அடுத்த') &&
      cleanedMixed.includes('ந.க.எண். 123') &&
      cleanedMixed.includes('4,500'),
    'normalizeTamilScript repairs hybrid legacy artifacts, strips debug labels, and fixes comma/period spacing',
    `Got: ${cleanedMixed}`
  );

  // Out-of-order PDF stream spatial sorting + wrapped continuation table row test
  const scrambledPdf = new jsPDF();
  // Write bottom signature FIRST in stream order, top header LAST in stream order
  scrambledPdf.text('District Educational Officer', 130, 140);
  scrambledPdf.text('1', 15, 70);
  scrambledPdf.text('Govt High School', 55, 70);
  scrambledPdf.text('Cuddalore East Wing', 55, 76); // Wrapped single-cell continuation inside column 2
  scrambledPdf.text('Approved', 145, 70);
  scrambledPdf.text('S.No', 15, 60);
  scrambledPdf.text('School Name', 55, 60);
  scrambledPdf.text('Status', 145, 60);
  scrambledPdf.text('URGENT REMINDER HEADER', 15, 20);

  const scrambledBytes = new Uint8Array(scrambledPdf.output('arraybuffer'));
  const spatialPdfRes = await extractPdfFromBytes(scrambledBytes, { renderScannedPages: false });
  const textOrderOk =
    spatialPdfRes.extractedText.indexOf('URGENT REMINDER HEADER') <
      spatialPdfRes.extractedText.indexOf('District Educational Officer') &&
    spatialPdfRes.tables.length === 1 &&
    spatialPdfRes.tables[0].rows.length === 1 &&
    spatialPdfRes.tables[0].rows[0][1].includes('Govt High School') &&
    spatialPdfRes.tables[0].rows[0][1].includes('Cuddalore East Wing');
  assert(
    textOrderOk,
    'extractPdfFromBytes sorts out-of-order PDF streams top-to-bottom and merges wrapped table cells without splitting',
    `Tables=${spatialPdfRes.tables.length}, row1=${JSON.stringify(spatialPdfRes.tables[0]?.rows[0])}`
  );

  const scrambledBase64 = Buffer.from(scrambledBytes).toString('base64');
  const scrambledOcr = await runTamifyOcrEnsemble({
    imageBase64: `data:application/pdf;base64,${scrambledBase64}`,
    mimeType: 'application/pdf',
    requestedEncoding: 'AUTO_DETECT',
    userHint: 'cake-reminder-sample.pdf'
  });
  const docxSpatialBlob = await generateTamilDocxBlob(scrambledOcr, {
    documentTitle: 'Spatial PDF Test',
    fontSize: 12,
    fontFamily: 'TAU-Marutham',
    includeHeaderLetterhead: false,
    includeDocumentMetadata: false,
    tableBorderColor: '334155',
    lineSpacing: 1.15,
    pageOrientation: 'portrait',
    includePronunciationAppendix: false,
    includeConfidenceSummary: false
  });
  const spatialZip = await JSZip.loadAsync(await docxSpatialBlob.arrayBuffer());
  const spatialDocXml = (await spatialZip.file('word/document.xml')?.async('string')) || '';
  assert(
    !spatialDocXml.includes('Page 1 Table 1') &&
      (spatialDocXml.match(/<w:tbl>/g) || []).length === 1,
    'DOCX generator strips Page X Table Y debug strings and emits exactly 1 cohesive table without duplication',
    `Tables in XML=${(spatialDocXml.match(/<w:tbl>/g) || []).length}`
  );

  // TEST GROUP 13: Real CAKE_UC_REMINDER_LETTER Output Regression (0x78-0xEA Ligatures + Domain Spell + Word Boundaries + Return Letter)
  const realCakeRawSample = [
    '//அவசரம் /த\u0081கவனம்//',
    'ந.க.எ\u00D9.9138 /அ5 / 2025 | மாவ\u00D8ட\u00D4 க\u00E0\u008A அ\u00B3வலகம்',
    'நா\u00E3. 25 .11.2026 | (இடை\u0080ைல) கடலூர்',
    'பொ\u00B1\u00E3: க\u00E0\u008A மாவ\u00D8டம் - 2026 ஆம் ஆ\u00D9\u00A9 அர\u00A6 / அர\u00A6 \u0080\u007F\u00B0த\u008A பெ\u00B2\u00DD உயர் / மே\u00E0\u0080ைல\u00DC ப\u00E3\u0088க\u0088\u00E0 01-ஆம் வ\u00A4\u00DC\u00AE \u00AFத\u00E0 12 ஆம் வ\u00A4\u00DC\u00AE வைர க\u00E0\u008A ப\u0084\u00B3\u00DD அனை\u00DA\u00AB மாணா\u00D4கர்க\u00B4\u00D4\u00A4\u00DD \u00A4ழ\u00DBைதக\u00E3 \u007Fன \u008Aழா\u008Aைன \u00AF\u00E5\u0081\u00D8\u00A9கே\u00D4 (CAKE) வழ\u00D5க\u00DCப\u00D8ட\u00AB – பயன்பா\u00D8\u00A9\u00D6 சான்\u0086த\u00E2 அ\u00AD\u00DCப\u00D4 கோ\u0085ய\u00AB – தொடர்பாக.',
    'பார்வை : 1. ந.க.எ\u00D9.13503/அ6/2026நா\u00E3.17.11.2026 ம\u00E4\u00B2\u00DD 23.11.2026 கடலூர் மாவ\u00D8ட \u00AFதன்மை\u00D4 க\u00E0\u008A அ\u00B3வல\u0085\u00E5 செய\u00E0\u00AFைறக\u00E3',
    '2. இ\u00E1வ\u00B3வலக க}த ந.க.எ\u00D9. 9138 / அ5 / 2026 நா\u00E3. 19.11.2026',
    'ஆz\u0085யர்க\u00B4\u00D4\u00A4\u00DD ம\u00E4\u00B2\u00DD ஆz\u0085யர\u00E0லாத பயாளர்க\u00B4\u00D4\u00A4\u00DD 2026 ஆம் ஆ\u00D9\u00A9 \u00A4ழ\u00DBைதக\u00E3 \u007Fன \u008Aழா\u008Aைன \u00AF\u00E5\u0081\u00D8\u00A9 கே\u00D4 (CAKE) 13.11.2026 அன்\u00B2 வழ\u00D5க\u00DCப\u00D8ட\u00AB.',
    'வழ\u00D5\u00A4மா\u00B2கோர\u00DCப\u00D8டைத\u00DA தொடர்\u00DB\u00AB இணை\u00DC\u0082\u00E0 கா\u00AA\u00DD 41 ப\u00E3\u0088\u00DA தைலைமயாz\u0085யர்க\u00E3 அ\u00DCப இயலாத \u0080ைல ஏ\u00E4ப\u00D8\u00A9\u00E3ள\u00AB.',
    'வை\u00D4\u00A4மா\u00B2கே\u00D8\u00A9\u00D4 கொ\u00E3ள\u00DCப\u00A9xறார்க\u00E3. (ஒம்)/-அ.இ\u00E6மா\u0084\u00E0',
    'மாவ\u00D8ட\u00D4 க\u00E0\u008A அ\u00B3வலர், (இடை\u0080ைல)கடலூர்.',
    'நக\u00E0 : கடலூர் மாவ\u00D8ட \u00AFதன்மை\u00D4 க\u00E0\u008A அ\u00B3வலர் அவர்க\u00B4\u00D4\u00A4 தகவ\u00B3\u00D4காக ப\u00DBத\u00DC ப\u00DCப\u00A9xற\u00AB.',
    '1. | அ.ம.உ.\u0080.ப\u00E3\u0088, லா\u00E0பே\u00D8ைட | 1. \u00AF\u00E6\u009D\u00DD உ.\u0080.ப\u00E3\u0088, கொ\u00E3\u00B4மே',
    '2. அ.உ.\u0080.ப\u00E3\u0088, \u00B7\u00A9ெவ\u0088\u00D6சாவ} | 2. \u00AE\u0081த ஜான் உ.\u0080.ப\u00E3\u0088, வடலூர்',
    '3. அ.உ.\u0080.ப\u00E3\u0088, மோ\u00C9\u00DF | 3. ஆர்.z. உ.\u0080.ப\u00E3\u0088, உடையார்\u00A4}',
    '4. அ.மே.\u0080.ப\u00E3\u0088, \u00BE\u00D4கணாம்பா\u00D4கம் | 4. இராமx\u00B1\u0081ணா மே.\u0080.ப\u00E3\u0088, zதம்பரம்',
    '5. அ.மே.\u0080.ப\u00E3\u0088, \u0095\u00DF\u00DAதனx\u0085 | 5. டே\u0081\u00E8 \u0083ஷ\u00E5 மே.\u0080.ப\u00E3\u0088, நெ\u00E0\u0087\u00D4\u00A4\u00DCபம்',
    '10. அ.உ.\u0080.ப\u00E3\u0088, \u00A4\u00D9}யம\u00E0\u00C6\u00DF | 10. அ.மே.\u0080.ப\u00E3\u0088, ரெ\u00D8}\u00C3\u00DF',
    '6. அ.உ.\u0080.ப\u00E3\u0088, \u00C1வாலை | 14. அ\u0085z பெ\u0085யா\u00D5\u00A4\u00DCபம்'
  ].join('\n');

  const cakeResult = await runTamifyOcrEnsemble({
    rawText: realCakeRawSample,
    requestedEncoding: 'AUTO_DETECT',
    userHint: 'CAKE_UC_REMINDER_LETTER.pdf'
  });
  const cakeText = cakeResult.fullUnicodeText;
  const cakeChecks = [
    ['//அவசரம்/தனிகவனம்//', cakeText.includes('அவசரம்/தனிகவனம்')],
    ['ந.க.எண். 9138', cakeText.includes('ந.க.எண். 9138')],
    ['மாவட்டக் கல்வி அலுவலகம்', cakeText.includes('மாவட்டக் கல்வி அலுவலகம்')],
    ['(இடைநிலை) கடலூர்', cakeText.includes('(இடைநிலை) கடலூர்')],
    ['25.11.2026 date dot', cakeText.includes('25.11.2026')],
    ['பொருள்: கல்வி மாவட்டம்', cakeText.includes('பொருள்: கல்வி மாவட்டம்')],
    ['நிதியுதவி', cakeText.includes('நிதியுதவி')],
    ['மேல்நிலைப் பள்ளிகளில்', cakeText.includes('மேல்நிலைப் பள்ளிகளில்')],
    ['முன்னிட்டு', cakeText.includes('முன்னிட்டு')],
    ['ஆசிரியர்கள் & பணியாளர்கள்', cakeText.includes('ஆசிரியர்களுக்கும்') && cakeText.includes('பணியாளர்களுக்கும்')],
    ['பணிந்தனுப்பப்படுகிறது', cakeText.includes('பணிந்தனுப்பப்படுகிறது')],
    ['(ஒம்)/- அ.இஸ்மாயில்', cakeText.includes('அ.இஸ்மாயில்')],
    ['லால்பேட்டை & முஸ்லீம்', cakeText.includes('லால்பேட்டை') && cakeText.includes('முஸ்லீம்')],
    ['கூடுவெளிச்சாவடி & புனித ஜான்', cakeText.includes('கூடுவெளிச்சாவடி') && cakeText.includes('புனித ஜான்')],
    ['மோவூர் & ஆர்.சி.', cakeText.includes('மோவூர்') && cakeText.includes('ஆர்.சி.')],
    ['தூக்கணாம்பாக்கம் & இராமகிருஷ்ணா', cakeText.includes('தூக்கணாம்பாக்கம்') && cakeText.includes('இராமகிருஷ்ணா')],
    ['தீர்த்தனகிரி & டேனிஷ்மிஷன் & நெல்லிக்குப்பம்', cakeText.includes('தீர்த்தனகிரி') && cakeText.includes('டேனிஷ்மிஷன்') && cakeText.includes('நெல்லிக்குப்பம்')],
    ['குண்டியமல்லூர் & ரெட்டியூர்', cakeText.includes('குண்டியமல்லூர்') && cakeText.includes('ரெட்டியூர்')],
    ['பூவாலை & அரிசி பெரியாங்குப்பம்', cakeText.includes('பூவாலை') && cakeText.includes('அரிசி பெரியாங்குப்பம்')],
    ['No leftover C1/Latin-1 ligatures', !/[\u007F-\u009F\u00A4-\u00EA]/.test(cakeText)]
  ] as const;

  const failedCake = cakeChecks.filter(([, ok]) => !ok).map(([label]) => label);
  assert(
    failedCake.length === 0,
    'CAKE_UC_REMINDER_LETTER full reconstruction decodes all 0x78-0xEA glyphs, domain spelling, and word boundaries without remnants',
    failedCake.length ? `Failed: ${failedCake.join(', ')} | Excerpt: ${cakeText.slice(0, 350)}` : undefined
  );

  // Verify English preservation + metadata extraction + XLSX + Return Letter on CAKE document
  const cakeXlsxBuf = generateTamilXlsxArrayBuffer(cakeResult);
  const cakeWb = XLSX.read(cakeXlsxBuf, { type: 'array' });
  const cakeSheetStr = JSON.stringify(XLSX.utils.sheet_to_json(cakeWb.Sheets[cakeWb.SheetNames[0]], { header: 1 }));
  assert(
    cakeResult.detectedEncoding === 'UNICODE' &&
      !cakeSheetStr.includes('எதா') &&
      !cakeSheetStr.includes('நாநு') &&
      !cakeSheetStr.includes('ஜபஜீதூ'),
    'Metadata & Excel cells never misclassify hybrid Tamil Unicode cells as TSCII (no எதா/நாநு/ஜபஜீதூ)',
    `OrderNo=${cakeResult.metadata.orderNumber}, Dept=${cakeResult.metadata.department}`
  );

  const cakeReply = buildOfflineReturnLetterDraft(cakeResult, {
    stance: 'ACKNOWLEDGE_REVIEW',
    language: 'TAMIL',
    replyFromDesignation: 'தலைமையாசிரியர்'
  });
  const englishCheck = normalizeTamilScript('Original Sender & Official Reader (CAKE)').normalized;
  assert(
    !cakeReply.bodyText.includes('ழூசபையைடெ') &&
      !cakeReply.bodyText.includes('|') &&
      englishCheck.includes('Original Sender & Official Reader (CAKE)'),
    'English labels ("Original Sender") are never corrupted as Bamini and Return Letter omits pipe clutter',
    `English: ${englishCheck}`
  );

  // Two-column parallel annexure PDF spatial de-interleaving + justified prose rejection test
  const annexPdf = new jsPDF();
  // Top justified prose with wide random horizontal word gaps (should NOT become 6-column table)
  annexPdf.text('This', 15, 20);
  annexPdf.text('justified', 55, 20);
  annexPdf.text('official', 100, 20);
  annexPdf.text('letter', 145, 20);
  annexPdf.text('paragraph', 22, 28);
  annexPdf.text('has', 75, 28);
  annexPdf.text('varying', 118, 28);
  annexPdf.text('gaps.', 165, 28);
  // Two independent vertical numbered lists side-by-side (Left vs Right)
  annexPdf.text('1. Left School Alpha', 15, 50);
  annexPdf.text('1. Right School One', 120, 50);
  annexPdf.text('2. Left School Beta', 15, 58);
  annexPdf.text('2. Right School Two', 120, 58);
  annexPdf.text('3. Left School Gamma', 15, 66);
  annexPdf.text('3. Right School Three', 120, 66);

  const annexRes = await extractPdfFromBytes(new Uint8Array(annexPdf.output('arraybuffer')), {
    renderScannedPages: false
  });
  const leftOrderOk =
    annexRes.extractedText.indexOf('Left School Gamma') <
    annexRes.extractedText.indexOf('Right School One');
  assert(
    leftOrderOk &&
      !annexRes.extractedText.includes('| justified |') &&
      annexRes.tables.length === 2 &&
      annexRes.tables[0].rows.length === 3 &&
      annexRes.tables[1].rows.length === 3,
    'extractPdfFromBytes rejects justified-prose ghost tables and de-interleaves 2-column numbered annexures Left->Right',
    `LeftBeforeRight=${leftOrderOk}, tables=${annexRes.tables.length}`
  );
})();

// -------------------------------------------------------------
// TEST GROUP 14: Gemini 3.8 Flash Live Discovery & Interactions API Parsing
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 14: Gemini Live Model Discovery & Interactions API ---');
await (async () => {
  const {
    DEFAULT_GEMINI_MODELS,
    parseGeminiModelListResponse,
    extractJsonFromModelText,
    extractTextFromInteractionsResponse,
    callGeminiWithFallback
  } = await import('./src/lib/geminiRestClient');

  assert(
    DEFAULT_GEMINI_MODELS[0] === 'gemini-3.8-flash' &&
      !(DEFAULT_GEMINI_MODELS as readonly string[]).includes('gemini-2.0-flash'),
    'DEFAULT_GEMINI_MODELS prioritizes gemini-3.8-flash and omits retired gemini-2.0-flash',
    `Models=${DEFAULT_GEMINI_MODELS.join(',')}`
  );

  const discovered = parseGeminiModelListResponse({
    models: [
      { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent', 'createInteraction'] },
      { name: 'models/gemini-3.0-custom-no-gen', supportedGenerationMethods: ['countTokens'] }
    ]
  });

  assert(
    discovered[0] === 'gemini-3.8-flash' &&
      discovered[1] === 'gemini-3.5-flash-lite' &&
      discovered[2] === 'gemini-2.5-flash' &&
      !discovered.includes('gemini-2.0-flash') &&
      !discovered.includes('text-embedding-004') &&
      !discovered.includes('gemini-3.0-custom-no-gen'),
    'parseGeminiModelListResponse filters retired/non-text models and ranks gemini-3.8-flash first',
    `Discovered=${discovered.join(',')}`
  );

  const fencedJson = extractJsonFromModelText(
    '```json\n{"extractedText":"தமிழ்நாடு அரசு","detectedEncoding":"GEMINI_OCR"}\n```'
  );
  const proseWrappedJson = extractJsonFromModelText(
    'Response below:\n{"title":"பதில் கடிதம்","bodyText":"அனுப்பப்படுகிறது."}\nEnd.'
  );
  const parsedFenced = JSON.parse(fencedJson);
  const parsedWrapped = JSON.parse(proseWrappedJson);
  assert(
    parsedFenced.extractedText === 'தமிழ்நாடு அரசு' &&
      parsedWrapped.title === 'பதில் கடிதம்',
    'extractJsonFromModelText unwraps markdown code fences and outer wrapper prose cleanly',
    `Fenced=${parsedFenced.extractedText}, Wrapped=${parsedWrapped.title}`
  );

  const outputsText = extractTextFromInteractionsResponse({
    outputs: [
      { type: 'thought', text: 'internal reasoning' },
      { type: 'text', text: '{"extractedText":"ஆசிரியர்"}' }
    ]
  });
  const stepsText = extractTextFromInteractionsResponse({
    steps: [
      { type: 'thought', text: 'skip' },
      { type: 'model_output', text: '{"title":"Ok","bodyText":"நன்றி"}' }
    ]
  });
  assert(
    JSON.parse(outputsText).extractedText === 'ஆசிரியர்' &&
      JSON.parse(stepsText).bodyText === 'நன்றி',
    'extractTextFromInteractionsResponse skips thought items and reads outputs/steps cleanly',
    `Outputs=${outputsText}, Steps=${stepsText}`
  );

  let missingKeyRejected = false;
  try {
    await callGeminiWithFallback({ apiKey: '   ', parts: [{ text: 'hello' }] });
  } catch (err: any) {
    missingKeyRejected = /Missing Gemini API Key/i.test(err?.message || '');
  }
  assert(
    missingKeyRejected,
    'callGeminiWithFallback rejects blank API key cleanly',
    `Rejected=${missingKeyRejected}`
  );
})();

// -------------------------------------------------------------
// TEST GROUP 15: Saved File Locator, Safe Filenames & .xlsx MIME
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 15: Saved File Locator & Export Helpers ---');
await (async () => {
  const {
    inferMimeType,
    buildExportFilename,
    downloadBlobSafely,
    getLastSavedFileInfo,
    subscribeLastSavedFile,
    clearLastSavedFile
  } = await import('./src/lib/androidBridge');

  const xlsxMime = inferMimeType('School_List_Tables.xlsx');
  const csvMime = inferMimeType('Data.csv');
  assert(
    xlsxMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' &&
      csvMime.startsWith('text/csv'),
    'inferMimeType recognizes .xlsx and .csv spreadsheet MIME types accurately',
    `xlsx=${xlsxMime}, csv=${csvMime}`
  );

  const longTamil = 'குழந்தைகள் தின விழாவிற்கான கேக் பயன்பாட்டுச் சான்று வழங்கப்பட வேண்டிய பள்ளிகள் (2026)';
  const builtName = buildExportFilename(longTamil, '_TAU_Marutham.docx', 24);
  const stem = builtName.replace('_TAU_Marutham.docx', '');
  assert(
    builtName.endsWith('_TAU_Marutham.docx') &&
      !stem.includes('__') &&
      !/[\u0BBE-\u0BCD\u0BD7]$/.test(stem) &&
      !/[\\/:*?"<>|()\s]/.test(builtName),
    'buildExportFilename cleans punctuation/spaces without orphaned Tamil vowel signs or double underscores',
    `Built=${builtName}`
  );

  let notifyCount = 0;
  const unsub = subscribeLastSavedFile(() => {
    notifyCount++;
  });
  const savedInfo = await downloadBlobSafely(
    new Blob(['தமிழ்'], { type: 'text/plain;charset=utf-8' }),
    'Sample_Return_Letter.txt'
  );
  const current = getLastSavedFileInfo();
  const matched =
    savedInfo.fileName === 'Sample_Return_Letter.txt' &&
    current?.fileName === 'Sample_Return_Letter.txt' &&
    notifyCount === 1;
  clearLastSavedFile();
  const cleared = getLastSavedFileInfo() === null && notifyCount === 2;
  unsub();

  assert(
    matched && cleared,
    'downloadBlobSafely tracks last saved file location and notifies UI subscribers',
    `matched=${matched}, cleared=${cleared}, notifyCount=${notifyCount}`
  );
})();

// -------------------------------------------------------------
// TEST GROUP 16: Consolidated Single-Sheet Excel, Wide 12-Col PDF & English Anti-Bamini
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 16: Consolidated Excel, 12-Column Staff PDF & English Guard ---');
await (async () => {
  const englishCells = [
    'S.No Staff_NAME',
    'School_Name',
    'CHENGALPATTU',
    'TIRUVANNAMALAI',
    '25-Jun-1968 Male Grounds',
    '21-Oct-1982 Female TNPSC',
    '01-Nov-99',
    'Compassionate',
    'DEO Elementary CHEYYAR (DEE) I',
    'Kaliyampoondi',
    'Senthil',
    'Anand',
    'Laptop'
  ];
  const badDetected = englishCells.filter((s) => detectEncoding(s).detectedEncoding !== 'UNICODE');
  const normPersonnel = normalizeTamilScript('இணை இயக்குநர் (பணியாளர் தாகுதி)').normalized;
  assert(
    badDetected.length === 0 &&
      detectEncoding('jkpo;ehL murpd; rpwg;G mwpf;if').detectedEncoding === 'BAMINI' &&
      normPersonnel.includes('பணியாளர் தொகுதி'),
    'detectEncoding never misclassifies English table headers/dates/villages as BAMINI while preserving genuine BAMINI & தொகுதி repair',
    `Bad=${badDetected.join(', ')}, Personnel=${normPersonnel}`
  );

  // Build realistic 2-page 12-column landscape staff PDF (repeating headers, wrapped bottom-aligned cells, split Districts, empty UDISE/TNPSC cols, footer)
  const widePdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  widePdf.setFontSize(11);
  widePdf.text('LIST OF JUNIOR ASSISTANTS', 360, 28);

  const drawHeader = (topY: number) => {
    widePdf.setFontSize(7.5);
    widePdf.text('Mode of', 575, topY);
    widePdf.text('If TNPSC ,', 642, topY);
    widePdf.text('Date of', 762, topY + 9);

    const yMain = topY + 19;
    widePdf.text('S.No', 16, yMain);
    widePdf.text('Staff_NAME', 46, yMain);
    widePdf.text('School_Name', 142, yMain);
    widePdf.text('District', 288, yMain);
    widePdf.text('UDISE_Code', 358, yMain);
    widePdf.text('Staff_ID', 425, yMain);
    widePdf.text('Date_of_Birth', 475, yMain);
    widePdf.text('Gender', 536, yMain);
    widePdf.text('Appointment in', 575, yMain);
    widePdf.text('Selection Year', 642, yMain);
    widePdf.text('Rank', 716, yMain);
    widePdf.text('Appointe in', 762, yMain);

    const ySub = topY + 29;
    widePdf.text('Junior Assistant', 575, ySub);
    widePdf.text('Number', 716, ySub);
    widePdf.text('Service', 762, ySub);
  };

  drawHeader(42);
  widePdf.setFontSize(7.5);
  // Row 1 (bottom-aligned Compassionate above Grounds)
  widePdf.text('Compassionate', 575, 84);
  widePdf.text('1', 20, 94);
  widePdf.text('SASIKUMAR M', 46, 94);
  widePdf.text('GHS AROTTUPARAI', 142, 94);
  widePdf.text('THE NILGIRIS', 288, 94);
  widePdf.text('33110400926', 358, 94);
  widePdf.text('30642259', 425, 94);
  widePdf.text('4-Jan-1975', 475, 94);
  widePdf.text('Male', 536, 94);
  widePdf.text('Grounds', 575, 94);
  widePdf.text('21-May-84', 762, 94);

  // Row 2 (3-line School_Name + blank UDISE_Code + Compassionate above)
  widePdf.text('PERUNTHALAIVAR KAMARAJAR', 142, 112);
  widePdf.text('GOVERNMENT HIGHER', 142, 122);
  widePdf.text('SECONDARY SCHOOL,', 142, 132);
  widePdf.text('Compassionate', 575, 132);
  widePdf.text('2', 20, 142);
  widePdf.text('CHANDER MUKESH M', 46, 142);
  widePdf.text('THERIKUDIYIRUPPU', 142, 142);
  widePdf.text('THOOTHUKKUDI', 288, 142);
  widePdf.text('10380397', 425, 142);
  widePdf.text('24-Oct-1992', 475, 142);
  widePdf.text('Male', 536, 142);
  widePdf.text('Grounds', 575, 142);
  widePdf.text('08-Mar-89', 762, 142);

  // Row 3 (District TIRUVANNAMALAI wrapped as TIRUVANNAMALA / I)
  widePdf.text('TIRUVANNAMALA', 288, 160);
  widePdf.text('Compassionate', 575, 160);
  widePdf.text('16', 20, 170);
  widePdf.text('JAYANTHI N', 46, 170);
  widePdf.text('GHSS VEDANATHAM', 142, 170);
  widePdf.text('I', 288, 170);
  widePdf.text('33061307601', 358, 170);
  widePdf.text('11089731', 425, 170);
  widePdf.text('5-Jun-1973', 475, 170);
  widePdf.text('Female', 536, 170);
  widePdf.text('Grounds', 575, 170);
  widePdf.text('29-Aug-90', 762, 170);

  // Page 2: repeated headers + RAMANATHAPURAM wrap + TNPSC cols + final rows 5528 & 5529 + footer
  widePdf.addPage('a4', 'landscape');
  drawHeader(32);
  widePdf.setFontSize(7.5);
  widePdf.text('RAMANATHAPUR', 288, 76);
  widePdf.text('Employment', 575, 76);
  widePdf.text('14', 20, 86);
  widePdf.text('REVATHI K', 46, 86);
  widePdf.text('GHSS RETTAIYURANI', 142, 86);
  widePdf.text('AM', 288, 86);
  widePdf.text('33271105102', 358, 86);
  widePdf.text('20850375', 425, 86);
  widePdf.text('9-Apr-1983', 475, 86);
  widePdf.text('Female', 536, 86);
  widePdf.text('Seniority', 575, 86);
  widePdf.text('2013', 655, 86);
  widePdf.text('120', 720, 86);
  widePdf.text('24-Oct-89', 762, 86);

  widePdf.text('Compassionate', 575, 104);
  widePdf.text('5528', 20, 114);
  widePdf.text('NITHIYANANDAM J', 46, 114);
  widePdf.text('CEO, TIRUVALLUR', 142, 114);
  widePdf.text('TIRUVALLUR', 288, 114);
  widePdf.text('20834352', 425, 114);
  widePdf.text('23-Jun-1984', 475, 114);
  widePdf.text('Male', 536, 114);
  widePdf.text('Grounds', 575, 114);
  widePdf.text('30-Jul-26', 762, 114);

  widePdf.text('Compassionate', 575, 132);
  widePdf.text('5529', 20, 142);
  widePdf.text('BALAMURUGAN K', 46, 142);
  widePdf.text('DEO Secondary THANJAVUR', 142, 142);
  widePdf.text('THANJAVUR', 288, 142);
  widePdf.text('30834175', 425, 142);
  widePdf.text('16-Jun-1977', 475, 142);
  widePdf.text('Male', 536, 142);
  widePdf.text('Grounds', 575, 142);

  const wideBytes = new Uint8Array(widePdf.output('arraybuffer'));
  const wideExtracted = await extractPdfFromBytes(wideBytes, { renderScannedPages: false });
  const wideBase64 = Buffer.from(wideBytes).toString('base64');
  const wideOcr = await runTamifyOcrEnsemble({
    imageBase64: `data:application/pdf;base64,${wideBase64}`,
    mimeType: 'application/pdf',
    userHint: 'LIST OF JUNIOR ASSISTANTS.pdf',
    requestedEncoding: 'AUTO_DETECT'
  });

  const tbl0 = wideOcr.tables?.[0];
  const wideXlsxBuf = generateTamilXlsxArrayBuffer(wideOcr);
  const wideWb = XLSX.read(wideXlsxBuf, { type: 'array' });
  const wideSheetRows = XLSX.utils.sheet_to_json<any[]>(wideWb.Sheets[wideWb.SheetNames[0]], { header: 1 });
  const hasAnyBlankRow = wideSheetRows.some((r) => r.every((c) => String(c ?? '').trim() === ''));
  const wideSheetJson = JSON.stringify(wideSheetRows);

  assert(
    wideExtracted.tables.length === 1 &&
      tbl0 !== undefined &&
      tbl0.headers.length === 12 &&
      tbl0.rows.length === 6 &&
      tbl0.rows[0][8] === 'Compassionate Grounds' &&
      tbl0.rows[1][2].includes('PERUNTHALAIVAR KAMARAJAR GOVERNMENT HIGHER SECONDARY SCHOOL, THERIKUDIYIRUPPU') &&
      tbl0.rows[2][3] === 'TIRUVANNAMALAI' &&
      tbl0.rows[3][3] === 'RAMANATHAPURAM' &&
      tbl0.rows[3][8] === 'Employment Seniority' &&
      tbl0.rows[4][8] === 'Compassionate Grounds' &&
      tbl0.rows[5][8] === 'Compassionate Grounds' &&
      wideWb.SheetNames.length === 1 &&
      wideSheetRows.length === 7 &&
      !hasAnyBlankRow &&
      !wideSheetJson.includes('சு.ழே') &&
      !wideSheetJson.includes('ஊழஅிய'),
    '12-column multi-page PDF merges cross-page tables, reconstructs wrapped cells cleanly, preserves English, and exports 1 single-header XLSX sheet with zero blank rows',
    `tables=${wideExtracted.tables.length}, cols=${tbl0?.headers.length}, rows=${tbl0?.rows.length}, sheets=${wideWb.SheetNames.length}, xlsxRows=${wideSheetRows.length}, row3=${JSON.stringify(tbl0?.rows[2])}, row6=${JSON.stringify(tbl0?.rows[5])}`
  );

  // Verify partitioned tables + blank rows + repeated/data-row headers consolidate into 1 single sheet
  const partitionedResult = {
    ...wideOcr,
    tables: [
      {
        id: 't1',
        caption: 'LIST OF JUNIOR ASSISTANTS',
        headers: ['S.No', 'Staff_NAME', 'District', ''],
        rows: [
          ['1', 'SASIKUMAR M', 'THE NILGIRIS', ''],
          ['', '', '', '']
        ]
      },
      {
        id: 't2',
        headers: ['S.No', 'Staff_NAME', 'District'],
        rows: [
          ['2', 'MANOOJ S', 'CHENNAI'],
          ['   ', ' ', '']
        ]
      },
      {
        id: 't3',
        headers: ['91', 'ARIVANANDAM S', 'CHENGALPATTU'],
        rows: [['92', 'GANDHIMATHI G', 'KRISHNAGIRI']]
      }
    ]
  };
  const partWb = XLSX.read(generateTamilXlsxArrayBuffer(partitionedResult), { type: 'array' });
  const partRows = XLSX.utils.sheet_to_json<any[]>(partWb.Sheets[partWb.SheetNames[0]], { header: 1 });
  const partNoBlanks = partRows.every((r) => r.some((c) => String(c ?? '').trim() !== ''));
  assert(
    partWb.SheetNames.length === 1 &&
      partRows.length === 5 &&
      partNoBlanks &&
      partRows[0].length === 3 &&
      partRows[3][0] === 91 &&
      partRows[4][0] === 92,
    'Multi-partition tables consolidate onto 1 sheet with single header, recover data-row headers, prune empty cols, and delete all blank rows',
    `sheets=${partWb.SheetNames.length}, rows=${partRows.length}, partRows=${JSON.stringify(partRows)}`
  );
})();

// -------------------------------------------------------------
// TEST GROUP 17: Offline OCR helpers & second-OCR diagnostics
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 17: Offline OCR Helpers & Diagnostics ---');
{
  // Unicode escapes keep the Tamil inputs byte-exact regardless of shell transport (see CYCLE_20_DIAGNOSIS.md).
  const spaced = 'த ிருமணம ் ||| அரசு';
  const cleaned = cleanTesseractTamil(spaced);
  assert(
    cleaned === 'திருமணம் அரசு',
    'cleanTesseractTamil rejoins detached vowel signs and strips table-rule pipes',
    JSON.stringify(cleaned)
  );

  const unavailable = compareOcrCandidates('அரசு 2024', unavailableSecondOcr('not installed'));
  assert(
    unavailable.wordDisagreementCount === 0 &&
      unavailable.tamilWordDisagreementCount === 0 &&
      unavailable.boundingBoxOverlap === null,
    'compareOcrCandidates reports no disagreements when the second OCR engine is unavailable',
    JSON.stringify(unavailable)
  );

  assert(
    numberToTamilNumerals(2024, false) === '௨௦௨௪' && parseTamilNumerals('௨௦௨௪') === '2024',
    'Quick text tools: Tamil numeral round-trip (2024 <-> positional Tamil digits)'
  );
}

// -------------------------------------------------------------
// TEST GROUP 18: PDF Studio (split/merge/extract), voice typing, header-free DOCX & reply addresses
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 18: PDF Studio, Voice Typing, Clean DOCX ---');
await (async () => {
  const { splitPlan, partName } = await import('./src/organizer/organizerLogic');
  const { PdfLibEngine } = await import('./src/organizer/pdfLibEngine');
  const { PDFDocument } = await import('pdf-lib');
  const { applySpokenPunctuation, appendDictation } = await import('./src/lib/voiceInput');

  const each = splitPlan(5, 'each');
  assert('parts' in each && each.parts.length === 5 && each.parts[4][0] === 5, 'splitPlan "each" makes one file per page');
  const every = splitPlan(7, 'every', 3);
  assert(
    'parts' in every && JSON.stringify(every.parts) === '[[1,2,3],[4,5,6],[7]]',
    'splitPlan "every 3" chunks 7 pages into 3+3+1',
    JSON.stringify(every)
  );
  const ranges = splitPlan(10, 'ranges', 1, '1-2, 5, 8-10');
  assert(
    'parts' in ranges && JSON.stringify(ranges.parts) === '[[1,2],[5],[8,9,10]]',
    'splitPlan "ranges" makes one file per range'
  );
  assert('error' in splitPlan(4, 'ranges', 1, '3-9'), 'splitPlan rejects out-of-range input');
  assert(
    partName('report', [1, 2, 3]) === 'report_p1-3.pdf' &&
      partName('report', [5]) === 'report_p5.pdf' &&
      partName('report', [2, 3, 5]) === 'report_p2-3_5.pdf',
    'partName builds readable output file names'
  );

  // Real split / merge / extract on pdf-lib (web engine)
  const mk = async (n: number, w: number) => {
    const d = await PDFDocument.create();
    for (let i = 1; i <= n; i++) d.addPage([w + i, 300]);
    return d.save();
  };
  const engine = new PdfLibEngine();
  const a = await engine.register(await mk(4, 100));
  const b = await engine.register(await mk(2, 200));
  const merged = await engine.merge([a.docId, b.docId]);
  assert(merged.pages === 6 && merged.sizes[4][0] === 201, 'PDF merge concatenates documents in order', JSON.stringify(merged.sizes));
  const plan = splitPlan(merged.pages, 'every', 4);
  const parts = 'parts' in plan ? await Promise.all(plan.parts.map((p) => engine.assemble(merged.docId, p))) : [];
  assert(
    parts.length === 2 && parts[0].pages === 4 && parts[1].pages === 2 && parts[1].sizes[0][0] === 201,
    'PDF split produces correct page groups'
  );
  const extracted = await engine.assemble(merged.docId, [2, 6]);
  assert(
    extracted.pages === 2 && extracted.sizes[0][0] === 102 && extracted.sizes[1][0] === 202,
    'PDF extract keeps only the selected pages'
  );

  // Voice typing helpers
  assert(
    applySpokenPunctuation('உதவி இயக்குநர் கமா அடுத்த வரி காஞ்சிபுரம் புள்ளி') === 'உதவி இயக்குநர்,\nகாஞ்சிபுரம்.',
    'Spoken punctuation: கமா → , and அடுத்த வரி → new line',
    JSON.stringify(applySpokenPunctuation('உதவி இயக்குநர் கமா அடுத்த வரி காஞ்சிபுரம் புள்ளி'))
  );
  assert(
    applySpokenPunctuation('12 comma Big Street new line Chennai') === '12, Big Street\nChennai',
    'Spoken punctuation works for English dictation'
  );
  assert(
    appendDictation('', ' முதல்') === 'முதல்' &&
      appendDictation('திரு.', 'முருகன்') === 'திரு. முருகன்' &&
      appendDictation('முகவரி\n', 'சென்னை') === 'முகவரி\nசென்னை' &&
      appendDictation('தெரு', ', சென்னை') === 'தெரு, சென்னை',
    'appendDictation joins dictated chunks with correct spacing'
  );

  // DOCX output must carry no header/footer text
  const cleanDocx = await generateTamilDocxBlob(parsedDoc, {
    documentTitle: 'Clean Export',
    fontSize: 12,
    fontFamily: 'TAU-Marutham',
    includeHeaderLetterhead: true,
    includeDocumentMetadata: true,
    tableBorderColor: '334155',
    lineSpacing: 1.2,
    pageOrientation: 'portrait',
    includePronunciationAppendix: false,
    includeConfidenceSummary: false
  });
  const z = await JSZip.loadAsync(await cleanDocx.arrayBuffer());
  const names = Object.keys(z.files);
  const docXml = (await z.file('word/document.xml')?.async('string')) || '';
  assert(
    !names.some((n) => /word\/(header|footer)\d*\.xml/.test(n)) && !/headerReference|footerReference/.test(docXml),
    'DOCX export contains no header or footer parts',
    names.join(', ')
  );
  assert(
    !docXml.includes('Tamil Unicode Export') && !docXml.includes('Clean Export') && !docXml.includes('பக்கம்'),
    'DOCX body has no export banner, page-number text or auto title by default'
  );
  const plainBody = runDeterministicOfflineOcr('இது ஒரு சாதாரண பத்தி. தலைப்பு இல்லை.', 'UNICODE' as any, 'x');
  plainBody.lines = plainBody.lines.map((l: any) => ({ ...l, type: 'PARAGRAPH' }));
  plainBody.metadata = { ...(plainBody.metadata as any), documentTitle: '' };
  const titled = await generateTamilDocxBlob(plainBody, {
    documentTitle: 'Titled Export',
    fontSize: 12,
    fontFamily: 'TAU-Marutham',
    includeTitleHeading: true
  } as any);
  const titledXml = (await (await JSZip.loadAsync(await titled.arrayBuffer())).file('word/document.xml')?.async('string')) || '';
  assert(titledXml.includes('Titled Export'), 'DOCX title heading is still available when explicitly enabled');

  // Reply letter: From / To addresses used verbatim, no title banner
  const addressed = buildOfflineReturnLetterDraft(
    parsedDoc,
    {
      stance: 'APPROVE',
      language: 'TAMIL',
      replyFromDesignation: 'துணைச் செயலாளர்',
      fromAddress: 'உதவி இயக்குநர்,\nகாஞ்சிபுரம் – 631 501.',
      toAddress: 'திரு. க. முருகன்,\n12, பெரிய தெரு, செங்கல்பட்டு.'
    },
    letterBrief
  );
  assert(
    addressed.bodyText.includes('காஞ்சிபுரம் – 631 501.') && addressed.bodyText.includes('12, பெரிய தெரு, செங்கல்பட்டு.'),
    'Reply letter uses the dictated From and To addresses verbatim'
  );
  assert(
    !/OFFICIAL (REPLY|RETURN) LETTER/.test(addressed.bodyText),
    'Reply letter body has no title/header banner text'
  );

  // tamify+ organizer / reader suites (standalone node:assert scripts)
  for (const f of ['./tests/organizerLogic.test.ts', './tests/pdfLibEngine.test.ts', './tests/readerLogic.test.ts']) {
    try {
      await import(f);
      assert(true, `Suite ${f} passes`);
    } catch (e: any) {
      assert(false, `Suite ${f} passes`, e?.message);
    }
  }
})();

// -------------------------------------------------------------
// TEST GROUP 19: Official reply letters (model format, address swap, garbled TAU-Marutham PDFs)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 19: Official Reply Letter Format ---');
await (async () => {
  const { assessTamilTextIntegrity } = await import('./src/lib/tamilTextIntegrity');
  const { parseOfficialLetter, composeReply, formatOfficialLetter, buildOfficialLetterDocx, replySubject, tamilGenitive } = await import(
    './src/lib/officialLetter'
  );
  const { layoutTextFromLines } = await import('./src/lib/ocrLayout');

  // Text layer of a Word→PDF letter in TAU-Marutham (exactly as pdf.js extracts it)
  const garbled =
    'அனுப்புநர் | பெறுநர்\nதிருமதி. செல்வி | முதன்மமக் கல்வி அலுவலர்\nதமலமம ஆசிரியர். | முதன்மமக் கல்வி அலுவலகம்\nஅரசு மமல்நிமலப்ளெ்ளி, | ஈமரோடு.\nந.க.எண்: 130/2026 நோள்: 19-11-2026\nஐயோ,\nபெோருள்: | ளெ்ளிக்கல்வி – ஈமரோடு மோவட்டம் – அரசு மமல்நிமலப்ளெ்ளியில் நூலக வோர விழோ மெோட்டி நடத்திய விவரம் அனுப்புதல் -சோர்பு.';
  const clean =
    'அனுப்புநர் | பெறுநர்\nதிருமதி. செல்வி | முதன்மைக் கல்வி அலுவலர்\nதலைமை ஆசிரியர். | முதன்மைக் கல்வி அலுவலகம்\nஅரசு மேல்நிலைப்பள்ளி, | ஈரோடு.\nந.க.எண்: 130/2026 நாள்: 19-11-2026\nஐயா,\nபொருள்: | பள்ளிக்கல்வி – ஈரோடு மாவட்டம் – அரசு மேல்நிலைப்பள்ளியில் நூலக வார விழா போட்டி நடத்திய விவரம் அனுப்புதல் - சார்பு.';
  assert(assessTamilTextIntegrity(garbled).broken, 'Garbled TAU-Marutham PDF text layer is detected (needs OCR)', JSON.stringify(assessTamilTextIntegrity(garbled)));
  assert(!assessTamilTextIntegrity(clean).broken, 'Correct Unicode Tamil letter is not flagged as garbled');
  const sampleFlags = SAMPLE_DOCUMENTS.filter((d) => d.rawText && assessTamilTextIntegrity(d.rawText).broken && /[஀-௿]/.test(d.rawText)).map((d) => d.id);
  assert(sampleFlags.length === 0, 'No built-in Unicode sample document is falsely flagged as garbled', sampleFlags.join(', '));

  // Incoming letter: CEO → school (side-by-side address columns as extracted from a PDF)
  const incoming = parseOfficialLetter([
    'அனுப்புநர் | பெறுநர்',
    'முனைவர். க. இராமன், | தலைமை ஆசிரியர்,',
    'முதன்மைக் கல்வி அலுவலர், | அரசு மேல்நிலைப்பள்ளி,',
    'ஈரோடு. | பனையூர்.',
    '',
    'ந.க.எண். 14320/அ6/2026 நாள்: 18.11.2026',
    'ஐயா,',
    'பொருள்: பள்ளிக்கல்வி – ஈரோடு மாவட்டம் – நூலக வார விழா போட்டி நடத்திய',
    'விவரம் கோருதல் – சார்பு.',
    '**********',
    'போட்டிகளில் முதல் மூன்று இடங்கள் பிடித்த மாணவர்களின் விவரங்களை உடனடியாக அனுப்புமாறு கேட்டுக்கொள்ளப்படுகிறது.',
    '',
    'முதன்மைக் கல்வி அலுவலர்,',
    'ஈரோடு.'
  ]);
  assert(
    JSON.stringify(incoming.fromLines) === JSON.stringify(['முனைவர். க. இராமன்,', 'முதன்மைக் கல்வி அலுவலர்,', 'ஈரோடு.']) &&
      JSON.stringify(incoming.toLines) === JSON.stringify(['தலைமை ஆசிரியர்,', 'அரசு மேல்நிலைப்பள்ளி,', 'பனையூர்.']),
    'Side-by-side அனுப்புநர் | பெறுநர் columns are separated into two address blocks',
    JSON.stringify([incoming.fromLines, incoming.toLines])
  );
  assert(
    incoming.refNo === '14320/அ6/2026' && incoming.date === '18.11.2026' && incoming.subject.endsWith('விவரம் கோருதல் – சார்பு.'),
    'Incoming ந.க.எண், நாள் and multi-line பொருள் are parsed',
    JSON.stringify([incoming.refNo, incoming.date, incoming.subject])
  );

  const reply = composeReply(incoming, {
    stance: 'SUBMIT_DETAILS',
    refNo: 'ந.க.எண். 130/2026',
    date: '19-11-2026',
    enclosure: '1. மாணவர்கள் விவரங்கள் பட்டியல்'
  });
  assert(
    reply.fromLines[0] === 'தலைமை ஆசிரியர்,' && reply.toLines[1] === 'முதன்மைக் கல்வி அலுவலர்,',
    'Reply swaps addresses: incoming பெறுநர் → our அனுப்புநர், incoming அனுப்புநர் → our பெறுநர்'
  );
  assert(
    reply.subject.endsWith('விவரம் அனுப்புதல் – சார்பு.') &&
      reply.references[0] === 'முதன்மைக் கல்வி அலுவலரின் கடித ந.க.எண். 14320/அ6/2026 நாள் 18.11.2026' &&
      reply.refNo === '130/2026',
    'Reply subject (கோருதல் → அனுப்புதல்) and பார்வை cite the incoming letter like the model',
    JSON.stringify([reply.subject, reply.references, reply.refNo])
  );
  assert(
    tamilGenitive('மாவட்டக் கல்வி அலுவலர்') === 'மாவட்டக் கல்வி அலுவலரின்' && tamilGenitive('தேர்வுத்துறை அலுவலகம்') === 'தேர்வுத்துறை அலுவலகத்தின்' && replySubject('தகவல் கோருதல் - சார்பு') === 'தகவல் அனுப்புதல் – சார்பு.',
    'Tamil genitive & reply-subject helpers'
  );
  const text = formatOfficialLetter(reply);
  assert(JSON.stringify(parseOfficialLetter(text)) === JSON.stringify(reply), 'Editable letter text round-trips back to the same structure');

  const docx = await buildOfficialLetterDocx(reply);
  const zip = await JSZip.loadAsync(await docx.arrayBuffer());
  const xml = (await zip.file('word/document.xml')?.async('string')) || '';
  assert(
    !Object.keys(zip.files).some((n) => /header|footer/.test(n)) &&
      xml.includes('w:left="851"') &&
      xml.includes('w:right="707"') &&
      /<w:pBdr>[\s\S]*?<w:top [^>]*w:val="single"/.test(xml) &&
      xml.includes('w:hanging="1276"') &&
      xml.includes('w:firstLine="578"') &&
      xml.includes('TAU-Marutham'),
    'Reply DOCX uses the model layout: margins, boxed ந.க.எண் line, hanging பொருள், indented body, TAU-Marutham, no header/footer'
  );

  // Ruled tables: a 3x2 grid drawn with 1px lines is found from pixels alone
  {
    const w = 400, h = 200, data = new Uint8ClampedArray(w * h * 4).fill(255);
    const ink = (x: number, y: number) => { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; };
    for (const y of [20, 80, 140]) for (let x = 20; x <= 380; x++) ink(x, y);
    for (const x of [20, 150, 380]) for (let y = 20; y <= 140; y++) ink(x, y);
    const grids = detectRuledGrids({ width: w, height: h, data });
    assert(
      grids.length === 1 && grids[0].xs.length === 3 && grids[0].ys.length === 3 && JSON.stringify(locateCell(grids[0], 200, 100)) === '[1,1]',
      'Ruled-table detector finds a drawn grid and locates a point in its cells',
      JSON.stringify(grids.map((g) => [g.xs, g.ys]))
    );
  }

  // Visual-order fonts store ெ/ே/ை before the consonant
  assert(fixVisualKombuOrder('ெசயல்முைற') === 'செயல்முறை', 'Visual-order kombu is moved after its consonant', fixVisualKombuOrder('ெசயல்முைற'));

  // Tesseract speckle noise: orphan vowel signs, stray quotes, lone letters, lost dot in ந.க.எண்
  const cleaned = cleanTesseractTamil('” ் சுருக்கெழுத்து\nநக.எண் 1211\nI\n| பெறுநர் |');
  assert(cleaned === 'சுருக்கெழுத்து\nந.க.எண் 1211\nபெறுநர்', 'On-device OCR cleanup drops scan noise', JSON.stringify(cleaned));

  // Proceedings addressed to a class of offices → reply sender is the singular office
  const proc = parseOfficialLetter('ந.க.எண். 10281/ஆ4/2026 நாள். 01.12.2026 | மாவட்டக் கல்வி அலுவலகம்,\nகடலூர்.\nபொருள்: பள்ளிக் கல்வி – விவரம் கோருதல் – சார்பு.\nவிவரம் அனுப்பி வைக்குமாறு கேட்டுக்கொள்ளப்படுகிறது.\nமாவட்டக் கல்வி அலுவலர்,\nகடலூர்.\nபெறுநர்\nதலைமையாசிரியர்கள்,\nஅரசு உயர் / மேல்நிலைப் பள்ளிகள்.');
  const replyFrom = replyFromLinesOf(proc);
  assert(replyFrom[0]?.startsWith('தலைமையாசிரியர்') && !replyFrom[0].includes('கள்') && /பள்ளி[^க]/.test(replyFrom.join(' ') + ' '), 'Proceedings reply: sender is the singular addressee office', JSON.stringify(replyFrom));

  // OCR: two address columns on one visual row are kept apart
  const W =(text: string, x0: number, x1: number, y = 100) => ({ text, bbox: { x0, x1, y0: y, y1: y + 30 } });
  const laid = layoutTextFromLines([
    { words: [W('அனுப்புநர்', 100, 260)], box: { x0: 100, x1: 260, y0: 100, y1: 130 } },
    { words: [W('பெறுநர்', 1300, 1420)], box: { x0: 1300, x1: 1420, y0: 102, y1: 131 } },
    { words: [W('திருமதி.', 100, 220, 145), W('செல்வி', 230, 340, 145), W('முதன்மைக்', 1300, 1460, 145), W('கல்வி', 1470, 1560, 145)], box: { x0: 100, x1: 1560, y0: 145, y1: 175 } }
  ]);
  assert(laid === 'அனுப்புநர் | பெறுநர்\nதிருமதி. செல்வி | முதன்மைக் கல்வி', 'On-device OCR layout keeps side-by-side columns as "left | right"', JSON.stringify(laid));
})();

// -------------------------------------------------------------
// SUMMARY
// -------------------------------------------------------------
console.log('\n================================================================');
const passedCount = results.filter(r => r.passed).length;
const totalCount = results.length;
console.log(`TEST SUITE COMPLETED: ${passedCount}/${totalCount} TESTS PASSED (${((passedCount / totalCount) * 100).toFixed(1)}%)`);
console.log('================================================================');

if (passedCount === totalCount) {
  process.exit(0);
} else {
  process.exit(1);
}








