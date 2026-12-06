import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Mic, Square } from 'lucide-react';
import { dictationSupported, insertDictated, startDictation, type DictationLang } from '../lib/dictation';
import {
  isPhoneticLetter,
  phoneticToTamil,
  tamil99Key,
  tamil99Start,
  type KeyboardMode,
  type Tamil99State,
} from '../lib/tamilKeyboard';

export interface DictationFieldHandle {
  /** Inserts text at the cursor (or the last selection), e.g. a phrase from the phrase bank. */
  insert(text: string): void;
}

const KBD_KEY = 'tamify_keyboard_mode';
const KBD_LABEL: Record<KeyboardMode, string> = { off: 'Aa', tamil99: 'த99', phonetic: 'ஒலி' };
const KBD_TITLE: Record<KeyboardMode, string> = {
  off: 'English / phone keyboard',
  tamil99: 'தமிழ்99 விசைப்பலகை · Tamil99 layout',
  phonetic: 'ஒலிபெயர்ப்பு · Phonetic (ammaa → அம்மா)',
};
const readMode = (): KeyboardMode => {
  try {
    const m = localStorage.getItem(KBD_KEY);
    return m === 'tamil99' || m === 'phonetic' ? m : 'off';
  } catch {
    return 'off';
  }
};

/** Multi-line field with a mic for Tamil / English voice typing and Tamil99 / phonetic typing. */
export const DictationField = forwardRef<
  DictationFieldHandle,
  {
    id: string;
    value: string;
    onChange: (v: string) => void;
    rows?: number;
    placeholder?: string;
    className?: string;
    /** Replaces the textarea's default look (e.g. the paper sheet of the reply editor). */
    areaClassName?: string;
    hint?: string;
  }
