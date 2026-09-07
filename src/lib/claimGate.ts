import { EvidenceRecord, TokenEvidence } from '../types';

export type ClaimGateState = 'ACCEPT' | 'REVIEW' | 'UNRESOLVED' | 'REJECT';
export type ClaimReasonCode = 'NO_CHANGE' | 'INSUFFICIENT_EVIDENCE' | 'INDEPENDENT_AGREEMENT' | 'CONTRADICTION' | 'PROTECTED_FIELD' | 'LINGUISTIC_SUPPORT' | 'HUMAN_CONFIRMED' | 'OTHER';
export type ProtectedKind = 'date' | 'amount' | 'go_number' | 'identifier' | 'person_name' | 'place_name' | 'department_name';
export type EvidenceStrength = 'DIRECT' | 'CORROBORATING' | 'LINGUISTIC' | 'HUMAN';
export type EvidenceKind = 'VISUAL' | 'LEXICAL' | 'MORPHOLOGY' | 'HUMAN' | 'OTHER';
export interface CanonicalEvidence { source: string; kind: EvidenceKind; independent: boolean; strength: EvidenceStrength; humanConfirmed: boolean; conflictsWith: string[]; }
export interface ClaimEvidenceVariant { source?: string; kind?: EvidenceKind; independent?: boolean; strength?: EvidenceStrength; humanConfirmed?: boolean; conflictsWith?: string[]; morphologyAnnotations?: string[]; records?: EvidenceRecord[]; }
export interface ClaimGateInput { observedValue: string; proposedValue: string; evidence: Array<ClaimEvidenceVariant | TokenEvidence>; conflictingEvidence: Array<ClaimEvidenceVariant | TokenEvidence>; protectedKind?: ProtectedKind; sourceAgreementCount: number; independentSourceCount: number; }
export interface ClaimGateDecision { state: ClaimGateState; reasonCode: ClaimReasonCode; observedValue: string; proposedValue: string; }

function canonicalize(item: ClaimEvidenceVariant | EvidenceRecord): CanonicalEvidence {
  const source = item.source || 'unknown';
  const annotations = 'morphologyAnnotations' in item ? item.morphologyAnnotations || [] : [];
  const humanConfirmed = ('humanConfirmed' in item && item.humanConfirmed === true) || source === 'human';
  const kind = ('kind' in item && item.kind) || (humanConfirmed ? 'HUMAN' : /visual|ocr|gemini/i.test(source) ? 'VISUAL' : /lexicon|lexical/i.test(source) ? 'LEXICAL' : annotations.length > 0 ? 'MORPHOLOGY' : 'OTHER');
  const strength = ('strength' in item && item.strength) || (humanConfirmed ? 'HUMAN' : kind === 'LEXICAL' ? 'LINGUISTIC' : 'DIRECT');
  return { source, kind, independent: ('independent' in item && item.independent === true), strength, humanConfirmed, conflictsWith: ('conflictsWith' in item && item.conflictsWith) || [] };
}

export function normalizeEvidence(evidence: Array<ClaimEvidenceVariant | TokenEvidence>): CanonicalEvidence[] {
  return evidence.flatMap(item => 'records' in item && Array.isArray(item.records) ? item.records.map(canonicalize) : [canonicalize(item)]);
}

export function evaluateClaim(input: ClaimGateInput): ClaimGateDecision {
  const result = { observedValue: input.observedValue, proposedValue: input.proposedValue };
  if (input.observedValue === input.proposedValue) return { ...result, state: 'ACCEPT', reasonCode: 'NO_CHANGE' };
  const evidence = normalizeEvidence(input.evidence);
  const conflicts = normalizeEvidence(input.conflictingEvidence);
  if (evidence.some(item => item.humanConfirmed || item.strength === 'HUMAN')) return { ...result, state: 'ACCEPT', reasonCode: 'HUMAN_CONFIRMED' };
  if (evidence.length === 0) return { ...result, state: 'UNRESOLVED', reasonCode: 'INSUFFICIENT_EVIDENCE' };
  const resolvesConflict = evidence.some(item => item.independent && item.conflictsWith.length > 0) && input.independentSourceCount >= 2;
  if (conflicts.length > 0 && !resolvesConflict) return { ...result, state: 'REVIEW', reasonCode: 'CONTRADICTION' };
  if (input.protectedKind && (input.sourceAgreementCount < 2 || input.independentSourceCount < 2)) return { ...result, state: 'REVIEW', reasonCode: 'PROTECTED_FIELD' };
  if (input.sourceAgreementCount >= 2 && input.independentSourceCount >= 2) return { ...result, state: 'ACCEPT', reasonCode: 'INDEPENDENT_AGREEMENT' };
  if (evidence.some(item => item.strength === 'LINGUISTIC')) return { ...result, state: 'REVIEW', reasonCode: 'LINGUISTIC_SUPPORT' };
  return { ...result, state: 'REVIEW', reasonCode: 'OTHER' };
}
