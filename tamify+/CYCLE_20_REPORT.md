# Cycle 20 Report

## Result

Cycle 20 adds a canonical evidence contract and ClaimGate foundation. `npm test` passes **62/62**, `npm run lint` passes, and `npm run build` passes.

## Files

- `src/lib/claimGate.ts`: canonical evidence normalization and rule-based ClaimGate.
- `server.ts`: additive final-boundary `claimDecisions`; it does not alter OCR, normalization, Gemini selection, or response text.
- `src/types.ts`: optional `claimDecisions` response field.
- `test-runner.ts`: six Cycle 20 assertions, including canonical evidence normalization coverage and all required ClaimGate outcomes.
- `CYCLE_20_DIAGNOSIS.md`: contract-level diagnosis of the two prior failed attempts.

## Contract

`normalizeEvidence()` flattens Cycle 19 nested `TokenEvidence.records` and flat evidence fixtures into:

```ts
{ source, kind, independent, strength, humanConfirmed, conflictsWith }
```

Strength is categorical only (`DIRECT`, `CORROBORATING`, `LINGUISTIC`, `HUMAN`); no confidence or probability is used as proof.

ClaimGate preserves the safety rule: a changed value with empty evidence returns `UNRESOLVED / INSUFFICIENT_EVIDENCE`, never `ACCEPT`. Contradictions return `REVIEW`; protected fields require two agreeing independent sources; human confirmation is explicit.

## Compatibility proof

The raw BAMINI Cycle 19 fixture remains unchanged. It compares the output of the existing `convertLegacyToUnicode` then `normalizeTamilScript` pipeline to evidence provenance with strict equality, and passes. ClaimGate is evaluated after the existing final candidate is assembled and does not rewrite `lines`, `fullUnicodeText`, metadata, tables, or confidence fields.

## Verification

- `npm test`: 62/62 passed.
- `npm run lint`: passed.
- `npm run build`: passed (Vite emitted only a large-chunk advisory).
