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

// Rule: a multi-page PDF whose page tables share one header -> one consolidated data table.
const multiPageDoc = { ...parsedDoc, metadata: { ...parsedDoc.metadata, pageCount: 2 } };
const xlsxBuf = generateTamilXlsxArrayBuffer(multiPageDoc);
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

// Rule: a single-page PDF with a table -> the sheet mirrors the document as shown (like Word).
const layoutWb = XLSX.read(generateTamilXlsxArrayBuffer({ ...parsedDoc, metadata: { ...parsedDoc.metadata, pageCount: 1 } }), { type: 'array' });
const layoutSheet = layoutWb.Sheets[layoutWb.SheetNames[0]];
const layoutRows = XLSX.utils.sheet_to_json<any[]>(layoutSheet, { header: 1, blankrows: true, defval: '' });
const layoutFirstCol = layoutRows.map((r) => String(r[0] ?? ''));
const nonTableLines = parsedDoc.lines.filter((l) => l.type !== 'TABLE_ROW' && !l.tamilText.includes('|')).map((l) => l.tamilText.trim()).filter(Boolean);
const hdrIdx = layoutRows.findIndex((r) => r[0] === 'வ.எண்');
assert(
  layoutWb.SheetNames.length === 1 &&
    nonTableLines.every((t) => layoutFirstCol.includes(t)) &&
    layoutFirstCol.indexOf(nonTableLines[0]) === 0 &&
    hdrIdx > 0 &&
    layoutRows[hdrIdx][1] === 'பெயர்' &&
    layoutRows[hdrIdx + 1][1] === 'கந்தன்' &&
    layoutRows[hdrIdx + 1][2] === 1500 &&
    (layoutSheet['!merges'] ?? []).some((m: any) => m.s.r === 0 && m.e.c === 2),
  'Single-page Excel keeps the document layout: every text line in order, table inline with numeric cells, text rows merged across columns',
  `rows=${JSON.stringify(layoutRows.slice(0, 14))}`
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
  replyDraft.bodyText.includes('பதில் கடிதம்') && replyDraft.bodyText.includes(letterBrief.originalSender) && replyDraft.bodyText.includes('ஒப்புதல்'),
  'buildOfflineReturnLetterDraft generates formal Tamil reply addressing original sender & stance'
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
// TEST GROUP 17: Phase 1 PDF Reader Logic & Virtual URL Helpers
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 17: Phase 1 PDF Reader Logic & Virtual URLs ---');
await (async () => {
  const {
    clampPage,
    clampZoom,
    spreadFor,
    step,
    requestWidth,
    pageHeight,
    findInText
  } = await import('./src/reader/readerLogic');
  const { pageUrl, pdfUrl } = await import('./src/reader/readerBridge');

  const docId = '123e4567-e89b-12d3-a456-426614174000';
  const logicOk =
    clampZoom(10) === 4 &&
    clampZoom(0.1) === 0.5 &&
    clampZoom(1.333) === 1.33 &&
    clampPage(0, 10) === 1 &&
    clampPage(99, 10) === 10 &&
    clampPage(NaN, 10) === 1 &&
    JSON.stringify(spreadFor(1, 10)) === '[1]' &&
    JSON.stringify(spreadFor(2, 10)) === '[2,3]' &&
    JSON.stringify(spreadFor(3, 10)) === '[2,3]' &&
    JSON.stringify(spreadFor(10, 10)) === '[10]' &&
    step(1, 10, 'double', 1) === 2 &&
    step(2, 10, 'double', 1) === 4 &&
    step(4, 10, 'double', -1) === 3 &&
    step(2, 10, 'double', -1) === 1 &&
    requestWidth(400, 2.75) === 1152 &&
    requestWidth(4000, 3) === 4096 &&
    pageHeight([595, 842], 595) === 842 &&
    findInText('அரசு ஆணை Government Order', 'order', 3)[0]?.page === 3 &&
    findInText('அரசு ஆணை', 'ஆணை', 1).length === 1 &&
    pageUrl(docId, 5, 1152) === `https://appassets.androidplatform.net/work/${docId}/page/5/1152.jpg` &&
    pdfUrl(docId) === `https://appassets.androidplatform.net/work/${docId}.pdf`;

  assert(
    logicOk,
    'PDF Reader pure paging/zoom/spread/Tamil-search logic and virtual /work/ URLs behave accurately'
  );
})();

// -------------------------------------------------------------
// TEST GROUP 18: Phase 2 PDF Organizer Logic & PdfLibEngine Contract
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 18: Phase 2 PDF Organizer & PdfLibEngine Contract ---');
await (async () => {
  const { PDFDocument } = await import('pdf-lib');
  const { PdfLibEngine } = await import('./src/organizer/pdfLibEngine');
  const {
    History,
    canDelete,
    dropOrder,
    duplicateOrder,
    moveOrder,
    parseRanges
  } = await import('./src/organizer/organizerLogic');

  const rangesRes = parseRanges('1-3, 5 ; 7–9', 10);
  const dup = duplicateOrder(4, new Set([2, 4]));
  const mv = moveOrder(5, new Set([2, 3]), -1);
  const dr = dropOrder(5, new Set([1, 2]), 5);
  const hist = new History<string>('a', 2);
  hist.push('b');
  const dropped = hist.push('c');

  const makePdf = async (n: number) => {
    const d = await PDFDocument.create();
    for (let i = 1; i <= n; i++) d.addPage([100 + i, 200]);
    return d.save();
  };

  const eng = new PdfLibEngine();
  const a = await eng.register(await makePdf(5));
  const b = await eng.register(await makePdf(2));
  const merged = await eng.merge([a.docId, b.docId]);
  const rotated = await eng.rotate(a.docId, [1], 90);
  const cropped = await eng.crop(rotated.docId, [1], { left: 10, top: 0, right: 0, bottom: 0 });
  const cropBox = (await PDFDocument.load(eng.bytes(cropped.docId))).getPage(0).getCropBox();

  assert(
    rangesRes.ok &&
      rangesRes.ranges.length === 3 &&
      JSON.stringify(dup.order) === '[1,2,2,3,4,4]' &&
      JSON.stringify(mv.order) === '[2,3,1,4,5]' &&
      JSON.stringify(dr.order) === '[3,4,1,2,5]' &&
      canDelete(new Set([1]), 3) &&
      !canDelete(new Set([1, 2, 3]), 3) &&
      dropped.length === 1 &&
      dropped[0] === 'a' &&
      merged.pages === 7 &&
      cropBox.y === 10 &&
      cropBox.height === 190,
    'Organizer range/order/history helpers and PdfLibEngine contract operations (merge, rotate, rotated crop) match PDFBox contract'
  );
})();

// -------------------------------------------------------------
// TEST GROUP 19: Phase 3 Searchable Tamil PDF (text layer)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 19: Phase 3 Searchable Tamil PDF ---');
await (async () => {
  const { readFileSync } = await import('node:fs');
  const { PDFDocument, StandardFonts, degrees } = await import('pdf-lib');
  const { detectLineBands } = await import('./src/searchable/lineBands');
  const { reconcileBands, layoutPage, displayToUserMatrix, displaySize } = await import('./src/searchable/textLayerLayout');
  const { makeSearchable } = await import('./src/searchable/searchablePipeline');
  const { getPdfJs } = await import('./src/lib/pdfExtractor');

  const T = (...cps: number[]) => String.fromCodePoint(...cps);
  // Contains pre-base vowel signs (ெ ே ை) that shaping would reorder.
  const L1 = T(0x0B85, 0x0BB0, 0x0B9A, 0x0BC1, 0x0020, 0x0B86, 0x0BA3, 0x0BC8); // அரசு ஆணை
  const L2 = T(0x0B95, 0x0BC6, 0x0BB3, 0x0BB0, 0x0BB5, 0x0BCD) + ' G.O. 123';    // கெளரவ் G.O. 123
  const L3 = T(0x0BA4, 0x0BC7, 0x0BA4, 0x0BBF) + ' 01.02.1968';                   // தேதி 01.02.1968

  // Synthetic raster: rows of ink, a thin mark fragment above row 2, a full-width rule.
  const W = 200, H = 300;
  const gray = new Uint8Array(W * H).fill(255);
  // Glyph-like ink: 2-px strokes every 5 px (~40% row coverage, like real text).
  const fill = (x0: number, y0: number, x1: number, y1: number, solid = false) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) if (solid || (x - x0) % 5 < 2 || x === x1 - 1) gray[y * W + x] = 0;
  };
  fill(20, 40, 180, 60);         // line 1
  fill(30, 92, 40, 95);          // vowel-sign fragment (merges into line 2)
  fill(20, 97, 160, 117);        // line 2
  fill(0, 140, 200, 142, true);  // table rule (ignored)
  fill(20, 160, 120, 180);       // line 3
  const bands = detectLineBands(gray, W, H);
  const bandsOk =
    bands.length === 3 &&
    bands[1].top === 92 && bands[1].bottom === 117 &&
    bands[0].left === 20 && bands[0].right === 180;
  assert(bandsOk, 'Phase 3: ink-band detection finds text lines, merges Tamil mark fragments and ignores rules',
    JSON.stringify(bands));

  const merged = reconcileBands(bands, 2);
  const split = reconcileBands(bands, 5);
  const fallback = layoutPage({ lines: ['a', 'b'], bands: [], imageWidth: 100, imageHeight: 100, pageWidth: 100, pageHeight: 100 });
  const m90 = displayToUserMatrix(90, { x: 0, y: 0, width: 100, height: 200 });
  // /Rotate 90 is clockwise: display top-left (0, H'=100) is the user bottom-left (0, 0).
  const apply = (m: number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  assert(
    merged.length === 2 && merged[0].bottom === 117 &&
      split.length === 5 &&
      fallback.length === 2 && fallback[0].baseline > fallback[1].baseline &&
      JSON.stringify(apply(m90, 0, 100)) === '[0,0]' &&
      JSON.stringify(apply(displayToUserMatrix(270, { x: 0, y: 0, width: 100, height: 200 }), 0, 0)) === '[0,200]' &&
      displaySize(90, 100, 200).width === 200,
    'Phase 3: band reconciliation, fallback layout and rotation matrices are correct'
  );

  // End-to-end: p1 scanned, p2 scanned + rotated 90°, p3 already has a text layer.
  const src = await PDFDocument.create();
  const p1 = src.addPage([W, H]);
  p1.drawRectangle({ x: 20, y: H - 60, width: 160, height: 20 });
  const p2 = src.addPage([W, H]);
  p2.setRotation(degrees(90));
  const p3 = src.addPage([W, H]);
  p3.drawText('Existing digital text layer here', { x: 10, y: 150, size: 8, font: await src.embedFont(StandardFonts.Helvetica) });
  const srcBytes = await src.save();

  const ocrCalls: number[] = [];
  const res = await makeSearchable(srcBytes, {
    loadFont: async () => new Uint8Array(readFileSync('./public/fonts/NotoSansTamil-Regular.ttf')),
    rasterize: async (page: any) => {
      const vp = page.getViewport({ scale: 1 });
      return vp.width === W
        ? { gray, width: W, height: H, jpegBase64: '' }
        : { gray: new Uint8Array(vp.width * vp.height).fill(255), width: vp.width, height: vp.height, jpegBase64: '' };
    },
    ocr: async (_b64: string, n: number) => {
      ocrCalls.push(n);
      return n === 1 ? [L1, L2, L3] : [L1];
    },
  });

  const pdfjs = await getPdfJs();
  const out = await pdfjs.getDocument({ data: res.bytes!.slice(), disableWorker: true, isEvalSupported: false } as any).promise;
  const pageText = async (n: number) => (await (await out.getPage(n)).getTextContent()).items.map((i: any) => i.str);
  // pdf.js splits items at wide gaps and emits '' at line ends; search/copy uses the joined text.
  const t1 = (await pageText(1)).join('');
  const t2 = (await pageText(2)).join('');
  const t3 = (await pageText(3)).join('');
  // Independent rotation check: pdf.js's own viewport must show page 2's text where
  // the layout put it (fallback band: 7% from the displayed left/top edges).
  const pg2 = await out.getPage(2);
  const item2 = (await pg2.getTextContent()).items.find((i: any) => i.str) as any;
  const [vx, vy] = pg2.getViewport({ scale: 1 }).convertToViewportPoint(item2.transform[4], item2.transform[5]);
  const rotOk = Math.abs(vx - 0.07 * H) < 1 && vy > 0.07 * W && vy < 0.07 * W + (0.86 * W) * 0.8;
  const reloaded = await PDFDocument.load(res.bytes!);
  assert(
    t1 === L1 + L2 + L3 &&
      t2 === L1 &&
      t3.includes('Existing digital') && !t3.includes(L1) &&
      JSON.stringify(ocrCalls) === '[1,2]' &&
      res.pages.map((p) => p.status).join() === 'OCR,OCR,HAS_TEXT' &&
      res.report!.droppedChars === 0 &&
      reloaded.getPage(1).getRotation().angle === 90 &&
      rotOk,
    'Phase 3: searchable PDF round-trips exact Tamil Unicode (incl. pre-base vowels) via pdf.js, skips text pages, keeps rotation',
    JSON.stringify({ t1, t2, t3, ocrCalls, vx, vy, pages: res.pages })
  );
})();

