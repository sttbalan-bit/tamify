/** Browser / Android WebView implementations of the Phase 3 pipeline deps. */
import { runTamifyOcrEnsemble } from '../lib/clientOcrEngine';
import type { PipelineDeps, RasterPage } from './searchablePipeline';

/** Long edge target for OCR + band detection; ~200 dpi on A4. */
const TARGET_PX = 1700;

export async function rasterizePage(page: any): Promise<RasterPage> {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, TARGET_PX / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
    gray[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  const jpegBase64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  const out = { gray, width: canvas.width, height: canvas.height, jpegBase64 };
  canvas.width = canvas.height = 0;
  return out;
}

let fontPromise: Promise<Uint8Array> | null = null;
export function loadTamilFont(): Promise<Uint8Array> {
  fontPromise ??= fetch('./fonts/NotoSansTamil-Regular.ttf')
    .then((r) => {
      if (!r.ok) throw new Error(`Tamil font missing (${r.status})`);
      return r.arrayBuffer();
    })
    .then((b) => new Uint8Array(b))
    .catch((e) => {
      fontPromise = null;
      throw e;
    });
  return fontPromise;
}

export function makeOcr(fileName: string): PipelineDeps['ocr'] {
  return async (jpegBase64, pageNumber) => {
    const r = await runTamifyOcrEnsemble({
      imageBase64: `data:image/jpeg;base64,${jpegBase64}`,
      mimeType: 'image/jpeg',
      requestedEncoding: 'SCANNED_IMAGE_OCR',
      userHint: `${fileName} — page ${pageNumber}`,
    });
    const lines = r.lines?.map((l) => l.tamilText).filter(Boolean) ?? [];
    return lines.length ? lines : (r.fullUnicodeText ?? '').split('\n');
  };
}

export const browserDeps = (fileName: string): PipelineDeps => ({
  loadFont: loadTamilFont,
  rasterize: rasterizePage,
  ocr: makeOcr(fileName),
});
