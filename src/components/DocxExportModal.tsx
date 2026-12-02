import React, { useState } from 'react';
import {
  Download,
  FileText,
  Settings2,
  Check,
  X,
  Sparkles,
  BookOpen,
  Building,
  Layers,
  FileCode
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { OCRProcessResult, DocxExportConfig } from '../types';
import { generateTamilDocxBlob } from '../lib/docxGenerator';
import { downloadBlobSafely, buildExportFilename } from '../lib/androidBridge';
import { SavedFileBanner } from './SavedFileBanner';

interface DocxExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: OCRProcessResult;
}

export const DocxExportModal: React.FC<DocxExportModalProps> = ({
  isOpen,
  onClose,
  result
}) => {
  const [config, setConfig] = useState<DocxExportConfig>({
    documentTitle: result.metadata?.documentTitle || 'தமிழ் ஆவணம்',
    fontSize: 12,
    fontFamily: 'TAU-Marutham',
    includeHeaderLetterhead: false,
    letterheadText: 'தமிழ்நாடு அரசு / GOVERNMENT OF TAMIL NADU',
    subLetterheadText: result.metadata?.department || '',
    includeDocumentMetadata: false,
    tableBorderColor: 'CBD5E0',
    lineSpacing: 1.15,
    pageOrientation: 'portrait',
    includePronunciationAppendix: false,
    includeConfidenceSummary: false
  });

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);

  if (!isOpen) return null;

  // Trigger DOCX Download
  const handleDownloadDocx = async () => {
    try {
      setIsExporting(true);
      const blob = await generateTamilDocxBlob(result, config);
      const filename = buildExportFilename(config.documentTitle || 'Tamil_Document', '.docx');
      await downloadBlobSafely(blob, filename);

      // Fire celebratory confetti
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 }
      });

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (error) {
      console.error('Failed to export DOCX:', error);
    } finally {
      setIsExporting(false);
    }
  };

  // Download Plain Text
  const handleDownloadTxt = async () => {
    const textContent = result.lines.map((l) => l.tamilText).join('\n');
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const filename = buildExportFilename(config.documentTitle || 'tamil_document', '.txt');
    await downloadBlobSafely(blob, filename);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="bg-ink-900 border border-overlay/10 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-fg">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-6 border-b border-overlay/10 bg-ink-950">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand text-black font-extrabold flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-strong uppercase tracking-tight">
                தூய ஒருங்குறி DOCX ஆவண ஏற்றுமதி (DOCX EXPORT ENGINE)
              </h3>
              <p className="text-xs text-muted font-mono">
                TRUE UTF-8 TAMIL TYPOGRAPHY WITH FORMATTED HEADERS, METADATA BOXES & GLOSSARY
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-muted hover:text-strong hover:bg-overlay/10 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Settings & Preview */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <SavedFileBanner compact />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Configuration Settings */}
            <div className="space-y-4 bg-ink-950 p-5 border border-overlay/10">
              <h4 className="text-xs font-extrabold text-accent uppercase tracking-wide flex items-center gap-1.5">
                <Settings2 className="w-4 h-4" />
                <span>வடிவமைப்பு அமைப்புகள் (LAYOUT SETTINGS)</span>
              </h4>

              <div>
                <label className="block text-xs font-bold text-fg uppercase tracking-wide mb-1">
                  DOCUMENT TITLE:
                </label>
                <input
                  type="text"
                  value={config.documentTitle}
                  onChange={(e) => setConfig({ ...config, documentTitle: e.target.value })}
                  className="w-full bg-ink-900 border border-overlay/20 focus:border-brand px-3 py-2 text-xs text-strong outline-none font-sans"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-fg uppercase tracking-wide mb-1">
                    TAMIL FONT:
                  </label>
                  <select
                    value={config.fontFamily}
                    onChange={(e) => setConfig({ ...config, fontFamily: e.target.value as any })}
                    className="w-full bg-ink-900 border border-overlay/20 focus:border-brand px-3 py-2 text-xs text-accent font-bold uppercase outline-none"
                  >
                    <option value="TAU-Marutham">TAU-Marutham (மருதம் - Govt Standard)</option>
                    <option value="Nirmala UI">Nirmala UI (Modern Win)</option>
                    <option value="Noto Sans Tamil">Noto Sans Tamil (Google)</option>
                    <option value="Latha">Latha (Classic Govt)</option>
                    <option value="Tamil Sangam MN">Tamil Sangam MN (Apple)</option>
                    <option value="Vijaya">Vijaya</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-fg uppercase tracking-wide mb-1">
                    FONT SIZE:
                  </label>
                  <select
                    value={config.fontSize}
                    onChange={(e) => setConfig({ ...config, fontSize: Number(e.target.value) })}
                    className="w-full bg-ink-900 border border-overlay/20 focus:border-brand px-3 py-2 text-xs text-strong font-bold uppercase outline-none"
                  >
                    <option value={10}>10 pt (Compact)</option>
                    <option value={11}>11 pt (Standard)</option>
                    <option value={12}>12 pt (Recommended)</option>
                    <option value={14}>14 pt (Large Print)</option>
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 pt-3 border-t border-overlay/10 text-xs font-semibold">
                <label className="flex items-center gap-2.5 text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeHeaderLetterhead}
                    onChange={(e) => setConfig({ ...config, includeHeaderLetterhead: e.target.checked })}
                    className="accent-brand"
                  />
                  <span>தமிழ்நாடு அரசு தலைப்பு (OFFICIAL LETTERHEAD)</span>
                </label>

                <label className="flex items-center gap-2.5 text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeTitleHeading === true}
                    onChange={(e) => setConfig({ ...config, includeTitleHeading: e.target.checked })}
                    className="accent-brand"
                  />
                  <span>ஆவணத் தலைப்பைச் சேர் (ADD TITLE HEADING)</span>
                </label>

                <label className="flex items-center gap-2.5 text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeDocumentMetadata}
                    onChange={(e) => setConfig({ ...config, includeDocumentMetadata: e.target.checked })}
                    className="accent-brand"
                  />
                  <span>அரசாணை எண் & விவரப் பெட்டி (METADATA BOX)</span>
                </label>

                <label className="flex items-center gap-2.5 text-fg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includePronunciationAppendix}
                    onChange={(e) => setConfig({ ...config, includePronunciationAppendix: e.target.checked })}
                    className="accent-brand"
                  />
                  <span>ISO 15919 ஒலிபெயர்ப்பு & சொல் அகராதி (APPENDIX)</span>
                </label>
              </div>
            </div>

            {/* Document Live Preview Sheet */}
            <div className="bg-ink-950 text-strong p-6 border border-overlay/10 max-h-[380px] overflow-y-auto text-xs leading-relaxed font-sans select-text">
              {config.includeHeaderLetterhead && (
                <div className="text-center pb-3 mb-3 border-b border-overlay/10">
                  <h3 className="font-extrabold text-sm text-accent uppercase tracking-wide">{config.letterheadText}</h3>
                  <p className="text-[11px] text-muted font-mono mt-0.5">{config.subLetterheadText}</p>
                </div>
              )}

              <h2 className="text-center font-bold text-xs text-strong mb-3 uppercase tracking-tight">
                {config.documentTitle}
              </h2>

              {config.includeDocumentMetadata && (
                <div className="bg-ink-900 p-3 border border-overlay/10 mb-3 text-[11px] space-y-1 font-mono">
                  {result.metadata?.orderNumber && (
                    <div>
                      <span className="font-bold text-accent">ORDER NO:</span> {result.metadata.orderNumber}
                    </div>
                  )}
                  {result.metadata?.dateStr && (
                    <div>
                      <span className="font-bold text-accent">DATE:</span> {result.metadata.dateStr}
                    </div>
                  )}
                  {result.metadata?.subject && (
                    <div>
                      <span className="font-bold text-accent">SUBJECT:</span> {result.metadata.subject}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                {result.lines.slice(0, 8).map((l, i) => (
                  <p
                    key={i}
                    className={
                      l.type === 'HEADER'
                        ? 'font-extrabold text-accent'
                        : l.type === 'SIGNATURE'
                        ? 'text-right font-bold text-fg'
                        : 'text-strong'
                    }
                  >
                    {l.tamilText}
                  </p>
                ))}
                {result.lines.length > 8 && (
                  <p className="text-[10px] text-subtle font-mono text-center pt-2">
                    ... +{result.lines.length - 8} MORE LINES INCLUDED IN FINAL DOCX ...
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-6 border-t border-overlay/10 flex flex-col sm:flex-row items-center justify-between gap-3 bg-ink-950">
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadTxt}
              className="bg-overlay/10 hover:bg-overlay/20 text-strong border border-overlay/20 px-4 py-2.5 text-xs font-bold uppercase tracking-wide flex items-center gap-2 transition-all cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-accent" />
              <span>.TXT பதிவிறக்கம் (PLAIN TEXT)</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-bold text-muted hover:text-strong uppercase tracking-wide cursor-pointer"
            >
              ரத்து (CANCEL)
            </button>

            <button
              id="btn-confirm-docx-download"
              disabled={isExporting}
              onClick={handleDownloadDocx}
              className="bg-ok hover:bg-ok-hover text-black font-extrabold px-6 py-2.5 text-xs uppercase tracking-wide flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-ok/20"
            >
              {downloadSuccess ? (
                <>
                  <Check className="w-4 h-4 text-black" />
                  <span>பதிவிறக்கம் தொடங்கியது! (DOWNLOADED)</span>
                </>
              ) : isExporting ? (
                <>
                  <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
                  <span>DOCX உருவாக்கப்படுகிறது...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-black" />
                  <span>.DOCX கோப்பை பதிவிறக்கு (EXPORT DOCX)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
