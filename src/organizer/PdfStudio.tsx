import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Combine,
  Copy,
  FileOutput,
  FilePlus2,
  LayoutGrid,
  Loader2,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  ShieldCheck,
  SquarePlus,
  Trash2,
  Undo2,
  Upload,
  X
} from 'lucide-react';
import { DocInfo } from './pdfEngine';
import { PickedDoc, friendlyError } from './organizerBridge';
import {
  History,
  SplitMode,
  canDelete,
  dropOrder,
  duplicateOrder,
  identity,
  moveOrder,
  parseRanges,
  partName,
  rangePages,
  sortedSel,
  splitPlan
} from './organizerLogic';
import { SavedOutput, studioPlatform } from './studioPlatform';
import { readerAvailable } from '../reader/readerBridge';

const ReaderWorkspace = lazy(() => import('../reader/ReaderWorkspace'));

export type StudioMode = 'merge' | 'split' | 'extract' | 'organize' | 'read';

const MODES: { id: StudioMode; ta: string; en: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'merge', ta: 'இணை', en: 'Merge', hint: 'பல PDF-களை ஒரே கோப்பாக்கு', icon: Combine },
  { id: 'split', ta: 'பிரி', en: 'Split', hint: 'ஒரு PDF-ஐ பல கோப்புகளாகப் பிரி', icon: Scissors },
  { id: 'extract', ta: 'பக்கங்கள் எடு', en: 'Extract pages', hint: 'தேவையான பக்கங்களை மட்டும் எடு', icon: FileOutput },
  { id: 'organize', ta: 'ஒழுங்கமை', en: 'Organize', hint: 'சுழற்று, நீக்கு, வரிசை மாற்று', icon: LayoutGrid },
  { id: 'read', ta: 'படி', en: 'Read', hint: 'PDF வாசிப்பான்', icon: BookOpen }
];

const stripPdf = (n: string) => n.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_') || 'document';

/* ------------------------------------------------------------------ */
/* Thumbnail                                                           */
/* ------------------------------------------------------------------ */

