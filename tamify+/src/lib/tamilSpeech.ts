/**
 * Tamil voice-over, one API for every platform.
 *
 * - Android app: native TextToSpeech via window.TamifySpeech (WebView has no
 *   speechSynthesis).
 * - Browsers: Web Speech API with an explicitly chosen Tamil voice. Without one,
 *   the browser would read Tamil with an English voice or stay silent, so we
 *   report NO_TAMIL_VOICE instead of failing quietly.
 */

export type SpeakStatus = 'OK' | 'NO_TAMIL_VOICE' | 'UNSUPPORTED';

export interface SpeakHandlers {
  onStart?: () => void;
  onEnd?: () => void;
}

interface NativeSpeech {
  speak(text: string, id: string): string;
  stop(): void;
  hasTamilVoice(): boolean;
  installVoiceData(): void;
}

declare global {
  interface Window {
    TamifySpeech?: NativeSpeech;
    __tamifyTts?: (e: { id: string; event: 'start' | 'end' | 'error' | 'no_voice' }) => void;
  }
}

/** Split into pieces the engines read reliably (Chrome stalls on long utterances). */
export function chunkForSpeech(text: string, max = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('। '), window.lastIndexOf('? '), window.lastIndexOf('! '));
    if (cut > max * 0.4) cut += 1;
    else cut = window.lastIndexOf(' ') > max * 0.4 ? window.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

type VoiceLike = { lang: string; name: string; localService?: boolean };

/** Prefer ta-IN, then any Tamil voice; local voices before network ones. */
export function pickTamilVoice<V extends VoiceLike>(voices: V[]): V | undefined {
  const tamil = voices.filter((v) => /^ta([-_]|$)/i.test(v.lang) || /tamil/i.test(v.name));
  const score = (v: V) => (/^ta[-_]IN$/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0);
  return tamil.sort((a, b) => score(b) - score(a))[0];
}

function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', done);
    setTimeout(done, timeoutMs);
  });
}

let seq = 0;
const nativeHandlers = new Map<string, SpeakHandlers>();

export const isNativeSpeech = () => typeof window !== 'undefined' && !!window.TamifySpeech;

export async function speakTamil(text: string, h: SpeakHandlers = {}): Promise<SpeakStatus> {
  if (typeof window === 'undefined' || !text.trim()) return 'UNSUPPORTED';

  if (window.TamifySpeech) {
    const id = `tts${++seq}`;
    nativeHandlers.forEach((old) => old.onEnd?.());
    nativeHandlers.clear();
    nativeHandlers.set(id, h);
    window.__tamifyTts = (e) => {
      const handler = nativeHandlers.get(e.id);
      if (!handler) return;
      if (e.event === 'start') handler.onStart?.();
      else {
        nativeHandlers.delete(e.id);
        handler.onEnd?.();
      }
    };
    const status = window.TamifySpeech.speak(text.replace(/\s+/g, ' ').trim(), id);
    if (status === 'NO_TAMIL_VOICE') {
      nativeHandlers.delete(id);
      return 'NO_TAMIL_VOICE';
    }
    return 'OK';
  }

  if (!('speechSynthesis' in window)) return 'UNSUPPORTED';
  const synth = window.speechSynthesis;
  const voice = pickTamilVoice(await loadVoices());
  if (!voice) return 'NO_TAMIL_VOICE';

  synth.cancel();
  const chunks = chunkForSpeech(text);
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.85;
    if (i === 0) u.onstart = () => h.onStart?.();
    if (i === chunks.length - 1) {
      u.onend = () => h.onEnd?.();
      u.onerror = () => h.onEnd?.();
    }
    synth.speak(u);
  });
  return 'OK';
}

export function stopTamilSpeech() {
  if (typeof window === 'undefined') return;
  if (window.TamifySpeech) {
    window.TamifySpeech.stop();
    nativeHandlers.forEach((h) => h.onEnd?.());
    nativeHandlers.clear();
  } else if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function installTamilVoice() {
  window.TamifySpeech?.installVoiceData();
}

export const NO_VOICE_HELP = {
  android:
    'தமிழ் குரல் நிறுவப்படவில்லை. Tamil voice is not installed. Tap “Install Tamil voice”, choose Google Speech Services → Tamil (India), then try again.',
  web:
    'இந்த உலாவியில் தமிழ் குரல் இல்லை. This browser has no Tamil voice. On Windows: Settings → Time & language → Speech → Add voices → Tamil, then restart the browser. Chrome on Android and Edge include Tamil voices.',
  unsupported: 'Voice-over is not supported in this browser.',
};
