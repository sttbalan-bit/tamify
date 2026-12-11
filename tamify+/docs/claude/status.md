# Status

_Last updated: 2026-12-11 (Python suite: page profiler)_

## Current state
- 2026-12-11 (uncommitted): `python_offline_suite/tamify_wheelbase_profiler.py` (user-supplied) wired
  into `run_offline_ocr(profiler=...)` and `cli_batch.py --profile`; 7 unittest tests pass incl. a real
  Tesseract run. Pipeline is sequential (pages pre-rendered), so `queue_wait_ms` ≈ 0 and recovery /
  efficiency are trivial; only slow-page counts mean something until a render/OCR queue exists.
- All work merged to **`main`** (fast-forward, `c791697` + `a05ec75`) and pushed to
  `origin` (github.com/sttbalan-bit/tamify) on 2026-12-06. No `gh` CLI on this PC.
- GitHub now has only `main`. Old unmerged branches `android-version` (11 commits) and
  `experiment/second-ocr-source` (8) were deleted 2026-12-06 after backing up to
  `D:/tamify+/branch-backups/old-branches-2026-12-06.bundle` (git-excluded, local only).
  Restore: `git fetch <bundle> 'refs/remotes/origin/*:refs/heads/restored/*'`.
- Root `README.md` (repo `D:/tamify+`) is the full feature README; `tamify+/README.md` is a short dev quick start.
- `npm test` **133/133**, `npm run lint` clean, `npm run build` passes, debug APK builds.
- `Android/tamify-debug.apk` rebuilt 2026-12-07 18:44 (initials fix + offline grammar check).
  Committed + pushed to GitHub `main` as `c50ac12` (2026-12-07). Google Drive upload NOT done:
  no Drive connector / Drive for desktop on this PC; dated copy left at
  `Downloads/Tamify-2026-12-07.apk` for the user to upload by hand.
- User said to leave the shared-API-key idea for now (2026-12-07).
- 2026-12-07 **offline grammar check** (level 1 of 2; user chose level 1 only) in the reply editor,
  reply-content field and PDF→Word/scan text. Precision run on 5 real letters + the 646-row list:
  12 suggestions, all genuine after the name-after-initials skip (found a real error in the CEO
  model letter: அனுப்பபடுகிறது). Accept-all kept the exact layout on all 5 letters. Browser-checked
  (Edge headless). Phrase bank sandhi fixed (தொடர்பாகப் பின்வருமாறு). Level 2 (Gemini polish) not built.
- User asked about one shared Gemini key for all users: answered (do not embed in APK; host the
  Express server with the key server-side + rate limit). Awaiting their decision on hosting.
- The user reports handwritten scan OCR "works beautifully" (2026-12-07, on their device with their key).
- 2026-12-07 Excel check of `Downloads/Assistant_Panel_2026_1_.pdf_Tables (converted by tamify).xlsx`:
  it was the OLD (pre-2026-12-06) export re-saved in Excel (2061 rows, 3 rows per person, glyph junk).
  Current code: 650 rows, records 1..646 in order, 10 columns each. Remaining bug fixed in
  `repairMixedLegacyArtifacts`: a glyph code used as a name initial before "." was skipped
  (`{.` `}.` `®.` `¹.`), and `{` was mapped to ஞி but renders ஜி (checked on 3 names). Test group 26.
  Corrected file saved as `Downloads/Assistant_Panel_2026_Tables (corrected).xlsx`.
  Source-PDF typos are kept on purpose ("ந .க.எண்.53051", "கே. .பிரேமா").
  Slots `y`, `z`, `~` (ஙி, சி, ணி) are still unverified against a real render.
- UI redesigned to the design system in design.md (light default + dark toggle); all live screens on tokens.
- PDF toolkit: P1 Reader, P2 Organizer (Android-only), **P3 Searchable Tamil PDF**
  (web + WebView, new "Searchable" tab).
- OCR evidence work complete through Cycle 22 (see ocr-cycles.md).

