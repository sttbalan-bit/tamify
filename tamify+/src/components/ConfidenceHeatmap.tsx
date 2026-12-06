import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle,
  Sparkles,
  Zap,
  RefreshCw,
  Sliders,
  HelpCircle
} from 'lucide-react';
import { OCRProcessResult, WordToken } from '../types';

interface ConfidenceHeatmapProps {
  result: OCRProcessResult;
  onApplyWordCorrection?: (wordId: string, correctedText: string) => void;
}

export const ConfidenceHeatmap: React.FC<ConfidenceHeatmapProps> = ({
  result,
  onApplyWordCorrection
}) => {
  const [selectedConfidenceFilter, setSelectedConfidenceFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [activeWordToken, setActiveWordToken] = useState<WordToken | null>(null);

  // Collect all word tokens across lines
  const allWords: WordToken[] = [];
  result.lines.forEach((l) => {
    if (l.words) {
      allWords.push(...l.words);
    }
  });

  const highCount = allWords.filter((w) => w.confidence >= 0.95).length;
  const medCount = allWords.filter((w) => w.confidence >= 0.8 && w.confidence < 0.95).length;
  const lowCount = allWords.filter((w) => w.confidence < 0.8).length;
  const totalWords = allWords.length || 1;

  const highPercent = Math.round((highCount / totalWords) * 100);
  const medPercent = Math.round((medCount / totalWords) * 100);
  const lowPercent = Math.round((lowCount / totalWords) * 100);

  const filteredWords = allWords.filter((w) => {
    if (selectedConfidenceFilter === 'high') return w.confidence >= 0.95;
    if (selectedConfidenceFilter === 'medium') return w.confidence >= 0.8 && w.confidence < 0.95;
    if (selectedConfidenceFilter === 'low') return w.confidence < 0.8;
    return true;
  });

  return (
    <div className="bg-surface border border-line p-6 sm:p-8 text-ink-2 space-y-6 shadow-2xl">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-line gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono font-bold text-success uppercase tracking-[0.2em]">
              CONFIDENCE MATRIX & LEXICAL ACCURACY
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-ink uppercase tracking-tight">
            துல்லிய மதிப்பீடு & வெப்ப வரைபடம் (CONFIDENCE HEATMAP)
          </h2>
          <p className="text-xs text-muted mt-1 font-mono">
            WORD-BY-WORD MORPHOLOGICAL VERIFICATION & OCR AGREEMENT MATRIX
          </p>
        </div>

        <div className="flex items-center gap-6 bg-surface-2 px-5 py-3 border border-line">
          <div>
            <span className="text-[10px] text-muted uppercase font-mono font-bold block">OVERALL ACCURACY</span>
            <span className="text-2xl font-mono font-black text-success">
              {(result.overallConfidence * 100).toFixed(1)}%
            </span>
          </div>
          <div className="h-8 w-px bg-ink/[0.06]"></div>
          <div>
            <span className="text-[10px] text-muted uppercase font-mono font-bold block">VERIFIED WORDS</span>
            <span className="text-2xl font-mono font-black text-ink">{allWords.length}</span>
          </div>
        </div>
      </div>

      {/* Progress Bars & Distribution */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          onClick={() => setSelectedConfidenceFilter('high')}
          className={`p-4 border transition-all text-left cursor-pointer ${
            selectedConfidenceFilter === 'high'
              ? 'bg-surface-2 border-success ring-1 ring-success'
              : 'bg-surface-2/60 border-line hover:border-line-strong'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
              <CheckCircle className="w-3.5 h-3.5 text-success" />
              <span>HIGH CONFIDENCE (&gt;95%)</span>
            </span>
            <span className="font-mono font-bold text-success">{highPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-ink/[0.06] overflow-hidden">
            <div className="h-full bg-success" style={{ width: `${highPercent}%` }}></div>
          </div>
          <p className="text-[11px] text-muted mt-2 font-mono">{highCount} words fully verified by ensemble</p>
        </button>

        <button
          onClick={() => setSelectedConfidenceFilter('medium')}
          className={`p-4 border transition-all text-left cursor-pointer ${
            selectedConfidenceFilter === 'medium'
              ? 'bg-surface-2 border-primary ring-1 ring-primary'
              : 'bg-surface-2/60 border-line hover:border-line-strong'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>SANDHI ADJUSTED (80-95%)</span>
            </span>
            <span className="font-mono font-bold text-primary">{medPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-ink/[0.06] overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${medPercent}%` }}></div>
          </div>
          <p className="text-[11px] text-muted mt-2 font-mono">{medCount} words corrected with grammar rules</p>
        </button>

        <button
          onClick={() => setSelectedConfidenceFilter('low')}
          className={`p-4 border transition-all text-left cursor-pointer ${
            selectedConfidenceFilter === 'low'
              ? 'bg-surface-2 border-rose-500 ring-1 ring-rose-500'
              : 'bg-surface-2/60 border-line hover:border-line-strong'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              <span>REQUIRES REVIEW (&lt;80%)</span>
            </span>
            <span className="font-mono font-bold text-rose-400">{lowPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-ink/[0.06] overflow-hidden">
            <div className="h-full bg-rose-500" style={{ width: `${lowPercent}%` }}></div>
          </div>
          <p className="text-[11px] text-muted mt-2 font-mono">{lowCount} words flagged for manual check</p>
        </button>
      </div>

      {/* Interactive Word Cloud / Matrix View */}
      <div className="bg-surface-2 p-6 border border-line">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-line">
          <div className="flex items-center gap-2 text-xs font-bold text-ink-2 uppercase tracking-wider">
            <span>சொல் வரைபடம் (WORD MATRIX TOKENS):</span>
            <span className="text-[11px] font-mono text-success font-bold">({filteredWords.length} TOKENS)</span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setSelectedConfidenceFilter('all')}
              className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider transition-all border border-line cursor-pointer ${
                selectedConfidenceFilter === 'all'
                  ? 'bg-ink/[0.06] text-ink'
                  : 'text-muted hover:text-ink'
              }`}
            >
              அனைத்தும் (RESET FILTER)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 max-h-96 overflow-y-auto p-2">
          {filteredWords.map((word, widx) => {
            const isHigh = word.confidence >= 0.95;
            const isMed = word.confidence >= 0.8 && word.confidence < 0.95;
            const isSelected = activeWordToken?.id === word.id;

            return (
              <button
                key={word.id || widx}
                onClick={() => setActiveWordToken(word)}
                className={`px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer border ${
                  isSelected
                    ? 'border-primary bg-primary/20 text-ink shadow-lg'
                    : ''
                } ${
                  isHigh
                    ? 'bg-black/50 text-success border-success/30 hover:bg-success/10'
                    : isMed
                    ? 'bg-black/50 text-primary border-primary/30 hover:bg-primary/10'
                    : 'bg-rose-950/40 text-rose-200 border-rose-500/50 hover:bg-rose-900/60'
                }`}
              >
                {word.text}
                <span className="ml-1.5 text-[10px] font-mono font-bold opacity-75">
                  {Math.round(word.confidence * 100)}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Word Inspector Modal/Tray */}
      {activeWordToken && (
        <div className="bg-surface-2 p-5 border border-primary shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <span className="text-lg font-black text-primary">{activeWordToken.text}</span>
              <span className="font-mono text-xs text-ink-2 font-bold">
                [ISO: {activeWordToken.isoTransliteration}]
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 font-bold border ${
                  activeWordToken.confidence >= 0.95
                    ? 'bg-success/20 text-success border-success/40'
                    : 'bg-primary/20 text-primary border-primary/40'
                }`}
              >
                {Math.round(activeWordToken.confidence * 100)}% CONFIDENCE
              </span>
            </div>

            {activeWordToken.meaningEn && (
              <p className="text-xs text-ink mt-1 font-semibold">
                <span className="font-bold text-muted uppercase">GLOSS:</span> {activeWordToken.meaningEn}
              </p>
            )}

            {activeWordToken.sandhiRule && (
              <p className="text-xs text-sky-300 font-mono">
                <span className="font-bold text-muted uppercase">SANDHI:</span> {activeWordToken.sandhiRule}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveWordToken(null)}
              className="bg-ink/[0.06] hover:bg-ink/10 text-ink font-bold px-3 py-1.5 text-xs uppercase tracking-wider cursor-pointer border border-line-strong"
            >
              CLOSE
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
