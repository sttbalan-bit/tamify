/**
 * Tamil voice typing (speech → text).
 *
 * - Android APK: system speech recognizer via the TamifyAndroid bridge
 *   (works offline when the Tamil offline speech pack is installed).
 * - Browsers: Web Speech API (Chrome / Edge / Samsung Internet). The browser
 *   sends audio to its speech service, so this needs a connection.
 *
 * Spoken punctuation is converted, which makes dictating addresses practical:
 * "கமா" → ",", "புள்ளி" → ".", "அடுத்த வரி" / "புதிய வரி" / "new line" → line break.
 */

export type VoiceLang = 'ta-IN' | 'en-IN';

export interface VoiceSession {
  stop: () => void;
}

export interface VoiceHandlers {
  /** Finalised text chunk (already punctuation-processed). */
  onResult: (text: string) => void;
  /** Live partial transcript (browser only). */
  onInterim?: (text: string) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

declare global {
  interface Window {
    onAndroidVoiceResult?: (r: { id: string; text: string; error?: string }) => void;
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  }
}

const SPOKEN_PUNCTUATION: [RegExp, string][] = [
  // [ \t]* (not \s*) so a punctuation word never swallows an adjacent line break.
  [/[ \t]*(?:அடுத்த வரி|புதிய வரி|புது வரி|\bnew line\b|\bnext line\b)[ \t]*/gi, '\n'],
  [/[ \t]*(?:கமா|காற்புள்ளி|\bcomma\b)[ \t]*/gi, ', '],
  [/[ \t]*(?:முற்றுப்புள்ளி|\bfull stop\b|\bperiod\b)[ \t]*/gi, '. '],
  [/[ \t]*(?:புள்ளி|\bdot\b)[ \t]*/gi, '.'],
  [/[ \t]*(?:கேள்விக்குறி|\bquestion mark\b)[ \t]*/gi, '? '],
  [/[ \t]*(?:அடைப்பு திற|\bopen bracket\b)[ \t]*/gi, ' ('],
  [/[ \t]*(?:அடைப்பு மூடு|\bclose bracket\b)[ \t]*/gi, ') '],
  [/[ \t]*(?:ஹைபன்|\bhyphen\b|\bdash\b)[ \t]*/gi, '-'],
  [/[ \t]*(?:சாய்வு|\bslash\b)[ \t]*/gi, '/']
];

export function applySpokenPunctuation(text: string): string {
  let out = text;
  for (const [re, rep] of SPOKEN_PUNCTUATION) out = out.replace(re, rep);
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.?)])/g, '$1');
}

/** Appends dictated text to existing field text with sensible spacing. */
export function appendDictation(existing: string, addition: string): string {
  if (!addition) return existing;
  if (!existing) return addition.replace(/^\s+/, '');
  if (/\s$/.test(existing) || /^[\s,.?)]/.test(addition)) return existing + addition;
  return `${existing} ${addition}`;
}

export function isAndroidVoiceAvailable(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).TamifyAndroid?.startVoiceInput === 'function';
}

function browserRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isVoiceInputSupported(): boolean {
  return isAndroidVoiceAvailable() || Boolean(browserRecognitionCtor());
}

const androidPending = new Map<string, VoiceHandlers>();
if (typeof window !== 'undefined') {
  window.onAndroidVoiceResult = ({ id, text, error }) => {
    const h = androidPending.get(id);
    if (!h) return;
    androidPending.delete(id);
    if (text) h.onResult(applySpokenPunctuation(text));
    else if (error && error !== 'cancelled') h.onError?.('குரல் உள்ளீடு இந்தச் சாதனத்தில் கிடைக்கவில்லை (Speech recognition unavailable).');
    h.onEnd?.();
  };
}

export function startVoiceInput(lang: VoiceLang, handlers: VoiceHandlers, prompt = 'பேசுங்கள்…'): VoiceSession | null {
  if (isAndroidVoiceAvailable()) {
    const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    androidPending.set(id, handlers);
    (window as any).TamifyAndroid.startVoiceInput(id, lang, prompt);
    return {
      stop: () => {
        /* system dialog handles stopping */
      }
    };
  }

  const Ctor = browserRecognitionCtor();
  if (!Ctor) {
    handlers.onError?.('இந்த உலாவியில் குரல் உள்ளீடு இல்லை — Chrome அல்லது Edge பயன்படுத்தவும். (Voice typing needs Chrome or Edge.)');
    return null;
  }

  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let stopped = false;

  rec.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const transcript = res[0]?.transcript || '';
      if (res.isFinal) handlers.onResult(applySpokenPunctuation(transcript));
      else interim += transcript;
    }
    handlers.onInterim?.(interim);
  };
  rec.onerror = (event: any) => {
    const code = event?.error;
    if (code === 'no-speech' || code === 'aborted') return;
    const msg =
      code === 'not-allowed' || code === 'service-not-allowed'
        ? 'மைக்ரோஃபோன் அனுமதி தேவை (Allow microphone access).'
        : code === 'network'
          ? 'குரல் உள்ளீட்டுக்கு இணைய இணைப்பு தேவை (Voice typing needs internet in the browser).'
          : `குரல் உள்ளீடு பிழை: ${code || 'unknown'}`;
    handlers.onError?.(msg);
  };
  rec.onend = () => {
    handlers.onInterim?.('');
    handlers.onEnd?.();
    stopped = true;
  };

  try {
    rec.start();
  } catch (e: any) {
    handlers.onError?.(e?.message || 'Could not start voice input.');
    return null;
  }

  return {
    stop: () => {
      if (!stopped) rec.stop();
    }
  };
}
