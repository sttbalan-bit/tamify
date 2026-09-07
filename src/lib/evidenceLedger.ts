import { EncodingType, EvidenceRecord, ProvenanceRecord, TokenEvidence, WordToken } from '../types';

const annotationsFor = (word: WordToken): string[] => [
  ...(word.meaningEn ? [`meaning:${word.meaningEn}`] : []),
  ...(word.rootWord ? [`root:${word.rootWord}`] : []),
  ...(word.posTag ? [`partOfSpeech:${word.posTag}`] : []),
  ...(word.sandhiRule ? [`sandhi:${word.sandhiRule}`] : [])
];

export function createEvidenceLedger(input: { rawText?: string; normalizedText: string; requestedEncoding: EncodingType; conversionPerformed: boolean; normalizationFixes: number; words: WordToken[]; selectedGeminiModel?: string; decisionState: 'SELECTED' | 'FALLBACK' | 'DETERMINISTIC'; timestamp?: string }): { provenance: ProvenanceRecord; evidence?: TokenEvidence[] } {
  const timestamp = input.timestamp || new Date().toISOString();
  const morphologyAnnotations = input.words.flatMap(annotationsFor);
  const provenance: ProvenanceRecord = { originalText: input.rawText || input.normalizedText, normalizedText: input.normalizedText, requestedEncoding: input.requestedEncoding, conversionPerformed: input.conversionPerformed, normalizationFixes: input.normalizationFixes, morphologyAnnotations, selectedGeminiModel: input.selectedGeminiModel, timestamp, decisionState: input.decisionState };
  if (!input.rawText) return { provenance };
  const source: EvidenceRecord['source'] = input.conversionPerformed ? 'LEGACY_CONVERTER' : 'RAW_INPUT';
  return { provenance, evidence: input.words.map(word => ({ tokenId: word.id, originalText: word.originalText || word.text, normalizedText: word.text, records: [{ source, originalText: input.rawText || word.originalText || word.text, normalizedText: word.text, requestedEncoding: input.requestedEncoding, conversionPerformed: input.conversionPerformed, normalizationFixes: input.normalizationFixes, morphologyAnnotations: annotationsFor(word), selectedGeminiModel: input.selectedGeminiModel, timestamp, decisionState: input.decisionState }] })) };
}
