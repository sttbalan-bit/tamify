// Browser/Node implementation of PdfEngine on pdf-lib for unit tests and non-Android fallback.
// Android uses AndroidPdfEngine (PDFBox) so large PDFs never enter JS memory.
import { PDFDocument, PDFPage, degrees as deg } from 'pdf-lib';
import { DocInfo, Insets, PdfEngine, PdfOpError } from './pdfEngine';

export class PdfLibEngine implements PdfEngine {
  private docs = new Map<string, Uint8Array>();
  private n = 0;

  /** Test/web helper: register existing bytes as a document handle. */
  async register(bytes: Uint8Array): Promise<DocInfo> {
    try {
      return await this.store(await PDFDocument.load(bytes));
    } catch (e: any) {
      throw new PdfOpError(
        /encrypt/i.test(String(e?.message)) ? 'NEEDS_PASSWORD' : 'CORRUPT',
        String(e?.message ?? e)
      );
    }
  }

  bytes(docId: string): Uint8Array {
    return this.get(docId);
  }

  private get(id: string) {
    const b = this.docs.get(id);
    if (!b) throw new PdfOpError('NOT_FOUND', `Unknown document ${id}`);
    return b;
  }

  private async load(id: string) {
    try {
      return await PDFDocument.load(this.get(id));
    } catch (e: any) {
      if (e instanceof PdfOpError) throw e;
      throw new PdfOpError(
        /encrypt/i.test(String(e?.message)) ? 'NEEDS_PASSWORD' : 'CORRUPT',
        String(e?.message ?? e)
      );
    }
  }

  private async store(doc: PDFDocument): Promise<DocInfo> {
    const id = `mem-${++this.n}`;
    this.docs.set(id, await doc.save());
    return {
      docId: id,
      pages: doc.getPageCount(),
      sizes: doc
        .getPages()
        .map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())] as [number, number]),
    };
  }

  private check(pages: number[], total: number) {
    if (!pages.length) throw new PdfOpError('BAD_ARGS', 'No pages selected');
    for (const p of pages) {
      if (!Number.isInteger(p) || p < 1 || p > total) {
        throw new PdfOpError('BAD_ARGS', `Page ${p} is outside 1–${total}`);
      }
    }
  }

  async merge(ids: string[]) {
    if (ids.length < 1) throw new PdfOpError('BAD_ARGS', 'Nothing to merge');
    const out = await PDFDocument.create();
    for (const id of ids) {
      const src = await this.load(id);
      (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    }
    return this.store(out);
  }

  async assemble(id: string, order: number[]) {
    const src = await this.load(id);
    this.check(order, src.getPageCount());
    const out = await PDFDocument.create();
    for (const p of order) {
      const [c] = await out.copyPages(src, [p - 1]);
      out.addPage(c);
    }
    return this.store(out);
  }

  async deletePages(id: string, pages: number[]) {
    const doc = await this.load(id);
    this.check(pages, doc.getPageCount());
    const uniq = [...new Set(pages)].sort((a, b) => b - a);
    if (uniq.length >= doc.getPageCount()) {
      throw new PdfOpError('BAD_ARGS', 'Cannot delete every page');
    }
    uniq.forEach((p) => doc.removePage(p - 1));
    return this.store(doc);
  }

  async rotate(id: string, pages: number[], degrees: 90 | 180 | 270) {
    const doc = await this.load(id);
    this.check(pages, doc.getPageCount());
    for (const p of new Set(pages)) {
      const pg = doc.getPage(p - 1);
      pg.setRotation(deg((((pg.getRotation().angle + degrees) % 360) + 360) % 360));
    }
    return this.store(doc);
  }

  async insertBlank(id: string, after: number, count: number) {
    const doc = await this.load(id);
    const n = doc.getPageCount();
    if (!Number.isInteger(after) || after < 0 || after > n || count < 1 || count > 100) {
      throw new PdfOpError('BAD_ARGS', 'Bad blank-page request');
    }
    const ref = doc.getPage(Math.max(0, after - 1));
    for (let i = 0; i < count; i++) {
      doc.insertPage(after + i, [ref.getWidth(), ref.getHeight()]);
    }
    return this.store(doc);
  }

  async crop(id: string, pages: number[], v: Insets) {
    const doc = await this.load(id);
    this.check(pages, doc.getPageCount());
    for (const p of new Set(pages)) {
      const pg: PDFPage = doc.getPage(p - 1);
      const box = pg.getCropBox();
      const rot = ((pg.getRotation().angle % 360) + 360) % 360;
      const u =
        rot === 90
          ? { l: v.top, t: v.right, r: v.bottom, b: v.left }
          : rot === 180
          ? { l: v.right, t: v.bottom, r: v.left, b: v.top }
          : rot === 270
          ? { l: v.bottom, t: v.left, r: v.top, b: v.right }
          : { l: v.left, t: v.top, r: v.right, b: v.bottom };
      const w = box.width - u.l - u.r;
      const h = box.height - u.t - u.b;
      if (w < 36 || h < 36) {
        throw new PdfOpError('BAD_ARGS', 'Crop leaves less than 0.5 inch');
      }
      pg.setCropBox(box.x + u.l, box.y + u.b, w, h);
    }
    return this.store(doc);
  }

  async discard(id: string) {
    this.docs.delete(id);
  }
}
