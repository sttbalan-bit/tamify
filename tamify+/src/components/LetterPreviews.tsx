import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { buildDocumentBlocks } from '../lib/documentBlocks';
import { runDeterministicOfflineOcr } from '../lib/clientOcrEngine';
import { decodeBase64ToUint8Array, getPdfJs } from '../lib/pdfExtractor';

const MAX_PAGES = 12;

/** Incoming letter shown as it was received: PDF pages, the photo, or the text on a sheet. */
export function IncomingLetterView({
  dataUrl,
  mime,
  text,
}: {
  dataUrl: string | null;
  mime: string;
  text: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [pageInfo, setPageInfo] = useState('');
  const isPdf = !!dataUrl && /pdf/i.test(mime);

  useEffect(() => {
    if (!isPdf || !dataUrl) return;
    let cancelled = false;
    let task: any = null;
    const el = holder.current;
    if (el) el.replaceChildren();
    setState('loading');
    (async () => {
      try {
        const pdfjs = await getPdfJs();
        task = pdfjs.getDocument({ data: decodeBase64ToUint8Array(dataUrl), isEvalSupported: false } as any);
        const doc = await task.promise;
        const n = Math.min(doc.numPages, MAX_PAGES);
        for (let p = 1; p <= n && !cancelled; p++) {
          const page = await doc.getPage(p);
          const vp = page.getViewport({ scale: 1.6 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(vp.width);
          canvas.height = Math.ceil(vp.height);
          canvas.className = 'block w-full h-auto rounded-md border border-line shadow-[var(--shadow-card)] bg-paper';
          canvas.setAttribute('aria-label', `Page ${p}`);
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, canvas } as any).promise;
          if (!cancelled) holder.current?.appendChild(canvas);
        }
        if (!cancelled) {
          setPageInfo(doc.numPages > n ? `${n} / ${doc.numPages} pages` : `${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`);
          setState('done');
        }
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
      try {
        task?.destroy?.();
      } catch {
        /* ignore */
      }
    };
  }, [dataUrl, isPdf]);

  if (isPdf) {
    return (
      <div id="incoming-letter-pdf-view" className="space-y-2">
        {state === 'loading' && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> PDF பக்கங்கள் ஏற்றப்படுகின்றன…
          </p>
        )}
        {state === 'error' && <p className="text-xs text-danger">PDF-ஐக் காட்ட இயலவில்லை.</p>}
        <div ref={holder} className="space-y-3" />
        {state === 'done' && <p className="text-xs text-muted font-mono text-right">{pageInfo}</p>}
      </div>
    );
  }
  if (dataUrl && /^image\//i.test(mime)) {
    return (
      <img
        id="incoming-letter-image-view"
        src={dataUrl}
        alt="Incoming letter"
        className="block w-full h-auto rounded-md border border-line shadow-[var(--shadow-card)]"
      />
    );
  }
  if (text.trim()) {
    return (
      <div className="rounded-md border border-line bg-paper text-paper-ink shadow-[var(--shadow-card)] px-5 py-6">
        <pre className="tamil whitespace-pre-wrap break-words font-[inherit] text-[13px] leading-[1.85]">{text}</pre>
      </div>
    );
  }
  return null;
}

/** The reply letter laid out like a Word page: same roles as the .docx / PDF export. */
export function WordPageView({ text }: { text: string }) {
  const blocks = useMemo(
    () => buildDocumentBlocks(runDeterministicOfflineOcr(text || ' ', 'UNICODE', 'Reply letter')),
    [text]
  );
  return (
    <article
      id="reply-word-view"
      aria-label="Reply letter, Word page view"
      className="tamil mx-auto w-full max-w-[794px] bg-paper text-paper-ink rounded-sm border border-line shadow-[var(--shadow-pop)] px-[8%] py-[9%] text-[13.5px] sm:text-[15px] leading-[1.75] min-h-[560px]"
      style={{ fontFamily: '"Noto Sans Tamil Variable", "Noto Sans Tamil", "Nirmala UI", sans-serif' }}
    >
      {blocks.map((b, i) => {
        if (b.kind === 'table') {
          const t = b.table;
          return (
            <table key={i} className="w-full my-3 border-collapse text-[0.9em]">
              {t.headers?.length ? (
                <thead>
                  <tr>
                    {t.headers.map((h, c) => (
                      <th key={c} className="border border-paper-ink/40 px-2 py-1 font-bold text-left">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
              ) : null}
              <tbody>
                {t.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, c) => (
                      <td key={c} className="border border-paper-ink/40 px-2 py-1 align-top">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
        const line = b.line.tamilText.replace(/\*\*/g, '').trim();
        if (!line) return <div key={i} className="h-[0.6em]" />;
        switch (b.role) {
          case 'title':
            return (
              <p key={i} className="text-center font-bold text-[1.3em] mt-1 mb-3">
                {line}
              </p>
            );
          case 'header':
            return (
              <p key={i} className="text-center font-bold text-[1.08em] mt-2 mb-1">
                {line}
              </p>
            );
          case 'signature':
            return (
              <p key={i} className="text-right font-bold mt-4 mb-1">
                {line}
              </p>
            );
          case 'label':
            return (
              <p key={i} className="font-bold my-1">
                {line}
              </p>
            );
          default:
            return (
              <p key={i} className={`my-1 whitespace-pre-wrap ${b.underline ? 'underline' : ''}`}>
                {line}
              </p>
            );
        }
      })}
    </article>
  );
}

/** A department-model reply drawn exactly as the Word / PDF export will lay it out. */
export function LayoutLetterView({ pages }: { pages: import('../lib/layoutModel').LetterPage[] }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      const { ensureLayoutFonts, renderLetterPages } = await import('../lib/layoutRender');
      await ensureLayoutFonts();
      if (!alive || !holder.current) return;
      const { canvases } = renderLetterPages(pages, 2);
      holder.current.replaceChildren(
        ...canvases.map((c) => {
          c.className = 'block w-full h-auto rounded-sm border border-line shadow-[var(--shadow-pop)]';
          return c;
        })
      );
    }, 120); // typing in the edit box re-renders at most every 120 ms
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [pages]);
  return <div ref={holder} id="reply-layout-view" className="mx-auto flex w-full max-w-[820px] flex-col gap-4" />;
}
