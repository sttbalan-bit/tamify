export interface DocInfo {
  docId: string;
  pages: number;
  sizes: [number, number][]; // sizes in PDF points
}

export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PdfEngine {
  /** Concatenate documents in order (also used for appending PDFs). */
  merge(docIds: string[]): Promise<DocInfo>;
  /** Build a new doc from 1-based source pages in order (backs reorder, extract, duplicate, split). */
  assemble(docId: string, order: number[]): Promise<DocInfo>;
  /** Delete selected 1-based pages from a copy while keeping remaining annotations/forms. */
  deletePages(docId: string, pages: number[]): Promise<DocInfo>;
  rotate(docId: string, pages: number[], degrees: 90 | 180 | 270): Promise<DocInfo>;
  /** Insert `count` blank pages after 1-based page `after` (0 = at start), matching neighbour size. */
  insertBlank(docId: string, after: number, count: number): Promise<DocInfo>;
  /** Crop by visual insets (points), accounting for page rotation. */
  crop(docId: string, pages: number[], insets: Insets): Promise<DocInfo>;
  /** Free an unreachable work document. */
  discard(docId: string): Promise<void>;
}

export class PdfOpError extends Error {
  constructor(
    public code: 'NEEDS_PASSWORD' | 'CORRUPT' | 'BAD_ARGS' | 'NOT_FOUND' | 'IO',
    message: string
  ) {
    super(message);
  }
}

declare global {
  interface Window {
    TamifyPdf?: {
      pdfOp(op: string, json: string): void;
      pickPdfs(): void;
      exportPdf(docId: string, name: string, cb: string): void;
    };
  }
}

/** Android implementation delegating to PDFBox-Android via the TamifyPdf bridge. */
export class AndroidPdfEngine implements PdfEngine {
  private call<T>(op: string, args: object): Promise<T> {
    return new Promise((resolve, reject) => {
      const cb = `__pdf_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      (window as any)[cb] = (r: { ok: boolean; value?: T; code?: string; error?: string }) => {
        delete (window as any)[cb];
        if (r.ok) {
          resolve(r.value as T);
        } else {
          reject(new PdfOpError((r.code as any) ?? 'IO', r.error ?? 'PDF operation failed'));
        }
      };
      window.TamifyPdf!.pdfOp(op, JSON.stringify({ ...args, cb }));
    });
  }

  merge = (docIds: string[]) => this.call<DocInfo>('merge', { docIds });
  assemble = (docId: string, order: number[]) => this.call<DocInfo>('assemble', { docId, order });
  deletePages = (docId: string, pages: number[]) => this.call<DocInfo>('delete', { docId, pages });
  rotate = (docId: string, pages: number[], degrees: 90 | 180 | 270) =>
    this.call<DocInfo>('rotate', { docId, pages, degrees });
  insertBlank = (docId: string, after: number, count: number) =>
    this.call<DocInfo>('insertBlank', { docId, after, count });
  crop = (docId: string, pages: number[], insets: Insets) =>
    this.call<DocInfo>('crop', { docId, ...insets, pages });
  discard = (docId: string) => this.call<void>('discard', { docId });
}
