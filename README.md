# Tamify • தமிழ் ஆவண மாற்றி

Convert old Tamil documents into clean, editable Unicode. Tamify handles Government Orders, typewriter scans, school forms and legacy-font text (BAMINI, TSCII, TAM/TAB, Shreelipi), and exports Word (.docx, TAU-Marutham font) or Excel (.xlsx).

It runs as a web app, an installable offline PWA, and a standalone Android APK.

## Features

| | Online | Offline |
|---|---|---|
| Digital PDF → Word / Excel (text + tables) | ✅ | ✅ |
| BAMINI / TSCII / TAM / TAB / Shreelipi → Unicode | ✅ | ✅ |
| Scanned PDF / photo / camera OCR | Gemini (best accuracy) | Tesseract on-device (lower accuracy) |
| Reply-letter drafting | Gemini | Offline template |
| Batch processing + ZIP export | ✅ | ✅ |
| **PDF tools:** merge, split (every page / every N pages / custom ranges), extract pages, organize (rotate, reorder by drag, duplicate, insert blank, delete, undo/redo) | ✅ | ✅ |
| **PDF reader** (Android APK: recents, bookmarks, search, print, share; opens PDFs shared from other apps) | ✅ | ✅ |
| **Tamil voice typing** for From / To addresses, letter text, instructions and text tools. Spoken punctuation: “கமா” → `,`, “புள்ளி” → `.`, “அடுத்த வரி” → new line | ✅ | APK: ✅ with the Tamil offline speech pack · Browser: needs internet |
| **Tools tab:** legacy converter, text tools (count, clean, Tamil numerals, sort, dedupe), Tamil typing (Tamil99, phonetic, Brahmi), spelling/sandhi analyzer, transliteration to other Indic scripts | ✅ | ✅ |

**Reply letters follow the Tamil Nadu office format.** Upload the letter you received (PDF, photo or text). Tamify reads its structure: the side-by-side அனுப்புநர் / பெறுநர் columns, ந.க.எண், நாள், பொருள், பார்வை, body, இணைப்பு and signature. It then drafts the reply with the addresses swapped, so the letter's பெறுநர் (you) becomes the reply's அனுப்புநர் and its sender becomes the reply's பெறுநர். The reply cites the received letter in பார்வை (for example "முதன்மைக் கல்வி அலுவலரின் கடித ந.க.எண். … நாள் …"), and a subject like "… கோருதல் – சார்பு" becomes "… அனுப்புதல் – சார்பு". The Word file reproduces the standard layout: A4, TAU-Marutham 11 pt, two address columns, the boxed ந.க.எண் / நாள் line, hanging பொருள் / பார்வை, a centred `**********`, an indented body, and இணைப்பு on the left with the signature on the right. The draft has a page preview and can be edited as text; the Word file is always rebuilt from the edited text. Code: `src/lib/officialLetter.ts`.

**Proceedings (செயல்முறைகள்)** have no அனுப்புநர் block. The office is printed next to ந.க.எண் / நாள், and the recipients come after the signature. Tamify reads the office and signature as the sender. In the reply, the recipient class becomes the sender in the singular ("தலைமையாசிரியர்கள், … பள்ளிகள்" → "தலைமையாசிரியர், … பள்ளி"). When the proceedings list several numbered offices, the sender is your saved address instead. References forwarded in an இணைப்பு are cited as பார்வை items. A letter with no பொருள் gets its subject from the quoted scheme name in the body (for example "“மகிழ்வுடன் முன்னேறு” – விவரம் அனுப்புதல் – சார்பு").

**Bordered tables in digital PDFs** (seniority lists, forms) are found from the drawn lines on the rendered page (`src/lib/pdfRuledTables.ts`), so cells that wrap onto several lines stay in one cell. When a table continues on the next page with the same columns, it is joined into one table, and the repeated header row is dropped. Word output sizes the columns to their content and uses a smaller font for tables of 8 or more columns.

**Hybrid legacy fonts** (TN Government fonts that store some letters as Unicode and ligatures in Latin-1/C1 slots, sometimes with ெ/ே/ை stored before the consonant) are repaired in `src/lib/legacyConverters.ts`.

**Garbled PDF text layers.** PDFs exported from Word with TAU-Marutham often contain wrong Unicode, even though they look correct: தலைமை comes out as "தமலமம" and நாள் as "நோள்". `src/lib/tamilTextIntegrity.ts` detects this, and the pages are re-read by OCR: Gemini when online, on-device Tesseract when offline. On-device OCR keeps the two address columns apart by using word positions (`src/lib/ocrLayout.ts`).

**Word output** has no header or footer text. The document title heading is off by default; you can turn it on in the export dialog.

**Light and dark themes.** The app follows the device setting until you pick a theme with the sun/moon button. Components use semantic colour tokens (`ink-*` surfaces, `strong`/`fg`/`muted`/`subtle` text, `overlay` washes, `accent`/`success` text), all defined in `src/index.css`.

**PDF tools engines.** The Android APK uses PDFBox-Android (the `TamifyPdf` bridge), so large files never pass through JavaScript. Browsers use pdf-lib in memory. Either way, nothing is uploaded. In the browser, a split with several parts downloads as a single ZIP.

**OCR fallback order for scans:** server Gemini → Gemini with the key stored on the device → on-device Tesseract. A failure at any stage moves on to the next one. Results from on-device OCR are labelled as such, and the app warns when a scanned PDF had more pages than it could process (limit: 15).

## Run locally

Prerequisites: Node.js 20+

```bash
npm install
cp .env.example .env.local   # set GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

| Script | What it does |
|---|---|
| `npm run dev` | Express + Vite dev server |
| `npm run build` | Production web build (`dist/`) + bundled server (`dist/server.cjs`) |
| `npm start` | Serve the production build |
| `npm test` | Regression suite (`test-runner.ts`) |
| `npm run lint` | Type-check |
| `npm run android:sync` | Copy `dist/` into the Android app's bundled assets |

`predev`/`prebuild` copy the Tesseract worker and WASM core from `node_modules` into `public/tesseract/` (git-ignored). The Tamil and English language data downloads on first use and is then cached in IndexedDB and by the service worker. Users can pre-download it from **Tools → Offline OCR தயார் செய்**.

## Server configuration

See `.env.example`. `/api/ocr-ensemble` spends your Gemini key, so it is protected:

- per-IP rate limit (`OCR_RATE_LIMIT_PER_MIN`, default 8/min) and a concurrency cap (`OCR_MAX_CONCURRENT`, default 4)
- cross-site browser requests are rejected; the Android app origin and anything in `ALLOWED_ORIGINS` are allowed
- optional shared secret `TAMIFY_ACCESS_TOKEN` (sent as `X-Tamify-Token`) for non-browser clients
- body limit `MAX_BODY_SIZE` (default 25 MB)
- the Python/Tesseract second-opinion OCR is opt-in (`ENABLE_SECOND_OCR=true`) and has a timeout (`SECOND_OCR_TIMEOUT_MS`)

## Android

```bash
npm run build && npm run android:sync
cd Android && ./gradlew assembleDebug        # needs JDK 17+ and the Android SDK
```

The APK loads the web build from local assets through `WebViewAssetLoader`. Its JS bridge stores the Gemini key in app-private preferences, which are excluded from backups.

## Python desktop suite

`python_offline_suite/` contains a Tkinter desktop app and a CLI for batch conversion (Python + Tesseract). It can be downloaded as a ZIP from **Tools**.
