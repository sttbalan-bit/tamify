export interface RecentDoc {
  uri: string;
  name: string;
  pages: number;
  lastOpened: number;
  lastPage: number;
}

export interface OpenedDoc {
  docId: string;
  uri: string;
  name: string;
  pages: number;
  sizeBytes: number;
  lastPage: number;
  sizes: [number, number][];
  bookmarks: number[];
}

export interface ReaderError {
  status: 'NEEDS_PASSWORD' | 'CORRUPT';
  name: string;
}

interface NativeReader {
  pickPdf(): void;
  openRecent(uri: string): void;
  closeDoc(id: string): void;
  recents(): string;
  removeRecent(uri: string): void;
  setLastPage(uri: string, p: number): void;
  toggleBookmark(uri: string, p: number): boolean;
  print(id: string, name: string): void;
  share(id: string, name: string): void;
}

type ReaderEvent =
  | { kind: 'onOpened'; payload: OpenedDoc }
  | { kind: 'onError'; payload: ReaderError };

declare global {
  interface Window {
    TamifyReader?: NativeReader;
    __reader?: { onOpened: (d: OpenedDoc) => void; onError: (e: ReaderError) => void };
    __readerDispatch?: (fn: 'onOpened' | 'onError', payload: any) => void;
    __pendingReaderEvent?: ReaderEvent;
    __onReaderIntentOpen?: () => void;
  }
}

export const readerAvailable = () => typeof window !== 'undefined' && !!window.TamifyReader;
const native = () => window.TamifyReader!;

export const ASSET_BASE = 'https://appassets.androidplatform.net';
export const pageUrl = (docId: string, page1: number, widthPx: number) =>
  `${ASSET_BASE}/work/${docId}/page/${page1}/${Math.round(widthPx)}.jpg`;
export const pdfUrl = (docId: string) => `${ASSET_BASE}/work/${docId}.pdf`;

/**
 * Installs an early window dispatcher in App root so PDFs launched via ACTION_VIEW / ACTION_SEND
 * before the lazy Reader tab mounts are buffered and bring the Reader view forward automatically.
 */
export function installEarlyReaderDispatcher(onActivateReaderTab: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.__onReaderIntentOpen = onActivateReaderTab;
  window.__readerDispatch = (fn, payload) => {
    window.__onReaderIntentOpen?.();
    if (window.__reader) {
      window.__reader[fn](payload);
    } else {
      window.__pendingReaderEvent = { kind: fn, payload };
    }
  };
  return () => {
    delete window.__onReaderIntentOpen;
    delete window.__readerDispatch;
  };
}

export const reader = {
  pick: () => native().pickPdf(),
  openRecent: (uri: string) => native().openRecent(uri),
  close: (id: string) => native().closeDoc(id),
  recents: (): RecentDoc[] => {
    try {
      return JSON.parse(native().recents());
    } catch {
      return [];
    }
  },
  removeRecent: (uri: string) => native().removeRecent(uri),
  setLastPage: (uri: string, p: number) => native().setLastPage(uri, p),
  toggleBookmark: (uri: string, p: number) => native().toggleBookmark(uri, p),
  print: (id: string, name: string) => native().print(id, name),
  share: (id: string, name: string) => native().share(id, name),

  /** Single subscription point for native -> JS reader events with cold-start replay. */
  subscribe(h: { onOpened: (d: OpenedDoc) => void; onError: (e: ReaderError) => void }) {
    window.__reader = h;
    if (window.__pendingReaderEvent) {
      const ev = window.__pendingReaderEvent;
      delete window.__pendingReaderEvent;
      if (ev.kind === 'onOpened') h.onOpened(ev.payload);
      else h.onError(ev.payload);
    }
    return () => {
      if (window.__reader === h) delete window.__reader;
    };
  },
};
