import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, SpellCheck, X } from 'lucide-react';
import { checkTamilText, type GrammarIssue } from '../lib/tamilGrammar';

const KIND_LABEL: Record<GrammarIssue['kind'], string> = {
  sandhi: 'புணர்ச்சி',
  spelling: 'எழுத்து',
  spacing: 'இடைவெளி',
  repeat: 'மீள்சொல்',
};

/** Wait until typing pauses before re-checking. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export interface PanelIssue extends GrammarIssue {
  /** Where the issue was found (a line id for multi-line documents). */
  where?: string;
  /** The full text the issue was found in, for the context preview. */
  source: string;
}

/** Check one text box automatically (reply editor, reply content). */
export function useGrammarIssues(text: string): PanelIssue[] {
  const debounced = useDebounced(text, 450);
  return useMemo(() => checkTamilText(debounced).map((i) => ({ ...i, source: debounced })), [debounced]);
}

/** Whole words only: the changed word(s) before → after, with a few words of context. */
function Context({ issue }: { issue: PanelIssue }) {
  const src = issue.source;
  let ws = issue.start;
  while (ws > 0 && !/\s/.test(src[ws - 1])) ws--;
  let we = issue.end;
  while (we < src.length && !/\s/.test(src[we])) we++;
  const wordBefore = src.slice(ws, we).trim();
  const wordAfter = (src.slice(ws, issue.start) + issue.suggestion + src.slice(issue.end, we)).trim();
  const lead = src.slice(0, ws).split(/\s+/).filter(Boolean).slice(-3).join(' ');
  const tail = src.slice(we).split(/\s+/).filter(Boolean).slice(0, 3).join(' ');
  return (
    <p className="tamil text-sm leading-relaxed text-ink-2 break-words">
      {lead && <span className="text-muted">…{lead} </span>}
      <span className="rounded px-0.5 bg-danger-soft text-danger line-through decoration-1">{wordBefore || '␣'}</span>
      <span className="text-muted"> → </span>
      <span className="rounded px-0.5 bg-success-soft text-success font-semibold">{wordAfter || '(நீக்கு)'}</span>
      {tail && <span className="text-muted"> {tail}…</span>}
    </p>
  );
}

/**
 * Automatic offline grammar & spelling suggestions (Tamil). Shows a count while
 * closed; each suggestion can be accepted or ignored. Nothing is changed unasked.
 */
export function GrammarCheckPanel({
  id,
  issues,
  onAccept,
  onAcceptAll,
  defaultOpen = false,
}: {
  id: string;
  issues: PanelIssue[];
  onAccept: (issue: PanelIssue) => void;
  onAcceptAll?: (issues: PanelIssue[]) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [ignored, setIgnored] = useState<Set<string>>(() => new Set());
  const shown = issues.filter((i) => !ignored.has(i.key));
  const ignore = (i: PanelIssue) => setIgnored((s) => new Set(s).add(i.key));

  return (
    <div id={id} className="rounded-xl border border-line bg-surface">
      <button
        id={`${id}-toggle`}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        disabled={shown.length === 0}
        className="w-full flex items-center gap-2 px-3 py-2 min-h-10 text-left cursor-pointer disabled:cursor-default"
      >
        <SpellCheck className={`w-4 h-4 ${shown.length ? 'text-warning' : 'text-success'}`} />
        <span className="tamil text-sm font-semibold text-ink">இலக்கணச் சரிபார்ப்பு</span>
        <span className="text-xs text-muted">Grammar check</span>
        <span
          id={`${id}-count`}
          className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${
            shown.length ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
          }`}
        >
          <span className="tamil">{shown.length ? `${shown.length} பரிந்துரை` : 'பிழை இல்லை'}</span>
        </span>
        {shown.length > 0 && <ChevronDown className={`w-4 h-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && shown.length > 0 && (
        <div className="border-t border-line px-3 py-2.5 space-y-2">
          {onAcceptAll && shown.length > 1 && (
            <div className="flex justify-end">
              <button
                id={`${id}-accept-all`}
                type="button"
                onClick={() => onAcceptAll(shown)}
                className="btn btn-secondary btn-sm"
              >
                <Check className="w-3.5 h-3.5" />
                <span className="tamil">அனைத்தையும் ஏற்கவும்</span>
              </button>
            </div>
          )}
          <ul className="max-h-72 overflow-y-auto divide-y divide-line">
            {shown.map((i) => (
              <li key={`${i.where ?? ''}:${i.start}:${i.key}`} className="py-2 flex items-start gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Context issue={i} />
                  <p className="text-[11px] text-muted">
                    <span className="tamil font-semibold text-ink-2">{KIND_LABEL[i.kind]}</span>
                    <span className="tamil"> · {i.message}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAccept(i)}
                  className="btn btn-success btn-sm h-8 !px-2 shrink-0"
                  title="ஏற்கவும் · Accept"
                  aria-label="Accept suggestion"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => ignore(i)}
                  className="btn btn-ghost btn-sm h-8 !px-2 shrink-0"
                  title="தவிர் · Ignore"
                  aria-label="Ignore suggestion"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <p className="tamil text-[11px] text-muted">
            கருவியிலேயே சரிபார்க்கப்படுகிறது (இணையம் தேவையில்லை) · பரிந்துரைகளை நீங்களே ஏற்கவும் அல்லது தவிர்க்கவும்.
          </p>
        </div>
      )}
    </div>
  );
}
