# Cycle 21 Report

## Integration point

`server.ts` `/api/ocr-ensemble` keeps its existing sequence:

1. Gemini or the existing raw-text fallback produces `parsedData`.
2. Existing `normalizeTamilScript` and `enrichWordTokens` construct `enrichedLines`.
3. Existing Cycle 19 `createEvidenceLedger` constructs provenance/evidence.
4. `buildOcrClaimDecisions` receives the final candidate words.
5. The existing result object is assembled unchanged, with additive `claimDecisions` alongside Cycle 19 evidence fields.

No OCR prompt, model selection, normalization, UI, or Python code changed.

## Tests

Before Cycle 21: 62/62.

After Cycle 21: 68/68. Six server decision-boundary fixtures cover unchanged observations, no-evidence changes, independent visual+lexical agreement, independent contradictions, human confirmation, and protected G.O. number conflict. Tamil test data is built with `String.fromCodePoint`, not shell-embedded literals.

`npm run lint` and `npm run build` pass.

## API compatibility

`fullUnicodeText`, `lines`, `tables`, metadata, existing confidence fields, and other response fields remain in their existing result-object assignments. Only `claimDecisions` is additive. The existing raw BAMINI strict-equality fixture continues to pass, proving the raw conversion/normalization output is unchanged.

## Protected fields

A conflicting protected G.O. number is tested and is never silently accepted. ClaimGate returns `REVIEW` for unresolved conflict before any candidate can be accepted.

## Safest future second-OCR seam

The safest insertion point is in `server.ts` immediately after `parsedData` is obtained and before the existing `enrichedLines` mapping. A second OCR source should emit a separate candidate payload, which can be normalized independently, recorded as separate evidence, and passed to the decision boundary. Do not add it inside `generateWithModelFallback`: its two Gemini models are sequential provider fallbacks, not independent OCR evidence.

## Next experiment

Define an adapter contract for a second OCR candidate source and add fixture-only dual-source evidence tests. Keep external OCR calls disabled until those tests demonstrate separate provenance, disagreement handling, and protected-field review.
