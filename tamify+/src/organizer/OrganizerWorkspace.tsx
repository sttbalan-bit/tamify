import React, { useEffect, useRef, useState } from 'react';
import { AndroidPdfEngine, DocInfo, PdfEngine } from './pdfEngine';
import {
  PickedDoc,
  exportPdf,
  friendlyError,
  organizerAvailable,
  pickPdfs,
  subscribe,
} from './organizerBridge';
import { pageUrl } from '../reader/readerBridge';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Combine,
  Copy,
  Crop,
  FileOutput,
  FilePlus2,
  Files,
  FolderOpen,
  Layers,
  Loader2,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Smartphone,
  Square,
  Trash2,
  Undo2,
  Redo2,
  X,
} from 'lucide-react';
import {
  History,
  canDelete,
  dropOrder,
  duplicateOrder,
  extractOrder,
  moveOrder,
  parseRanges,
  rangePages,
  sortedSel,
} from './organizerLogic';

interface Entry {
  doc: DocInfo;
  label: string;
}

const stripPdf = (n: string) => n.replace(/\.pdf$/i, '');

export default function OrganizerWorkspace() {
  const engine = useRef<PdfEngine>(new AndroidPdfEngine());
  const hist = useRef<History<Entry> | null>(null);
  const intent = useRef<'open' | 'append'>('open');
  const baseName = useRef('document');
  const [, bump] = useState(0);
  const rerender = () => bump((n) => n + 1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [splitText, setSplitText] = useState('');
  const [crop, setCrop] = useState({ left: 0, top: 0, right: 0, bottom: 0 });
  const [outName, setOutName] = useState('');
  const [dragOver, setDragOver] = useState<number | null>(null);

  const cur = hist.current?.current.doc ?? null;
  const total = cur?.pages ?? 0;
  const ok = (text: string) => setMsg({ kind: 'ok', text });
  const err = (e: unknown) => setMsg({ kind: 'err', text: friendlyError(e) });

  const freeAll = () => {
    hist.current?.all.forEach((e) => engine.current.discard(e.doc.docId).catch(() => {}));
    hist.current = null;
  };

  useEffect(() => () => freeAll(), []);

  const commit = (label: string, doc: DocInfo, nextSel: number[] = []) => {
    const dropped = hist.current
      ? hist.current.push({ doc, label })
      : ((hist.current = new History<Entry>({ doc, label })) && []);
    dropped.forEach((e) => engine.current.discard(e.doc.docId).catch(() => {}));
    setSel(new Set(nextSel));
    rerender();
  };

  // Files arriving from the native multi-PDF picker.
  useEffect(
    () =>
      subscribe({
        onError: (e) => {
          setBusy(false);
          err(
            new Error(
              `“${e.name}”: ${e.status === 'NEEDS_PASSWORD' ? 'password-protected' : 'could not be read'}`
            )
          );
        },
        onPicked: async ({ docs }: { docs: PickedDoc[] }) => {
          setBusy(true);
          setMsg(null);
          try {
            const eng = engine.current;
            const base = hist.current?.current.doc;
            if (intent.current === 'append' && base) {
              const merged = await eng.merge([base.docId, ...docs.map((d) => d.docId)]);
              await Promise.all(docs.map((d) => eng.discard(d.docId)));
              commit(`Append ${docs.length} PDF${docs.length > 1 ? 's' : ''}`, merged);
            } else {
              freeAll();
              baseName.current = stripPdf(docs[0].name);
              setOutName(`${baseName.current}-organized`);
              if (docs.length === 1) {
                commit('Open', docs[0]);
              } else {
                const merged = await eng.merge(docs.map((d) => d.docId));
                await Promise.all(docs.map((d) => eng.discard(d.docId)));
                commit(`Merge ${docs.length} PDFs`, merged);
              }
            }
          } catch (x) {
            err(x);
          } finally {
            setBusy(false);
            intent.current = 'open';
          }
        },
      }),
    []
  );

  const run = async (label: string, op: () => Promise<DocInfo>, nextSel: number[] = []) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      commit(label, await op(), nextSel);
    } catch (x) {
      err(x);
    } finally {
      setBusy(false);
    }
  };

  const target = () => (sel.size ? sortedSel(sel) : Array.from({ length: total }, (_, i) => i + 1));
  const eng = () => engine.current;
  const id = () => cur!.docId;

  const reorderBy = (r: { order: number[]; selection: number[]; changed: boolean }, label: string) => {
    if (r.changed) {
      void run(label, () => eng().assemble(id(), r.order), r.selection);
    }
  };

  const saveCopy = async (order: number[], name: string) => {
    const tmp = await eng().assemble(id(), order);
    try {
      return await exportPdf(tmp.docId, name);
    } finally {
      eng().discard(tmp.docId).catch(() => {});
    }
  };

  const doExtract = async () => {
    if (!sel.size || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await saveCopy(extractOrder(sel), `${baseName.current}-pages`);
      ok(`Saved ${r.name} to Downloads/Tamify`);
    } catch (x) {
      err(x);
    } finally {
      setBusy(false);
    }
  };

  const doSplit = async () => {
    const p = parseRanges(splitText, total);
    if (!p.ok) {
      const errMsg = 'error' in p ? p.error : 'Invalid page range';
      setMsg({ kind: 'err', text: errMsg });
      return;
    }
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      let n = 0;
      for (const r of p.ranges) {
        await saveCopy(rangePages(r), `${baseName.current}-${r.from}-${r.to}`);
        n++;
      }
      ok(`Saved ${n} file${n > 1 ? 's' : ''} to Downloads/Tamify`);
    } catch (x) {
      err(x);
    } finally {
      setBusy(false);
    }
  };

  const doExport = async () => {
    if (!cur || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await exportPdf(id(), outName || 'document');
      ok(`Saved ${r.name} to Downloads/Tamify`);
    } catch (x) {
      err(x);
    } finally {
      setBusy(false);
    }
  };

  const undo = () => {
    hist.current!.undo();
    setSel(new Set());
    rerender();
  };

  const redo = () => {
    hist.current!.redo();
    setSel(new Set());
    rerender();
  };

  const toggle = (p: number) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  const onDrop = (before: number) => {
    setDragOver(null);
    reorderBy(dropOrder(total, sel, before), 'Reorder');
  };

  const header = (
    <section className="card p-5 sm:p-6">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-11 h-11 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
          <Layers className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="eyebrow">Phase 2 · Page organizer</p>
          <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight mt-0.5">PDF Organizer</h1>
          <p className="text-sm text-ink-2 leading-relaxed mt-1 max-w-2xl">
            Merge, reorder, rotate, duplicate, crop, split and extract pages — then save a new PDF.
          </p>
        </div>
      </div>
    </section>
  );

  const banner = (kind: 'busy' | 'ok' | 'err', text: string) => {
    const tone =
      kind === 'busy' ? 'bg-info-soft text-info' : kind === 'err' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success';
    const Icon = kind === 'busy' ? Loader2 : kind === 'err' ? AlertTriangle : CheckCircle2;
    return (
      <span className={`flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-sm ${tone}`}>
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${kind === 'busy' ? 'animate-spin' : ''}`} />
        <span className="min-w-0 break-words">{text}</span>
      </span>
    );
  };

  if (!organizerAvailable()) {
    return (
      <div className="space-y-6 min-h-[70vh]">
        {header}
        <section className="card p-8 sm:p-12 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-4">
            <Smartphone className="w-6 h-6" />
          </div>
          <h2 className="text-ink font-semibold text-base sm:text-lg">Needs the Tamify Android app</h2>
          <p className="text-muted text-sm mt-2 max-w-md leading-relaxed">
            The PDF Organizer needs the Tamify Android app (native PDFBox engine).
          </p>
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-2xl text-left">
            {[
              { icon: Combine, label: 'Merge PDFs' },
              { icon: RotateCw, label: 'Rotate & reorder' },
              { icon: Scissors, label: 'Split & extract' },
              { icon: Crop, label: 'Crop margins' },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="card-inset px-3 py-2.5 flex items-center gap-2.5 text-xs text-ink-2">
                <Icon className="w-4 h-4 text-primary shrink-0" />
                {label}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="space-y-6 min-h-[70vh]">
        {header}
        <section className="card p-8 sm:p-12 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-4">
            <Files className="w-6 h-6" />
          </div>
          <h2 className="text-ink font-semibold text-base sm:text-lg">Open or merge PDFs</h2>
          <p className="text-muted text-sm mt-2 mb-6 max-w-md leading-relaxed">
            Open one PDF to organize its pages, or pick multiple PDFs to merge them in selection order.
          </p>
          <button
            id="btn-organizer-open-pdfs"
            className="btn btn-primary min-h-10"
            disabled={busy}
            onClick={() => {
              intent.current = 'open';
              pickPdfs();
            }}
          >
            <FolderOpen className="w-4 h-4" />
            Open PDFs
          </button>
          {(busy || msg) && (
            <div className="mt-5 w-full max-w-md text-left">
              {busy && banner('busy', 'Working…')}
              {msg && (
                <p role="alert" className={busy ? 'mt-2' : ''}>
                  {banner(msg.kind, msg.text)}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  const h = hist.current!;
  const sub = sel.size ? `${sel.size} selected` : 'none selected = all pages';
  const dis = busy;
  const sbtn = 'btn btn-ghost btn-sm min-h-10';
  const ibtn = 'btn btn-ghost btn-sm min-h-10 min-w-10 px-2';
  const group = 'flex flex-wrap items-center gap-1 rounded-xl bg-surface-2 border border-line p-1';
  const smallInput = 'input min-h-10 py-1.5 text-xs';

  return (
    <div className="card overflow-hidden flex flex-col h-[calc(100vh-9.5rem)] min-h-[480px]">
      <div className="border-b border-line bg-surface px-2 sm:px-3 py-2 space-y-2">
        {/* Row 1 — document + history */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 min-w-0 mr-auto">
            <span className="w-9 h-9 shrink-0 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-ink leading-tight">PDF Organizer</span>
              <span className="block font-mono text-[11px] text-muted truncate">
                {total} pages · {sub}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button className={ibtn} disabled={dis || !h.canUndo} onClick={undo} title="Undo" aria-label="Undo">
              <Undo2 className="w-4 h-4" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button className={ibtn} disabled={dis || !h.canRedo} onClick={redo} title="Redo" aria-label="Redo">
              <Redo2 className="w-4 h-4" />
              <span className="hidden sm:inline">Redo</span>
            </button>
            <button
              className={ibtn}
              disabled={dis}
              title="Close"
              onClick={() => {
                freeAll();
                setSel(new Set());
                setMsg(null);
                rerender();
              }}
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Row 2 — selection + page operations */}
        <div className="flex flex-wrap items-center gap-2">
          <div className={group}>
            <button
              className={sbtn}
              disabled={dis}
              onClick={() => setSel(new Set(Array.from({ length: total }, (_, i) => i + 1)))}
            >
              <CheckSquare className="w-4 h-4" />
              All
            </button>
            <button className={sbtn} disabled={dis || !sel.size} onClick={() => setSel(new Set())}>
              <Square className="w-4 h-4" />
              None
            </button>
          </div>
          <div className={group}>
            <button
              className={ibtn}
              disabled={dis}
              onClick={() => run('Rotate left', () => eng().rotate(id(), target(), 270), sortedSel(sel))}
              aria-label="Rotate left"
              title="Rotate left"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              className={ibtn}
              disabled={dis}
              onClick={() => run('Rotate right', () => eng().rotate(id(), target(), 90), sortedSel(sel))}
              aria-label="Rotate right"
              title="Rotate right"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              className={ibtn}
              disabled={dis || !sel.size}
              onClick={() => reorderBy(moveOrder(total, sel, -1), 'Move earlier')}
              aria-label="Move page earlier"
              title="Move earlier"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              className={ibtn}
              disabled={dis || !sel.size}
              onClick={() => reorderBy(moveOrder(total, sel, 1), 'Move later')}
              aria-label="Move page later"
              title="Move later"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className={group}>
            <button
              className={sbtn}
              disabled={dis || !sel.size}
              onClick={() => {
                const d = duplicateOrder(total, sel);
                void run('Duplicate', () => eng().assemble(id(), d.order), d.copies);
              }}
            >
              <Copy className="w-4 h-4" />
              Duplicate
            </button>
            <button
              className={sbtn}
              disabled={dis}
              onClick={() => {
                const after = sel.size ? Math.max(...sel) : total;
                void run('Insert blank', () => eng().insertBlank(id(), after, 1), [after + 1]);
              }}
            >
              <FilePlus2 className="w-4 h-4" />
              Blank
            </button>
            <button className={sbtn} disabled={dis || !sel.size} onClick={() => void doExtract()}>
              <FileOutput className="w-4 h-4" />
              Extract…
            </button>
            <button
              className={sbtn}
              disabled={dis}
              onClick={() => {
                intent.current = 'append';
                pickPdfs();
              }}
            >
              <Combine className="w-4 h-4" />
              Append PDF
            </button>
            <button
              className="btn btn-danger btn-sm min-h-10"
              disabled={dis || !canDelete(sel, total)}
              onClick={() => run('Delete', () => eng().deletePages(id(), sortedSel(sel)))}
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
          </div>
        </div>

        {/* Row 3 — split, crop, export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className={group}>
            <input
              aria-label="Split ranges"
              placeholder="Split: 1-3, 5, 7-9"
              value={splitText}
              onChange={(x) => setSplitText(x.target.value)}
              className={`${smallInput} w-36 font-mono`}
            />
            <button className={sbtn} disabled={dis || !splitText.trim()} onClick={() => void doSplit()}>
              <Scissors className="w-4 h-4" />
              Split
            </button>
          </div>
          <div className={group}>
            {(['left', 'top', 'right', 'bottom'] as const).map((k) => (
              <input
                key={k}
                aria-label={`Crop ${k} (pt)`}
                title={`Crop ${k} (pt)`}
                inputMode="decimal"
                placeholder={k[0].toUpperCase()}
                value={crop[k] || ''}
                className={`${smallInput} w-11 px-1 text-center font-mono`}
                onChange={(x) => setCrop((c) => ({ ...c, [k]: Math.max(0, Number(x.target.value) || 0) }))}
              />
            ))}
            <button
              className={sbtn}
              disabled={dis || !Object.values(crop).some(Boolean)}
              onClick={() => run('Crop', () => eng().crop(id(), target(), crop), sortedSel(sel))}
            >
              <Crop className="w-4 h-4" />
              Crop
            </button>
          </div>
          <span className="hidden lg:block flex-1" />
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input
              aria-label="Output file name"
              value={outName}
              onChange={(x) => setOutName(x.target.value)}
              className={`${smallInput} flex-1 sm:w-48 font-mono`}
            />
            <button className="btn btn-primary min-h-10 shrink-0" disabled={dis} onClick={() => void doExport()}>
              <Save className="w-4 h-4" />
              Save
            </button>
          </div>
        </div>
      </div>

      {(busy || msg) && (
        <div role="status" className="px-2 sm:px-3 pt-2 bg-surface-2">
          {busy ? banner('busy', 'Working…') : banner(msg!.kind, msg!.text)}
        </div>
      )}

      <div className="flex-1 overflow-auto p-3 sm:p-4 grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3 content-start bg-surface-2">
        {Array.from({ length: total }, (_, i) => i + 1).map((p) => {
          const on = sel.has(p);
          const over = dragOver === p;
          return (
            <button
              key={`${cur.docId}-${p}`}
              draggable={!dis}
              aria-pressed={on}
              aria-label={`Page ${p}`}
              onClick={() => toggle(p)}
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = 'move';
                if (!sel.has(p)) setSel(new Set([p]));
              }}
              onDragOver={(ev) => {
                ev.preventDefault();
                setDragOver(p);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(ev) => {
                ev.preventDefault();
                onDrop(p);
              }}
              className={`relative flex flex-col items-center gap-1.5 rounded-xl border-2 p-1.5 cursor-pointer transition-all duration-150 ${
                over
                  ? 'border-dashed border-primary bg-primary-soft'
                  : on
                    ? 'border-primary ring-2 ring-primary bg-primary-soft'
                    : 'border-line bg-surface hover:border-primary/40 hover:shadow-[var(--shadow-card)]'
              }`}
            >
              {on && (
                <CheckCircle2 className="absolute top-2.5 right-2.5 z-[1] w-5 h-5 text-on-primary fill-[var(--primary)]" />
              )}
              <img
                src={pageUrl(cur.docId, p, 192)}
                alt=""
                loading="lazy"
                draggable={false}
                className="w-full bg-white object-contain rounded-md ring-1 ring-ink/10"
                style={{
                  aspectRatio: `${cur.sizes[p - 1]?.[0] ?? 595} / ${cur.sizes[p - 1]?.[1] ?? 842}`,
                }}
              />
              <small className={`font-mono text-xs ${on ? 'text-primary font-semibold' : 'text-muted'}`}>{p}</small>
            </button>
          );
        })}
        <div
          aria-label="Move to end"
          onDragOver={(ev) => {
            ev.preventDefault();
            setDragOver(total + 1);
          }}
          onDragLeave={() => setDragOver(null)}
          onDrop={(ev) => {
            ev.preventDefault();
            onDrop(total + 1);
          }}
          className={`grid place-items-center min-h-[120px] rounded-xl border-2 border-dashed text-xs transition-all duration-150 ${
            dragOver === total + 1
              ? 'border-primary bg-primary-soft text-primary'
              : 'border-line-strong text-muted opacity-60'
          }`}
        >
          end
        </div>
      </div>
    </div>
  );
}
