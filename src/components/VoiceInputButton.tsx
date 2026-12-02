import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square } from 'lucide-react';
import { isVoiceInputSupported, startVoiceInput, VoiceLang, VoiceSession } from '../lib/voiceInput';

const LANG_KEY = 'tamify_voice_lang';

function readLang(): VoiceLang {
  try {
    return localStorage.getItem(LANG_KEY) === 'en-IN' ? 'en-IN' : 'ta-IN';
  } catch {
    return 'ta-IN';
  }
}

interface VoiceInputButtonProps {
  /** Receives each finalised dictated chunk. */
  onText: (text: string) => void;
  /** Short label for screen readers / tooltip, e.g. "அனுப்புநர் முகவரி". */
  fieldLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Mic button that dictates Tamil (or English) into any field.
 * Tap to start, tap again to stop. Long-press / right-click switches language.
 */
export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({ onText, fieldLabel, size = 'sm', className = '' }) => {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<VoiceLang>(readLang);
  const session = useRef<VoiceSession | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => () => session.current?.stop(), []);

  if (!isVoiceInputSupported()) return null;

  const toggleLang = () => {
    const next: VoiceLang = lang === 'ta-IN' ? 'en-IN' : 'ta-IN';
    setLang(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const toggle = () => {
    if (listening) {
      session.current?.stop();
      return;
    }
    setError(null);
    const s = startVoiceInput(
      lang,
      {
        onResult: (t) => onTextRef.current(t),
        onInterim: setInterim,
        onEnd: () => {
          setListening(false);
          setInterim('');
          session.current = null;
        },
        onError: (m) => {
          setError(m);
          setTimeout(() => setError(null), 5000);
        }
      },
      fieldLabel ? `${fieldLabel} — பேசுங்கள்` : 'பேசுங்கள்…'
    );
    if (s) {
      session.current = s;
      setListening(true);
    }
  };

  const dim = size === 'md' ? 'h-10 px-3' : 'h-8 px-2.5';

  return (
    <span className={`relative inline-flex items-center gap-1 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        aria-label={`${listening ? 'Stop' : 'Start'} voice typing${fieldLabel ? ` — ${fieldLabel}` : ''}`}
        title={listening ? 'நிறுத்து (Stop)' : `குரல் மூலம் தட்டச்சு (${lang === 'ta-IN' ? 'தமிழ்' : 'English'})`}
        className={`${dim} inline-flex items-center gap-1.5 text-xs font-semibold !rounded-full transition cursor-pointer ${
          listening
            ? 'bg-red-500 text-white shadow-lg shadow-red-500/30'
            : 'bg-brand/12 text-accent ring-1 ring-brand/35 hover:bg-brand/20'
        }`}
      >
        {listening ? (
          <>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-white opacity-75 animate-ping" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
            </span>
            <Square className="w-3 h-3 fill-current" />
          </>
        ) : (
          <Mic className="w-3.5 h-3.5" />
        )}
        <span className="hidden sm:inline">{listening ? 'கேட்கிறது…' : 'பேசு'}</span>
      </button>
      <button
        type="button"
        onClick={toggleLang}
        className="h-6 px-1.5 text-[10px] font-bold text-muted hover:text-strong ring-1 ring-overlay/15 !rounded-md cursor-pointer"
        title="குரல் மொழி மாற்று (Switch voice language)"
        aria-label={`Voice language: ${lang === 'ta-IN' ? 'Tamil' : 'English'}`}
      >
        {lang === 'ta-IN' ? 'த' : 'EN'}
      </button>

      {(interim || error) && (
        <span
          role="status"
          className={`absolute z-30 top-full right-0 mt-1.5 w-64 max-w-[80vw] text-[12px] leading-snug px-3 py-2 rounded-xl shadow-xl ring-1 ${
            error ? 'bg-ink-900 text-red-400 ring-red-500/40' : 'bg-ink-900 text-strong ring-overlay/15'
          }`}
        >
          {error ? (
            <span className="inline-flex items-start gap-1.5">
              <MicOff className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {error}
            </span>
          ) : (
            <span className="font-tamil opacity-80">{interim}</span>
          )}
        </span>
      )}
    </span>
  );
};
