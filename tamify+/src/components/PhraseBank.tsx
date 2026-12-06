import React, { useState } from 'react';
import { BookOpenText, ChevronDown, ExternalLink, Quote } from 'lucide-react';
import { OFFICIAL_PHRASES } from '../lib/officialPhrases';

/** Tamil Virtual Academy dictionaries (opened on tamilvu.org; nothing is copied into the app). */
export const TVA_DICTIONARIES_URL = 'https://www.tamilvu.org/ta/library-dicContnt-115053';

/** Tap a standard official-letter sentence to insert it at the reply editor's cursor. */
export function PhraseBank({ onPick }: { onPick: (phrase: string) => void }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(OFFICIAL_PHRASES[0].id);
  const g = OFFICIAL_PHRASES.find((x) => x.id === group) ?? OFFICIAL_PHRASES[0];

  return (
    <div id="phrase-bank" className="mb-3 rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          id="btn-phrase-bank"
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer min-h-10"
        >
          <Quote className="w-4 h-4 text-primary" />
          <span className="tamil">வாக்கியத் தொகுப்பு</span>
          <span className="text-xs font-normal text-muted">Official phrases</span>
          <ChevronDown className={`w-4 h-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <a
          href={TVA_DICTIONARIES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline min-h-10"
          title="தமிழ் இணையக் கல்விக்கழக அகராதிகள் (tamilvu.org)"
        >
          <BookOpenText className="w-3.5 h-3.5" />
          <span className="tamil">அகராதி</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
      {open && (
        <div className="border-t border-line px-3 py-2.5 space-y-2.5">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Phrase groups">
            {OFFICIAL_PHRASES.map((x) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={x.id === group}
                onClick={() => setGroup(x.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  x.id === group ? 'bg-primary text-on-primary' : 'bg-surface-3 text-muted hover:text-ink'
                }`}
              >
                <span className="tamil">{x.title}</span>
              </button>
            ))}
          </div>
          <ul className="space-y-1">
            {g.phrases.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault() /* keep the editor's cursor */}
                  onClick={() => onPick(p)}
                  className="tamil w-full text-left rounded-lg px-2.5 py-2 text-sm leading-relaxed text-ink-2 hover:bg-primary-soft hover:text-ink cursor-pointer"
                >
                  {p}
                </button>
              </li>
            ))}
          </ul>
          <p className="tamil text-[11px] text-muted">
            சொற்றொடரைத் தட்டினால் கர்சர் இருக்கும் இடத்தில் சேர்க்கப்படும் · "…" இடங்களை நிரப்பவும்.
          </p>
        </div>
      )}
    </div>
  );
}
