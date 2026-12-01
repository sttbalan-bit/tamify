# Cycle 19 — Evidence/Provenance Foundation

## Branch

`experiment/evidence-ledger-v1`

## Files changed

- `src/types.ts`
- `src/lib/evidenceLedger.ts`
- `server.ts`
- `test-runner.ts`
- `CYCLE_19_REPORT.md`

## Exact changes

- Added backward-compatible optional evidence types: `EvidenceSource`, `EvidenceRecord`, `TokenEvidence`, `DecisionState`, and `ProvenanceRecord`.
- Extended `OCRProcessResult` only with optional `provenance`, `evidence`, and `decisionState` fields. Existing response fields are unchanged.
- Added `createEvidenceLedger` in `src/lib/evidenceLedger.ts`. It records raw/original and normalized text, requested encoding, whether conversion occurred, normalization fix count, existing morphology annotations, selected Gemini model when present, timestamp, and decision state. It does not create confidence values.
- At the final assembly boundary of `server.ts` `/api/ocr-ensemble`, added ledger construction after the existing `enrichedLines` mapping and attached the optional fields to the existing result object. No lines, `fullUnicodeText`, tables, metadata, or existing confidence fields are changed.
- Added a deterministic raw BAMINI fixture to `test-runner.ts`: raw text -> `convertLegacyToUnicode` -> `normalizeTamilScript` -> `enrichWordTokens` -> `createEvidenceLedger` token evidence.
- No UI, Python, unreachable component, or Gemini adjudication changes were made.

## Test results

Before change: `npm test` passed **54/54**.

After change:

- `npm test`: **56/56 passed**. The original 54 assertions passed, plus two Cycle 19 ledger assertions.
- `npm run lint`: passed (`tsc --noEmit`).
- `npm run build`: passed. Vite emitted only its existing large-chunk advisory; server bundling completed.

## Raw-text compatibility proof

The fixture uses the existing raw BAMINI input `jkpo;ehL murpd; rpwg;G mwpf;if` and the unchanged production primitives:

1. `convertLegacyToUnicode(raw, 'BAMINI')`
2. `normalizeTamilScript(converted)`
3. `enrichWordTokens(normalized.split(/\s+/))`
4. `createEvidenceLedger(...)`

The new assertion compares `evidenceLedger.provenance.normalizedText` directly to the pre-ledger `normalizeTamilScript` result with strict string equality. It passed: **“Evidence ledger preserves byte-for-byte normalized BAMINI output.”** The ledger consumes the existing result; it does not transform it.

## Recommendation for Cycle 20

Add API-level fixtures for the deterministic raw-text fallback and define stable evidence IDs/ordering. Keep evidence optional and additive. Do not add multi-engine adjudication or change text-selection behavior until server response fixtures cover current `lines`, metadata, tables, and `fullUnicodeText` byte-for-byte.