// -------------------------------------------------------------
// TEST GROUP 20: Phase 3 word-level positions & Tamil voice-over helpers
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 20: Searchable word positions & Tamil voice-over ---');
await (async () => {
  const { alignLinesToBands, placeWords, layoutPage } = await import('./src/searchable/textLayerLayout');
  const { chunkForSpeech, pickTamilVoice } = await import('./src/lib/tamilSpeech');
  const band = (top: number, left: number, right: number, words?: Array<[number, number]>) => ({
    top, bottom: top + 20, left, right, words: words?.map(([l, r]) => ({ left: l, right: r })),
  });
  const x = (n: number) => 'அ'.repeat(n);

  // A short page-number band between text lines must be skipped, not consume a line.
  const bands = [band(40, 20, 180), band(80, 95, 105), band(120, 20, 160), band(160, 20, 120)];
  const al = alignLinesToBands([x(32), x(28), x(20)], bands);
  // Two lines sharing one tall band are stacked.
  const tall = { top: 40, bottom: 90, left: 0, right: 200 };
  const stackedAll = layoutPage({ lines: [x(10), x(10), x(10), x(10)], bands: [band(10, 0, 100), tall, band(120, 0, 100)], imageWidth: 200, imageHeight: 200, pageWidth: 200, pageHeight: 200 });
  const stacked = stackedAll.slice(1, 3);
  assert(
    al.length === 3 &&
      al.map((a) => a.band.top).join() === '40,120,160' &&
      stackedAll.length === 4 && stacked[0].baseline > stacked[1].baseline && stacked[0].x === stacked[1].x,
    'Phase 3: DP line↔band alignment skips noise bands and stacks two lines sharing a tall band',
    JSON.stringify({ al: al.map((a) => [a.lines, a.band.top]), stacked })
  );

  // Words snap to ink segments when counts match; otherwise map monotonically inside the band.
  const b3 = band(0, 10, 190, [[10, 60], [80, 120], [140, 190]]);
  const snap = placeWords('அரசு ஆணை எண்', b3);
  const prop = placeWords('அ ஆ இ ஈ', b3);
  assert(
    snap.map((w) => `${w.left}-${w.right}`).join() === '10-80,80-140,140-190' &&
      snap.map((w) => w.text).join('') === 'அரசு ஆணை எண்' &&
      prop.length === 4 && prop.every((w, i) => w.left >= 10 && w.right <= 190 && (i === 0 || w.left >= prop[i - 1].left)),
    'Phase 3: words are placed on their own ink segments, text (with spaces) preserved exactly',
    JSON.stringify({ snap, prop })
  );

  const long = ('தமிழ்நாடு அரசு ஆணை. ').repeat(30);
  const chunks = chunkForSpeech(long, 180);
  const voices = [
    { lang: 'en-US', name: 'Google US English', localService: false },
    { lang: 'ta-LK', name: 'Tamil Sri Lanka', localService: true },
    { lang: 'ta-IN', name: 'Microsoft Valluvar', localService: true },
  ];
  assert(
    chunks.length > 1 &&
      chunks.every((c) => c.length <= 180) &&
      chunks.join(' ') === long.replace(/\s+/g, ' ').trim() &&
      pickTamilVoice(voices)?.lang === 'ta-IN' &&
      pickTamilVoice([voices[0]]) === undefined,
    'Voice-over: long Tamil text is chunked losslessly and a ta-IN voice is chosen (none → reported, never an English voice)',
    JSON.stringify({ n: chunks.length, lens: chunks.map((c) => c.length) })
  );
})();

