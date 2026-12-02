/**
 * On-device OCR fallback (Tesseract.js, Tamil + English).
 *
 * Used when there is no network, no Gemini key, or Gemini fails. Accuracy on
 * Tamil scans is lower than Gemini, so results are labelled as such.
 *
 * Worker + WASM core are self-hosted under /tesseract/ (copied from
 * node_modules by scripts/copy-ocr-assets.mjs). Language data is fetched once
 * from the tessdata CDN and then cached in IndexedDB by Tesseract.js and in the
 * service worker cache, so later runs work fully offline.
 */
import { layoutTextFromBlocks } from './ocrLayout';

export interface OfflineOcrImage {
  base64: string; // raw base64 or data URL
  mimeType: string;
  pageNumber?: number;
}

export interface OfflineOcrPage {
  pageNumber: number;
  text: string;
  confidence: number; // 0..1
}

export interface OfflineOcrResult {
  text: string;
  pages: OfflineOcrPage[];
  meanConfidence: number; // 0..1
}

export type OfflineOcrProgress = (info: { stage: string; progress: number; page?: number; totalPages?: number }) => void;

const LANGS = 'tam+eng';
const READY_FLAG = 'tamify_offline_ocr_ready';

function assetBase(): string {
  if (typeof window === 'undefined') return '/tesseract';
  return new URL('./tesseract', window.location.href).href.replace(/\/$/, '');
}

let workerPromise: Promise<any> | null = null;
let progressListener: OfflineOcrProgress | null = null;

async function getWorker(): Promise<any> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const base = assetBase();
      const worker = await createWorker(LANGS, 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: base,
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          progressListener?.({ stage: m.status, progress: m.progress || 0 });
        }
      });
      try {
        localStorage.setItem(READY_FLAG, '1');
      } catch {
        /* storage unavailable */
      }
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** True once the OCR engine + language data have been downloaded at least once on this device. */
export function isOfflineOcrPrepared(): boolean {
  try {
    return localStorage.getItem(READY_FLAG) === '1';
  } catch {
    return false;
  }
}

/** Download the OCR engine and Tamil/English language data so OCR works without a connection. */
export async function prepareOfflineOcr(onProgress?: OfflineOcrProgress): Promise<void> {
  progressListener = onProgress || null;
  try {
    await getWorker();
  } finally {
    progressListener = null;
  }
}

function toDataUrl(img: OfflineOcrImage): string {
  return img.base64.startsWith('data:') ? img.base64 : `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}`;
}

export async function runOfflineOcr(images: OfflineOcrImage[], onProgress?: OfflineOcrProgress): Promise<OfflineOcrResult> {
  if (images.length === 0) throw new Error('No images to recognise.');
  progressListener = onProgress || null;
  try {
    const worker = await getWorker();
    const pages: OfflineOcrPage[] = [];
    for (let i = 0; i < images.length; i++) {
      const pageNumber = images[i].pageNumber ?? i + 1;
      onProgress?.({ stage: 'recognizing', progress: i / images.length, page: i + 1, totalPages: images.length });
      const { data } = await worker.recognize(toDataUrl(images[i]), {}, { text: true, blocks: true } as any);
      // Keep side-by-side columns (அனுப்புநர் | பெறுநர்) apart using word positions.
      const laidOut = layoutTextFromBlocks((data as any).blocks);
      pages.push({
        pageNumber,
        text: cleanTesseractTamil(laidOut ?? data.text ?? ''),
        confidence: Math.max(0, Math.min(1, (data.confidence || 0) / 100))
      });
    }
    const meanConfidence = pages.reduce((sum, p) => sum + p.confidence, 0) / pages.length;
    return { text: pages.map((p) => p.text).join('\n\n'), pages, meanConfidence };
  } finally {
    progressListener = null;
  }
}

/**
 * Tesseract's Tamil model often inserts spaces before dependent vowel signs and
 * pulli, and emits stray pipes/underscores from table rules. Fix the safe cases.
 */
export function cleanTesseractTamil(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[​-‍﻿]/g, '')
    .replace(/[ \t]+([ா-்ௗ])/g, '$1')
    .replace(/[|_]{2,}/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((l) =>
      l
        .trim()
        // Vowel signs / pulli with no consonant before them are speckle noise ("|்", "் சுருக்கெழுத்து").
        .replace(/(^|[^க-ஹா-்ௗ])[ா-்ௗ]+/g, '$1')
        // Stray quote marks before the first word, empty column cells at the ends.
        .replace(/^[”“"'‘’`,]+\s*/, '')
        .replace(/(?:\s*\|)+\s*$/, '')
        .replace(/^\s*(?:\|\s*)+/, '')
        .replace(/\|\s*(?=\|)/g, '')
        // Common misread of ந.க.எண் (the first full stop is lost).
        .replace(/(^|[^஀-௿])நக\.\s*எண்/g, '$1ந.க.எண்')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
    )
    // A line that is a single Latin letter or only punctuation is scan noise.
    .filter((l) => !/^(?:[A-Za-z]|[^\p{L}\p{N}]+)$/u.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
