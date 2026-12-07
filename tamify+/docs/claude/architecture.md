# Architecture

## Top level (`tamify+/`)
- `server.ts` — Express + Vite middleware (dev) / static (prod). Key endpoint
  `/api/ocr-ensemble`: Gemini (`generateWithModelFallback`, 2 models as sequential
  fallbacks — NOT independent evidence) or raw-text fallback → `parsedData` →
  second OCR (Tesseract via Python, diagnostic only) → `normalizeTamilScript` +
  `enrichWordTokens` → `createEvidenceLedger` → `buildOcrClaimDecisions` → result.
- `src/App.tsx` — tabbed SPA; Reader & Organizer are `React.lazy` workspaces.
- `src/components/` — OCR/converter/export UI (uploader, side-by-side editor,
  DOCX modal, batch queue, typewriter, reply-letter, Android lite view…).
- `src/lib/` — engines: `legacyConverters`, `tamilMorphology`, `openTamilEngine`,
  `docxGenerator`, `excelGenerator`, `documentBlocks` (shared line/table order
  for Word + Excel), `tamilSpeech` (voice-over), `letterExport` + `letterLayout`
  (reply letter Save as: docx/xlsx via exporters, pdf/jpeg via browser canvas), `dictation` (voice typing: Web Speech API or
  native TamifyDictation bridge), `modelLetter`
  (department model reply letter — device-only, never persisted/sent; cleared after use), `pdfExtractor`, `evidenceLedger`,
  `claimGate`, `ocrDecisionBoundary`, `secondOcrAdapter`, `androidBridge`, …
- **Exact PDF layout** (digital PDFs): `pdfExtractor` captures geometry →
  `pdfLayout` (lines split into segments at tab gaps/after labels; ruled tables
  from drawn lines, merged cells) → `layoutText` (Tamil normalise) →
  `layoutModel` (paragraphs: hanging/first-line indent, pitch, srcLines;
  `usableLayout` = only while text unedited and no unruled data table) →
  `layoutDocx` (Word, one section per page, PDF line breaks kept) /
  `layoutXlsx` (Excel, cross-page table consolidation) / `layoutRender` (canvas).
  Tamil repairs during extraction: `visualTamilOrder` (prebase signs drawn
  first), `toUnicodeRepair` (embedded cmap vs broken ToUnicode),
  `scripts/patch-pdfjs.mjs` (keep U+00AD).
- Typing helpers: `tamilKeyboard` (Tamil99 rules, phonetic), `officialPhrases`
  (phrase bank), `tamilFonts` (TAU font names; not bundled), `DictationField`
  (mic + keyboard modes + insert handle), `DownloadsButton` (recent downloads
  registry in `androidBridge`).
- Grammar check (offline, automatic): `tamilGrammar` (conservative rules:
  sandhi doubling / no doubling, -ப்படு passive, official-word misspellings,
  space before comma, repeated word; names after initials skipped),
  `resultGrammar` (per-line check of a converted document; accepted fixes also
  patch the PDF layout via `layoutText.patchLayoutText`, so exact-layout Word
  stays on — if the match count differs it lapses to the plain exporter),
  `GrammarCheckPanel` (count pill, accept / ignore / accept all; used in
  ReplyLetterWorkspace `#grammar-reply`, `#grammar-reply-content` and
  WorkWorkspace `#grammar-document`). The older `openTamilEngine.validateTamilSandhi`
  is too loose for automatic use (flags every ை-ending word).
- `modelTemplate`: a digital-PDF department model letter becomes an exact
  template; header values + பெறுநர் filled, body replaced by the reply
  (`buildReplyParagraphs`); draft.template → Word/PDF/JPEG via the layout.
- `src/reader/` — Phase 1 PDF Reader (`readerLogic`, `readerBridge`, workspace).
- `src/organizer/` — Phase 2 PDF Organizer (`organizerLogic`, `pdfLibEngine`
  via pdf-lib, `organizerBridge`, workspace).
- `src/searchable/` — Phase 3 Searchable Tamil PDF: `lineBands` (ink-profile
  line detection), `textLayerLayout` (match OCR lines → bands, rotation matrix),
  `searchablePdf` (pdf-lib + fontkit invisible text layer), `searchablePipeline`
  (per-page skip/raster/OCR/layout, deps injected), `browserDeps`, workspace UI.
  Font: `public/fonts/NotoSansTamil-Regular.ttf` (OFL, license alongside).
- `src/types.ts` — shared types incl. optional evidence/claimDecisions fields.
- `test-runner.ts` — single custom assertion runner (`npm test`); `tests/*.test.ts`
  hold reader/organizer/pdfLib tests; `test-fixtures/` fixtures.
- `Android/` — Kotlin WebView shell (`com.tamify.app`, minSdk 24, target 34).
  Web build is copied into `app/src/main/assets/`. Bridges: `TamifyBridge`,
  `ReaderBridge`, `PdfOpBridge` (native PDF ops via `PdfToolkitEngine`),
  `TamifySpeech` (native TextToSpeech for Tamil voice-over; needs the
  `TTS_SERVICE` `<queries>` entry in the manifest on Android 11+),
  `WorkFileStore`, `TamifyLocalStore`. `tamify-debug.apk` committed.
- `python_offline_suite/` — standalone Tkinter app, Tesseract OCR, converter,
  DOCX exporter, PyInstaller build (see its README).

## Gotchas
- Android assets are a **copied build** (hashed filenames) — stale after web changes.
- Tesseract engine returns no boxes → bbox overlap is `null`, by design.
- Tamil strings through PowerShell get mangled; use escapes in code/tests.
- Searchable PDF text is encoded **one glyph per code point, unshaped**, with the
  full font embedded (`subset: false`). Do not switch to `font.encodeText`/drawText:
  fontkit shaping reorders pre-base vowels (ெ ே ை) and breaks search/copy.
- OCR gives no coordinates; text-layer positions: DP alignment of lines to ink
  bands (skip noise / merge wrapped / split shared), then words onto ink segments.
- Excel rule (user decision 2026-12-05): multi-page PDF whose page tables share
  one header → ONE consolidated data table (`shouldConsolidateTables`); otherwise
  the sheet mirrors the document layout like Word (`buildLayoutSheet`). Styles
  need `xlsx-js-style` (SheetJS CE can't write them); import it via the
  `.default ?? ns` interop (UMD bundle).
- Word quirks (verified via Word COM render): an explicit tab stop on the
  hanging-indent position, or condensed spacing / justification on a tabbed
  line, makes Word misplace the tabs — layoutDocx avoids all three.
- pdf.js worker is patched in node_modules + public/ by `scripts/patch-pdfjs.mjs`
  (runs on install/test/build); re-run it if pdfjs-dist is reinstalled.
- Voice-over: WebView has no `speechSynthesis` → `window.TamifySpeech` native
  bridge. In browsers, never speak Tamil with a non-Tamil voice: report
  NO_TAMIL_VOICE and show install help.
