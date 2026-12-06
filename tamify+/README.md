# Tamify+ app

This folder holds the Tamify+ web app, the Android app and the offline Python suite.
For the full feature list, the Android download and privacy notes, see the [main README](../README.md).

## Quick start

```bash
npm install
cp .env.example .env.local    # put your own GEMINI_API_KEY in it (optional; needed only for OCR of scans)
npm run dev                   # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (Express + Vite) on port 3000 |
| `npm test` | Test suite |
| `npm run lint` | Type-check |
| `npm run build` / `npm start` | Production build and server |

| Folder | Contents |
|---|---|
| `src/` | React app (`components/`, `lib/`, `reader/`, `organizer/`, `searchable/`) |
| `server.ts` | Express API (OCR, legacy conversion, morphology) |
| `Android/` | Kotlin WebView app; `Android/tamify-debug.apk` is the latest build |
| `python_offline_suite/` | Offline desktop app and command-line batch tool |
| `docs/claude/` | Contributor notes (architecture, workflows, status) |
