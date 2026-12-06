# Tamify+ — project map

Tamil legacy-document toolkit: OCR (Gemini + optional Tesseract), BAMINI/TSCII/TAB
→ Unicode conversion, DOCX/XLSX export, plus a PDF Reader (Phase 1) and PDF
Organizer (Phase 2). Ships as a web app (Vite + Express), an Android WebView APK,
and an offline Python desktop suite. Git root is `D:/tamify+`; app lives in `tamify+/`.

## Workflow
```
read CLAUDE.md → routing table → open only the listed docs/claude/*.md
   → change code → npm test && npm run lint && npm run build
   → (Android touched?) copy dist into Android assets, rebuild APK
   → update docs/claude/status.md
```

## Routing table
| Task | Read |
|---|---|
| Orientation, what's next, known issues | docs/claude/status.md |
| Code layout, data flow, gotchas | docs/claude/architecture.md |
| Run / test / build / APK / commit | docs/claude/workflows.md |
| UI / styling / colours (design system) | docs/claude/design.md |
| Searchable PDF (Phase 3) | docs/claude/architecture.md (src/searchable) |
| OCR evidence / ClaimGate / second-OCR experiments | docs/claude/ocr-cycles.md (+ CYCLE_*_REPORT.md) |

## Hard rules
- OCR experiments are **additive only**: never change `fullUnicodeText`, `lines`,
  tables, metadata or Gemini selection in `/api/ocr-ensemble` without explicit ask.
- Raw BAMINI strict-equality fixture in `test-runner.ts` must keep passing.
- Tamil literals in tests: build with `String.fromCodePoint` / `\u` escapes —
  shell/PowerShell transport corrupts them (see CYCLE_20_DIAGNOSIS.md).
- No fabricated evidence: don't present fixture text as real OCR output.
- UI: semantic tokens only (no raw hex / text-white / gray-*), see design.md.
- Never commit `.env*` (except `.env.example`) or API keys.
