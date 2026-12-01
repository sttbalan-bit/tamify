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

const C = {
  bg: '#0A0B0E',
  bar: '#0F1115',
  fg: '#E6E6E6',
  accent: '#FFB800',
  ok: '#00FF66',
  bad: '#FF6B6B',
};

const btn: React.CSSProperties = {
  background: 'none',
  border: `1px solid ${C.fg}33`,
  color: C.fg,
  borderRadius: 8,
  padding: '6px 10px',
  minHeight: 36,
  cursor: 'pointer',
};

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

  if (!organizerAvailable()) {
    return (
      <div style={{ background: C.bg, color: C.fg, minHeight: '70vh', padding: 16, borderRadius: 8 }}>
        The PDF Organizer needs the Tamify Android app (native PDFBox engine).
      </div>
    );
  }

  if (!cur) {
    return (
      <div style={{ background: C.bg, color: C.fg, minHeight: '70vh', padding: 16, borderRadius: 8 }}>
        <p style={{ marginBottom: 12 }}>
          Open one PDF to organize its pages, or pick multiple PDFs to merge them in selection order.
        </p>
        <button
          id="btn-organizer-open-pdfs"
          style={{ ...btn, background: C.accent, color: '#000', fontWeight: 700, borderColor: C.accent }}
          disabled={busy}
          onClick={() => {
            intent.current = 'open';
            pickPdfs();
          }}
        >
          Open PDFs
        </button>
        {busy && <p style={{ marginTop: 10 }}>Working…</p>}
        {msg && (
          <p role="alert" style={{ marginTop: 10, color: msg.kind === 'err' ? C.bad : C.ok }}>
            {msg.text}
          </p>
        )}
      </div>
    );
  }

  const h = hist.current!;
  const sub = sel.size ? `${sel.size} selected` : 'none selected = all pages';
  const dis = busy;

  return (
    <div
      style={{
        background: C.bg,
        color: C.fg,
        height: 'calc(100vh - 9.5rem)',
        minHeight: 480,
        display: 'flex',
        flexDirection: 'column',
        border: `1px solid ${C.fg}22`,
        borderRadius: 8,
        overflow: 'hidden',
      }}
    >
      <div style={{ background: C.bar, padding: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <button
          style={btn}
          disabled={dis}
          onClick={() => {
            freeAll();
            setSel(new Set());
            setMsg(null);
            rerender();
          }}
        >
          Close
        </button>
        <button style={btn} disabled={dis || !h.canUndo} onClick={undo}>
          Undo
        </button>
        <button style={btn} disabled={dis || !h.canRedo} onClick={redo}>
          Redo
        </button>
        <span style={{ opacity: 0.75, fontSize: 13 }}>
          {total} pages · {sub}
        </span>
        <span style={{ flexBasis: '100%' }} />
        <button
          style={btn}
          disabled={dis}
          onClick={() => setSel(new Set(Array.from({ length: total }, (_, i) => i + 1)))}
        >
          All
        </button>
        <button style={btn} disabled={dis || !sel.size} onClick={() => setSel(new Set())}>
          None
        </button>
        <button
          style={btn}
          disabled={dis}
          onClick={() => run('Rotate left', () => eng().rotate(id(), target(), 270), sortedSel(sel))}
          aria-label="Rotate left"
        >
          ⟲
        </button>
        <button
          style={btn}
          disabled={dis}
          onClick={() => run('Rotate right', () => eng().rotate(id(), target(), 90), sortedSel(sel))}
          aria-label="Rotate right"
        >
          ⟳
        </button>
        <button
          style={btn}
          disabled={dis || !sel.size}
          onClick={() => reorderBy(moveOrder(total, sel, -1), 'Move earlier')}
          aria-label="Move page earlier"
        >
          ←
        </button>
        <button
          style={btn}
          disabled={dis || !sel.size}
          onClick={() => reorderBy(moveOrder(total, sel, 1), 'Move later')}
          aria-label="Move page later"
        >
          →
        </button>
        <button
          style={btn}
          disabled={dis || !sel.size}
          onClick={() => {
            const d = duplicateOrder(total, sel);
            void run('Duplicate', () => eng().assemble(id(), d.order), d.copies);
          }}
        >
          Duplicate
        </button>
        <button
          style={btn}
          disabled={dis}
          onClick={() => {
            const after = sel.size ? Math.max(...sel) : total;
            void run('Insert blank', () => eng().insertBlank(id(), after, 1), [after + 1]);
          }}
        >
          + Blank
        </button>
        <button
          style={{ ...btn, color: C.bad }}
          disabled={dis || !canDelete(sel, total)}
          onClick={() => run('Delete', () => eng().deletePages(id(), sortedSel(sel)))}
        >
          Delete
        </button>
        <button style={btn} disabled={dis || !sel.size} onClick={() => void doExtract()}>
          Extract…
        </button>
        <button
          style={btn}
          disabled={dis}
          onClick={() => {
            intent.current = 'append';
            pickPdfs();
          }}
        >
          Append PDF
        </button>
      </div>

      <div
        style={{
          background: C.bar,
          padding: '0 8px 8px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
          borderBottom: `1px solid ${C.fg}22`,
        }}
      >
        <input
          aria-label="Split ranges"
          placeholder="Split: 1-3, 5, 7-9"
          value={splitText}
          onChange={(x) => setSplitText(x.target.value)}
          style={{ ...btn, width: 150, cursor: 'text' }}
        />
        <button style={btn} disabled={dis || !splitText.trim()} onClick={() => void doSplit()}>
          Split
        </button>
        {(['left', 'top', 'right', 'bottom'] as const).map((k) => (
          <input
            key={k}
            aria-label={`Crop ${k} (pt)`}
            title={`Crop ${k} (pt)`}
            inputMode="decimal"
            placeholder={k[0].toUpperCase()}
            value={crop[k] || ''}
            style={{ ...btn, width: 44, textAlign: 'center', cursor: 'text' }}
            onChange={(x) => setCrop((c) => ({ ...c, [k]: Math.max(0, Number(x.target.value) || 0) }))}
          />
        ))}
        <button
          style={btn}
          disabled={dis || !Object.values(crop).some(Boolean)}
          onClick={() => run('Crop', () => eng().crop(id(), target(), crop), sortedSel(sel))}
        >
          Crop
        </button>
        <span style={{ flex: 1 }} />
        <input
          aria-label="Output file name"
          value={outName}
          onChange={(x) => setOutName(x.target.value)}
          style={{ ...btn, width: 150, cursor: 'text' }}
        />
        <button
          style={{ ...btn, background: C.accent, color: '#000', fontWeight: 700, borderColor: C.accent }}
          disabled={dis}
          onClick={() => void doExport()}
        >
          Save
        </button>
      </div>

      {(busy || msg) && (
        <div role="status" style={{ padding: '6px 12px', color: busy ? C.fg : msg!.kind === 'err' ? C.bad : C.ok }}>
          {busy ? 'Working…' : msg!.text}
        </div>
      )}

      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: 8,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
          gap: 10,
          alignContent: 'start',
        }}
      >
        {Array.from({ length: total }, (_, i) => i + 1).map((p) => (
          <button
            key={`${cur.docId}-${p}`}
            draggable={!dis}
            aria-pressed={sel.has(p)}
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
            style={{
              ...btn,
              padding: 4,
              background: sel.has(p) ? `${C.accent}22` : 'none',
              borderColor: sel.has(p) ? C.accent : dragOver === p ? C.ok : `${C.fg}33`,
              borderStyle: dragOver === p ? 'dashed' : 'solid',
              borderWidth: 2,
            }}
          >
            <img
              src={pageUrl(cur.docId, p, 192)}
              alt=""
              loading="lazy"
              draggable={false}
              style={{
                width: '100%',
                aspectRatio: `${cur.sizes[p - 1]?.[0] ?? 595} / ${cur.sizes[p - 1]?.[1] ?? 842}`,
                background: '#fff',
                objectFit: 'contain',
              }}
            />
            <small>{p}</small>
          </button>
        ))}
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
          style={{
            ...btn,
            display: 'grid',
            placeItems: 'center',
            opacity: dragOver === total + 1 ? 1 : 0.3,
            minHeight: 120,
            border: `2px dashed ${C.fg}55`,
          }}
        >
          end
        </div>
      </div>
    </div>
  );
}
