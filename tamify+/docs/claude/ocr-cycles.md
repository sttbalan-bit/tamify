# OCR evidence cycles (19–22)

Full detail in `CYCLE_19_REPORT.md` … `CYCLE_22_REPORT.md`, `CYCLE_20_DIAGNOSIS.md`.

| Cycle | Added | Tests |
|---|---|---|
| 19 | `evidenceLedger.ts`: provenance/evidence, additive result fields | 56/56 |
| 20 | `claimGate.ts`: `normalizeEvidence()` + rule-based gate (no confidence-as-proof) | 62/62 |
| 21 | `ocrDecisionBoundary.ts`: `claimDecisions` on `/api/ocr-ensemble` | 68/68 |
| 22 | `secondOcrAdapter.ts`: Tesseract via python suite, `secondOcr` + `disagreementDiagnostics` | 70/70 |

Rules of the gate: changed value + no evidence → `UNRESOLVED`; contradiction →
`REVIEW`; protected fields (e.g. G.O. number) need 2 agreeing independent
sources; human confirmation explicit.

**Next (from Cycle 22):** obtain a real, licensed 1968 Gazette raster/PDF
fixture, run Gemini + Tesseract on it, persist both outputs, rank
disagreements. No auto-correction until that evidence exists.
