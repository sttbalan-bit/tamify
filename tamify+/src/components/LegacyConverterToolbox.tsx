import React, { useState } from 'react';
import {
  Layers,
  ArrowRightLeft,
  Copy,
  Check,
  Download,
  Sparkles,
  RefreshCw,
  FileCode
} from 'lucide-react';
import {
  convertBaminiToUnicode,
  convertTsciiToUnicode,
  convertTamToUnicode,
  convertShreelipiToUnicode,
  detectEncoding
} from '../lib/legacyConverters';
import { normalizeTamilScript } from '../lib/tamilMorphology';
import { EncodingType } from '../types';

export const LegacyConverterToolbox: React.FC = () => {
  const [sourceEncoding, setSourceEncoding] = useState<EncodingType>('BAMINI');
  const [inputText, setInputText] = useState<string>(
    'jkpo;ehL murpd; jiyikr; nrayfj;jpy; midj;J fzpdpfspYk; jkpœ; xUq;Fwp (Unicode) gad;ghl;bid cldbahf eilKiwg;gLj;j Mizaplg;gLfpwJ.'
  );
  const [outputText, setOutputText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [autoDetectMsg, setAutoDetectMsg] = useState<string>('');

  // Handle conversion
  const handleConvert = (textToConvert = inputText, enc = sourceEncoding) => {
    let rawResult = '';
    if (enc === 'BAMINI') {
      rawResult = convertBaminiToUnicode(textToConvert);
    } else if (enc === 'TSCII') {
      rawResult = convertTsciiToUnicode(textToConvert);
    } else if (enc === 'TAM' || enc === 'TAB') {
      rawResult = convertTamToUnicode(textToConvert);
    } else if (enc === 'SHREELIPI') {
      rawResult = convertShreelipiToUnicode(textToConvert);
    } else {
      rawResult = textToConvert;
    }

    const { normalized } = normalizeTamilScript(rawResult);
    setOutputText(normalized);
  };

  // Run initial conversion on mount
  React.useEffect(() => {
    handleConvert();
  }, [sourceEncoding, inputText]);

  // Handle Auto Detect
  const handleAutoDetect = () => {
    const res = detectEncoding(inputText);
    setSourceEncoding(res.detectedEncoding);
    setAutoDetectMsg(`கண்டறியப்பட்டது: ${res.detectedEncoding} (துல்லியம்: ${(res.confidence * 100).toFixed(0)}%)`);
    setTimeout(() => setAutoDetectMsg(''), 4000);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Sample snippets
  const samples = [
    {
      name: 'Bamini G.O. Excerpt',
      encoding: 'BAMINI' as EncodingType,
      text: 'jkpo;ehL murpd; rpwg;G murhiz epiy vz;: 89'
    },
    {
      name: 'Bamini Common Words',
      encoding: 'BAMINI' as EncodingType,
      text: 'md;ghd jkpœ; kf;fSf;F vdJ kdkhh;e;j ey;tho;j;Jf;fs;!'
    },
    {
      name: 'TAM Extended ASCII',
      encoding: 'TAM' as EncodingType,
      text: '«Ã² º»¼½ ¾¿'
    }
  ];

  return (
    <div className="bg-surface border border-line p-6 sm:p-8 text-ink-2 space-y-6 max-w-5xl mx-auto shadow-2xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-line gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono font-bold text-primary uppercase tracking-[0.2em]">
              DETERMINISTIC CONVERTER
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-ink uppercase tracking-tight">
            தமிழ் பாரம்பரிய எழுத்துரு மாற்றி (FONT CONVERTER TOOLBOX)
          </h2>
          <p className="text-xs text-muted mt-1 font-mono">
            ZERO-LATENCY DETERMINISTIC CONVERSION FOR BAMINI, TSCII, TAM, TAB, SHREELIPI TO UTF-8
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleAutoDetect}
            className="bg-primary hover:bg-primary-hover text-on-primary font-black px-4 py-2 text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-lg"
          >
            <Sparkles className="w-4 h-4" />
            <span>எழுத்துருவைக் கண்டறி (AUTO-DETECT)</span>
          </button>
        </div>
      </div>

      {autoDetectMsg && (
        <div className="p-3 bg-surface-2 border border-success text-xs text-success font-mono font-bold uppercase">
          {autoDetectMsg}
        </div>
      )}

      {/* Preset Samples */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted font-bold uppercase text-[11px] font-mono">சோதனை மாதிரிகள் (SAMPLES):</span>
        {samples.map((s, idx) => (
          <button
            key={idx}
            onClick={() => {
              setSourceEncoding(s.encoding);
              setInputText(s.text);
            }}
            className="bg-surface-2 hover:bg-ink/[0.06] text-ink-2 border border-line px-3 py-1 text-xs font-mono font-bold uppercase transition-all cursor-pointer"
          >
            {s.name}
          </button>
        ))}
      </div>

      {/* Converter Dual Pane */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Input Source */}
        <div className="bg-surface-2 p-5 border border-line flex flex-col h-96">
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-line">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-ink-2 uppercase tracking-wider">மூல உரை (SOURCE):</span>
              <select
                value={sourceEncoding}
                onChange={(e) => setSourceEncoding(e.target.value as EncodingType)}
                className="bg-black border border-line-strong text-xs text-primary font-black uppercase px-2 py-1 outline-none"
              >
                <option value="BAMINI">BAMINI (பாமினி)</option>
                <option value="TSCII">TSCII (0x80 BYTE CODE)</option>
                <option value="TAM">TAM (TAMIL ASCII)</option>
                <option value="TAB">TAB (TAMIL BILINGUAL)</option>
                <option value="SHREELIPI">SHREELIPI / SHREE-TAM</option>
              </select>
            </div>
            <span className="text-[11px] font-mono text-muted font-bold">{inputText.length} CHARS</span>
          </div>

          <textarea
            rows={10}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type or paste legacy text here..."
            className="flex-1 w-full bg-transparent text-xs font-mono text-primary outline-none resize-none leading-relaxed"
          />
        </div>

        {/* Output Unicode */}
        <div className="bg-surface-2 p-5 border border-line flex flex-col h-96">
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-line">
            <span className="text-xs font-bold text-success uppercase tracking-wider">
              தூய ஒருங்குறி உரை (UNICODE UTF-8):
            </span>

            <button
              onClick={handleCopy}
              className="bg-ink/[0.06] hover:bg-ink/10 text-ink border border-line-strong px-3 py-1 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-success" />
                  <span className="text-success">COPIED!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-primary" />
                  <span>நகல் (COPY)</span>
                </>
              )}
            </button>
          </div>

          <textarea
            readOnly
            rows={10}
            value={outputText}
            className="flex-1 w-full bg-transparent text-sm font-semibold text-ink outline-none resize-none leading-relaxed select-text"
          />
        </div>
      </div>
    </div>
  );
};
