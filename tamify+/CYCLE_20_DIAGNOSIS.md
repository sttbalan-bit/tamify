# Cycle 20 Contract-Level Diagnosis

## Evidence inspected

- `src/types.ts` defines Cycle 19 `EvidenceRecord`, `TokenEvidence`, and `ProvenanceRecord`; it does not define strength, human confirmation, conflict, or independence fields.
- `src/lib/evidenceLedger.ts` emits nested `TokenEvidence.records` containing Cycle 19 `EvidenceRecord` values.
- `server.ts` only creates the Cycle 19 ledger at final response assembly.
- Git history contains only `26ad1fe`; the failed uncommitted ClaimGate module and tests were removed by the required revert and are not recoverable from Git.

## Contract defect

The prior ClaimGate test source was written through a PowerShell text transport. The failure pattern is conclusive: the unchanged-Tamil case passed, all four cases with *different* Tamil literals failed, and the ASCII amount case passed. The distinct Tamil strings were therefore not preserved as distinct values when received by ClaimGate. Each affected call reached the gate with `observedValue === proposedValue`, selecting the first branch: `ACCEPT / NO_CHANGE`.

This was not an evidence-strength, nesting, independence-count, or human-confirmation rule failure. The test input contract was corrupted before evaluation. The Cycle 19 evidence records are additionally nested at `TokenEvidence.records`, while the prior ClaimGate test fixtures passed flat ad-hoc evidence objects; no adapter existed between the two shapes.

## Failed-case trace

| Requirement | Intended input | Function / branch actually executed | Returned | Expected | Root cause |
| --- | --- | --- | --- | --- | --- |
| No evidence | `{ observedValue: '????', proposedValue: '????', evidence: [], conflictingEvidence: [], sourceAgreementCount: 0, independentSourceCount: 0 }` | `evaluateClaim`; equality branch because received values were equal after transport | `ACCEPT / NO_CHANGE` | `REVIEW` or `UNRESOLVED` / `INSUFFICIENT_EVIDENCE` | Distinct Tamil literals collapsed before the call. |
| Visual + lexical | `{ observedValue: '????', proposedValue: '????', evidence: [visual independent, lexical independent], conflictingEvidence: [], sourceAgreementCount: 2, independentSourceCount: 2 }` | equality branch before evidence evaluation | `ACCEPT / NO_CHANGE` | `ACCEPT / INDEPENDENT_AGREEMENT` | Same transport defect; evidence branch was never reached. |
| Independent contradiction | `{ observedValue: '????', proposedValue: '????', evidence: [ocr-a], conflictingEvidence: [ocr-b], sourceAgreementCount: 1, independentSourceCount: 2 }` | equality branch before conflict evaluation | `ACCEPT / NO_CHANGE` | `REVIEW / CONTRADICTION` | Same transport defect; conflict branch was never reached. |
| Human confirmation | `{ observedValue: '????', proposedValue: '????', evidence: [human-confirmed reviewer], conflictingEvidence: [], sourceAgreementCount: 1, independentSourceCount: 1 }` | equality branch before human-evidence evaluation | `ACCEPT / NO_CHANGE` | `ACCEPT / HUMAN_CONFIRMED` | Same transport defect; human branch was never reached. |

## Minimal corrective contract

1. Use Unicode escape literals in the deterministic tests so distinct Tamil inputs remain byte-distinct through the command transport.
2. Add `normalizeEvidence()` to flatten `TokenEvidence.records` and normalize flat evidence variants into one internal record: `{ source, kind, independent, strength, humanConfirmed, conflictsWith }`.
3. Evaluate the gate only against the canonical records. Empty evidence remains `UNRESOLVED / INSUFFICIENT_EVIDENCE`; no path uses confidence.
