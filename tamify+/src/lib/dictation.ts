/**
 * Voice typing (dictation) for form fields — Tamil (ta-IN) or English (en-IN).
 *
 * - Android APK: WebView has no SpeechRecognition, so the native bridge
 *   window.TamifyDictation opens the phone's speech recogniser and calls back
 *   window.__tamifyDictation({ id, event, text }).
 * - Browser: Web Speech API (Chrome / Edge). Audio is processed by the
 *   browser's speech service (online), like the phone keyboard's mic.
 */
export type DictationLang = 'ta-IN' | 'en-IN';

export interface DictationHandlers {
  /** Recognised text; `final` false = still listening (interim). */
  onText: (text: string, final: boolean) => void;
  onEnd: () => void;
  onError: (message: string) => void;
}

type NativeEvent = { id: string; event: 'result' | 'end' | 'error'; text?: string };

declare global {
  interface Window {
    TamifyDictation?: { start(id: string, lang: string): string; isAvailable(): boolean };
    __tamifyDictation?: (e: NativeEvent) => void;
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  }
}

const nativeListeners = new Map<string, DictationHandlers>();

function nativeDispatcher(e: NativeEvent) {
  const h = nativeListeners.get(e.id);
  if (!h) return;
  if (e.event === 'result' && e.text) h.onText(e.text, true);
  if (e.event === 'error') h.onError((e.text && DICTATION_ERRORS[e.text]) || e.text || 'பேச்சு அடையாளம் காணப்படவில்லை.');
  if (e.event === 'end' || e.event === 'error') {
    nativeListeners.delete(e.id);
    h.onEnd();
  }
}

export function dictationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return !!window.TamifyDictation || !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export const DICTATION_ERRORS: Record<string, string> = {
  'not-allowed': 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது — உலாவி அமைப்பில் அனுமதிக்கவும்.',
  'service-not-allowed': 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது — உலாவி அமைப்பில் அனுமதிக்கவும்.',
  'no-speech': 'பேச்சு கேட்கவில்லை — மீண்டும் முயற்சிக்கவும்.',
  'audio-capture': 'மைக்ரோஃபோன் கிடைக்கவில்லை.',
  network: 'குரல் தட்டச்சுக்கு இணைய இணைப்பு தேவை.',
  NO_RECOGNIZER: 'இந்த போனில் குரல் தட்டச்சு இல்லை — Google ஆப் / Speech Services நிறுவவும்.',
};

let seq = 0;

/** Starts listening; returns a stop function. */
export function startDictation(lang: DictationLang, h: DictationHandlers): () => void {
  if (typeof window === 'undefined') {
    h.onError('Dictation unavailable');
    h.onEnd();
    return () => {};
  }

  if (window.TamifyDictation) {
    const id = `d${++seq}`;
    window.__tamifyDictation = nativeDispatcher;
    nativeListeners.set(id, h);
    const status = window.TamifyDictation.start(id, lang);
    if (status !== 'OK') {
      nativeListeners.delete(id);
      h.onError(DICTATION_ERRORS[status] || status);
      h.onEnd();
    }
    // The system dialog owns the session; closing it ends it.
    return () => {};
  }

  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    h.onError('இந்த உலாவியில் குரல் தட்டச்சு இல்லை — Chrome / Edge பயன்படுத்தவும்.');
    h.onEnd();
    return () => {};
  }
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.onresult = (ev: any) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      const t = r[0]?.transcript ?? '';
      if (r.isFinal) h.onText(t.trim(), true);
      else interim += t;
    }
    h.onText(interim.trim(), false);
  };
  rec.onerror = (ev: any) => {
    if (ev?.error === 'aborted') return;
    h.onError(DICTATION_ERRORS[ev?.error] || `குரல் தட்டச்சு பிழை: ${ev?.error ?? 'unknown'}`);
  };
  rec.onend = () => h.onEnd();
  try {
    rec.start();
  } catch (e: any) {
    h.onError(e?.message || 'Dictation failed to start');
    h.onEnd();
  }
  return () => {
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
  };
}

/**
 * Puts dictated text into `current` at `range` (a selection is replaced — that is
 * how a word is corrected by voice). Adds a space where words would touch.
 * Returns the new text and the caret after the insertion.
 */
export function insertDictated(current: string, spoken: string, range: [number, number]): { text: string; caret: number } {
  const s = spoken.trim();
  const start = Math.max(0, Math.min(range[0], current.length));
  const end = Math.max(start, Math.min(range[1], current.length));
  if (!s) return { text: current, caret: end };
  const before = current.slice(0, start);
  const after = current.slice(end);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^[\s,.;:)]/.test(after) ? ' ' : '';
  const text = before + lead + s + trail + after;
  return { text, caret: before.length + lead.length + s.length };
}
