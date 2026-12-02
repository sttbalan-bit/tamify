import React, { useState } from 'react';
import {
  Globe,
  Languages,
  ArrowRightLeft,
  Copy,
  Check,
  Sparkles,
  FileText,
  Download,
  BookOpen,
  Layers,
  ArrowRight
} from 'lucide-react';
import {
  SUPPORTED_INDIC_LANGUAGES,
  IndicScriptCode,
  convertTamilToIndicScript,
  MULTILINGUAL_GOV_TEMPLATES,
  IndicLanguageInfo
} from '../lib/indicLanguageEngine';
import { OCRProcessResult } from '../types';

interface MultilingualIndicStudioProps {
  currentResult: OCRProcessResult | null;
  onApplyTransliteratedText?: (text: string) => void;
}

export const MultilingualIndicStudio: React.FC<MultilingualIndicStudioProps> = ({
  currentResult,
  onApplyTransliteratedText
}) => {
  const [sourceText, setSourceText] = useState<string>(
    currentResult?.fullUnicodeText ||
    'தமிழ்நாடு அரசு தலைமைச் செயலகம், சென்னை.\nஅரசாணை (நிலை) எண்: 142\nபொருள்: அனைத்து மாவட்ட அரசு அலுவலகங்களிலும் தமிழ் ஆட்சிமொழி செயலாக்கம்.'
  );

  const [selectedTargetLang, setSelectedTargetLang] = useState<IndicScriptCode>('iso');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [activeTemplateIdx, setActiveTemplateIdx] = useState<number>(0);

  const convertedOutput = convertTamilToIndicScript(sourceText, selectedTargetLang);

  const handleCopy = () => {
    navigator.clipboard.writeText(convertedOutput);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleLoadCurrentDoc = () => {
    if (currentResult?.fullUnicodeText) {
      setSourceText(currentResult.fullUnicodeText);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header Banner */}
      <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-ok text-black flex items-center justify-center font-extrabold text-2xl shadow-lg shadow-ok/20">
            <Globe className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-extrabold uppercase text-strong tracking-tight">
                பாரதிய மொழிகள் & வரிவடிவ மாற்றகம் (Pan-Indian Languages & Transliteration Studio)
              </h2>
              <span className="bg-ok/10 text-success text-[10px] font-mono font-bold px-2 py-0.5 border border-ok/20">
                MULTI-SCRIPT AKSHARA ENGINE
              </span>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Lossless Akshara-level phonetic conversion between Tamil, Hindi (Devanagari), Telugu, Malayalam, Kannada, Bengali, and ISO 15919 Romanized English.
            </p>
          </div>
        </div>

        {currentResult && (
          <button
            onClick={handleLoadCurrentDoc}
            className="bg-overlay/10 hover:bg-overlay/20 active:scale-95 text-strong border border-overlay/20 px-4 py-2 text-xs font-bold uppercase transition-all flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-success" />
            <span>LOAD CURRENT ACTIVE DOCUMENT</span>
          </button>
        )}
      </div>

      {/* Target Language Selector Grid */}
      <div className="space-y-3">
        <label className="text-xs font-bold uppercase tracking-wide text-muted flex items-center gap-2">
          <Languages className="w-4 h-4 text-accent" />
          <span>இலக்கு மொழி / வரிவடிவம் (SELECT TARGET SCRIPT / LANGUAGE):</span>
        </label>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {SUPPORTED_INDIC_LANGUAGES.map((lang) => {
            const isSelected = selectedTargetLang === lang.code;
            return (
              <button
                key={lang.code}
                onClick={() => setSelectedTargetLang(lang.code)}
                className={`p-3 text-left border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-ink-850 border-ok shadow-md shadow-ok/10 scale-[1.02]'
                    : 'bg-ink-900 border-overlay/10 text-muted hover:text-strong hover:bg-overlay/5'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-strong">{lang.name}</span>
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: lang.badgeColor }}
                    />
                  </div>
                  <div className="text-sm font-bold text-accent mt-1">{lang.nativeName}</div>
                </div>
                <div className="text-[9px] font-mono text-muted mt-2 truncate">
                  {lang.family}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Side-by-Side Live Transliteration Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Source Box (Tamil Unicode) */}
        <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-5 flex flex-col space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-muted uppercase">
            <span className="text-accent flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>மூலத் தமிழ் ஆவணம் (Source Tamil Unicode)</span>
            </span>
            <span className="text-[10px] text-muted">
              {sourceText.length} Chars
            </span>
          </div>

          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            rows={12}
            className="w-full flex-1 bg-ink-950 border border-overlay/10 p-4 text-strong font-sans text-sm leading-relaxed focus:outline-none focus:border-brand"
            placeholder="தமிழ் உரையை இங்கே உள்ளிடவும்..."
          />
        </div>

        {/* Target Box (Converted Indian Script) */}
        <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-5 flex flex-col space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-muted uppercase">
            <span className="text-success flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>
                மாற்றப்பட்ட வரிவடிவம் ({SUPPORTED_INDIC_LANGUAGES.find(l => l.code === selectedTargetLang)?.name})
              </span>
            </span>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCopy}
                className="bg-overlay/10 hover:bg-overlay/20 text-strong px-3 py-1 text-[11px] font-bold uppercase transition-all flex items-center gap-1 cursor-pointer"
              >
                {isCopied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-success" />}
                <span>{isCopied ? 'COPIED' : 'COPY'}</span>
              </button>
            </div>
          </div>

          <div className="w-full flex-1 bg-ink-950 border border-ok/20 p-4 text-success font-sans text-base leading-relaxed overflow-y-auto min-h-[250px] whitespace-pre-wrap selection:bg-ok/30">
            {convertedOutput || 'Transliterated output will appear here...'}
          </div>

          <div className="flex items-center justify-between text-[11px] text-muted font-mono pt-1">
            <span>Encoding standard: Indic Unicode Block</span>
            <span>Target script code: {selectedTargetLang.toUpperCase()}</span>
          </div>
        </div>
      </div>

      {/* Multilingual Official Government & Legal Lexicon Templates */}
      <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-accent" />
            <h3 className="text-base font-extrabold uppercase text-strong tracking-tight">
              பல்மொழி அரசு மற்றும் சட்ட விதிமுறைகள் (Pan-Indian Government Lexicon Equivalents)
            </h3>
          </div>
          <span className="text-xs font-mono text-muted">OFFICIAL GLOSSARY</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {MULTILINGUAL_GOV_TEMPLATES.map((tmpl, idx) => (
            <div
              key={idx}
              className="bg-ink-950 border border-overlay/10 p-4 space-y-2 hover:border-ok/40 transition-all"
            >
              <div className="text-sm font-bold text-accent">{tmpl.tamil}</div>
              <div className="text-xs font-semibold text-strong">{tmpl.english}</div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-fg pt-2 border-t border-overlay/10 font-sans">
                <div>
                  <span className="text-[9px] font-mono text-muted block">HINDI</span>
                  {tmpl.hindi}
                </div>
                <div>
                  <span className="text-[9px] font-mono text-muted block">TELUGU</span>
                  {tmpl.telugu}
                </div>
                <div>
                  <span className="text-[9px] font-mono text-muted block">MALAYALAM</span>
                  {tmpl.malayalam}
                </div>
                <div>
                  <span className="text-[9px] font-mono text-muted block">KANNADA</span>
                  {tmpl.kannada}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
