/**
 * Phase 3 — scanned PDF -> searchable PDF.
 *
 * For each page: skip if it already has a text layer (unless forced), else
 * rasterize, detect ink bands, OCR, lay the OCR lines onto the bands, and
 * finally write all layers into the original PDF (page images untouched).
 * Raster + OCR are injected so the pipeline is testable without a browser.
 */
import { getPdfJs } from '../lib/pdfExtractor';
import { detectLineBands } from './lineBands';
import { layoutPage } from './textLayerLayout';
import { PageLayer, BuildReport, buildSearchablePdf } from './searchablePdf';

export interface RasterPage {
  /** Grayscale, one byte per pixel, row-major. */
  gray: ArrayLike<number>;
  width: number;
  height: number;
  /** JPEG of the same raster for OCR (no data: prefix). */
  jpegBase64: string;
}

export interface PipelineDeps {
  loadFont(): Promise<Uint8Array>;
  /** Render a pdf.js page. */
  rasterize(page: any): Promise<RasterPage>;
  /** OCR one page image, returning lines in reading order. */
  ocr(jpegBase64: string, pageNumber: number): Promise<string[]>;
}

export type PageStatus = 'OCR' | 'HAS_TEXT' | 'EMPTY' | 'FAILED' | 'SKIPPED';

export interface PageOutcome {
  page: number;
  status: PageStatus;
  lines: number;
  bands: number;
  text?: string;
  error?: string;
}

export interface PipelineOptions {
  /** OCR even pages that already contain text. */
  force?: boolean;
  /** 1-based pages to process; default all. */
  pages?: number[];
  onProgress?: (done: number, total: number, outcome: PageOutcome) => void;
  signal?: AbortSignal;
}

export interface PipelineResult {
  bytes: Uint8Array | null;
  pages: PageOutcome[];
  report: BuildReport | null;
}

/** Characters (non-whitespace) of existing text that count as "already searchable". */
export const EXISTING_TEXT_MIN = 25;

export async function makeSearchable(
  src: Uint8Array,
  deps: PipelineDeps,
  opts: PipelineOptions = {}
): Promise<PipelineResult> {
  const pdfjs = await getPdfJs();
  const isNode = typeof window === 'undefined';
  const task = pdfjs.getDocument({
    data: src.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    ...(isNode ? { disableWorker: true } : {}),
  } as any);
  const pdf = await task.promise;

  const wanted = (opts.pages?.length ? opts.pages : Array.from({ length: pdf.numPages }, (_, i) => i + 1))
    .filter((p) => p >= 1 && p <= pdf.numPages);
  const outcomes: PageOutcome[] = [];
  const layers: PageLayer[] = [];

  try {
    for (let i = 0; i < wanted.length; i++) {
      const n = wanted[i];
      let out: PageOutcome;
      if (opts.signal?.aborted) {
        out = { page: n, status: 'SKIPPED', lines: 0, bands: 0 };
      } else {
        try {
          const page = await pdf.getPage(n);
          const existing = (await page.getTextContent()).items
            .map((it: any) => it.str ?? '')
            .join('')
            .replace(/\s+/g, '');
          if (!opts.force && existing.length >= EXISTING_TEXT_MIN) {
            out = { page: n, status: 'HAS_TEXT', lines: 0, bands: 0 };
          } else {
            const raster = await deps.rasterize(page);
            const bands = detectLineBands(raster.gray, raster.width, raster.height);
            const lines = (await deps.ocr(raster.jpegBase64, n)).filter((l) => l.trim());
            const vp = page.getViewport({ scale: 1 });
            const placements = layoutPage({
              lines,
              bands,
              imageWidth: raster.width,
              imageHeight: raster.height,
              pageWidth: vp.width,
              pageHeight: vp.height,
            });
            if (placements.length) layers.push({ pageIndex: n - 1, placements });
            out = {
              page: n,
              status: placements.length ? 'OCR' : 'EMPTY',
              lines: placements.length ? lines.length : 0,
              bands: bands.length,
              text: lines.join('\n'),
            };
          }
          page.cleanup?.();
        } catch (e) {
          out = { page: n, status: 'FAILED', lines: 0, bands: 0, error: e instanceof Error ? e.message : String(e) };
        }
      }
      outcomes.push(out);
      opts.onProgress?.(i + 1, wanted.length, out);
    }
  } finally {
    await task.destroy();
  }

  if (!layers.length) return { bytes: null, pages: outcomes, report: null };
  const { bytes, report } = await buildSearchablePdf(src, layers, await deps.loadFont());
  return { bytes, pages: outcomes, report };
}
