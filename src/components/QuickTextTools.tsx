import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, Eraser, Hash, Share2, Sparkles, ArrowDownAZ, ListX } from 'lucide-react';
import { normalizeWhitespaceAndPunctuation, parseTamilNumerals, numberToTamilNumerals } from '../lib/openTamilEngine';
import { normalizeTamilScript } from '../lib/tamilMorphology';
import { copyTextSafely, downloadBlobSafely, shareTextSafely } from '../lib/androidBridge';
import { VoiceInputButton } from './VoiceInputButton';
import { appendDictation } from '../lib/voiceInput';

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new (Intl as any).Segmenter('ta', { granularity: 'grapheme' })
    : null;

function countLetters(text: string): number {
  const compact = text.replace(/\s+/g, '');
  if (!segmenter) return Array.from(compact).length;
  let n = 0;
  for (const _ of segmenter.segment(compact)) n++;
  return n;
}

interface QuickTextToolsProps {
  initialText?: string;
}

/** Everyday text utilities for Tamil office work — all run on-device. */
export const QuickTextTools: React.FC<QuickTextToolsProps> = ({ initialText }) => {
  const [text, setText] = useState<string>(initialText || '');
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const words = text.split(/\s+/).filter(Boolean);
    return {
      letters: countLetters(text),
      words: words.length,
      tamilWords: words.filter((w) => /[஀-௿]/.test(w)).length,
      lines: text ? text.split('\n').length : 0,
      chars: text.length
    };
  }, [text]);

  const apply = (fn: (t: string) => string) => setText((t) => fn(t));

  const actions: { label: string; hint: string; icon: React.ComponentType<{ className?: string }>; run: () => void }[] = [
    {
      label: 'சுத்தம் செய்',
      hint: 'Clean spaces, punctuation & kombu order',
      icon: Sparkles,
      run: () => apply((t) => normalizeTamilScript(normalizeWhitespaceAndPunctuation(t)).normalized)
    },
    {
      label: 'வரி இணை',
      hint: 'Join broken lines into paragraphs (PDF copy-paste fix)',
      icon: Eraser,
      run: () =>
        apply((t) =>
          t
            .split(/\n{2,}/)
            .map((para) => para.replace(/\s*\n\s*/g, ' ').trim())
            .join('\n\n')
        )
    },
    {
      label: '௧௨௩ → 123',
      hint: 'Tamil numerals to digits',
      icon: Hash,
      run: () => apply(parseTamilNumerals)
    },
    {
      label: '123 → ௧௨௩',
      hint: 'Digits to Tamil numerals',
      icon: Hash,
      run: () => apply((t) => t.replace(/\d+/g, (d) => numberToTamilNumerals(parseInt(d, 10), false)))
    },
    {
      label: 'அகர வரிசை',
      hint: 'Sort lines in Tamil alphabetical order',
      icon: ArrowDownAZ,
      run: () =>
        apply((t) =>
          t
            .split('\n')
            .sort((a, b) => a.localeCompare(b, 'ta'))
            .join('\n')
        )
    },
    {
      label: 'நகல் நீக்கு',
      hint: 'Remove duplicate & empty lines',
      icon: ListX,
      run: () =>
        apply((t) =>
          Array.from(new Set(t.split('\n').map((l) => l.trim()).filter(Boolean))).join('\n')
        )
    }
  ];

  const handleCopy = async () => {
    await copyTextSafely(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          ['எழுத்துகள்', stats.letters],
          ['சொற்கள்', stats.words],
          ['தமிழ்ச் சொற்கள்', stats.tamilWords],
          ['வரிகள்', stats.lines],
          ['Characters', stats.chars]
        ].map(([label, value]) => (
          <div key={label as string} className="bg-overlay/[0.04] ring-1 ring-overlay/10 rounded-xl px-3 py-2">
            <div className="text-lg font-bold text-strong tabular-nums">{value as number}</div>
            <div className="text-[11px] text-muted font-tamil">{label as string}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 -mb-1">
        <span className="text-[12px] text-muted">உரையை ஒட்டவும், தட்டச்சு செய்யவும் அல்லது பேசவும்</span>
        <VoiceInputButton fieldLabel="உரை" onText={(t) => setText((v) => appendDictation(v, t))} />
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        lang="ta"
        rows={10}
        placeholder="தமிழ் உரையை இங்கே ஒட்டவும் (Paste Tamil text here)…"
        className="w-full bg-ink-950 ring-1 ring-overlay/10 focus:ring-brand/60 outline-none p-4 text-[15px] text-strong font-tamil resize-y"
      />

      <div className="flex flex-wrap gap-2">
        {actions.map(({ label, hint, icon: Icon, run }) => (
          <button
            key={label}
            onClick={run}
            disabled={!text}
            title={hint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-strong bg-overlay/[0.05] hover:bg-overlay/[0.1] ring-1 ring-overlay/10 disabled:opacity-40 cursor-pointer"
          >
            <Icon className="w-3.5 h-3.5 text-accent" />
            <span className="font-tamil">{label}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-overlay/10">
        <button
          onClick={handleCopy}
          disabled={!text}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand hover:bg-brand-hover text-black disabled:opacity-40 cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? 'நகலெடுக்கப்பட்டது' : 'நகலெடு (Copy)'}
        </button>
        <button
          onClick={() => void shareTextSafely(text)}
          disabled={!text}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-strong bg-overlay/[0.06] hover:bg-overlay/[0.12] ring-1 ring-overlay/15 disabled:opacity-40 cursor-pointer"
        >
          <Share2 className="w-4 h-4" /> பகிர் (Share)
        </button>
        <button
          onClick={() =>
            void downloadBlobSafely(new Blob(['﻿' + text], { type: 'text/plain;charset=utf-8' }), 'Tamify_Text.txt')
          }
          disabled={!text}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-strong bg-overlay/[0.06] hover:bg-overlay/[0.12] ring-1 ring-overlay/15 disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4" /> .txt
        </button>
        <button
          onClick={() => setText('')}
          disabled={!text}
          className="ml-auto px-3 py-2 text-xs text-muted hover:text-strong disabled:opacity-40 cursor-pointer"
        >
          அழி (Clear)
        </button>
      </div>
    </div>
  );
};
