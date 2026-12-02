import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  OpenedDoc,
  ReaderError,
  RecentDoc,
  pageUrl,
  pdfUrl,
  reader,
  readerAvailable,
} from './readerBridge';
import {
  SearchHit,
  ViewMode,
  ZOOM_STEP,
  clampPage,
  clampZoom,
  findInText,
  pageHeight,
  requestWidth,
  spreadFor,
  step,
} from './readerLogic';

if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
  pdfjs.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
}

type Theme = 'dark' | 'light';
const THEMES: Record<Theme, { bg: string; bar: string; fg: string; accent: string }> = {
  // Matches the app's Night / Day design tokens (src/index.css).
  dark: { bg: '#0b0f1a', bar: '#121829', fg: '#d6dbe6', accent: '#f5b83d' },
  light: { bg: '#f6f2ea', bar: '#ffffff', fg: '#141a2c', accent: '#9c5600' },
};

const PageImage: React.FC<{
  doc: OpenedDoc;
  page: number;
  cssWidth: number;
}> = ({
  doc,
  page,
  cssWidth,
}) => {
  const [loaded, setLoaded] = useState(false);
  const h = pageHeight(doc.sizes[page - 1], cssWidth);
  const src = pageUrl(doc.docId, page, requestWidth(cssWidth, window.devicePixelRatio || 1));

  return (
    <div
      data-page={page}
      style={{
        width: cssWidth,
        height: h,
        background: '#fff',
        position: 'relative',
        flexShrink: 0,
        boxShadow: '0 1px 6px #0006',
      }}
    >
      {!loaded && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#888' }}>
          {page}
        </div>
      )}
      <img
        src={src}
        alt={`Page ${page}`}
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        style={{ width: '100%', height: '100%', display: loaded ? 'block' : 'none' }}
      />
    </div>
  );
}