## Phase 3 — what's verified vs not
- Verified (tests, group 19): band detection; band↔line reconciliation; rotation
  matrices cross-checked by pdf.js viewport; exact Tamil Unicode round-trip incl.
  pre-base vowels; pages with existing text skipped; /Rotate preserved.
- Word-level positions checked visually on the real 1968 Gazette scan
  (test-fixtures/gazette1968_tesseract) with Tesseract lines: lines, words and
  table cells land on their ink.
- NOT verified: clicking through the UI in a browser; real Gemini OCR; running
  the APK on a device (voice-over needs a device with a Tamil TTS voice).

## Next candidates
1. **Start here next session:** ask the user to try the new APK / web on their own PDFs: PDF→Word/Excel exact layout, and DEO/CEO model letters (PDF) as reply templates. Then on-device check of voice typing, voice-over, Searchable tab.
   - Model template works for **digital-PDF** models; `.docx`/`.txt` models still use the text fill (fillModelLetter) — next: edit the .docx XML in place to keep its formatting.
   - Exact layout is skipped when the coordinate extractor found an unruled data table (≥3 cols) the ruled-grid layout cannot see (falls back to the old exporter).
2. Shared Gemini key: if the user picks a host, deploy the Express server with `GEMINI_API_KEY`
   server-side, add per-device rate limiting + no-storage logging, and default the APK's server URL
   to it. Then grammar level 2 ("Polish with Gemini", reply text only, on request) if wanted.
3. Manual smoke test of the Searchable tab in a browser with a real scan + Gemini key.
4. Phase 3 follow-ups: non-Tamil-font fallback for dropped chars, batch multiple PDFs.
5. Unused components (never rendered): SideBySideEditor, PronunciationContextPanel, ConfidenceHeatmap, DocumentUploader, KeezhadiTypewriterView, LegacyConverterToolbox, MultilingualIndicStudio, OpenTamilAnalyzer, PipelineVisualizer, PublishedTestDocsViewer, AndroidLiteView; ReplyLetterModal is wired but never opened. Ask user: delete or resurface? The README deliberately does NOT advertise them; if resurfaced, add them back to the README.
6. Phase 5 (referenced in UI): unlock password-protected PDFs. Phase 4 undefined.
7. OCR Cycle 23: real 1968 Gazette fixture → dual-source disagreement ranking.

## Known issues
- `package.json` name is still `react-example`.
- Searchable chunk ~1.3 MB (fontkit), lazy-loaded.
- Visual check tooling lives in the session scratchpad (puppeteer-core + Edge); recreate if needed.

## Done log
- 2026-12-06: **tamilvu.org review → own implementations** (TVA states no licence for its TAU/TAC fonts or keyboard drivers; site reuse needs permission by email to tva@tn.gov.in, so NOTHING from tamilvu.org is bundled). Added: Tamil99 + phonetic typing in every DictationField (`tamilKeyboard.ts`, Aa/த99/ஒலி toggle, physical keyboards; phones use their own Tamil keyboard); TAU font names in Word export pickers with a link to TVA's official font page (`tamilFonts.ts`; fonts must be installed by the user); reply-letter Word font picker; official-letter phrase bank + TVA dictionary link (`officialPhrases.ts`, `PhraseBank`); mic + keyboards on the reply editor (select a sentence and speak = rephrase); header **பதிவிறக்கம்** shortcut (`DownloadsButton`: Android opens Downloads/Tamify via DocumentsContract, falls back to system Downloads; web lists this session's files with open/save-again + Ctrl+J hint). Browser-verified. +3 tests.
  - Open question for user: email TVA for permission if they want TAU fonts bundled/embedded (e.g. in PDF exports).
