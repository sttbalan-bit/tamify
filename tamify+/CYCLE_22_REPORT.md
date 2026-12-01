# Cycle 22 Report

## Independent source

`src/lib/secondOcrAdapter.ts:runSecondOcr` invokes the existing `python_offline_suite/tamil_ocr_engine.py:run_offline_ocr` through Python, using a temporary image/PDF file. No Python OCR algorithm was duplicated.

The adapter returns `{ source: 'TESSERACT', text, words, boxes, confidence?, diagnostics, available }`. If Python, dependencies, or Tesseract are unavailable, it returns a structured unavailable result and does not throw through the OCR endpoint.

## Server placement

In `server.ts` `/api/ocr-ensemble`, the second candidate is obtained after `parsedData` and before existing `enrichedLines`. Its output is compared with Gemini text and exposed only as additive `secondOcr` and `disagreementDiagnostics` fields. Existing Gemini selection, normalization, evidence ledger, ClaimGate, and result fields are unchanged.

## Metrics

The diagnostic comparison exposes exact line agreement, word disagreement count, Tamil-word disagreement count, numeric/date disagreement count, and bounding-box overlap when boxes are available. The existing Python engine provides no boxes, so overlap is `null` rather than fabricated.

## Verification

- Before: 68/68.
- After: 70/70.
- `npm run lint`: passed.
- `npm run build`: passed.
- The Cycle 19 strict raw BAMINI equality assertion remains passing.

## 1968 Gazette inspection

The repository has an in-memory 1968 Gazette sample but no corresponding image/PDF benchmark file that can be passed to the independent Python OCR engine. Therefore there is no genuine Gemini-versus-Tesseract Gazette disagreement output to rank. The stored `test-fixtures/gazette-1968-second-ocr.txt` is only a deterministic adapter fixture and is not used as a source for fusion claims.

## Next experiment

Add a licensed/scoped raster or PDF fixture for the 1968 Gazette, run both sources, persist their separate outputs and boxes where supported, then rank disagreements. Do not auto-correct any disagreement until that evidence exists.
