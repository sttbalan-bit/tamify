import { ClaimEvidenceVariant, ClaimGateDecision, ClaimGateInput, ProtectedKind, evaluateClaim } from './claimGate';

export interface OcrDecisionCandidate {
  observedValue: string;
  proposedValue: string;
  evidence?: ClaimEvidenceVariant[];
  conflictingEvidence?: ClaimEvidenceVariant[];
  protectedKind?: ProtectedKind;
  sourceAgreementCount?: number;
  independentSourceCount?: number;
}

export function buildOcrClaimDecisions(candidates: OcrDecisionCandidate[]): ClaimGateDecision[] {
  return candidates.map((candidate) => {
    const input: ClaimGateInput = {
      observedValue: candidate.observedValue,
      proposedValue: candidate.proposedValue,
      evidence: candidate.evidence || [],
      conflictingEvidence: candidate.conflictingEvidence || [],
      protectedKind: candidate.protectedKind,
      sourceAgreementCount: candidate.sourceAgreementCount || 0,
      independentSourceCount: candidate.independentSourceCount || 0
    };
    return evaluateClaim(input);
  });
}