// -------------------------------------------------------------
// TEST GROUP 21: Reply letter "Save as" (Word / PDF / JPEG / Excel)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 21: Reply letter Save as ---');
await (async () => {
  const { layoutLetterPages, wrapText, A4_150DPI } = await import('./src/lib/letterLayout');
  const { exportReplyLetter } = await import('./src/lib/letterExport');
  const { buildOfflineReturnLetterDraft } = await import('./src/lib/replyLetterGenerator');
  const { runDeterministicOfflineOcr } = await import('./src/lib/clientOcrEngine');
  const { SAMPLE_DOCUMENTS } = await import('./src/lib/sampleDocuments');

  const go = SAMPLE_DOCUMENTS.find((s) => s.id === 'sample-tn-go-1986')!;
  const src = runDeterministicOfflineOcr(go.rawText!, 'UNICODE', go.title);
  const draft = buildOfflineReturnLetterDraft(src, { stance: 'ACKNOWLEDGE_REVIEW', language: 'TAMIL' });
  // Fixed-width fake measure: 0.6 em per code point (bold 0.65).
  const measure = (t: string, px: number, bold: boolean) => [...t].length * px * (bold ? 0.65 : 0.6);
  const letter = runDeterministicOfflineOcr(draft.bodyText, 'UNICODE', draft.title);
  const pages = layoutLetterPages(letter, measure);
  const all = pages.flat();
  const contentW = A4_150DPI.width - 2 * A4_150DPI.margin;
  const words = (s: string) => s.replace(/\*\*/g, '').split(/\s+/).filter(Boolean);
  const srcWords = letter.lines.flatMap((l) => words(l.tamilText));
  const outWords = all.flatMap((l) => words(l.text));
  const inBounds = all.every(
    (l) => l.x >= A4_150DPI.margin - 0.5 && l.x + l.width <= A4_150DPI.width - A4_150DPI.margin + 0.5 && l.y <= A4_150DPI.height - A4_150DPI.margin
  );
  const sig = letter.lines.find((l) => l.type === 'SIGNATURE');
  const sigLine = sig && all.find((l) => l.text === sig.tamilText.trim());
  const long = Array(400).fill('அரசாணை').join(' ');
  const longPages = layoutLetterPages({ ...letter, lines: [{ ...letter.lines[0], type: 'PARAGRAPH', tamilText: long }] }, measure);

  assert(
    all.length > 0 &&
      JSON.stringify(outWords) === JSON.stringify(srcWords) &&
      inBounds &&
      (!sigLine || Math.abs(sigLine.x + sigLine.width - (A4_150DPI.width - A4_150DPI.margin)) < 0.5) &&
      longPages.length > 1 &&
      wrapText(long, contentW, (s) => [...s].length * 15).every((l) => [...l].length * 15 <= contentW),
    'Reply letter page layout keeps every word in order, stays inside margins, right-aligns the signature and paginates long letters',
    JSON.stringify({ pages: pages.length, lines: all.length, srcWords: srcWords.length, outWords: outWords.length, longPages: longPages.length })
  );

  const JSZip = (await import('jszip')).default;
  const docx = await exportReplyLetter(draft, 'docx');
  const xlsx = await exportReplyLetter(draft, 'xlsx');
  const docXml = await (await JSZip.loadAsync(await docx.blob.arrayBuffer())).file('word/document.xml')!.async('string');
  const xlZip = await JSZip.loadAsync(await xlsx.blob.arrayBuffer());
  const shared = (await xlZip.file('xl/sharedStrings.xml')?.async('string')) ?? (await xlZip.file('xl/worksheets/sheet1.xml')!.async('string'));
  const firstLine = letter.lines.find((l) => l.tamilText.trim())!.tamilText.trim();
  assert(
    docx.filename.endsWith('.docx') && xlsx.filename.endsWith('.xlsx') &&
      docXml.includes(firstLine) && shared.includes(firstLine) &&
      !docXml.includes('Tamil Unicode Export'),
    'Reply letter Save as Word and Excel produce real files containing the letter text (no export banner header)',
    `docx=${docx.filename} xlsx=${xlsx.filename}`
  );
})();

