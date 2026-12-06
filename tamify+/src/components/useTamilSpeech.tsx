import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, X } from 'lucide-react';
import {
  NO_VOICE_HELP,
  installTamilVoice,
  isNativeSpeech,
  speakTamil,
  stopTamilSpeech,
} from '../lib/tamilSpeech';

/** Shared voice-over state: which item is playing, plus a visible "no Tamil voice" notice. */
export function useTamilSpeech() {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => () => stopTamilSpeech(), []);

  const toggle = async (text: string, id: string) => {
    if (playingId === id) {
      stopTamilSpeech();
      setPlayingId(null);
      return;
    }
    setNotice(null);
    setPlayingId(id);
    const status = await speakTamil(text, {
      onStart: () => setPlayingId(id),
      onEnd: () => setPlayingId((cur) => (cur === id ? null : cur)),
    });
    if (status !== 'OK') {
      setPlayingId(null);
      setNotice(
        status === 'UNSUPPORTED' ? NO_VOICE_HELP.unsupported : isNativeSpeech() ? NO_VOICE_HELP.android : NO_VOICE_HELP.web
      );
    }
  };

  const Notice = () =>
    notice ? (
      <div
        role="alert"
        className="flex items-start gap-2.5 p-3 mb-2 text-xs rounded-xl bg-warning-soft border border-warning/30 text-ink-2"
      >
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warning" />
        <span className="flex-1 leading-relaxed">{notice}</span>
        {isNativeSpeech() && (
          <button
            onClick={installTamilVoice}
            className="btn btn-primary btn-sm shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Install Tamil voice
          </button>
        )}
        <button onClick={() => setNotice(null)} className="p-1 rounded-lg text-muted hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer" title="Dismiss">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : null;

  return { playingId, toggle, Notice };
}
