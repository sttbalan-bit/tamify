import React, { useRef, useState } from 'react';
import { ScanText, Upload, Download, Square, FileCheck2, AlertTriangle, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import { makeSearchable, PageOutcome, PipelineResult } from './searchablePipeline';
import { browserDeps } from './browserDeps';
import { downloadBlobSafely } from '../lib/androidBridge';
import { parseRanges, rangePages } from '../organizer/organizerLogic';
import { getPdfJs } from '../lib/pdfExtractor';

const STATUS_LABEL: Record<PageOutcome['status'], string> = {
  OCR: 'Text layer added',
  HAS_TEXT: 'Already searchable — skipped',
  EMPTY: 'No text found',
  FAILED: 'OCR failed',
  SKIPPED: 'Cancelled',
};

const STATUS_CHIP: Record<PageOutcome['status'], string> = {
  OCR: 'chip-success',
  HAS_TEXT: 'chip-muted',
  EMPTY: 'chip-accent',
  FAILED: 'chip-danger',
  SKIPPED: 'chip-muted',
};

export default function SearchableWorkspace() {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array; pages: number } | null>(null);
  const [range, setRange] = useState('');
  const [force, setForce] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [outcomes, setOutcomes] = useState<PageOutcome[]>([]);
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const abort = useRef<AbortController | null>(null);

  const onPick = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    setResult(null);
    setOutcomes([]);
    setSaved('');
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const pdfjs = await getPdfJs();
      const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false } as any);
      const pages = (await task.promise).numPages;
      await task.destroy();
      setFile({ name: f.name, bytes, pages });
      setRange('');
    } catch (e: any) {
      setFile(null);
      setError(
        e?.name === 'PasswordException'
          ? 'This PDF is password-protected. Unlocking arrives in Phase 5.'
          : 'Could not open this PDF — it may be damaged or unsupported.'
      );
    }
  };

  const run = async () => {
    if (!file) return;
    let pages: number[] | undefined;
    if (range.trim()) {
      const r = parseRanges(range, file.pages);
      if ('error' in r) {
        setError(r.error);
        return;
      }
      pages = [...new Set(r.ranges.flatMap(rangePages))].sort((a, b) => a - b);
    }
    setError('');
    setSaved('');
    setResult(null);
    setOutcomes([]);
    setRunning(true);
    abort.current = new AbortController();
    try {
      const res = await makeSearchable(file.bytes, browserDeps(file.name), {
        force,
        pages,
        signal: abort.current.signal,
        onProgress: (done, total, o) => {
          setProgress({ done, total });
          setOutcomes((prev) => [...prev, o]);
        },
      });
      setResult(res);
      if (!res.bytes) {
        const failed = res.pages.find((p) => p.status === 'FAILED');
        setError(
          failed?.error ??
            (res.pages.every((p) => p.status === 'HAS_TEXT')
              ? 'Every selected page already has searchable text. Tick "OCR pages that already have text" to redo them.'
              : 'No text was recognised, so nothing was added.')
        );
      }
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong.');
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  const save = async () => {
    if (!result?.bytes || !file) return;
    const name = file.name.replace(/\.pdf$/i, '') + '_searchable.pdf';
    const info = await downloadBlobSafely(new Blob([result.bytes], { type: 'application/pdf' }), name);
    setSaved(info.displayLocation);
  };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const failedCount = outcomes.filter((o) => o.status === 'FAILED').length;

  return (
    <div className="space-y-6 min-h-[70vh]">
      <section className="card p-5 sm:p-6">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
            <ScanText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="eyebrow">Phase 3 · OCR text layer</p>
            <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight mt-0.5">Searchable Tamil PDF</h1>
            <p className="text-sm text-ink-2 leading-relaxed mt-1 max-w-2xl">
              OCR a scanned PDF and add an invisible Unicode text layer, so you can search, select and copy
              Tamil text. The page images are not changed.
            </p>
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6 space-y-5">
        <label
          className={`group flex flex-col items-center justify-center text-center gap-3 rounded-2xl border-2 border-dashed p-6 sm:p-8 transition-colors ${
            running ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:border-primary hover:bg-primary-soft/40'
          } ${file ? 'border-primary/40 bg-primary-soft/30' : 'border-line-strong bg-surface-2'}`}
        >
          <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center transition-transform duration-150 group-hover:-translate-y-0.5">
            {file ? <FileText className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
          </div>
          {file ? (
            <div className="min-w-0 max-w-full">
              <p className="font-mono text-sm text-ink font-semibold break-all">{file.name}</p>
              <p className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                <span className="chip-primary font-mono">{file.pages} page(s)</span>
                <span className="text-xs text-muted">Click to choose another PDF</span>
              </p>
            </div>
          ) : (
            <div>
              <p className="text-ink font-semibold">Choose a scanned PDF</p>
              <p className="text-muted text-sm mt-1">Tamil or mixed Tamil–English scans · .pdf</p>
            </div>
          )}
          <input
            id="input-searchable-pdf"
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            disabled={running}
            onChange={(e) => onPick(e.target.files?.[0])}
          />
        </label>

        {file && (
          <div className="flex flex-col lg:flex-row lg:items-end gap-4">
            <div className="flex-1 min-w-0">
              <label htmlFor="input-searchable-range" className="label">
                Pages
              </label>
              <input
                id="input-searchable-range"
                value={range}
                onChange={(e) => setRange(e.target.value)}
                placeholder={`Pages (e.g. 1-3, 5) — blank = all ${file.pages}`}
                disabled={running}
                className="input min-h-10 disabled:opacity-60"
              />
            </div>
            <label className="flex items-center gap-2.5 min-h-10 text-sm text-ink-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={force}
                disabled={running}
                onChange={(e) => setForce(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--primary)] cursor-pointer"
              />
              OCR pages that already have text
            </label>
            {running ? (
              <button id="btn-searchable-cancel" onClick={() => abort.current?.abort()} className="btn btn-danger min-h-10">
                <Square className="w-4 h-4" /> Stop after this page
              </button>
            ) : (
              <button id="btn-searchable-run" onClick={run} className="btn btn-primary min-h-10">
                <ScanText className="w-4 h-4" /> Make searchable
              </button>
            )}
          </div>
        )}

        {(running || outcomes.length > 0) && (
          <div className="card-inset p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                {running && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
                {running ? 'Recognising pages…' : 'Finished'}
              </p>
              <span className="font-mono text-xs text-ink-2">{pct}%</span>
            </div>
            <div className="h-2 bg-surface-3 rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-xs font-mono text-muted">
              {progress.done}/{progress.total} page(s) {running ? '— OCR runs one page at a time' : 'done'}
            </p>
            <ul className="text-sm divide-y divide-line max-h-64 overflow-auto rounded-lg bg-surface border border-line">
              {outcomes.map((o) => (
                <li key={o.page} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="font-mono text-xs text-ink-2 w-12 shrink-0">p. {o.page}</span>
                  <span className={STATUS_CHIP[o.status]}>
                    {STATUS_LABEL[o.status]}
                    {o.status === 'OCR' && ` (${o.lines} line${o.lines === 1 ? '' : 's'})`}
                  </span>
                  {o.error && <span className="text-xs text-danger min-w-0 break-words">— {o.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-danger-soft text-danger px-4 py-3 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <p className="min-w-0">{error}</p>
          </div>
        )}
      </section>

      {result?.bytes && (
        <section className="card overflow-hidden">
          <div className="bg-success-soft px-5 sm:px-6 py-4 flex items-start gap-3">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-surface text-success flex items-center justify-center">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-ink font-semibold">Searchable PDF ready</p>
              <p className="text-sm text-ink-2 mt-0.5">
                Text layer added to {result.report?.pagesWritten} page(s), {result.pages.reduce((n, p) => n + p.lines, 0)} line(s).
                {failedCount > 0 && <span className="text-warning dark:text-accent"> {failedCount} page(s) failed and were left as-is.</span>}
              </p>
            </div>
          </div>
          <div className="p-5 sm:p-6 space-y-4">
            {!!result.report?.droppedChars && (
              <p className="flex items-start gap-2 rounded-xl bg-warning-soft text-warning px-3.5 py-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {result.report.droppedChars} character(s) had no glyph in the Tamil font and are not searchable.
              </p>
            )}
            <p className="text-xs text-muted leading-relaxed">
              Search and copy return the exact OCR text. Each word is placed over the matching ink on the scan;
              on complex layouts (tables, multi-column pages) a highlight can still land on a neighbouring word or line.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button id="btn-searchable-save" onClick={save} className="btn btn-primary min-h-10">
                <Download className="w-4 h-4" /> Save searchable PDF
              </button>
              {saved && (
                <p className="flex items-center gap-1.5 text-xs text-success min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="break-all">Saved: {saved}</span>
                </p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