- 2026-12-06: **Exact-layout PDF→Word/Excel + Tamil shuffle fixes + model-letter template.**
  - Tamil: pdf.js patch keeps U+00AD (scripts/patch-pdfjs.mjs, pre-build/test/install); visual-order prebase signs reordered (visualTamilOrder.ts); Word+TAU-Marutham ToUnicode corruption repaired from embedded cmap (toUnicodeRepair.ts); TN-Govt legacy slot fixes incl. "/}(" = டி in reference numbers. Verified on RTI DEO / CEO letters and the 19-page seniority list in Downloads.
  - Layout: pdfLayout.ts (lines, segments, ruled tables w/ merges) → layoutModel.ts (paragraphs, hanging/first-line indents, pitch) → layoutDocx.ts (per-page sections, PDF page size, PDF line breaks kept, tabs) / layoutXlsx.ts (cross-page table consolidation, merges, widths). Wired via usableLayout() in docxGenerator/excelGenerator; clientOcrEngine attaches pdfLayout. Word quirks found: no tab stop on the hanging-indent position; no justify/condense on tabbed lines.
  - Verified by rendering through MS Word COM: DEO + CEO letters match line for line; seniority list 19→19 pages; Excel 646 rows, header once, no gaps.
  - Model letter (digital PDF) = exact template (modelTemplate.ts): fills ந.க.எண்/நாள்/பொருள்/பார்வை (drops model refs)/பெறுநர் (column or block), replaces only the body with the reply (buildReplyParagraphs: stance + officer's text); preview canvas (layoutRender.ts, LayoutLetterView); Word/PDF/JPEG from the template; Edit view edits reply content only. Reply-content field has voice typing. Browser-verified; model still discarded right after creation. +5 tests (group 24).
- 2026-12-06: **Voice typing** (mic + த/En switch) in receiver address, subject and sender address (`src/lib/dictation.ts`, `DictationField`). Dictation goes to the cursor; a selected word is replaced (voice correction). Web = Web Speech API (Chrome/Edge, online); APK = native `TamifyDictation` bridge (RecognizerIntent dialog, manifest RECOGNIZE_SPEECH query, no mic permission). Address fields are multi-line; first line of sender address signs the letter. Verified in Edge with a simulated recogniser; real-phone mic test still pending. +2 tests.
- 2026-12-05: Reply screen: **department model reply letter** upload on top (`src/lib/modelLetter.ts`: .docx/digital PDF/.txt parsed on device, scans/images refused; fills பொருள்/பார்வை/ந.க.எண்/நாள்/பெறுநர்/{{placeholders}}). PRIVACY RULE (user): model letter never goes to server/Gemini/storage and is dropped from state the moment the reply is created — enforced by a test. Left = incoming letter as rendered PDF pages (`LetterPreviews.IncomingLetterView`), right = Word-page view / edit toggle (`WordPageView`, same roles as exports). New `paper` colour token. அனுப்புநர்/பெறுநர் lines are labels in `lineRole`. Verified in Edge: no request/storage contains the model text. +6 tests.
- 2026-12-05: Indigo & Saffron redesign (tokens in index.css, self-hosted fonts, ThemeToggle, 4 parallel agents per area, Android native colours). Voice-over buttons added to the live output screen (previous speak UI was in unused components). Word page header removed. Reply letter **Save as** Word/PDF/JPEG/Excel (`letterExport`, `letterLayout`, `SaveAsMenu`; PDF/JPEG rendered by browser canvas, PDF has searchable text layer). Letter conventions in `documentBlocks.lineRole` (பொருள்/பார்வை labels, closing block right). +2 tests.
- 2026-12-05: Voice-over fixed (native Android TTS bridge + TTS queries; web picks a real Tamil voice, chunks text, shows install help). Excel keeps document layout per user rule; styled cells via xlsx-js-style. Word tables get content-proportional column widths (Word/Excel share `documentBlocks`). Searchable PDF: DP line alignment + word-level boxes. APK rebuilt. +4 tests.
- 2026-12-05: Phase 3 Searchable Tamil PDF (src/searchable/, +3 tests, `@pdf-lib/fontkit`, Noto Sans Tamil font).
- 2026-12-05: Created CLAUDE.md + docs/claude/ layout; installed deps; verified baseline 103/103.
