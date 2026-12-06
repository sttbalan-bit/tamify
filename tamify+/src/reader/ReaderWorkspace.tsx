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
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  FolderOpen,
  LayoutGrid,
  Loader2,
  Moon,
  Printer,
  Search,
  Share2,
  Smartphone,
  Star,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
  pdfjs.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
}

// Reading backdrop: 'dark' scopes the dark token palette to the page canvas only;
// 'light' follows the app theme.
type Theme = 'dark' | 'light';

/** Compact toolbar button (icon-first, ≥40px tap target). */
const tb = (active = false) =>
  `btn btn-ghost btn-sm min-h-10 min-w-10 px-2.5 ${active ? 'bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary' : ''}`;
const Divider = () => <span aria-hidden className="hidden sm:block w-px h-6 bg-line mx-0.5" />;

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
      className="relative shrink-0 bg-white rounded-sm ring-1 ring-ink/10 shadow-[var(--shadow-pop)]"
      style={{ width: cssWidth, height: h }}
    >
      {!loaded && (
        <div className="absolute inset-0 grid place-items-center font-mono text-sm text-muted animate-pulse">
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
        className={`w-full h-full ${loaded ? 'block' : 'hidden'}`}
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
  const [theme, setTheme] = useState<Theme>('dark');
  const [panel, setPanel] = useState<null | 'thumbs' | 'search' | 'marks'>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 800));
  const scroller = useRef<HTMLDivElement>(null);
  const searchToken = useRef(0);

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

  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  // ---------- Home / Recents ----------
  if (!doc) {
    const available = readerAvailable();
    return (
      <div className="space-y-6 min-h-[70vh]">
        <section className="card p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="eyebrow">Phase 1 · Native reader</p>
                <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight mt-0.5">PDF Reader</h1>
                <p className="text-sm text-ink-2 leading-relaxed mt-1 max-w-2xl">
                  Fast page rendering with resume, bookmarks, text search, print and share.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                id="btn-reader-open-pdf"
                className="btn btn-primary min-h-10"
                onClick={() => reader.pick()}
                disabled={!readerAvailable()}
              >
                <FolderOpen className="w-4 h-4" />
                Open PDF
              </button>
              <button
                className="btn btn-secondary min-h-10"
                onClick={() => setTheme((x) => (x === 'dark' ? 'light' : 'dark'))}
                title="Reading backdrop"
              >
                <ThemeIcon className="w-4 h-4" />
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div role="alert" className="flex items-start gap-3 rounded-xl bg-danger-soft text-danger px-4 py-3 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              {error.status === 'NEEDS_PASSWORD'
                ? `“${error.name}” is password-protected and cannot be opened here yet.`
                : `“${error.name}” could not be read (corrupt or unsupported PDF).`}
            </p>
          </div>
        )}

        {!available ? (
          <section className="card p-8 sm:p-12 flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-4">
              <Smartphone className="w-6 h-6" />
            </div>
            <h2 className="text-ink font-semibold text-base sm:text-lg">Needs the Tamify Android app</h2>
            <p className="text-muted text-sm mt-2 max-w-md leading-relaxed">
              The high-speed native PDF reader runs inside the Tamify Android app.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-xl text-left">
              {[
                { icon: Bookmark, label: 'Bookmarks & resume' },
                { icon: Search, label: 'Search the text layer' },
                { icon: Columns2, label: 'Two-page & scroll' },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="card-inset px-3 py-2.5 flex items-center gap-2.5 text-xs text-ink-2">
                  <Icon className="w-4 h-4 text-primary shrink-0" />
                  {label}
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="section-title">Recent Documents</h2>
              {recents.length > 0 && <span className="chip-muted font-mono">{recents.length}</span>}
            </div>
            {recents.length === 0 && (
              <div className="flex flex-col items-center text-center py-8">
                <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-3">
                  <FileText className="w-6 h-6" />
                </div>
                <p className="text-ink font-semibold">No recent documents.</p>
                <p className="text-muted text-sm mt-1">Open a PDF to start reading.</p>
              </div>
            )}
            <div className="space-y-2">
              {recents.map((r) => (
                <div key={r.uri} className="flex gap-2 items-center">
                  <button
                    className="flex-1 min-w-0 flex items-center gap-3 text-left card-inset px-3 py-2.5 min-h-12 hover:border-primary/40 hover:bg-primary-soft/40 transition-colors cursor-pointer"
                    onClick={() => reader.openRecent(r.uri)}
                  >
                    <span className="w-9 h-9 shrink-0 rounded-lg bg-surface text-primary border border-line flex items-center justify-center">
                      <FileText className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{r.name}</span>
                      <small className="block font-mono text-xs text-muted">
                        {r.pages} pages · resume p.{r.lastPage}
                      </small>
                    </span>
                  </button>
                  <button
                    aria-label={`Remove ${r.name}`}
                    className="btn btn-ghost min-h-10 min-w-10 px-2"
                    onClick={() => {
                      reader.removeRecent(r.uri);
                      setRecents(reader.recents());
                    }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ---------- Active Reader ----------
  const marked = bookmarks.includes(page);
  return (
    <div className="card overflow-hidden flex flex-col h-[calc(100vh-9.5rem)] min-h-[480px]">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 px-2 py-1.5 border-b border-line bg-surface/95 backdrop-blur">
        <button
          className={tb()}
          onClick={() => {
            if (readerAvailable()) reader.close(doc.docId);
            setDoc(null);
          }}
          aria-label="Back to recent documents"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="hidden lg:block max-w-[14rem] truncate text-sm font-semibold text-ink px-1" title={doc.name}>
          {doc.name}
        </span>
        <Divider />
        <div className="flex items-center gap-1">
          <button className={tb()} onClick={() => goTo(step(page, doc.pages, mode, -1), true)} aria-label="Previous page">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            aria-label="Page number"
            inputMode="numeric"
            value={pageDraft}
            className="input w-14 min-h-10 px-2 py-1.5 text-center font-mono"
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
          <span className="font-mono text-xs text-muted px-1">/ {doc.pages}</span>
          <button className={tb()} onClick={() => goTo(step(page, doc.pages, mode, 1), true)} aria-label="Next page">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <Divider />
        <div className="flex items-center gap-1">
          <button className={tb()} onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))} aria-label="Zoom out">
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs text-ink-2 w-11 text-center">{Math.round(zoom * 100)}%</span>
          <button className={tb()} onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))} aria-label="Zoom in">
            <ZoomIn className="w-4 h-4" />
          </button>
          <select
            aria-label="View mode"
            className="input w-auto min-h-10 py-1.5 pl-2.5 pr-7 text-xs"
            value={mode}
            onChange={(e) => setMode(e.target.value as ViewMode)}
          >
            <option value="continuous">Continuous</option>
            <option value="single">Single</option>
            <option value="double">Two-page</option>
          </select>
        </div>
        <Divider />
        <div className="flex items-center gap-1">
          <button className={tb(panel === 'thumbs')} onClick={() => setPanel((p) => (p === 'thumbs' ? null : 'thumbs'))}>
            <LayoutGrid className="w-4 h-4" />
            <span className="hidden md:inline">Pages</span>
          </button>
          <button className={tb(panel === 'search')} onClick={() => setPanel((p) => (p === 'search' ? null : 'search'))}>
            <Search className="w-4 h-4" />
            <span className="hidden md:inline">Search</span>
          </button>
          <button className={tb(panel === 'marks')} onClick={() => setPanel((p) => (p === 'marks' ? null : 'marks'))}>
            <Bookmark className="w-4 h-4" />
            <span className="hidden md:inline">Marks</span>
          </button>
          <button
            className={`${tb()} ${marked ? 'text-warning dark:text-accent' : ''}`}
            onClick={toggleMark}
            aria-pressed={marked}
            aria-label="Bookmark current page"
          >
            <Star className="w-4 h-4" fill={marked ? 'currentColor' : 'none'} />
          </button>
        </div>
        <span className="flex-1" />
        <div className="flex items-center gap-1">
          <button className={tb()} onClick={() => reader.print(doc.docId, doc.name)}>
            <Printer className="w-4 h-4" />
            <span className="hidden md:inline">Print</span>
          </button>
          <button className={tb()} onClick={() => reader.share(doc.docId, doc.name)}>
            <Share2 className="w-4 h-4" />
            <span className="hidden md:inline">Share</span>
          </button>
          <button className={tb()} onClick={() => setTheme((x) => (x === 'dark' ? 'light' : 'dark'))} title="Reading backdrop">
            <ThemeIcon className="w-4 h-4" />
            <span className="hidden md:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {panel && (
          <aside className="w-44 sm:w-52 shrink-0 overflow-y-auto p-2 border-r border-line bg-surface space-y-2">
            {panel === 'thumbs' &&
              Array.from({ length: doc.pages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => goTo(p)}
                  className={`block w-full rounded-xl border-2 p-1.5 transition-colors cursor-pointer ${
                    p === page ? 'border-primary bg-primary-soft' : 'border-transparent hover:bg-ink/5'
                  }`}
                >
                  <img
                    loading="lazy"
                    src={pageUrl(doc.docId, p, 128)}
                    alt={`Page ${p}`}
                    className="w-full bg-white rounded-md ring-1 ring-ink/10"
                  />
                  <small className={`block mt-1 font-mono text-xs ${p === page ? 'text-primary font-semibold' : 'text-muted'}`}>
                    {p}
                  </small>
                </button>
              ))}
            {panel === 'search' && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch();
                  }}
                  className="relative"
                >
                  <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    aria-label="Search text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="input pl-9 min-h-10"
                    placeholder="Search…"
                  />
                </form>
                {searching && (
                  <p className="flex items-center gap-2 text-xs text-muted px-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" /> Searching…
                  </p>
                )}
                {!searching && query && hits.length === 0 && (
                  <p className="text-xs text-muted px-1 leading-relaxed">No matches. Scanned pages have no text layer.</p>
                )}
                {hits.map((h, i) => (
                  <button
                    key={i}
                    className="block w-full text-left rounded-lg px-2.5 py-2 hover:bg-ink/5 transition-colors cursor-pointer"
                    onClick={() => goTo(h.page)}
                  >
                    <b className="chip-primary font-mono">p.{h.page}</b>{' '}
                    <small className="text-xs text-ink-2 leading-relaxed">{h.snippet}</small>
                  </button>
                ))}
              </>
            )}
            {panel === 'marks' &&
              (bookmarks.length === 0 ? (
                <div className="flex flex-col items-center text-center py-6 px-2">
                  <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center mb-2">
                    <Bookmark className="w-4 h-4" />
                  </div>
                  <p className="text-xs text-muted">No bookmarks. Tap ★ on a page.</p>
                </div>
              ) : (
                bookmarks.map((p) => (
                  <button
                    key={p}
                    className={`flex items-center gap-2 w-full min-h-10 rounded-lg px-2.5 text-sm transition-colors cursor-pointer ${
                      p === page ? 'bg-primary-soft text-primary font-semibold' : 'text-ink-2 hover:bg-ink/5'
                    }`}
                    onClick={() => goTo(p)}
                  >
                    <Star className="w-3.5 h-3.5 text-warning dark:text-accent" fill="currentColor" />
                    Page {p}
                  </button>
                ))
              ))}
          </aside>
        )}

        <div
          ref={scroller}
          className={`flex-1 overflow-auto flex gap-4 p-3 sm:p-6 ${
            theme === 'dark' ? 'dark bg-bg' : 'bg-surface-2'
          } ${mode === 'double' ? 'flex-row items-start justify-center' : 'flex-col items-center'}`}
        >
          {visiblePages.map((p) => (
            <PageImage key={`${p}-${cssWidth}`} doc={doc} page={p} cssWidth={cssWidth} />
          ))}
        </div>
      </div>
    </div>
  );
}