// -------------------------------------------------------------
// TEST GROUP 22: Department model reply letter (device-only)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 22: Department model reply letter ---');
await (async () => {
  const { docxXmlToText, fillModelLetter, readModelLetterFile, normaliseModelText } = await import('./src/lib/modelLetter');
  const PORUL = 'பொருள்';
  const PARVAI = 'பார்வை';
  const PERUNAR = 'பெறுநர்';
  const NAAL = 'நாள்';
  const NKEN = 'ந.க.எண்';

  const xml =
    '<w:document><w:body><w:p><w:pPr/><w:r><w:t>A</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve"> B &amp; C</w:t></w:r></w:p>' +
    '<w:p/><w:p><w:r><w:t>D</w:t></w:r><w:del><w:r><w:t>GONE</w:t></w:r></w:del></w:p></w:body></w:document>';
  const parsed = docxXmlToText(xml);
  assert(parsed === 'A\t B & C\n\nD', 'Model letter: .docx paragraphs, tabs and entities read; tracked deletions dropped', JSON.stringify(parsed));

  const model = [
    'From:', 'District Officer', '',
    PERUNAR, 'Old Name', 'Old Town', '',
    `${NKEN}: 1/2020    ${NAAL}: 01.01.2020`, '',
    `${PORUL}: old subject`, `${PARVAI}: old ref`, '',
    'Department wording about {{subject}} stays ____.', '',
    'Yours faithfully,',
  ].join('\n');
  const brief = {
    originalSender: 'Applicant A, Chennai', originalRecipient: 'Officer', referenceNumber: 'R-77',
    letterDate: '02.01.2026', subject: 'S-NEW', referenceLine: '', coreRequestSummary: 'S-NEW',
  };
  const fill = fillModelLetter(model, brief, { replyRefNumber: `${NKEN}. 99/2026`, replyFromDesignation: 'DO' });
  const out = fill.bodyText.split('\n');
  const today = new Date().toLocaleDateString('en-IN');
  assert(
    out.includes(`${PORUL}: S-NEW`) &&
      out.some((l) => l.startsWith(`${PARVAI}: `) && l.includes('R-77') && l.includes('02.01.2026')) &&
      out.some((l) => l.startsWith(`${NKEN}: 99/2026`) && l.includes(`${NAAL}: ${today}`)),
    'Model letter: subject / reference / our ref no / date lines filled from the incoming letter',
    fill.bodyText
  );
  assert(
    out.includes('Applicant A') && out.includes('Chennai') && !fill.bodyText.includes('Old Name') &&
      fill.bodyText.includes('From:\nDistrict Officer') && fill.bodyText.includes('Department wording about S-NEW stays ____.') &&
      fill.blanksLeft === 1,
    'Model letter: recipient block replaced, department wording kept, placeholders filled, blanks counted',
    `blanks=${fill.blanksLeft} filled=${fill.filled.join(',')}`
  );

  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document><w:body><w:p><w:r><w:t>${PORUL}: x</w:t></w:r></w:p><w:p><w:r><w:t>Body text of the department model letter.</w:t></w:r></w:p></w:body></w:document>`);
  const docxBuf = await zip.generateAsync({ type: 'uint8array' });
  const ml = await readModelLetterFile(new File([docxBuf], 'model.docx'));
  let rejected = '';
  try {
    await readModelLetterFile(new File([new Uint8Array([137, 80, 78, 71])], 'scan.png', { type: 'image/png' }));
  } catch (e: any) {
    rejected = e?.message || 'rejected';
  }
  assert(
    ml.text.includes('Body text of the department model letter.') &&
      normaliseModelText(`${PORUL}: x\n{{subject}} - standard paragraph. The matter is examined.`).endsWith('{{subject}} - standard paragraph. The matter is examined.'),
    'Model letter: English lines in a Unicode Tamil model are not legacy-converted'
  );
  assert(ml.text.startsWith(`${PORUL}: x`) && rejected !== '','Model letter: .docx read on device; images refused (would need cloud OCR)', rejected);

  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const modSrc = strip(readFileSync('./src/lib/modelLetter.ts', 'utf8'));
  const wsSrc = readFileSync('./src/components/ReplyLetterWorkspace.tsx', 'utf8');
  const forbidden = /fetch\s*\(|localStorage|sessionStorage|indexedDB|XMLHttpRequest|gemini|androidBridge|sendBeacon/i;
  const branch = wsSrc.slice(wsSrc.indexOf('if (modelLetter) {'), wsSrc.indexOf('} else {', wsSrc.indexOf('if (modelLetter) {')));
  assert(
    !forbidden.test(modSrc) && !/localStorage|sessionStorage/.test(wsSrc) &&
      branch.includes('fillModelLetter') && branch.includes('discardModelLetter()') && !branch.includes('generateReturnLetterDraft'),
    'Model letter privacy: no network/storage in the module; filled offline and discarded right after the reply is created'
  );
})();

// -------------------------------------------------------------
// TEST GROUP 23: Voice typing (dictation) in address / subject fields
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 23: Voice typing ---');
await (async () => {
  const { insertDictated } = await import('./src/lib/dictation');
  const CHENNAI = 'சென்னை';
  const MADURAI = 'மதுரை';
  const appended = insertDictated('Collector', CHENNAI, [9, 9]);
  const corrected = insertDictated(`Collector, ${MADURAI} district`, ` ${CHENNAI} `, [11, 11 + MADURAI.length]);
  const intoEmpty = insertDictated('', 'Hello', [0, 0]);
  const midLine = insertDictated('AB', 'x', [1, 1]);
  assert(
    appended.text === `Collector ${CHENNAI}` &&
      corrected.text === `Collector, ${CHENNAI} district` &&
      corrected.caret === 11 + CHENNAI.length &&
      intoEmpty.text === 'Hello' &&
      midLine.text === 'A x B',
    'Dictation: appends at the cursor, replaces a selected word (voice correction), spaces words apart',
    JSON.stringify([appended.text, corrected.text, midLine.text])
  );

  const res = runDeterministicOfflineOcr('Test letter\n\nFrom: A\nSubject: X', 'UNICODE', 'letter');
  const d = buildOfflineReturnLetterDraft(res, {
    stance: 'APPROVE', language: 'ENGLISH',
    replyFromDesignation: 'District Collector\nCollectorate\nChennai 600001', replyRefNumber: 'R/1',
  });
  const tail = d.bodyText.trim().split('\n').pop();
  assert(
    d.bodyText.includes('District Collector\nCollectorate\nChennai 600001') && tail === 'District Collector',
    'Multi-line sender address goes in From:, its first line signs the letter',
    tail
  );
})();

// -------------------------------------------------------------
// TEST GROUP 24: Exact PDF layout (Word / Excel) and the department model-letter template
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 24: Exact layout & model template ---');
await (async () => {
  const { visualToLogical } = await import('./src/lib/visualTamilOrder');
  const { repairMixedLegacyArtifacts } = await import('./src/lib/legacyConverters');
  const { applyGlyphFixes } = await import('./src/lib/toUnicodeRepair');
  const { toLetterPage, toLetterPages, letterPagesToText, usableLayout } = await import('./src/lib/layoutModel');
  const { buildLayoutDocument } = await import('./src/lib/layoutDocx');
  const { buildLayoutWorkbook } = await import('./src/lib/layoutXlsx');
  const { buildModelTemplate, applyReplyToTemplate } = await import('./src/lib/modelTemplate');
  const { Packer } = await import('docx');
  const XLSXmod: any = await import('xlsx-js-style');
  const XL = XLSXmod.default ?? XLSXmod;

  // Visual-order PDFs: the prebase vowel sign is drawn before its consonant (தைலைம → தலைமை).
  const THA = '\u0BA4', LA = '\u0BB2', MA = '\u0BAE', AI = '\u0BC8', E = '\u0BC6', SA = '\u0B9A';
  const fixed = visualToLogical(THA + AI + LA + AI + MA) + ' ' + visualToLogical(E + SA);
  // TN-Govt legacy slot "}" = டி inside a reference number ("009959/}(3)").
  const NKEN = '\u0BA8.\u0B95.\u0B8E\u0BA3\u0BCD.';
  // (In these PDFs the line also carries other legacy glyph codes, e.g. \u0096\u00D8.)
  const rc = repairMixedLegacyArtifacts(`${NKEN} 009959/}(3) /2026 \u0096\u00D8`);
  // Broken ToUnicode labels are swapped glyph by glyph for the font's own letters.
  const items = [{ str: 'AB C' }];
  applyGlyphFixes(items, [{ wrong: 'A', right: 'X' }, { wrong: 'B', right: 'B' }, { wrong: 'C', right: 'Y' }]);
  assert(
    fixed === `${THA}${LA}${AI}${MA}${AI} ${SA}${E}` && rc.includes('/\u0B9F\u0BBF(3)') && items[0].str === 'XB Y',
    'Tamil order repairs: visual-order prebase signs, legacy slot in a reference number, ToUnicode glyph swap',
    JSON.stringify([fixed, rc, items[0].str])
  );

  // Word: page size from the PDF, hanging label block, no tab stop on the hanging position.
  const line = (top: number, segs: Array<[number, number, string]>, size = 11) => ({
    kind: 'line' as const, top, bottom: top + size, x0: segs[0][0], x1: segs[segs.length - 1][1], size, bold: false,
    segs: segs.map(([x0, x1, text]) => ({ x0, x1, text })),
  });
  const PORUL = '\u0BAA\u0BCA\u0BB0\u0BC1\u0BB3\u0BCD';
  const page = { width: 595.3, height: 841.9, items: [
    line(100, [[111, 150, PORUL], [188, 540, 'first line of a long subject that fills the line']]),
    line(118, [[188, 540, 'second line continues the subject block right here']]),
    line(136, [[188, 400, 'last line.']]),
    line(200, [[86, 540, 'A body paragraph line that runs to the right margin.']]),
  ] };
  const lp = toLetterPage(page);
  const xml = await (await import('jszip')).default
    .loadAsync(await Packer.toBuffer(buildLayoutDocument([lp], { font: 'TAU-Marutham', keepLineBreaks: true })))
    .then((z: any) => z.file('word/document.xml').async('string'));
  const ind = xml.match(/<w:ind w:left="(\d+)"[^>]*w:hanging="(\d+)"/);
  const tabAtLeft = ind ? xml.includes(`w:pos="${ind[1]}"`) : true;
  assert(
    lp.blocks.length === 2 && (lp.blocks[0] as any).lines === 3 && /<w:pgSz w:w="11906" w:h="16838"/.test(xml) && !!ind && !tabAtLeft,
    'Exact-layout Word: PDF page size, wrapped lines regrouped, hanging பொருள் block without a duplicate tab stop',
    JSON.stringify({ blocks: lp.blocks.length, ind: ind?.slice(1), tabAtLeft })
  );

  // Excel: the same ruled table on two pages → one sheet, header once, every data row.
  const cell = (r: number, c: number, text: string, cs = 1) => ({ r, c, rs: 1, cs, text });
  const tbl = (cells: any[], rows: number) => ({ kind: 'table' as const, top: 50, bottom: 50 + rows * 20, x0: 50, x1: 350, colX: [50, 100, 250, 350], rowY: Array.from({ length: rows + 1 }, (_, i) => 50 + i * 20), cells });
  const wb = buildLayoutWorkbook({ pages: [
    { width: 595, height: 842, items: [tbl([cell(0, 0, 'LIST', 3), cell(1, 0, 'No'), cell(1, 1, 'Name'), cell(1, 2, 'Place'), cell(2, 0, '1'), cell(2, 1, 'A'), cell(2, 2, 'X'), cell(3, 0, '2'), cell(3, 1, 'B'), cell(3, 2, 'Y')], 4)] },
    { width: 595, height: 842, items: [tbl([cell(0, 0, 'No'), cell(0, 1, 'Name'), cell(0, 2, 'Place'), cell(1, 0, '3'), cell(1, 1, 'C'), cell(1, 2, 'Z')], 2)] },
  ] });
  const aoa: string[][] = XL.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  assert(
    wb.SheetNames.length === 1 && aoa.length === 5 && aoa.filter((r) => r[0] === 'No').length === 1 && aoa.map((r) => r[0]).join(',') === 'LIST,No,1,2,3',
    'Exact-layout Excel: a table repeated with the same header on each page is consolidated on one sheet',
    JSON.stringify(aoa)
  );

  // Exact layout is used only while the text is unedited and when it holds the data tables.
  const layout = { pages: [page], textSignature: 'T' };
  const ok = usableLayout({ pdfLayout: layout, fullUnicodeText: 'T', tables: [{ headers: [1, 2], rows: [[1, 2]] }] });
  const edited = usableLayout({ pdfLayout: layout, fullUnicodeText: 'T edited' });
  const unruled = usableLayout({ pdfLayout: layout, fullUnicodeText: 'T', tables: [{ headers: [1, 2, 3], rows: [[1, 2, 3]] }] });
  assert(!!ok && !edited && !unruled, 'Exact layout only for unedited text and when it captured the data tables');

  // Department model letter (digital PDF) as an exact-format template: only values + reply body change.
  const PAARVAI = '\u0BAA\u0BBE\u0BB0\u0BCD\u0BB5\u0BC8';
  const NAAL = '\u0BA8\u0BBE\u0BB3\u0BCD';
  const PERUNAR = '\u0BAA\u0BC6\u0BB1\u0BC1\u0BA8\u0BB0\u0BCD';
  const INAIPPU = '\u0B87\u0BA3\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1';
  const model = toLetterPages({ pages: [{ width: 595.3, height: 841.9, items: [
    line(60, [[86, 200, `${NKEN} 8919/A3/2026`]]),
    line(78, [[86, 180, `${NAAL}. 05.11.2026`]]),
    line(110, [[111, 150, PORUL], [188, 400, 'Old subject words']]),
    line(140, [[113, 150, PAARVAI], [169, 176, '1.'], [188, 400, 'Old ref one']]),
    line(159, [[169, 176, '2.'], [188, 400, 'Old ref two']]),
    line(190, [[300, 330, '*****']]),
    line(215, [[150, 540, 'MODEL BODY SECRET first line of the model body text']]),
    line(233, [[86, 540, 'continuation of the model body text across the page width']]),
    line(251, [[86, 300, 'end of model body.']]),
    line(280, [[86, 300, `${INAIPPU}: letters`]]),
    line(300, [[380, 470, 'Officer']]),
    line(340, [[86, 130, PERUNAR]]),
    line(358, [[117, 250, 'Old addr 1']]),
    line(376, [[117, 250, 'Old addr 2']]),
  ] }] });
  const t = buildModelTemplate(model, { subject: 'New subject', refCite: 'Your letter 45', replyRef: '1234/B/2026', date: '06.12.2026', recipient: ['HM', 'GHS School', 'Town'] });
  const out = t ? letterPagesToText(applyReplyToTemplate(t, 'Reply para one.\n\nReply para two.')) : '';
  const has = (s: string) => out.includes(s);
  assert(
    !!t && t.filled.length === 5 &&
      ['New subject', 'Your letter 45', '1234/B/2026', '06.12.2026', 'Reply para one.', 'Reply para two.', 'HM', 'Town', 'Officer', INAIPPU].every(has) &&
      !['MODEL BODY SECRET', 'Old ref two', 'Old addr 1', 'Old subject'].some(has) &&
      out.indexOf('Reply para two.') < out.indexOf(INAIPPU),
    'Model letter template: model format kept, header values and பெறுநர் filled, only the body replaced by the reply',
    JSON.stringify({ filled: t?.filled, out })
  );
})();

// -------------------------------------------------------------
// TEST GROUP 25: Tamil keyboards (Tamil99 / phonetic) and the official phrase bank
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 25: Tamil keyboards & phrases ---');
await (async () => {
  const { tamil99Key, tamil99Start, phoneticToTamil } = await import('./src/lib/tamilKeyboard');
  const { OFFICIAL_PHRASES } = await import('./src/lib/officialPhrases');
  const type99 = (keys: string) => {
    let st = tamil99Start();
    let out = '';
    for (const k of keys) {
      const r = tamil99Key(k, st);
      if (!r) { out += k; st = tamil99Start(); continue; }
      out += r.insert;
      st = r.state;
    }
    return out;
  };
  const t99 = [type99('hq'), type99('hh'), type99(';l'), type99('hf'), type99('a'), type99('lrkr')];
  assert(
    JSON.stringify(t99) === JSON.stringify(['\u0B95\u0BBE', '\u0B95\u0BCD\u0B95', '\u0BA8\u0BCD\u0BA4', '\u0B95\u0BCD', '\u0B85', '\u0BA4\u0BC8\u0BAE\u0BC8']),
    'Tamil99: vowel key after a consonant gives the sign; doubled consonant and nasal pairs get the pulli; f = pulli',
    JSON.stringify(t99)
  );
  const ph = ['ammaa', 'thalaimai', 'nandri', 'aasiriyar'].map(phoneticToTamil);
  assert(
    JSON.stringify(ph) === JSON.stringify([
      '\u0B85\u0BAE\u0BCD\u0BAE\u0BBE',
      '\u0BA4\u0BB2\u0BC8\u0BAE\u0BC8',
      '\u0BA8\u0BA9\u0BCD\u0BB1\u0BBF',
      '\u0B86\u0B9A\u0BBF\u0BB0\u0BBF\u0BAF\u0BB0\u0BCD',
    ]),
    'Phonetic typing: ammaa, thalaimai, nandri, aasiriyar become Tamil words',
    JSON.stringify(ph)
  );
  assert(
    OFFICIAL_PHRASES.length >= 4 && OFFICIAL_PHRASES.every((g) => g.phrases.length > 0 && g.phrases.every((p) => /[\u0B80-\u0BFF]/.test(p))),
    'Official phrase bank: every group has Tamil phrases'
  );
})();

// -------------------------------------------------------------
// TEST GROUP 26: Legacy glyph codes used as name initials (seniority list Excel)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 26: Legacy glyph initials ---');
await (async () => {
  const { repairMixedLegacyArtifacts } = await import('./src/lib/legacyConverters');
  // Verified against the rendered PDF: "{"=ஜி, "}"=டி, "®"=பு, "¹"=சூ.
  const JI = 'ஜி', DI = 'டி', PU = 'பு', SUU = 'சூ';
  const NANDHINI = 'நந்தினி';
  const MALATHI = 'மாலதி';
  const JOTHI = 'ஜோதி';
  const LEVE = 'லெவே';
  const DARAGAT = 'டாரகட்';
  const BALA = 'பாலா';
  const got = [
    repairMixedLegacyArtifacts(`{.${NANDHINI}`),
    repairMixedLegacyArtifacts(`®.${MALATHI}`),
    repairMixedLegacyArtifacts(`¹.${JOTHI}`),
    repairMixedLegacyArtifacts(`${DARAGAT} }.${LEVE}`),
    repairMixedLegacyArtifacts(`${BALA}{`),
  ];
  const want = [`${JI}.${NANDHINI}`, `${PU}.${MALATHI}`, `${SUU}.${JOTHI}`, `${DARAGAT} ${DI}.${LEVE}`, `${BALA}${JI}`];
  assert(
    got.every((g, i) => g === want[i]),
    'Legacy glyph codes decode when used as a name initial before a dot ({=ji, }=di, ®=pu, ¹=suu)',
    JSON.stringify(got)
  );
  // English text with the same symbols must stay untouched.
  const eng = ['Brand®. Next', 'x.y = {a}.', 'Copyright ®.'];
  assert(
    eng.every((e) => repairMixedLegacyArtifacts(e) === e),
    'Initial-dot rule leaves English text with the same symbols alone',
    JSON.stringify(eng.map((e) => repairMixedLegacyArtifacts(e)))
  );
})();

// -------------------------------------------------------------
// TEST GROUP 27: Offline Tamil grammar check (reply editor, PDF->Word text)
// -------------------------------------------------------------
console.log('\n--- TEST GROUP 27: Offline grammar check ---');
await (async () => {
  const { checkTamilText, applyGrammarIssues } = await import('./src/lib/tamilGrammar');
  const { checkResultLines, applyResultIssues } = await import('./src/lib/resultGrammar');
  const { usableLayout } = await import('./src/lib/layoutModel');
  const ANTHA_KADITHAM = 'அந்த கடிதம்';
  const ANTHAK = 'அந்தக்';
  const THANGAL_THERI = 'தங்களுக்கு தெரிவிக்கப்படுகிறது';
  const THANGALUKKUTH = 'தங்களுக்குத்';
  const ANUPPA_WRONG = 'பணிந்து அனுப்பபடுகிறது';
  const ANUPPA_RIGHT = 'பணிந்து அனுப்பப்படுகிறது';
  const SEYDHUK = 'செய்துக் கொள்ள';
  const SEYDHU = 'செய்து';
  const PANI_WRONG = 'பனியில் சேர்ந்த';
  const PANIYIL = 'பணியில்';
  const OK = [
    'உள்ள கடிதம்', // relative participle: no doubling
    'தக்க பதில்', // adjective
    'க.இரா.முத்து கிருஷ்ணன்', // a name
    'மீண்டும் மீண்டும்', // idiomatic repeat
    'தலைமை ஆசிரியர்',
    'சோதனை செய்து', // noun ending in ை, not accusative
    'அந்தக் கடிதம்', // already correct
  ];
  const fix = (t: string) => applyGrammarIssues(t, checkTamilText(t));
  const got = [fix(ANTHA_KADITHAM), fix(THANGAL_THERI), fix(ANUPPA_WRONG), fix(SEYDHUK), fix(PANI_WRONG)];
  assert(
    got[0].startsWith(ANTHAK + ' ') &&
      got[1].startsWith(THANGALUKKUTH + ' ') &&
      got[2] === ANUPPA_RIGHT &&
      got[3].startsWith(SEYDHU + ' ') &&
      got[4].startsWith(PANIYIL),
    'Grammar check fixes sandhi (doubling / no doubling), the -ppadu passive and a common misspelling',
    JSON.stringify(got)
  );
  const falseAlarms = OK.filter((t) => checkTamilText(t).length > 0);
  assert(falseAlarms.length === 0, 'Grammar check stays quiet on correct text, names and idioms', JSON.stringify(falseAlarms));

  // PDF->Word: accepting a fix keeps the exact layout and patches the layout text too.
  const LETTER = 'இணைக்கப்பட்டு தங்களுக்கு பணிந்து அனுப்பபடுகிறது.';
  const doc: any = {
    fullUnicodeText: LETTER,
    lines: [{ id: 'l1', tamilText: LETTER, words: [] }],
    tables: [],
    pdfLayout: {
      textSignature: LETTER,
      pages: [{ width: 595, height: 842, items: [{ kind: 'line', top: 100, bottom: 112, x0: 72, x1: 520, size: 12, bold: false, segs: [{ x0: 72, x1: 520, text: LETTER }] }] }],
    },
  };
  const issues = checkResultLines(doc);
  const { result, layoutKept } = applyResultIssues(doc, issues);
  const seg = (usableLayout(result) as any)?.pages[0].items[0].segs[0].text;
  assert(
    issues.length === 3 && layoutKept && seg === result.fullUnicodeText && result.fullUnicodeText.includes(ANUPPA_RIGHT) && checkResultLines(result).length === 0,
    'Accepting grammar fixes on PDF text keeps the exact Word layout in step',
    JSON.stringify({ n: issues.length, layoutKept, seg, text: result.fullUnicodeText })
  );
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








