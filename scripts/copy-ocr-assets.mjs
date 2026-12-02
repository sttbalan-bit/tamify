// Copies the Tesseract.js worker and WASM cores into public/tesseract so the
// on-device OCR works without a CDN (and therefore offline / inside the APK).
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const outDir = path.resolve('public', 'tesseract');
mkdirSync(outDir, { recursive: true });

const tessDist = path.dirname(require.resolve('tesseract.js/dist/worker.min.js'));
const coreDir = path.dirname(require.resolve('tesseract.js-core/package.json'));

const files = [
  [path.join(tessDist, 'worker.min.js'), 'worker.min.js'],
  [path.join(coreDir, 'tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
  [path.join(coreDir, 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js']
];

for (const [src, name] of files) {
  if (!existsSync(src)) {
    console.warn(`[copy-ocr-assets] missing ${src}`);
    continue;
  }
  copyFileSync(src, path.join(outDir, name));
}
console.log(`[copy-ocr-assets] OCR engine copied to ${path.relative(process.cwd(), outDir)}`);
