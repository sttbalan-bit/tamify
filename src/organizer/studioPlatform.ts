/**
 * Platform adapter for the PDF Studio.
 *
 * Android APK: PDFBox-Android through the TamifyPdf bridge. Files are picked with the
 * system picker, thumbnails come from the native renderer (/work/ path handler) and
 * results stream straight to Downloads/Tamify, so large PDFs never enter JS memory.
 *
 * Browser / PWA: pdf-lib in memory, pdf.js thumbnails, downloads (or a ZIP for many parts).
 * Everything runs on the device; nothing is uploaded.
 */
import { DocInfo, PdfEngine, AndroidPdfEngine } from './pdfEngine';
import { PdfLibEngine } from './pdfLibEngine';
import { PickedDoc, exportPdf, organizerAvailable, pickPdfs, subscribe } from './organizerBridge';
import { pageUrl } from '../reader/readerBridge';
import { getPdfJs } from '../lib/pdfExtractor';
import { downloadBlobSafely } from '../lib/androidBridge';

export interface SavedOutput {
  name: string;
  location: string;
}

export interface StudioPlatform {
  native: boolean;
  engine: PdfEngine;
  /** Web only: turn chosen files into engine documents. */
  importFiles(files: File[]): Promise<{ docs: PickedDoc[]; errors: string[] }>;
  /** Android only: open the system multi-file picker; results arrive via onPicked. */
  pickNative(): void;
  listen(h: { onPicked: (docs: PickedDoc[]) => void; onError: (name: string, status: string) => void }): () => void;
  thumbnail(doc: DocInfo, page: number, widthPx: number): Promise<string>;
  save(docId: string, name: string): Promise<SavedOutput>;
  saveMany(parts: { docId: string; name: string }[], zipName: string): Promise<SavedOutput[]>;
}

/* ---------------- Android ---------------- */

function androidPlatform(): StudioPlatform {
  const engine = new AndroidPdfEngine();
  return {
    native: true,
    engine,
    importFiles: async () => ({ docs: [], errors: [] }),
    pickNative: () => pickPdfs(),
    listen: (h) =>
      subscribe({
        onPicked: ({ docs }) => h.onPicked(docs),
        onError: (e) => h.onError(e.name, e.status)
      }),
    thumbnail: async (doc, page, w) => pageUrl(doc.docId, page, w),
    save: async (docId, name) => {
      const r = await exportPdf(docId, name);
      return { name: r.name, location: `Downloads/Tamify/${r.name}` };
    },
    saveMany: async (parts) => {
      const out: SavedOutput[] = [];
      for (const p of parts) {
        const r = await exportPdf(p.docId, p.name);
        out.push({ name: r.name, location: `Downloads/Tamify/${r.name}` });
      }
      return out;
    }
  };
}

/* ---------------- Browser ---------------- */

function webPlatform(): StudioPlatform {
  const engine = new PdfLibEngine();
  const pdfjsDocs = new Map<string, Promise<any>>();
  const thumbs = new Map<string, string>();

  const pdfjsDoc = (docId: string) => {
    let p = pdfjsDocs.get(docId);
    if (!p) {
      p = getPdfJs().then((pdfjs) => pdfjs.getDocument({ data: engine.bytes(docId).slice() }).promise);
      pdfjsDocs.set(docId, p);
    }
    return p;
  };

  // Render thumbnails one at a time so a 300-page PDF doesn't freeze the page.
  let queue: Promise<unknown> = Promise.resolve();
  const render = (docId: string, page: number, w: number) => {
    const key = `${docId}:${page}:${w}`;
    const hit = thumbs.get(key);
    if (hit) return Promise.resolve(hit);
    const job = queue.then(async () => {
      const doc = await pdfjsDoc(docId);
      const pg = await doc.getPage(page);
      const base = pg.getViewport({ scale: 1 });
      const vp = pg.getViewport({ scale: w / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pg.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const url = canvas.toDataURL('image/jpeg', 0.72);
      thumbs.set(key, url);
      pg.cleanup?.();
      return url;
    });
    queue = job.catch(() => undefined);
    return job;
  };

  const blobOf = (docId: string) => new Blob([engine.bytes(docId).slice()], { type: 'application/pdf' });

  return {
    native: false,
    engine: {
      ...bindAll(engine),
      discard: async (id: string) => {
        pdfjsDocs.get(id)?.then((d) => d.destroy?.()).catch(() => undefined);
        pdfjsDocs.delete(id);
        for (const k of [...thumbs.keys()]) if (k.startsWith(`${id}:`)) thumbs.delete(k);
        await engine.discard(id);
      }
    },
    importFiles: async (files) => {
      const docs: PickedDoc[] = [];
      const errors: string[] = [];
      for (const f of files) {
        if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
          errors.push(`${f.name}: PDF அல்ல (not a PDF)`);
          continue;
        }
        try {
          const info = await engine.register(new Uint8Array(await f.arrayBuffer()));
          docs.push({ ...info, name: f.name });
        } catch (e: any) {
          errors.push(
            `${f.name}: ${e?.code === 'NEEDS_PASSWORD' ? 'கடவுச்சொல் பூட்டு (password-protected)' : 'சேதமடைந்த PDF (damaged)'}`
          );
        }
      }
      return { docs, errors };
    },
    pickNative: () => undefined,
    listen: () => () => undefined,
    thumbnail: (doc, page, w) => render(doc.docId, page, w),
    save: async (docId, name) => {
      const info = await downloadBlobSafely(blobOf(docId), name);
      return { name: info.fileName, location: info.displayLocation };
    },
    saveMany: async (parts, zipName) => {
      if (parts.length === 1) {
        const info = await downloadBlobSafely(blobOf(parts[0].docId), parts[0].name);
        return [{ name: info.fileName, location: info.displayLocation }];
      }
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const p of parts) zip.file(p.name, engine.bytes(p.docId));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const info = await downloadBlobSafely(blob, zipName);
      return [{ name: info.fileName, location: info.displayLocation }];
    }
  };
}

function bindAll(e: PdfLibEngine): PdfEngine {
  return {
    merge: e.merge.bind(e),
    assemble: e.assemble.bind(e),
    deletePages: e.deletePages.bind(e),
    rotate: e.rotate.bind(e),
    insertBlank: e.insertBlank.bind(e),
    crop: e.crop.bind(e),
    discard: e.discard.bind(e)
  };
}

let instance: StudioPlatform | null = null;
export function studioPlatform(): StudioPlatform {
  if (!instance) instance = organizerAvailable() ? androidPlatform() : webPlatform();
  return instance;
}
