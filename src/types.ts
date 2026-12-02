/**
 * Types and interfaces for Tamil Legacy Document to Unicode DOCX Converter
 */

export type EncodingType =
  | 'AUTO_DETECT'
  | 'BAMINI'
  | 'TAM'
  | 'TAB'
  | 'TSCII'
  | 'SHREELIPI'
  | 'SOFTVIEW'
  | 'UNICODE'
  | 'SCANNED_IMAGE_OCR';

export interface DocumentSample {
  id: string;
  title: string;
  tamilTitle: string;
  category: 'GOVERNMENT_ORDER' | 'DEED_REGISTRATION' | 'GAZETTE' | 'LEGACY_BAMINI' | 'CLASSICAL_LITERATURE';
  description: string;
  year: string;
  sourceType: 'IMAGE_SCAN' | 'LEGACY_TEXT' | 'TYPEWRITER' | 'MIXED_PDF';
  previewImageUrl?: string;
  rawText?: string;
  defaultEncoding: EncodingType;
}

export interface WordToken {
  id: string;
  text: string;
  originalText?: string;
  confidence: number; // 0.0 to 1.0
  isoTransliteration: string;
  phonetic: string;
  rootWord?: string;
  posTag?: string; // Noun, Verb, Postposition (வேற்றுமை), Sandhi (சந்தி), etc.
  meaningEn?: string;
  isGovernmentTerm?: boolean;
  hasSandhi?: boolean;
  sandhiRule?: string;
  isCorrected?: boolean;
  suggestions?: string[];
}

export interface LineToken {
  id: string;
  lineNumber: number;
  type: 'HEADER' | 'PARAGRAPH' | 'TABLE_ROW' | 'SIGNATURE' | 'REFERENCE' | 'SUBJECT' | 'SEAL_METADATA';
  tamilText: string;
  originalRawText?: string;
  confidence: number;
  words: WordToken[];
  tableCells?: string[];
  notes?: string;
}

export interface TableBlock {
  id: string;
  headers: string[];
  rows: string[][];
  caption?: string;
}

export interface DocumentMetadata {
  documentTitle: string;
  department?: string;
  orderNumber?: string;
  dateStr?: string;
  place?: string;
  subject?: string;
  reference?: string;
  signatory?: string;
  sealText?: string;
  pageCount: number;
}

export interface OCRProcessResult {
  detectedEncoding: EncodingType;
  encodingConfidence: number;
  processingMethod: 'DETERMINISTIC_ONLY' | 'OCR_ENSEMBLE' | 'HYBRID_FUSED' | 'OFFLINE_OCR';
  metadata: DocumentMetadata;
  fullUnicodeText: string;
  lines: LineToken[];
  tables: TableBlock[];
  overallConfidence: number;
  highConfidenceCount: number;
  mediumConfidenceCount: number;
  lowConfidenceCount: number;
  morphologyStats: {
    sandhiAdjusted: number;
    govTermsIdentified: number;
    ligaturesFixed: number;
    archaicGlyphsResolved: number;
  };
  processingTimeMs: number;
  logs: string[];
}

export interface DocxExportConfig {
  documentTitle: string;
  fontSize: number;
  fontFamily: 'TAU-Marutham' | 'Marutham' | 'Noto Sans Tamil' | 'Nirmala UI' | 'Latha' | 'Vijaya' | 'Tamil Sangam MN' | 'Arial Unicode MS';
  includeHeaderLetterhead: boolean;
  /** Insert the document title as a heading at the top (off by default: output = source text only). */
  includeTitleHeading?: boolean;
  letterheadText?: string;
  subLetterheadText?: string;
  includeDocumentMetadata: boolean;
  tableBorderColor: string;
  lineSpacing: number;
  pageOrientation: 'portrait' | 'landscape';
  includePronunciationAppendix: boolean;
  includeConfidenceSummary: boolean;
}

export interface BatchQueueItem {
  id: string;
  name: string;
  fileSizeBytes: number;
  mimeType: string;
  fileObject?: File;
  imageBase64?: string;
  rawText?: string;
  sourceType: 'IMAGE' | 'PDF' | 'TEXT' | 'PRESET_SAMPLE';
  previewUrl?: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  progress: number; // 0 to 100
  selectedEncoding: EncodingType;
  userHint?: string;
  result?: OCRProcessResult;
  error?: string;
  durationMs?: number;
  selectedForExport: boolean;
  addedAt: number;
  completedAt?: number;
}

export interface BatchProcessSettings {
  concurrency: number; // 1, 2, 3, or 4
  defaultEncoding: EncodingType;
  defaultUserHint: string;
  autoStartOnDrop: boolean;
}

export interface BatchZipExportConfig {
  zipFileName: string;
  fontFamily: 'TAU-Marutham' | 'Marutham' | 'Noto Sans Tamil' | 'Nirmala UI' | 'Latha' | 'Vijaya' | 'Tamil Sangam MN' | 'Arial Unicode MS';
  fontSize: number;
  includeLetterhead: boolean;
  includeMetadataBox: boolean;
  includeAppendix: boolean;
  includeTextFiles: boolean;
  includeJsonReports: boolean;
  includeBatchManifest: boolean;
}

export type EvidenceSource = 'RAW_INPUT' | 'LEGACY_CONVERTER' | 'TAMIL_NORMALIZER' | 'MORPHOLOGY_ENGINE' | 'GEMINI';
export type DecisionState = 'SELECTED' | 'FALLBACK' | 'DETERMINISTIC';
export interface EvidenceRecord { source: EvidenceSource; originalText: string; normalizedText: string; requestedEncoding: EncodingType; conversionPerformed: boolean; normalizationFixes: number; morphologyAnnotations: string[]; selectedGeminiModel?: string; timestamp: string; decisionState: DecisionState; }
export interface TokenEvidence { tokenId: string; originalText: string; normalizedText: string; records: EvidenceRecord[]; }
export interface ProvenanceRecord { originalText: string; normalizedText: string; requestedEncoding: EncodingType; conversionPerformed: boolean; normalizationFixes: number; morphologyAnnotations: string[]; selectedGeminiModel?: string; timestamp: string; decisionState: DecisionState; }

export interface OCRProcessResult {
  provenance?: ProvenanceRecord;
  evidence?: TokenEvidence[];
  decisionState?: DecisionState;
}

export interface OCRProcessResult {
  claimDecisions?: import('./lib/claimGate').ClaimGateDecision[];
}