const Thumb: React.FC<{ doc: DocInfo; page: number; width?: number; className?: string }> = ({
  doc,
  page,
  width = 180,
  className = ''
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const size = doc.sizes[page - 1] ?? [595, 842];

  useEffect(() => {
    setSrc(null);
    setFailed(false);
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        studioPlatform()
          .thumbnail(doc, page, width * Math.min(2, window.devicePixelRatio || 1))
          .then((u) => !cancelled && setSrc(u))
          .catch(() => !cancelled && setFailed(true));
      },
      { rootMargin: '300px' }
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [doc.docId, page, width]);

  return (
    <div
      ref={ref}
      className={`relative w-full bg-white rounded-md overflow-hidden ring-1 ring-black/10 ${className}`}
      style={{ aspectRatio: `${size[0]} / ${size[1]}` }}
    >
      {src ? (
        <img src={src} alt={`Page ${page}`} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-[11px] text-gray-400">
          {failed ? '—' : <Loader2 className="w-4 h-4 animate-spin" />}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Page grid (shared by Extract + Organize)                            */
/* ------------------------------------------------------------------ */

const PageGrid: React.FC<{
  doc: DocInfo;
  selected: Set<number>;
  onToggle: (page: number, range: boolean) => void;
  onDrop?: (beforePage: number) => void;
}> = ({ doc, selected, onToggle, onDrop }) => {
  const [dragOver, setDragOver] = useState<number | null>(null);
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-4">
      {identity(doc.pages).map((p) => {
        const on = selected.has(p);
        return (
          <button
            key={`${doc.docId}-${p}`}
            type="button"
            onClick={(e) => onToggle(p, e.shiftKey)}
            draggable={!!onDrop}
            onDragStart={(e) => {
              if (!selected.has(p)) onToggle(p, false);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(p));
            }}
            onDragOver={(e) => {
              if (!onDrop) return;
              e.preventDefault();
              setDragOver(p);
            }}
            onDragLeave={() => setDragOver((d) => (d === p ? null : d))}
            onDrop={(e) => {
              if (!onDrop) return;
              e.preventDefault();
              setDragOver(null);
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              onDrop(e.clientX > rect.left + rect.width / 2 ? p + 1 : p);
            }}
            aria-pressed={on}
            aria-label={`Page ${p}${on ? ' (selected)' : ''}`}
            className={`group relative p-1.5 !rounded-xl text-left transition cursor-pointer ${
              on ? 'bg-brand/15 ring-2 ring-brand' : 'bg-overlay/[0.03] ring-1 ring-overlay/10 hover:ring-overlay/30'
            } ${dragOver === p ? 'outline-2 outline-dashed outline-ok' : ''}`}
          >
            <Thumb doc={doc} page={p} />
            <span className="mt-1.5 flex items-center justify-between px-0.5">
              <span className="text-[12px] font-semibold text-fg tabular-nums">{p}</span>
              <span
                className={`h-4 w-4 rounded-full grid place-items-center text-[10px] font-bold transition ${
                  on ? 'bg-brand text-black' : 'ring-1 ring-overlay/25 text-transparent group-hover:ring-overlay/50'
                }`}
              >
                ✓
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }> = ({
  busy,
  children,
  className = '',
  ...rest
}) => (
  <button
    type="button"
    {...rest}
    disabled={rest.disabled || busy}
    className={`inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold bg-brand text-black hover:bg-brand-hover shadow-lg shadow-brand/20 disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer transition ${className}`}
  >
    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
    {children}
  </button>
);

const ToolButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ComponentType<{ className?: string }>; label: string; danger?: boolean }
> = ({ icon: Icon, label, danger, className = '', ...rest }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    {...rest}
    className={`inline-flex items-center gap-1.5 h-9 px-3 text-[12.5px] font-semibold ring-1 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
      danger
        ? 'text-red-400 ring-red-500/30 hover:bg-red-500/10'
        : 'text-fg ring-overlay/15 hover:bg-overlay/[0.07] hover:text-strong'
    } ${className}`}
  >
    <Icon className="w-4 h-4" />
    <span className="hidden sm:inline">{label}</span>
  </button>
);

const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <section className={`bg-ink-900 ring-1 ring-overlay/10 rounded-2xl p-4 sm:p-6 ${className}`}>{children}</section>
);

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

export const PdfStudio: React.FC<{ initialMode?: StudioMode }> = ({ initialMode = 'merge' }) => {
  const platform = studioPlatform();
  const canRead = readerAvailable();
  const [mode, setMode] = useState<StudioMode>(initialMode === 'read' && !canRead ? 'merge' : initialMode);
  const [docs, setDocs] = useState<PickedDoc[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; saved?: SavedOutput[] } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const appendTo = useRef<'library' | 'organize'>('library');

  // Split options
  const [splitMode, setSplitMode] = useState<SplitMode>('each');
  const [splitEvery, setSplitEvery] = useState(2);
  const [splitRanges, setSplitRanges] = useState('');
  // Extract options
  const [extractSel, setExtractSel] = useState<Set<number>>(new Set());
  const [extractRange, setExtractRange] = useState('');
  const [extractSeparate, setExtractSeparate] = useState(false);
  const lastClick = useRef<number | null>(null);
  // Merge
  const [mergeName, setMergeName] = useState('merged');
  // Organize
  const hist = useRef<History<DocInfo> | null>(null);
  const [orgSel, setOrgSel] = useState<Set<number>>(new Set());
  const [, bump] = useState(0);

  const active = useMemo(() => docs.find((d) => d.docId === activeId) ?? docs[0] ?? null, [docs, activeId]);
  const orgDoc = hist.current?.current ?? null;

  /* ---------- loading ---------- */

  const addDocs = useCallback((incoming: PickedDoc[], errors: string[] = []) => {
    if (incoming.length) {
      setDocs((prev) => [...prev, ...incoming]);
      setActiveId((cur) => cur ?? incoming[0].docId);
    }
    if (errors.length) setNotice({ kind: 'err', text: errors.join(' • ') });
    else if (incoming.length) setNotice(null);
  }, []);

  useEffect(
    () =>
      platform.listen({
        onPicked: (picked) => addDocs(picked),
        onError: (name, status) =>
          setNotice({
            kind: 'err',
            text: `${name}: ${status === 'NEEDS_PASSWORD' ? 'கடவுச்சொல் பூட்டு (password-protected)' : 'திறக்க முடியவில்லை (could not open)'}`
          })
      }),
    [platform, addDocs]
  );

  const openPicker = () => {
    if (platform.native) platform.pickNative();
    else fileInput.current?.click();
  };

  const onFiles = async (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setBusy('PDF ஏற்றப்படுகிறது…');
    try {
      const { docs: loaded, errors } = await platform.importFiles(files);
      addDocs(loaded, errors);
    } finally {
      setBusy(null);
    }
  };

  const removeDoc = (id: string) => {
    setDocs((prev) => prev.filter((d) => d.docId !== id));
    if (activeId === id) setActiveId(null);
    if (!hist.current?.all.some((d) => d.docId === id)) void platform.engine.discard(id).catch(() => undefined);
  };

  const moveDoc = (i: number, dir: -1 | 1) =>
    setDocs((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  /* ---------- running operations ---------- */

  const run = async (label: string, fn: () => Promise<{ text: string; saved?: SavedOutput[] } | void>) => {
    setBusy(label);
    setNotice(null);
    try {
      const r = await fn();
      if (r) setNotice({ kind: 'ok', ...r });
    } catch (e) {
      setNotice({ kind: 'err', text: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  };

  const doMerge = () =>
    run('இணைக்கப்படுகிறது…', async () => {
      const out = await platform.engine.merge(docs.map((d) => d.docId));
      const saved = await platform.save(out.docId, `${stripPdf(mergeName)}.pdf`);
      void platform.engine.discard(out.docId).catch(() => undefined);
      return { text: `${docs.length} PDF-கள் இணைக்கப்பட்டன — மொத்தம் ${out.pages} பக்கங்கள்.`, saved: [saved] };
    });

  const plan = active ? splitPlan(active.pages, splitMode, splitEvery, splitRanges) : null;

  const exportParts = async (src: PickedDoc, parts: number[][], suffix: string) => {
    const base = stripPdf(src.name);
    const made: { docId: string; name: string }[] = [];
    try {
      for (let i = 0; i < parts.length; i++) {
        setBusy(`பகுதி ${i + 1} / ${parts.length}…`);
        const d = await platform.engine.assemble(src.docId, parts[i]);
        made.push({ docId: d.docId, name: partName(base, parts[i]) });
      }
      return await platform.saveMany(made, `${base}_${suffix}.zip`);
    } finally {
      for (const m of made) void platform.engine.discard(m.docId).catch(() => undefined);
    }
  };

  const doSplit = () => {
    if (!active || !plan || !('parts' in plan)) return;
    return run('பிரிக்கப்படுகிறது…', async () => {
      const saved = await exportParts(active, plan.parts, 'split');
      return {
        text: `${plan.parts.length} கோப்புகளாகப் பிரிக்கப்பட்டது${!platform.native && plan.parts.length > 1 ? ' (ZIP)' : ''}.`,
        saved
      };
    });
  };

  const doExtract = () => {
    if (!active || !extractSel.size) return;
    const pages = sortedSel(extractSel);
    return run('பக்கங்கள் எடுக்கப்படுகின்றன…', async () => {
      if (extractSeparate) {
        const saved = await exportParts(active, pages.map((p) => [p]), 'pages');
        return { text: `${pages.length} பக்கங்கள் தனித்தனி கோப்புகளாக எடுக்கப்பட்டன.`, saved };
      }
      const d = await platform.engine.assemble(active.docId, pages);
      try {
        const saved = await platform.save(d.docId, partName(stripPdf(active.name), pages));
        return { text: `${pages.length} பக்கங்கள் ஒரே PDF-ஆக எடுக்கப்பட்டன.`, saved: [saved] };
      } finally {
        void platform.engine.discard(d.docId).catch(() => undefined);
      }
    });
  };

  /* ---------- extract selection ---------- */

  const toggleIn = (setter: React.Dispatch<React.SetStateAction<Set<number>>>) => (p: number, range: boolean) => {
    setter((prev) => {
      const next = new Set(prev);
      if (range && lastClick.current != null) {
        const [a, b] = [Math.min(lastClick.current, p), Math.max(lastClick.current, p)];
        for (let i = a; i <= b; i++) next.add(i);
      } else if (next.has(p)) next.delete(p);
      else next.add(p);
      lastClick.current = p;
      return next;
    });
  };

  const applyExtractRange = () => {
    if (!active) return;
    const r = parseRanges(extractRange, active.pages);
    if ('error' in r) {
      setNotice({ kind: 'err', text: r.error });
      return;
    }
    setExtractSel(new Set(r.ranges.flatMap(rangePages)));
    setNotice(null);
  };

  useEffect(() => {
    setExtractSel(new Set());
    setExtractRange('');
    lastClick.current = null;
  }, [active?.docId]);

  /* ---------- organize (undoable) ---------- */

  useEffect(() => {
    if (mode !== 'organize' || !active) return;
    if (hist.current && hist.current.all.some((d) => d.docId === active.docId)) return;
    hist.current = new History<DocInfo>(active, 20);
    setOrgSel(new Set());
    bump((n) => n + 1);
  }, [mode, active]);

  const commit = (next: DocInfo, selection: number[] = []) => {
    const h = hist.current!;
    const dropped = h.push(next);
    for (const d of dropped) if (!docs.some((x) => x.docId === d.docId)) void platform.engine.discard(d.docId).catch(() => undefined);
    // Keep the library in step so Split/Extract use the edited document.
    setDocs((prev) => prev.map((d) => (d.docId === activeId || d.docId === active?.docId ? { ...next, name: d.name } : d)));
    setActiveId(next.docId);
    setOrgSel(new Set(selection));
    bump((n) => n + 1);
  };

  const orgOp = (label: string, fn: (d: DocInfo) => Promise<{ doc: DocInfo; selection?: number[] } | null>) =>
    run(label, async () => {
      const cur = hist.current?.current;
      if (!cur) return;
      const r = await fn(cur);
      if (r) commit(r.doc, r.selection);
    });

  const sel = sortedSel(orgSel);
  const orgTools = orgDoc && (
    <div className="flex flex-wrap items-center gap-2">
      <ToolButton
        icon={RotateCcw}
        label="இடப்புறம் சுழற்று"
        disabled={!sel.length}
        onClick={() => orgOp('சுழற்றுகிறது…', async (d) => ({ doc: await platform.engine.rotate(d.docId, sel, 270), selection: sel }))}
      />
      <ToolButton
        icon={RotateCw}
        label="வலப்புறம் சுழற்று"
        disabled={!sel.length}
        onClick={() => orgOp('சுழற்றுகிறது…', async (d) => ({ doc: await platform.engine.rotate(d.docId, sel, 90), selection: sel }))}
      />
      <ToolButton
        icon={ChevronLeft}
        label="முன் நகர்த்து"
        disabled={!sel.length}
        onClick={() =>
          orgOp('நகர்த்துகிறது…', async (d) => {
            const m = moveOrder(d.pages, orgSel, -1);
            return m.changed ? { doc: await platform.engine.assemble(d.docId, m.order), selection: m.selection } : null;
          })
        }
      />
      <ToolButton
        icon={ChevronRight}
        label="பின் நகர்த்து"
        disabled={!sel.length}
        onClick={() =>
          orgOp('நகர்த்துகிறது…', async (d) => {
            const m = moveOrder(d.pages, orgSel, 1);
            return m.changed ? { doc: await platform.engine.assemble(d.docId, m.order), selection: m.selection } : null;
          })
        }
      />
      <ToolButton
        icon={Copy}
        label="நகலெடு"
        disabled={!sel.length}
        onClick={() =>
          orgOp('நகலெடுக்கிறது…', async (d) => {
            const r = duplicateOrder(d.pages, orgSel);
            return { doc: await platform.engine.assemble(d.docId, r.order), selection: r.copies };
          })
        }
      />
      <ToolButton
        icon={SquarePlus}
        label="வெற்றுப் பக்கம்"
        onClick={() =>
          orgOp('சேர்க்கிறது…', async (d) => {
            const after = sel.length ? sel[sel.length - 1] : d.pages;
            return { doc: await platform.engine.insertBlank(d.docId, after, 1), selection: [after + 1] };
          })
        }
      />
      <ToolButton
        icon={Trash2}
        label="நீக்கு"
        danger
        disabled={!canDelete(orgSel, orgDoc.pages)}
        onClick={() => orgOp('நீக்குகிறது…', async (d) => ({ doc: await platform.engine.deletePages(d.docId, sel) }))}
      />
      <span className="mx-1 h-6 w-px bg-overlay/15" aria-hidden />
      <ToolButton
        icon={Undo2}
        label="செயல்தவிர்"
        disabled={!hist.current?.canUndo}
        onClick={() => {
          const d = hist.current!.undo();
          setDocs((prev) => prev.map((x) => (x.docId === active?.docId ? { ...d, name: x.name } : x)));
          setActiveId(d.docId);
          setOrgSel(new Set());
          bump((n) => n + 1);
        }}
      />
      <ToolButton
        icon={Redo2}
        label="மீண்டும் செய்"
        disabled={!hist.current?.canRedo}
        onClick={() => {
          const d = hist.current!.redo();
          setDocs((prev) => prev.map((x) => (x.docId === active?.docId ? { ...d, name: x.name } : x)));
          setActiveId(d.docId);
          setOrgSel(new Set());
          bump((n) => n + 1);
        }}
      />
    </div>
  );

  const saveOrganized = () => {
    const d = hist.current?.current;
    if (!d || !active) return;
    return run('சேமிக்கிறது…', async () => {
      const saved = await platform.save(d.docId, `${stripPdf(active.name)}_edited.pdf`);
      return { text: `திருத்திய PDF சேமிக்கப்பட்டது (${d.pages} பக்கங்கள்).`, saved: [saved] };
    });
  };

  /* ---------- UI ---------- */

  const modeInfo = MODES.find((m) => m.id === mode)!;
  const needsDocs = mode !== 'read';
  const multi = mode === 'merge';

  const docPicker = !multi && docs.length > 1 && (
    <label className="flex items-center gap-2 text-sm text-muted">
      <span className="shrink-0">கோப்பு:</span>
      <select
        value={active?.docId ?? ''}
        onChange={(e) => setActiveId(e.target.value)}
        className="min-w-0 max-w-[60vw] sm:max-w-xs bg-ink-850 ring-1 ring-overlay/15 px-3 py-2 text-sm text-strong outline-none focus:ring-brand"
      >
        {docs.map((d) => (
          <option key={d.docId} value={d.docId}>
            {d.name} · {d.pages} பக்.
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-strong">
            PDF கருவிகள் <span className="text-muted font-semibold text-lg sm:text-xl">· PDF Studio</span>
          </h1>
          <p className="mt-1 text-sm text-muted">இணை, பிரி, பக்கங்களை எடு, ஒழுங்கமை — எல்லாம் உங்கள் சாதனத்திலேயே.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto text-[12px] font-semibold text-success bg-ok/10 ring-1 ring-ok/30 px-3 py-1.5 rounded-full">
          <ShieldCheck className="w-4 h-4" /> பதிவேற்றம் இல்லை · Works offline
        </span>
      </div>

      {/* Mode switch */}
      <div role="tablist" aria-label="PDF tool" className="flex gap-1.5 overflow-x-auto no-scrollbar p-1 bg-overlay/[0.04] ring-1 ring-overlay/10 rounded-2xl">
        {MODES.filter((m) => m.id !== 'read' || canRead).map(({ id, ta, en, icon: Icon }) => {
          const on = mode === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              onClick={() => {
                setMode(id);
                setNotice(null);
              }}
              className={`flex-1 min-w-[96px] flex items-center justify-center gap-2 px-3 py-2.5 !rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                on ? 'bg-ink-900 text-strong shadow-md ring-1 ring-overlay/10' : 'text-muted hover:text-strong'
              }`}
            >
              <Icon className={`w-4 h-4 ${on ? 'text-accent' : ''}`} />
              <span className="font-tamil">{ta}</span>
              <span className="hidden lg:inline text-xs font-medium text-subtle">{en}</span>
            </button>
          );
        })}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          void onFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Status */}
      {notice && (
        <div
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-start gap-3 rounded-2xl px-4 py-3 ring-1 ${
            notice.kind === 'ok' ? 'bg-ok/10 ring-ok/30 text-success' : 'bg-red-500/10 ring-red-500/30 text-red-400'
          }`}
        >
          {notice.kind === 'ok' ? <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" /> : <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />}
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">{notice.text}</p>
            {notice.saved?.map((s) => (
              <p key={s.location} className="text-[12.5px] opacity-80 break-all">
                → {s.location}
              </p>
            ))}
          </div>
          <button onClick={() => setNotice(null)} className="p-1 opacity-70 hover:opacity-100 cursor-pointer" aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {mode === 'read' ? (
        <Suspense fallback={<Card>வாசிப்பான் ஏற்றப்படுகிறது…</Card>}>
          <ReaderWorkspace />
        </Suspense>
      ) : needsDocs && docs.length === 0 ? (
        /* Empty state / drop zone */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void onFiles(e.dataTransfer.files);
          }}
          className={`rounded-3xl border-2 border-dashed transition p-8 sm:p-14 text-center ${
            dragging ? 'border-brand bg-brand/10' : 'border-overlay/15 bg-ink-900'
          }`}
        >
          <div className="mx-auto mb-5 h-16 w-16 rounded-2xl bg-brand/15 ring-1 ring-brand/30 grid place-items-center">
            <modeInfo.icon className="w-8 h-8 text-accent" />
          </div>
          <h2 className="text-xl font-bold text-strong">
            {modeInfo.ta} <span className="text-muted font-medium">· {modeInfo.en}</span>
          </h2>
          <p className="mt-1.5 text-sm text-muted">{modeInfo.hint}</p>
          <PrimaryButton className="mt-6" onClick={openPicker} busy={!!busy}>
            <Upload className="w-4 h-4" /> PDF தேர்ந்தெடு
          </PrimaryButton>
          {!platform.native && <p className="mt-3 text-xs text-subtle">அல்லது கோப்புகளை இங்கே இழுத்து விடுங்கள் (drag & drop)</p>}
        </div>
      ) : mode === 'merge' ? (
        /* ------------- MERGE ------------- */
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-bold text-strong">இணைக்க வேண்டிய வரிசை</h2>
              <p className="text-sm text-muted">
                {docs.length} கோப்புகள் · {docs.reduce((n, d) => n + d.pages, 0)} பக்கங்கள்
              </p>
            </div>
            <button
              type="button"
              onClick={openPicker}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold text-strong ring-1 ring-overlay/15 hover:bg-overlay/[0.06] cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" /> மேலும் சேர்
            </button>
          </div>
          <ol className="space-y-2">
            {docs.map((d, i) => (
              <li key={d.docId} className="flex items-center gap-3 p-2.5 rounded-xl bg-ink-850 ring-1 ring-overlay/10">
                <span className="w-6 text-center text-sm font-bold text-accent tabular-nums">{i + 1}</span>
                <div className="w-11 shrink-0">
                  <Thumb doc={d} page={1} width={60} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-strong">{d.name}</p>
                  <p className="text-xs text-muted">{d.pages} பக்கங்கள்</p>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => moveDoc(i, -1)} disabled={i === 0} className="p-2 text-muted hover:text-strong disabled:opacity-30 cursor-pointer" aria-label="Move up">
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button onClick={() => moveDoc(i, 1)} disabled={i === docs.length - 1} className="p-2 text-muted hover:text-strong disabled:opacity-30 cursor-pointer" aria-label="Move down">
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button onClick={() => removeDoc(d.docId)} className="p-2 text-muted hover:text-red-400 cursor-pointer" aria-label={`Remove ${d.name}`}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="flex items-center gap-2 flex-1 min-w-0">
              <span className="text-sm text-muted shrink-0">கோப்புப் பெயர்</span>
              <input
                value={mergeName}
                onChange={(e) => setMergeName(e.target.value)}
                className="min-w-0 flex-1 bg-ink-850 ring-1 ring-overlay/15 px-3 py-2.5 text-sm outline-none focus:ring-brand"
              />
              <span className="text-sm text-subtle">.pdf</span>
            </label>
            <PrimaryButton onClick={doMerge} disabled={docs.length < 2} busy={!!busy}>
              <Combine className="w-4 h-4" /> {busy ?? 'இணை & சேமி'}
            </PrimaryButton>
          </div>
          {docs.length < 2 && <p className="mt-2 text-xs text-subtle">இணைக்க குறைந்தது 2 PDF-கள் தேவை.</p>}
        </Card>
      ) : mode === 'split' && active ? (
        /* ------------- SPLIT ------------- */
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-strong truncate">{active.name}</h2>
                <p className="text-sm text-muted">{active.pages} பக்கங்கள்</p>
              </div>
              {docPicker}
            </div>
            {plan?.ok ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {plan.parts.slice(0, 48).map((pages, i) => (
                  <div key={i} className="p-2 rounded-xl bg-ink-850 ring-1 ring-overlay/10">
                    <div className="relative">
                      <Thumb doc={active} page={pages[0]} width={140} />
                      {pages.length > 1 && (
                        <span className="absolute -bottom-1 -right-1 text-[10px] font-bold bg-brand text-black px-1.5 py-0.5 rounded-md">
                          +{pages.length - 1}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[12px] font-semibold text-fg truncate">
                      கோப்பு {i + 1} · {pages.length === 1 ? `ப. ${pages[0]}` : `ப. ${pages[0]}–${pages[pages.length - 1]}`}
                    </p>
                  </div>
                ))}
                {plan.parts.length > 48 && (
                  <div className="grid place-items-center text-sm text-muted">+{plan.parts.length - 48} கோப்புகள்</div>
                )}
              </div>
            ) : (
              <p className="text-sm text-red-400">{plan && 'error' in plan ? plan.error : ''}</p>
            )}
          </Card>
          <Card className="lg:sticky lg:top-24 self-start space-y-3">
            <h3 className="font-bold text-strong">எப்படிப் பிரிக்க வேண்டும்?</h3>
            {(
              [
                ['each', 'ஒவ்வொரு பக்கமும் தனிக் கோப்பு', 'Every page'],
                ['every', 'ஒவ்வொரு N பக்கங்களுக்கும்', 'Fixed size'],
                ['ranges', 'தனிப்பயன் வரம்புகள்', 'Custom ranges']
              ] as [SplitMode, string, string][]
            ).map(([id, ta, en]) => (
              <label
                key={id}
                className={`block p-3 rounded-xl ring-1 cursor-pointer transition ${
                  splitMode === id ? 'ring-brand bg-brand/10' : 'ring-overlay/10 hover:ring-overlay/25'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <input type="radio" name="split" checked={splitMode === id} onChange={() => setSplitMode(id)} className="accent-brand" />
                  <span className="text-sm font-semibold text-strong">{ta}</span>
                  <span className="text-xs text-subtle">{en}</span>
                </span>
                {id === 'every' && splitMode === 'every' && (
                  <span className="mt-2.5 flex items-center gap-2 pl-6">
                    <input
                      type="number"
                      min={1}
                      max={active.pages}
                      value={splitEvery}
                      onChange={(e) => setSplitEvery(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 bg-ink-850 ring-1 ring-overlay/15 px-2.5 py-1.5 text-sm outline-none focus:ring-brand"
                    />
                    <span className="text-sm text-muted">பக்கங்கள் / கோப்பு</span>
                  </span>
                )}
                {id === 'ranges' && splitMode === 'ranges' && (
                  <span className="mt-2.5 block pl-6">
                    <input
                      value={splitRanges}
                      onChange={(e) => setSplitRanges(e.target.value)}
                      placeholder="எ.கா. 1-3, 4-6, 9"
                      className="w-full bg-ink-850 ring-1 ring-overlay/15 px-3 py-2 text-sm outline-none focus:ring-brand"
                    />
                    <span className="mt-1 block text-xs text-subtle">ஒவ்வொரு வரம்பும் ஒரு தனிக் கோப்பு.</span>
                  </span>
                )}
              </label>
            ))}
            <PrimaryButton className="w-full" onClick={doSplit} disabled={!plan?.ok} busy={!!busy}>
              <Scissors className="w-4 h-4" />
              {busy ?? (plan?.ok ? `${plan.parts.length} கோப்புகளாகப் பிரி` : 'பிரி')}
            </PrimaryButton>
            {!platform.native && plan?.ok && plan.parts.length > 1 && (
              <p className="text-xs text-subtle text-center">பல கோப்புகள் ஒரே ZIP-ஆகப் பதிவிறங்கும்.</p>
            )}
          </Card>
        </div>
      ) : mode === 'extract' && active ? (
        /* ------------- EXTRACT ------------- */
        <div className="space-y-4">
          <Card className="!p-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {docPicker}
              <div className="flex flex-1 items-center gap-2 min-w-0">
                <input
                  value={extractRange}
                  onChange={(e) => setExtractRange(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && applyExtractRange()}
                  placeholder={`பக்கங்கள், எ.கா. 1-3, 5 (மொத்தம் ${active.pages})`}
                  className="min-w-0 flex-1 bg-ink-850 ring-1 ring-overlay/15 px-3 py-2.5 text-sm outline-none focus:ring-brand"
                />
                <button onClick={applyExtractRange} className="h-10 px-4 text-sm font-semibold text-strong ring-1 ring-overlay/15 hover:bg-overlay/[0.06] cursor-pointer">
                  தேர்ந்தெடு
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
                {(
                  [
                    ['அனைத்தும்', () => new Set(identity(active.pages))],
                    ['ஒற்றை', () => new Set(identity(active.pages).filter((p) => p % 2 === 1))],
                    ['இரட்டை', () => new Set(identity(active.pages).filter((p) => p % 2 === 0))],
                    ['எதுவுமில்லை', () => new Set<number>()]
                  ] as [string, () => Set<number>][]
                ).map(([label, f]) => (
                  <button key={label} onClick={() => setExtractSel(f())} className="px-2.5 py-1.5 text-muted hover:text-strong ring-1 ring-overlay/10 hover:bg-overlay/[0.06] cursor-pointer">
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </Card>
          <PageGrid doc={active} selected={extractSel} onToggle={toggleIn(setExtractSel)} />
          <div className="sticky bottom-20 md:bottom-4 z-20">
            <div className="glass ring-1 ring-overlay/15 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 shadow-2xl">
              <p className="flex-1 text-sm text-fg">
                <b className="text-strong">{extractSel.size}</b> / {active.pages} பக்கங்கள் தேர்வு
              </p>
              <label className="flex items-center gap-2 text-sm text-muted cursor-pointer">
                <input type="checkbox" checked={extractSeparate} onChange={(e) => setExtractSeparate(e.target.checked)} className="accent-brand w-4 h-4" />
                ஒவ்வொரு பக்கமும் தனிக் கோப்பு
              </label>
              <PrimaryButton onClick={doExtract} disabled={!extractSel.size} busy={!!busy}>
                <FileOutput className="w-4 h-4" /> {busy ?? 'எடு & சேமி'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      ) : mode === 'organize' && orgDoc ? (
        /* ------------- ORGANIZE ------------- */
        <div className="space-y-4">
          <Card className="!p-3 sm:!p-4 sticky top-[76px] sm:top-[84px] z-20">
            <div className="flex flex-col xl:flex-row xl:items-center gap-3">
              <div className="flex items-center gap-3 min-w-0 xl:flex-1">
                {docPicker || (
                  <p className="text-sm text-muted truncate">
                    <b className="text-strong">{active?.name}</b> · {orgDoc.pages} பக்கங்கள்
                  </p>
                )}
                <span className="text-xs text-subtle whitespace-nowrap">{orgSel.size} தேர்வு</span>
              </div>
              {orgTools}
              <PrimaryButton onClick={saveOrganized} busy={!!busy} className="!py-2.5">
                <Save className="w-4 h-4" /> சேமி
              </PrimaryButton>
            </div>
          </Card>
          <p className="text-xs text-subtle">
            பக்கங்களைத் தொட்டுத் தேர்ந்தெடுக்கவும் · Shift+click = வரம்பு · இழுத்து விட்டு வரிசை மாற்றலாம் (drag to reorder)
          </p>
          <PageGrid
            doc={orgDoc}
            selected={orgSel}
            onToggle={toggleIn(setOrgSel)}
            onDrop={(before) =>
              orgSel.size &&
              orgOp('நகர்த்துகிறது…', async (d) => {
                const r = dropOrder(d.pages, orgSel, before);
                return r.changed ? { doc: await platform.engine.assemble(d.docId, r.order), selection: r.selection } : null;
              })
            }
          />
        </div>
      ) : null}

      {busy && (
        <div className="fixed inset-x-0 bottom-24 md:bottom-8 z-50 flex justify-center pointer-events-none">
          <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-ink-900 ring-1 ring-overlay/15 shadow-2xl text-sm font-semibold text-strong">
            <Loader2 className="w-4 h-4 animate-spin text-accent" /> {busy}
          </span>
        </div>
      )}
    </div>
  );
};

export default PdfStudio;
