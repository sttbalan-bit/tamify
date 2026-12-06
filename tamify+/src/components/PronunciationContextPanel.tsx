import React, { useState } from 'react';
import {
  Volume2,
  BookOpen,
  Sparkles,
  Search,
  ExternalLink,
  HelpCircle,
  Copy,
  Check
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import { useTamilSpeech } from './useTamilSpeech';
import { GOV_LEGAL_LEXICON, transliterateTamilToISO } from '../lib/tamilMorphology';

interface PronunciationContextPanelProps {
  result: OCRProcessResult;
}

export const PronunciationContextPanel: React.FC<PronunciationContextPanelProps> = ({
  result
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [copiedIso, setCopiedIso] = useState<boolean>(false);
  const { playingId: isPlayingLineId, toggle: speak, Notice: SpeechNotice } = useTamilSpeech();

  // Play / stop audio pronunciation of a Tamil line (native TTS on Android, Web Speech elsewhere)
  const playTamilAudio = (text: string, lineId: string) => speak(text, lineId);

  // Generate complete ISO 15919 transliteration document
  const fullIsoText = result.lines
    .map((l) => `${l.tamilText}\n[ISO: ${transliterateTamilToISO(l.tamilText)}]`)
    .join('\n\n');

  const handleCopyIso = () => {
    navigator.clipboard.writeText(fullIsoText);
    setCopiedIso(true);
    setTimeout(() => setCopiedIso(false), 2000);
  };

  // Filter dictionary terms
  const glossaryEntries = Object.entries(GOV_LEGAL_LEXICON).filter(([term, data]) => {
    if (!searchTerm) return true;
    return (
      term.includes(searchTerm) ||
      data.meaningEn.toLowerCase().includes(searchTerm.toLowerCase()) ||
      data.category.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  return (
    <div className="bg-surface border border-line p-6 sm:p-8 text-ink-2 space-y-6 shadow-2xl">
      <SpeechNotice />
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-line gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono font-bold text-primary uppercase tracking-[0.2em]">
              PHONETICS & LEGAL LEXICON
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-ink uppercase tracking-tight">
            உச்சரிப்பு, ISO 15919 ஒலிபெயர்ப்பு & அரசு அகராதி (PHONETICS & GLOSSARY)
          </h2>
          <p className="text-xs text-muted mt-1 font-mono">
            PHONETIC ROMANIZATION, AUDIO SYNTHESIS & OFFICIAL TAMIL SECRETARIAT TERMINOLOGY
          </p>
        </div>

        <button
          onClick={handleCopyIso}
          className="bg-ink/[0.06] hover:bg-ink/10 text-ink border border-line-strong px-4 py-2 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer"
        >
          {copiedIso ? (
            <>
              <Check className="w-3.5 h-3.5 text-success" />
              <span className="text-success">COPIED ISO 15919!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-primary" />
              <span>முழு ISO உரை நகல் (COPY ISO)</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Line by line Transliteration and Audio */}
        <div className="lg:col-span-7 bg-surface-2 p-5 border border-line flex flex-col h-[600px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-line">
            <span className="text-xs font-bold text-ink uppercase tracking-wider">
              வரிவரியாக ஒலிபெயர்ப்பு (LINE-BY-LINE TRANSLITERATION):
            </span>
            <span className="text-[10px] font-mono font-bold text-success bg-success/10 px-2 py-0.5 border border-success/30 uppercase">
              ISO 15919 STANDARD
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {result.lines.map((line) => {
              const iso = transliterateTamilToISO(line.tamilText);
              const isPlaying = isPlayingLineId === line.id;

              return (
                <div
                  key={line.id}
                  className="p-3.5 bg-surface border border-line hover:border-primary/50 transition-all"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink leading-relaxed">{line.tamilText}</p>
                      <p className="text-xs font-mono text-primary font-semibold leading-relaxed">[ {iso} ]</p>
                    </div>

                    <button
                      onClick={() => playTamilAudio(line.tamilText, line.id)}
                      className={`p-2 transition-all cursor-pointer shrink-0 ${
                        isPlaying
                          ? 'bg-success text-on-primary font-black'
                          : 'bg-ink/[0.06] text-ink-2 hover:bg-primary hover:text-on-primary'
                      }`}
                      title="Listen to Tamil pronunciation"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Government & Legal Tamil Glossary */}
        <div className="lg:col-span-5 bg-surface-2 p-5 border border-line flex flex-col h-[600px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-line">
            <div className="flex items-center gap-2 text-xs font-bold text-ink uppercase tracking-wider">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>அரசு & சட்டச் சொல் அகராதி (GOV GLOSSARY):</span>
            </div>
            <span className="text-[10px] text-muted font-mono font-bold uppercase">{glossaryEntries.length} TERMS</span>
          </div>

          {/* Search Box */}
          <div className="relative mb-3">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-muted" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="தேடுக (e.g. அரசாணை, நன்செய், கிரயம்)..."
              className="w-full bg-surface border border-line-strong pl-9 pr-3 py-2 text-xs text-ink uppercase placeholder:normal-case font-mono outline-none focus:border-primary"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
            {glossaryEntries.map(([term, data]) => {
              const iso = transliterateTamilToISO(term);
              return (
                <div
                  key={term}
                  className="p-3 bg-surface border border-line hover:border-line-strong"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-sm text-primary">{term}</span>
                    <span className="text-[10px] font-mono font-bold text-ink-2 bg-ink/[0.06] px-2 py-0.5 border border-line uppercase">
                      {data.category}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-ink-2 mt-0.5 font-bold">[ {iso} ]</div>
                  <div className="text-xs text-ink mt-1 font-semibold leading-relaxed">{data.meaningEn}</div>
                  <div className="text-[10px] text-sky-300 font-mono mt-1 uppercase">ROOT: {data.root}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