export default function ReaderWorkspace() {
  const [doc, setDoc] = useState<OpenedDoc | null>(null);
  const [error, setError] = useState<ReaderError | null>(null);
  const [recents, setRecents] = useState<RecentDoc[]>([]);
  const [mode, setMode] = useState<ViewMode>('continuous');
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [pageDraft, setPageDraft] = useState('1');
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  );
  const [panel, setPanel] = useState<null | 'thumbs' | 'search' | 'marks'>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 800));
  const scroller = useRef<HTMLDivElement>(null);
  const searchToken = useRef(0);
  const t = THEMES[theme];

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(
    () =>
      reader.subscribe({
        onOpened: (d) => {
          setError(null);
          setDoc(d);
          setBookmarks(d.bookmarks);
          setPage(d.lastPage);
          setPageDraft(String(d.lastPage));
          setZoom(1);
          setHits([]);
          setQuery('');
        },
        onError: (e) => setError(e),
      }),
    []
  );

  useEffect(() => {
    if (readerAvailable() && !doc) {
      setRecents(reader.recents());
    }
  }, [doc]);

  useEffect(() => {
    return () => {
      if (doc && readerAvailable()) {
        reader.close(doc.docId);
      }
    };
  }, [doc]);

  useEffect(() => {
    setPageDraft(String(page));
  }, [page]);

  const baseWidth = Math.max(220, Math.min(vw - 24, 900) * (mode === 'double' ? 0.48 : 1));
  const cssWidth = Math.round(baseWidth * zoom);

  const goTo = useCallback(
    (p: number, smooth = false) => {
      if (!doc) return;
      const n = clampPage(p, doc.pages);
      setPage(n);
      setPageDraft(String(n));
      if (readerAvailable()) {
        reader.setLastPage(doc.uri, n);
      }
      if (mode === 'continuous') {
        scroller.current?.querySelector(`[data-page="${n}"]`)?.scrollIntoView({
          block: 'start',
          behavior: smooth ? 'smooth' : 'auto',
        });
      } else {
        scroller.current?.scrollTo({ top: 0 });
      }
    },
    [doc, mode]
  );

  // Track visible page while scrolling in continuous mode and persist resume page.
  useEffect(() => {
    if (!doc || mode !== 'continuous' || !scroller.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .map((e) => Number((e.target as HTMLElement).dataset.page))
          .filter((n) => !Number.isNaN(n))
          .sort((a, b) => a - b);
        if (visible.length) {
          setPage(visible[0]);
          if (readerAvailable()) {
            reader.setLastPage(doc.uri, visible[0]);
          }
        }
      },
      { root: scroller.current, threshold: 0.45 }
    );
    scroller.current.querySelectorAll('[data-page]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [doc, mode, cssWidth]);

  // Restore scroll position when document opens or view mode switches.
  useEffect(() => {
    if (doc) {
      requestAnimationFrame(() => goTo(page));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.docId, mode]);

  const runSearch = async () => {
    if (!doc || !query.trim()) return;
    const token = ++searchToken.current;
    setSearching(true);
    setHits([]);
    try {
      const pdf = await pdfjs.getDocument({ url: pdfUrl(doc.docId) }).promise;
      const all: SearchHit[] = [];
      try {
        for (let p = 1; p <= pdf.numPages && all.length < 200; p++) {
          if (token !== searchToken.current) {
            return;
          }
          const pdfPage = await pdf.getPage(p);
          const tc = await pdfPage.getTextContent();
          const joined = tc.items.map((item: any) => item.str ?? '').join(' ');
          all.push(...findInText(joined, query, p));
          pdfPage.cleanup?.();
          if (p % 10 === 0) setHits([...all]);
        }
        if (token === searchToken.current) setHits(all);
      } finally {
        if (typeof (pdf as any).destroy === 'function') {
          await (pdf as any).destroy();
        } else if (typeof (pdf as any).cleanup === 'function') {
          await (pdf as any).cleanup();
        }
      }
    } catch {
      if (token === searchToken.current) setHits([]);
    } finally {
      if (token === searchToken.current) setSearching(false);
    }
  };

  const toggleMark = () => {
    if (!doc || !readerAvailable()) return;
    const on = reader.toggleBookmark(doc.uri, page);
    setBookmarks((b) =>
      (on ? [...b, page] : b.filter((x) => x !== page)).sort((a, b2) => a - b2)
    );
  };

  const visiblePages = useMemo(() => {
    if (!doc) return [];
    if (mode === 'continuous') return Array.from({ length: doc.pages }, (_, i) => i + 1);
    return mode === 'double' ? spreadFor(page, doc.pages) : [page];
  }, [doc, mode, page]);

  const btn: React.CSSProperties = {
    background: 'none',
    border: `1px solid ${t.fg}33`,
    color: t.fg,
    borderRadius: 10,
    padding: '6px 12px',
    minHeight: 36,
    cursor: 'pointer',
  };

  // ---------- Home / Recents ----------
  if (!doc) {
    return (
      <div style={{ background: t.bg, color: t.fg, minHeight: '70vh', padding: 16, borderRadius: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              id="btn-reader-open-pdf"
              style={{ ...btn, background: t.accent, color: theme === 'light' ? '#fff' : '#000', fontWeight: 700, borderColor: t.accent }}
              onClick={() => reader.pick()}
              disabled={!readerAvailable()}
            >
              Open PDF
            </button>
            <button
              style={btn}
              onClick={() => setTheme((x) => (x === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
          {!readerAvailable() && (
            <p style={{ opacity: 0.75, fontSize: 13 }}>
              The high-speed native PDF reader runs inside the Tamify Android app.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" style={{ color: '#FF6B6B', marginBottom: 12 }}>
            {error.status === 'NEEDS_PASSWORD'
              ? `“${error.name}” is password-protected and cannot be opened here yet.`
              : `“${error.name}” could not be read (corrupt or unsupported PDF).`}
          </p>
        )}

        <h3 style={{ fontWeight: 700, marginBottom: 8 }}>Recent Documents</h3>
        {recents.length === 0 && <p style={{ opacity: 0.7, fontSize: 13 }}>No recent documents.</p>}
        {recents.map((r) => (
          <div
            key={r.uri}
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              padding: '8px 0',
              borderBottom: `1px solid ${t.fg}22`,
            }}
          >
            <button
              style={{ ...btn, flex: 1, textAlign: 'left' }}
              onClick={() => reader.openRecent(r.uri)}
            >
              {r.name}
              <br />
              <small style={{ opacity: 0.7 }}>
                {r.pages} pages · resume p.{r.lastPage}
              </small>
            </button>
            <button
              aria-label={`Remove ${r.name}`}
              style={btn}
              onClick={() => {
                reader.removeRecent(r.uri);
                setRecents(reader.recents());
              }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    );
  }

  // ---------- Active Reader ----------
  return (
    <div
      style={{
        background: t.bg,
        color: t.fg,
        height: 'calc(100vh - 9.5rem)',
        minHeight: 480,
        display: 'flex',
        flexDirection: 'column',
        border: `1px solid ${t.fg}22`,
        borderRadius: 8,
        overflow: 'hidden',
      }}
    >
      <div style={{ background: t.bar, display: 'flex', gap: 6, padding: 8, flexWrap: 'wrap', alignItems: 'center', borderBottom: `1px solid ${t.fg}22` }}>
        <button
          style={btn}
          onClick={() => {
            if (readerAvailable()) reader.close(doc.docId);
            setDoc(null);
          }}
          aria-label="Back to recent documents"
        >
          ←
        </button>
        <button style={btn} onClick={() => goTo(step(page, doc.pages, mode, -1), true)} aria-label="Previous page">
          ‹
        </button>
        <input
          aria-label="Page number"
          inputMode="numeric"
          value={pageDraft}
          style={{ ...btn, width: 52, textAlign: 'center', cursor: 'text' }}
          onChange={(e) => setPageDraft(e.target.value)}
          onBlur={() => {
            const parsed = Number(pageDraft);
            if (Number.isFinite(parsed) && parsed >= 1) goTo(parsed);
            else setPageDraft(String(page));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const parsed = Number(pageDraft);
              if (Number.isFinite(parsed) && parsed >= 1) goTo(parsed);
              else setPageDraft(String(page));
            }
          }}
        />
        <span style={{ fontSize: 13 }}>/ {doc.pages}</span>
        <button style={btn} onClick={() => goTo(step(page, doc.pages, mode, 1), true)} aria-label="Next page">
          ›
        </button>
        <button style={btn} onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))} aria-label="Zoom out">
          −
        </button>
        <span style={{ fontSize: 13 }}>{Math.round(zoom * 100)}%</span>
        <button style={btn} onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))} aria-label="Zoom in">
          +
        </button>
        <select
          aria-label="View mode"
          style={{ ...btn, background: t.bar }}
          value={mode}
          onChange={(e) => setMode(e.target.value as ViewMode)}
        >
          <option value="continuous">Continuous</option>
          <option value="single">Single</option>
          <option value="double">Two-page</option>
        </select>
        <button style={btn} onClick={() => setPanel((p) => (p === 'thumbs' ? null : 'thumbs'))}>
          Pages
        </button>
        <button style={btn} onClick={() => setPanel((p) => (p === 'search' ? null : 'search'))}>
          Search
        </button>
        <button style={btn} onClick={() => setPanel((p) => (p === 'marks' ? null : 'marks'))}>
          Marks
        </button>
        <button
          style={{ ...btn, color: bookmarks.includes(page) ? t.accent : t.fg }}
          onClick={toggleMark}
          aria-pressed={bookmarks.includes(page)}
          aria-label="Bookmark current page"
        >
          ★
        </button>
        <button style={btn} onClick={() => reader.print(doc.docId, doc.name)}>
          Print
        </button>
        <button style={btn} onClick={() => reader.share(doc.docId, doc.name)}>
          Share
        </button>
        <button style={btn} onClick={() => setTheme((x) => (x === 'dark' ? 'light' : 'dark'))}>
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </div>

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {panel && (
          <aside style={{ width: 200, background: t.bar, overflowY: 'auto', padding: 8, borderRight: `1px solid ${t.fg}22` }}>
            {panel === 'thumbs' &&
              Array.from({ length: doc.pages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => goTo(p)}
                  style={{
                    ...btn,
                    display: 'block',
                    width: '100%',
                    marginBottom: 6,
                    padding: 4,
                    borderColor: p === page ? t.accent : undefined,
                  }}
                >
                  <img loading="lazy" src={pageUrl(doc.docId, p, 128)} alt={`Page ${p}`} style={{ width: '100%', background: '#fff' }} />
                  <small>{p}</small>
                </button>
              ))}
            {panel === 'search' && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch();
                  }}
                >
                  <input
                    aria-label="Search text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ ...btn, width: '100%', cursor: 'text' }}
                    placeholder="Search…"
                  />
                </form>
                {searching && <p style={{ fontSize: 13, marginTop: 8 }}>Searching…</p>}
                {!searching && query && hits.length === 0 && (
                  <p style={{ opacity: 0.7, fontSize: 13, marginTop: 8 }}>
                    No matches. Scanned pages have no text layer.
                  </p>
                )}
                {hits.map((h, i) => (
                  <button
                    key={i}
                    style={{ ...btn, display: 'block', width: '100%', textAlign: 'left', marginTop: 6 }}
                    onClick={() => goTo(h.page)}
                  >
                    <b>p.{h.page}</b> <small>{h.snippet}</small>
                  </button>
                ))}
              </>
            )}
            {panel === 'marks' &&
              (bookmarks.length === 0 ? (
                <p style={{ opacity: 0.7, fontSize: 13 }}>No bookmarks. Tap ★ on a page.</p>
              ) : (
                bookmarks.map((p) => (
                  <button
                    key={p}
                    style={{ ...btn, display: 'block', width: '100%', marginBottom: 6 }}
                    onClick={() => goTo(p)}
                  >
                    Page {p}
                  </button>
                ))
              ))}
          </aside>
        )}

        <div
          ref={scroller}
          style={{
            flex: 1,
            overflow: 'auto',
            display: 'flex',
            flexDirection: mode === 'double' ? 'row' : 'column',
            alignItems: mode === 'double' ? 'flex-start' : 'center',
            justifyContent: mode === 'double' ? 'center' : undefined,
            gap: 12,
            padding: 8,
          }}
        >
          {visiblePages.map((p) => (
            <PageImage key={`${p}-${cssWidth}`} doc={doc} page={p} cssWidth={cssWidth} />
          ))}
        </div>
      </div>
    </div>
  );
}
