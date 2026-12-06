import { TAU_FONTS, TVA_FONTS_URL } from '../lib/tamilFonts';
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


  const toggleRow =
    'flex items-start gap-3 p-3 rounded-xl border border-line bg-surface hover:border-primary/40 hover:bg-primary-soft/40 cursor-pointer transition-colors';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        className="card shadow-[var(--shadow-pop)] max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col text-ink-2"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="section-title">
                தூய ஒருங்குறி DOCX ஆவண ஏற்றுமதி
              </h3>
              <p className="text-xs text-muted mt-0.5">
                DOCX export · true UTF-8 Tamil typography with formatted headers, metadata boxes & glossary
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close"
            className="btn btn-ghost p-2 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Settings & Preview */}
        <div className="px-5 sm:px-6 py-5 overflow-y-auto flex-1 space-y-5">
          <SavedFileBanner compact />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Configuration Settings */}
            <div className="space-y-5">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-primary" />
                <h4 className="text-sm font-semibold text-ink">வடிவமைப்பு அமைப்புகள்</h4>
                <span className="text-xs text-muted">Layout settings</span>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="label">ஆவணத் தலைப்பு <span className="text-muted font-normal">Document title</span></label>
                  <input
                    type="text"
                    value={config.documentTitle}
                    onChange={(e) => setConfig({ ...config, documentTitle: e.target.value })}
                    className="input tamil"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">எழுத்துரு <span className="text-muted font-normal">Tamil font</span></label>
                    <select
                      value={config.fontFamily}
                      onChange={(e) => setConfig({ ...config, fontFamily: e.target.value as any })}
                      className="input cursor-pointer"
                    >
                      <optgroup label="TAU · தமிழ்நாடு அரசு (tamilvu.org)">
                        {TAU_FONTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                            {f === 'TAU-Marutham' ? ' (மருதம் - Govt Standard)' : ''}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="System">
                        <option value="Nirmala UI">Nirmala UI (Modern Win)</option>
                        <option value="Noto Sans Tamil">Noto Sans Tamil (Google)</option>
                        <option value="Latha">Latha (Classic Govt)</option>
                        <option value="Tamil Sangam MN">Tamil Sangam MN (Apple)</option>
                        <option value="Vijaya">Vijaya</option>
                      </optgroup>
                    </select>
                    {config.fontFamily.startsWith('TAU-') && (
                      <p className="tamil text-[11px] text-muted mt-1">
                        கணினியில் இவ்வெழுத்துரு இல்லையெனில்{' '}
                        <a href={TVA_FONTS_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                          tamilvu.org-இல் இலவசமாகப் பதிவிறக்கி
                        </a>{' '}
                        நிறுவவும்.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="label">அளவு <span className="text-muted font-normal">Font size</span></label>
                    <select
                      value={config.fontSize}
                      onChange={(e) => setConfig({ ...config, fontSize: Number(e.target.value) })}
                      className="input cursor-pointer"
                    >
                      <option value={10}>10 pt (Compact)</option>
                      <option value={11}>11 pt (Standard)</option>
                      <option value={12}>12 pt (Recommended)</option>
                      <option value={14}>14 pt (Large Print)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2">
                <p className="eyebrow">சேர்க்க வேண்டியவை · Include</p>
                <label className={toggleRow}>
                  <input
                    type="checkbox"
                    checked={config.includeHeaderLetterhead}
                    onChange={(e) => setConfig({ ...config, includeHeaderLetterhead: e.target.checked })}
                    className="accent-primary w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span className="text-sm">
                    <span className="text-ink font-medium">தமிழ்நாடு அரசு தலைப்பு</span>
                    <span className="block text-xs text-muted">Official letterhead</span>
                  </span>
                </label>

                <label className={toggleRow}>
                  <input
                    type="checkbox"
                    checked={config.includeDocumentMetadata}
                    onChange={(e) => setConfig({ ...config, includeDocumentMetadata: e.target.checked })}
                    className="accent-primary w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span className="text-sm">
                    <span className="text-ink font-medium">அரசாணை எண் & விவரப் பெட்டி</span>
                    <span className="block text-xs text-muted">Metadata box</span>
                  </span>
                </label>

                <label className={toggleRow}>
                  <input
                    type="checkbox"
                    checked={config.includePronunciationAppendix}
                    onChange={(e) => setConfig({ ...config, includePronunciationAppendix: e.target.checked })}
                    className="accent-primary w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span className="text-sm">
                    <span className="text-ink font-medium">ISO 15919 ஒலிபெயர்ப்பு & சொல் அகராதி</span>
                    <span className="block text-xs text-muted">Pronunciation appendix</span>
                  </span>
                </label>
              </div>
            </div>

            {/* Document Live Preview Sheet */}
            <div className="space-y-2">
              <p className="eyebrow">முன்னோட்டம் · Preview</p>
              <div className="card-inset p-3 sm:p-4">
                <div className="bg-surface rounded-lg border border-line shadow-[var(--shadow-card)] px-5 py-6 max-h-[360px] overflow-y-auto text-sm leading-relaxed tamil text-ink select-text">
                  {config.includeHeaderLetterhead && (
                    <div className="text-center pb-3 mb-3 border-b border-line">
                      <h3 className="font-bold text-sm text-primary">{config.letterheadText}</h3>
                      <p className="text-[11px] text-muted mt-0.5">{config.subLetterheadText}</p>
                    </div>
                  )}

                  <h2 className="text-center font-bold text-sm text-ink mb-3">
                    {config.documentTitle}
                  </h2>

                  {config.includeDocumentMetadata && (
                    <dl className="bg-surface-2 rounded-lg p-3 border border-line mb-3 text-xs grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                      {result.metadata?.orderNumber && (
                        <>
                          <dt className="font-semibold text-muted">Order no</dt>
                          <dd className="font-mono">{result.metadata.orderNumber}</dd>
                        </>
                      )}
                      {result.metadata?.dateStr && (
                        <>
                          <dt className="font-semibold text-muted">Date</dt>
                          <dd className="font-mono">{result.metadata.dateStr}</dd>
                        </>
                      )}
                      {result.metadata?.subject && (
                        <>
                          <dt className="font-semibold text-muted">Subject</dt>
                          <dd>{result.metadata.subject}</dd>
                        </>
                      )}
                    </dl>
                  )}

                  <div className="space-y-2">
                    {result.lines.slice(0, 8).map((l, i) => (
                      <p
                        key={i}
                        className={
                          l.type === 'HEADER'
                            ? 'font-semibold text-primary'
                            : l.type === 'SIGNATURE'
                            ? 'text-right font-semibold text-ink-2'
                            : 'text-ink'
                        }
                      >
                        {l.tamilText}
                      </p>
                    ))}
                    {result.lines.length > 8 && (
                      <p className="text-xs text-muted text-center pt-2 font-sans">
                        + <span className="font-mono">{result.lines.length - 8}</span> more lines included in the final DOCX
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-line flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-surface-2">
          <button onClick={handleDownloadTxt} className="btn btn-ghost">
            <FileCode className="w-4 h-4 text-primary" />
            <span>.txt பதிவிறக்கம்</span>
            <span className="text-muted font-normal">Plain text</span>
          </button>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
            <button onClick={onClose} className="btn btn-secondary">
              ரத்து <span className="text-muted font-normal">Cancel</span>
            </button>

            <button
              id="btn-confirm-docx-download"
              disabled={isExporting}
              onClick={handleDownloadDocx}
              className="btn btn-primary px-5"
            >
              {downloadSuccess ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>பதிவிறக்கம் தொடங்கியது!</span>
                  <span className="font-normal opacity-75">Downloaded</span>
                </>
              ) : isExporting ? (
                <>
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                  <span>DOCX உருவாக்கப்படுகிறது...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>.docx பதிவிறக்கு</span>
                  <span className="font-normal opacity-75">Export</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
