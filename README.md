<div align="center">

# Tamify+

**Tamil document toolkit for government offices: OCR, legacy-font conversion, exact-layout Word and Excel export, and reply letters.**

Web app · Android app · Offline desktop suite

[Features](#features) · [Download the Android app](#android-app) · [Run locally](#run-locally) · [Privacy](#privacy) · [For developers](#for-developers)

</div>

---

Tamify+ turns Tamil PDFs and scans into editable Word and Excel files. It works with
Unicode Tamil and with the older font encodings still used in many offices
(BAMINI, TSCII, TAB/TAM, Vaanavil). It also drafts official reply letters in the
format of your own department's model letter.

## Features

### 1. PDF → Word (exact layout)
- Keeps the page layout of a digital PDF: line breaks, paragraph spacing, indents,
  hanging labels (`1.`, `(அ)`, `பார்வை:`), centred headings, right-aligned blocks and tables.
- Scanned PDFs and photos are read with OCR (see [OCR](#4-ocr)) and rebuilt as a clean Word document.
- Fixes common Tamil glyph-order problems in legacy PDFs, such as லை, ரை, கை or பொ appearing shuffled.
- Choice of Word font, including the TAU family (TAU-Marutham and others) and Noto Sans Tamil.
- **Line editor:** correct any line before export, and hear any line read aloud.
- **Automatic grammar check** (offline): suggests sandhi fixes (e.g. அந்த கடிதம் → அந்தக் கடிதம்) and common spelling fixes; accept or ignore each one. Accepted fixes keep the exact Word layout.
- Input by file upload, phone camera, or pasted legacy-font text.

### 2. PDF → Excel
- Rebuilds tables with merged cells, column widths and row structure.
- Long lists that run over many pages (seniority lists, staff lists) become **one sheet with the header once**.
- Letters and non-table pages are placed in position columns so nothing is lost.

### 3. Reply letters (பதில் கடிதம்)
- Upload the letter you received; Tamify+ reads the subject, reference, date and sender.
- **Model-letter templates:** upload your department's own model reply (DEO, CEO or any office, as .docx, digital PDF or .txt).
  The reply comes out in **exactly that format**: letterhead, reference block, spacing and signature stay the same; only the reply content changes.
- **Voice typing** 🎤 in every field, including the main reply box, in Tamil or English.
- **Tamil keyboards** built in, with no install needed:
  - **Tamil99**, the Tamil Nadu Government standard layout.
  - **Phonetic**: type `thalaimai aasiriyar` and get தலைமை ஆசிரியர்.
- **Automatic grammar check** in the reply editor, offline: sandhi, -ப்படு forms and common official-word misspellings, with accept / ignore.
- **Official phrase bank:** tap ready-made sentences in Tamil government style to insert them at the cursor.
  There are five groups: opening, action, deadline, information and closing.
- Link to the Tamil Virtual Academy dictionaries for word lookup.
- Edit the content only, or the whole letter.
- Save as **Word, PDF, JPEG, Excel or .txt**.

### 4. OCR
- Gemini-based OCR for scanned letters, Government Orders and tables. You need your own Gemini API key, entered in ⚙ Settings.
- Sandhi checks for common OCR spelling slips.
- Fully offline Tesseract OCR is available in the [desktop suite](#offline-desktop-suite-python).

### 5. Legacy font converter
- BAMINI, TSCII, TAB/TAM and Vaanavil to Unicode, with automatic encoding detection.
- Paste legacy text in the PDF → Word tab (or open a legacy-font PDF), then export it as Unicode Word or Excel.

### 6. Batch (தொகுதி)
- Queue many PDFs or images at once, then download all the results as one ZIP.

### 7. PDF Reader
- Recent documents, page navigation, zoom, view modes, bookmarks, text search and reading backdrops.

### 8. PDF Organizer
- Merge, split, reorder, rotate, extract and delete pages, then save a new PDF.

### 9. Searchable PDF
- Adds an invisible Tamil text layer to scanned PDFs, so you can search and copy from them in any PDF viewer.

### 10. Extras
- **Read aloud:** Tamil text-to-speech for any line, using native speech on Android and the browser's speech elsewhere.
- **Downloads shortcut** 📂 in the header:
  - On Android it opens `Downloads/Tamify` in the Files app.
  - In a browser it lists the files saved this session, which you can open or save again.
- Light and dark themes, and a mobile-friendly layout.

## Android app

**[Download `tamify-debug.apk`](tamify+/Android/tamify-debug.apk)** (about 23 MB, Android 7.0 or later)

1. Download the APK on your phone. On GitHub, open the file and tap **View raw** or **Download**.
2. Allow **Install unknown apps** for your browser or Files app when Android asks.
3. Open **Tamify** and add your Gemini key in ⚙ Settings if you need OCR.

Files you save go to **Downloads/Tamify**. Tap 📂 in the app to open that folder.

> This is a debug build, signed with a development key. If an older Tamify is installed and the update refuses to install, uninstall the old one first.

## Run locally

You need **Node.js 20 or later**.

```bash
cd tamify+
npm install
cp .env.example .env.local    # then put your own GEMINI_API_KEY in it (optional)
npm run dev                   # http://localhost:3000
```

For production:

```bash
npm run build && npm start
```

### Offline desktop suite (Python)
The [`tamify+/python_offline_suite`](tamify+/python_offline_suite) folder contains a Tkinter desktop app and a command-line batch tool.
They do legacy-font conversion, Tesseract OCR and Word export **with no internet and no API key**.
It can also be built into a single Windows `.exe`. See its [README](tamify+/python_offline_suite/README.md).

## Privacy

- **Model letters stay on your device.** They are read in the browser or app, never uploaded or stored on a server, and removed from memory as soon as the reply is created. No other user can see them.
- Legacy-font conversion, Word, Excel and PDF export, the PDF Reader, the Organizer and the keyboards all run locally.
- OCR of scanned pages sends the page image to Google Gemini using **your own** API key. Digital PDFs do not need OCR.
- The repository contains no API keys. Keep yours in `.env.local`, which git ignores.

## For developers

| | |
|---|---|
| Stack | React 19, Vite, Tailwind CSS v4, Express, TypeScript |
| Documents | `docx`, `xlsx-js-style`, `pdf-lib`, `pdfjs-dist`, `fontkit` |
| Android | Kotlin WebView shell (`tamify+/Android`), minSdk 24, targetSdk 34 |

```bash
npm test         # test suite (128 tests)
npm run lint     # type-check
npm run build    # web build into dist/
```

To rebuild the Android app:
1. Run `npm run build`.
2. Copy `dist/` (without `server.cjs`) into `Android/app/src/main/assets/`.
3. Run `gradle assembleDebug` in `Android/`.

Contributor notes are in [`tamify+/CLAUDE.md`](tamify+/CLAUDE.md) and [`tamify+/docs/claude/`](tamify+/docs/claude).

## Credits

- **[Tamil Virtual Academy](https://www.tamilvu.org/)** (தமிழ் இணையக் கல்விக்கழகம்): the TAU fonts, the Tamil99 keyboard standard and the dictionaries.
  Tamify+ **links** to their fonts and dictionaries; it does not bundle them.
  Install the TAU fonts from their site so that Word files display in TAU-Marutham.
- **Noto Sans Tamil** by Google, under the SIL Open Font License. It is bundled as the on-screen and fallback font.
