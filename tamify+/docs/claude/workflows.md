# Workflows

Run from `tamify+/`.

| What | Command |
|---|---|
| Install | `npm install` |
| Dev server | `npm run dev` (tsx server.ts; needs `GEMINI_API_KEY` in `.env.local`) |
| Tests | `npm test` (tsx test-runner.ts — prints pass/total) |
| Typecheck | `npm run lint` |
| Build | `npm run build` → `dist/` (Vite client + bundled `dist/server.cjs`) |
| Python suite | see `python_offline_suite/README.md` |

## Android APK (verified 2026-12-07)
1. `npm run build`, then copy the dist client files (NOT `server.cjs*`) into
   `Android/app/src/main/assets/`, deleting the old `assets/assets/` hashed bundle first.
2. `./gradlew` is broken here (env leaks a Ghidra path). Use the cached Gradle 8.7
   from PowerShell, overriding the committed `org.gradle.java.home` (points to a
   JDK path that does not exist on this machine):
   `& "D:\caches\gradle\wrapper\dists\gradle-8.7-bin\bhs2wmbdwecv87pi65oeuq5iu\gradle-8.7\bin\gradle.bat" assembleDebug --no-daemon -q "-Dorg.gradle.java.home=D:/re-suite/java"`
   (`GRADLE_USER_HOME=D:\caches\gradle`: Gradle caches live on D:, keep them off C:.)
   (`Android/local.properties` with `sdk.dir=C:/Users/Admin/AppData/Local/Android/Sdk`, gitignored.)
3. Copy `app/build/outputs/apk/debug/app-debug.apk` → `Android/tamify-debug.apk`.

## Commit
- Git root is `D:/tamify+`; branch `main`. Commit only when asked.
- Per-cycle OCR work historically wrote a `CYCLE_NN_REPORT.md`.