>(function DictationField({ id, value, onChange, rows = 3, placeholder, className = '', areaClassName, hint }, ref) {
  const [lang, setLang] = useState<DictationLang>('ta-IN');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [kbd, setKbd] = useState<KeyboardMode>(readMode);
  const stopRef = useRef<(() => void) | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // Where dictated text goes: the selection when the mic was tapped (select a word to correct it).
  const rangeRef = useRef<[number, number]>([0, 0]);
  const lastSel = useRef<[number, number] | null>(null); // survives the blur a mic tap causes on phones
  const t99 = useRef<Tamil99State>(tamil99Start());
  const phon = useRef<{ roman: string; start: number; len: number } | null>(null);
  const supported = dictationSupported();

  useEffect(() => () => stopRef.current?.(), []);

  /** Replaces [start, end) with text and puts the caret after it. */
  const splice = (start: number, end: number, text: string) => {
    const cur = valueRef.current;
    const next = cur.slice(0, start) + text + cur.slice(end);
    const caret = start + text.length;
    valueRef.current = next;
    onChange(next);
    lastSel.current = [caret, caret];
    requestAnimationFrame(() => {
      const el = areaRef.current;
      if (el) el.setSelectionRange(caret, caret);
    });
  };

  useImperativeHandle(ref, () => ({
    insert(text: string) {
      const el = areaRef.current;
      const [s, e] = el && document.activeElement === el ? [el.selectionStart, el.selectionEnd] : lastSel.current ?? [valueRef.current.length, valueRef.current.length];
      const before = valueRef.current.slice(0, s);
      const pad = before && !/\s$/.test(before) ? ' ' : '';
      splice(s, e, pad + text);
      el?.focus();
    },
  }));

  const chooseKbd = (m: KeyboardMode) => {
    setKbd(m);
    t99.current = tamil99Start();
    phon.current = null;
    try {
      localStorage.setItem(KBD_KEY, m);
    } catch {
      /* preference only */
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (kbd === 'off' || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const [s, end] = [el.selectionStart, el.selectionEnd];

    if (kbd === 'tamil99') {
      const r = e.key.length === 1 ? tamil99Key(e.key, s === end ? t99.current : tamil99Start()) : null;
      if (!r) {
        t99.current = tamil99Start();
        return;
      }
      e.preventDefault();
      t99.current = r.state;
      splice(s, end, r.insert);
      return;
    }

    // Phonetic: the Roman letters of the current word are re-rendered on every key.
    const w = phon.current;
    const inWord = !!w && s === end && s === w.start + w.len;
    if (isPhoneticLetter(e.key)) {
      e.preventDefault();
      const roman = (inWord ? w!.roman : '') + e.key;
      const start = inWord ? w!.start : s;
      const tamil = phoneticToTamil(roman);
      splice(start, inWord ? w!.start + w!.len : end, tamil);
      phon.current = { roman, start, len: tamil.length };
    } else if (e.key === 'Backspace' && inWord && w!.roman.length > 1) {
      e.preventDefault();
      const roman = w!.roman.slice(0, -1);
      const tamil = phoneticToTamil(roman);
      splice(w!.start, w!.start + w!.len, tamil);
      phon.current = { roman, start: w!.start, len: tamil.length };
    } else {
      phon.current = null; // space, punctuation, arrows: the word is done
    }
  };

  const toggle = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    setError(null);
    setInterim('');
    setListening(true);
    const el = areaRef.current;
    rangeRef.current =
      el && document.activeElement === el
        ? [el.selectionStart, el.selectionEnd]
        : lastSel.current ?? [value.length, value.length];
    stopRef.current = startDictation(lang, {
      onText: (text, final) => {
        if (final) {
          const { text: next, caret } = insertDictated(valueRef.current, text, rangeRef.current);
          rangeRef.current = [caret, caret];
          onChange(next);
          setInterim('');
        } else setInterim(text);
      },
      onError: (msg) => setError(msg),
      onEnd: () => {
        setListening(false);
        setInterim('');
        stopRef.current = null;
      },
    });
  };

  const seg = (on: boolean) =>
    `px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer ${on ? 'bg-surface text-ink shadow-[var(--shadow-card)]' : 'text-muted'}`;

  return (
    <div className={className}>
      <div className="relative">
        <textarea
          ref={areaRef}
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => {
            phon.current = null;
            t99.current = tamil99Start();
            onChange(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onSelect={(e) => {
            const t = e.currentTarget;
            lastSel.current = [t.selectionStart, t.selectionEnd];
          }}
          onBlur={() => {
            phon.current = null;
            t99.current = tamil99Start();
          }}
          placeholder={placeholder}
          spellCheck={false}
          className={`${areaClassName ?? 'input tamil leading-relaxed resize-y'} pr-14 ${listening ? 'ring-2 ring-danger/40 border-danger/50' : ''}`}
        />
        {supported && (
          <button
            id={`${id}-mic`}
            type="button"
            onPointerDown={(e) => e.preventDefault() /* keep the textarea selection */}
            onClick={toggle}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice typing' : 'Voice typing'}
            title={listening ? 'நிறுத்து · Stop' : 'குரல் தட்டச்சு · Voice typing'}
            className={`absolute right-2 top-2 w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              listening ? 'bg-danger text-on-primary animate-pulse' : 'bg-primary-soft text-primary hover:bg-primary hover:text-on-primary'
            }`}
          >
            {listening ? <Square className="w-4 h-4" /> : <Mic className="w-4.5 h-4.5" />}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 min-h-6">
        <p className={`tamil text-xs leading-snug min-w-0 flex-1 ${error ? 'text-danger' : 'text-muted'}`} aria-live="polite">
          {error ??
            (listening
              ? interim || 'கேட்கிறது… பேசவும் · Listening'
              : hint ?? (supported ? 'மைக் அழுத்திப் பேசவும் · திருத்த: சொல்லைத் தேர்ந்தெடுத்து பேசவும்' : ''))}
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded-lg bg-surface-3 p-0.5" role="group" aria-label="Tamil keyboard">
            <Keyboard className="w-3.5 h-3.5 text-muted mx-1" aria-hidden="true" />
            {(['off', 'tamil99', 'phonetic'] as const).map((m) => (
              <button
                key={m}
                id={`${id}-kbd-${m}`}
                type="button"
                onClick={() => chooseKbd(m)}
                aria-pressed={kbd === m}
                title={KBD_TITLE[m]}
                className={seg(kbd === m)}
              >
                {KBD_LABEL[m]}
              </button>
            ))}
          </div>
          {supported && (
            <div className="flex rounded-lg bg-surface-3 p-0.5" role="group" aria-label="Dictation language">
              {(['ta-IN', 'en-IN'] as const).map((l) => (
                <button key={l} type="button" disabled={listening} onClick={() => setLang(l)} aria-pressed={lang === l} className={seg(lang === l)}>
                  {l === 'ta-IN' ? 'த' : 'En'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
