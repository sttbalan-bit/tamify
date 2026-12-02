import { DocInfo, PdfOpError } from './pdfEngine';

export interface PickedDoc extends DocInfo {
  name: string;
}

export interface OrganizerError {
  status: 'NEEDS_PASSWORD' | 'CORRUPT';
  name: string;
}

declare global {
  interface Window {
    __organizer?: {
      onPicked: (d: { docs: PickedDoc[] }) => void | Promise<void>;
      onError: (e: OrganizerError) => void;
    };
  }
}

export const organizerAvailable = () => typeof window !== 'undefined' && !!window.TamifyPdf;
export const pickPdfs = () => window.TamifyPdf!.pickPdfs();

/** Single subscription point for native -> JS events. Returns an unsubscribe fn. */
export function subscribe(h: {
  onPicked: (d: { docs: PickedDoc[] }) => void | Promise<void>;
  onError: (e: OrganizerError) => void;
}) {
  window.__organizer = h;
  return () => {
    if (window.__organizer === h) delete window.__organizer;
  };
}

/** Streams a work file to Downloads/Tamify natively without Base64 copies. */
export function exportPdf(docId: string, name: string): Promise<{ uri: string; name: string }> {
  return new Promise((resolve, reject) => {
    const cb = `__exp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    (window as any)[cb] = (r: any) => {
      delete (window as any)[cb];
      if (r.ok) resolve(r.value);
      else reject(new PdfOpError(r.code ?? 'IO', r.error ?? 'Export failed'));
    };
    window.TamifyPdf!.exportPdf(docId, name, cb);
  });
}

export const friendlyError = (e: unknown): string => {
  if (e instanceof PdfOpError) {
    if (e.code === 'NEEDS_PASSWORD') {
      return 'இந்த PDF கடவுச்சொல்லால் பூட்டப்பட்டுள்ளது (password-protected) — திறக்க முடியவில்லை.';
    }
    if (e.code === 'CORRUPT') {
      return 'இந்த PDF சேதமடைந்துள்ளது அல்லது ஆதரிக்கப்படவில்லை (damaged or unsupported).';
    }
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong.';
};
