/**
 * Keep U+00AD in pdf.js text extraction.
 *
 * pdf.js skips every Unicode "format" (Cf) character when it builds text
 * content. Tamil Nadu Government PDFs (TAU/Vanavil-style fonts) map the glyph
 * "னு" to U+00AD (soft hyphen), so "அனுப்பி" was extracted as "அப்பி".
 * We let U+00AD through; src/lib/legacyConverters maps it to "னு".
 *
 * Idempotent. Runs on postinstall / pretest / prebuild. Patches the Node copy
 * (tests, server) and the browser/APK worker in public/.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = [
  'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
  'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  'node_modules/pdfjs-dist/build/pdf.worker.mjs',
  'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
  'public/pdf.worker.min.mjs',
];
const FROM = '|(\\p{Cf}+))$/u';
const TO = '|((?:(?!\\u00ad)\\p{Cf})+))$/u';

let patched = 0;
for (const rel of FILES) {
  const file = resolve(root, rel);
  if (!existsSync(file)) continue;
  const src = readFileSync(file, 'utf8');
  if (src.includes(TO)) continue;
  const n = src.split(FROM).length - 1;
  if (n !== 1) {
    console.warn(`[patch-pdfjs] ${rel}: expected 1 match, found ${n}; not patched`);
    continue;
  }
  writeFileSync(file, src.replace(FROM, TO));
  patched++;
}
console.log(`[patch-pdfjs] soft-hyphen (U+00AD) kept in text: ${patched} file(s) patched`);
