import React, { useState, useEffect } from 'react';
import {
  X,
  MailCheck,
  Sparkles,
  Download,
  Copy,
  Check,
  Share2,
  FileCode
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import {
  extractLetterBrief,
  generateReturnLetterDraft,
  generateReturnLetterDocxBlob,
  ReplyStance,
  ReplyLanguage,
  ReturnLetterDraft,
  ExtractedLetterBrief
} from '../lib/replyLetterGenerator';
import { downloadBlobSafely, copyTextSafely, shareTextSafely } from '../lib/androidBridge';

interface ReplyLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceResult: OCRProcessResult;
}

export const ReplyLetterModal: React.FC<ReplyLetterModalProps> = ({
  isOpen,
  onClose,
  sourceResult
}) => {
  const [brief, setBrief] = useState<ExtractedLetterBrief>(() => extractLetterBrief(sourceResult));
  const [stance, setStance] = useState<ReplyStance>('APPROVE');
  const [language, setLanguage] = useState<ReplyLanguage>('TAMIL');
  const [replyFromName, setReplyFromName] = useState('');
  const [replyFromDesignation, setReplyFromDesignation] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  const [draft, setDraft] = useState<ReturnLetterDraft | null>(null);
  const [editableText, setEditableText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const extracted = extractLetterBrief(sourceResult);
      setBrief(extracted);
      setDraft(null);
      setEditableText('');
    }
  }, [isOpen, sourceResult]);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const generated = await generateReturnLetterDraft(
        sourceResult,
        {
          stance,
          language,
          replyFromName,
          replyFromDesignation,
          customInstruction
        },
        brief
      );
      setDraft(generated);
      setEditableText(generated.bodyText);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportDocx = async () => {
    if (!editableText.trim()) return;
    setIsExporting(true);
    try {
      const activeDraft: ReturnLetterDraft = {
        title: draft?.title || `Reply_${brief.subject.slice(0, 30)}`,
        bodyText: editableText,
        generatedBy: draft?.generatedBy || 'OFFLINE_TEMPLATE',
        brief
      };
      const blob = await generateReturnLetterDocxBlob(activeDraft, 'TAU-Marutham');
      const safeName = activeDraft.title.replace(/[^a-zA-Z0-9_\u0B80-\u0BFF]/g, '_');
      await downloadBlobSafely(blob, `${safeName}_TAU_Marutham.docx`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportTxt = async () => {
    if (!editableText.trim()) return;
    const blob = new Blob([editableText], { type: 'text/plain;charset=utf-8' });
    await downloadBlobSafely(blob, `Reply_Letter_${Date.now()}.txt`);
  };

  const handleCopy = () => {
    if (!editableText.trim()) return;
    void copyTextSafely(editableText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="card shadow-[var(--shadow-pop)] max-w-5xl w-full max-h-[94vh] sm:max-h-[92vh] overflow-hidden flex flex-col text-ink-2 rounded-b-none sm:rounded-[var(--radius-card)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
              <MailCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="section-title truncate">
                பதில் கடிதம் உருவாக்கி{' '}
                <span className="text-muted font-normal text-sm">Return letter generator</span>
              </h3>
              <p className="text-xs text-muted truncate">
                Auto-parses from / to / ref / subject · exports to TAU-Marutham DOCX
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn btn-ghost w-10 h-10 p-0 shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-5">
          {/* Left: Extracted Metadata & Reply Controls */}
          <div className="space-y-4 min-w-0">
            <div className="card-inset p-4 space-y-3">
              <div>
                <p className="eyebrow">Step 1</p>
                <h4 className="text-sm font-semibold text-ink mt-0.5">
                  பிரித்தெடுக்கப்பட்ட கடித விவரங்கள்{' '}
                  <span className="text-muted font-normal">Extracted letter brief</span>
                </h4>
              </div>
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="label">
                    இப்போது பெறுநர் <span className="text-muted font-normal">Original sender · reply to</span>
                  </label>
                  <input
                    type="text"
                    value={brief.originalSender}
                    onChange={(e) => setBrief({ ...brief, originalSender: e.target.value })}
                    className="input tamil"
                  />
                </div>
                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="label">Ref no</label>
                    <input
                      type="text"
                      value={brief.referenceNumber}
                      onChange={(e) => setBrief({ ...brief, referenceNumber: e.target.value })}
                      className="input font-mono"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="label">Date</label>
                    <input
                      type="text"
                      value={brief.letterDate}
                      onChange={(e) => setBrief({ ...brief, letterDate: e.target.value })}
                      className="input font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="label">
                    பொருள் <span className="text-muted font-normal">Subject</span>
                  </label>
                  <input
                    type="text"
                    value={brief.subject}
                    onChange={(e) => setBrief({ ...brief, subject: e.target.value })}
                    className="input tamil"
                  />
                </div>
              </div>
            </div>

            <div className="card-inset p-4 space-y-3">
              <div>
                <p className="eyebrow">Step 2</p>
                <h4 className="text-sm font-semibold text-ink mt-0.5">
                  பதில் முடிவு & மொழி <span className="text-muted font-normal">Reply configuration</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="label">Stance / decision</label>
                  <select
                    value={stance}
                    onChange={(e) => setStance(e.target.value as ReplyStance)}
                    className="input cursor-pointer"
                  >
                    <option value="APPROVE">ஒப்புதல் (Approve)</option>
                    <option value="ACKNOWLEDGE_REVIEW">பெற்றோம் / ஆய்வு (Review)</option>
                    <option value="REQUEST_CLARIFICATION">விளக்கம் கோரல் (Clarify)</option>
                    <option value="DECLINE">நிராகரிப்பு (Decline)</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="label">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as ReplyLanguage)}
                    className="input cursor-pointer"
                  >
                    <option value="TAMIL">தமிழ் (Official Tamil)</option>
                    <option value="ENGLISH">English (Official)</option>
                    <option value="BILINGUAL">Bilingual (Tamil + Eng)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="உங்கள் பெயர் (Your Name)"
                  value={replyFromName}
                  onChange={(e) => setReplyFromName(e.target.value)}
                  className="input tamil"
                />
                <input
                  type="text"
                  placeholder="பதவி / அலுவலகம் (Designation)"
                  value={replyFromDesignation}
                  onChange={(e) => setReplyFromDesignation(e.target.value)}
                  className="input tamil"
                />
              </div>

              <textarea
                rows={2}
                placeholder="கூடுதல் விவரம் / கட்டளை (Optional remarks for the reply)..."
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                className="input tamil resize-none"
              />

              <button
                id="btn-generate-reply-draft"
                onClick={handleGenerate}
                disabled={isGenerating}
                className={`btn w-full min-h-11 ${draft ? 'btn-secondary' : 'btn-primary'}`}
              >
                <Sparkles className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
                {isGenerating ? (
                  <span>உருவாகிறது...</span>
                ) : (
                  <>
                    <span>பதில் கடிதம் உருவாக்கு</span>
                    <span className="font-normal opacity-75 hidden sm:inline">Generate reply</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: Live Editable Draft & Exports */}
          <div className="rounded-2xl bg-surface-2 border border-line p-3 sm:p-4 flex flex-col gap-3 min-h-[380px] min-w-0">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="flex items-center gap-2 text-sm font-semibold text-ink min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${draft ? 'bg-success' : 'bg-line-strong'}`} />
                <span className="truncate">
                  {draft
                    ? `Draft ready · ${draft.generatedBy === 'GEMINI_AI' ? 'Gemini AI' : 'Offline template'}`
                    : 'Draft preview'}
                </span>
              </span>
              {editableText && (
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={handleCopy} className="btn btn-ghost btn-sm min-h-10">
                    {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={() => void shareTextSafely(editableText, draft?.title || 'Reply Letter')}
                    className="btn btn-ghost btn-sm min-h-10"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              )}
            </div>

            <textarea
              value={editableText}
              onChange={(e) => setEditableText(e.target.value)}
              placeholder="இடதுபுறம் உள்ள 'பதில் கடிதம் உருவாக்கு' பொத்தானை அழுத்தவும்..."
              className="tamil flex-1 w-full bg-surface border border-line rounded-xl shadow-[var(--shadow-card)] px-5 sm:px-7 py-5 sm:py-6 text-sm sm:text-[15px] text-ink leading-[1.9] placeholder:text-muted outline-none focus:border-primary resize-none min-h-[300px]"
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                onClick={handleExportTxt}
                disabled={!editableText.trim()}
                className="btn btn-secondary min-h-10"
              >
                <FileCode className="w-4 h-4" />
                <span className="font-mono text-xs">.txt</span>
              </button>
              <button
                id="btn-export-reply-docx"
                onClick={handleExportDocx}
                disabled={!editableText.trim() || isExporting}
                className={`btn min-h-10 ${draft ? 'btn-primary' : 'btn-secondary'}`}
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Exporting...' : 'Reply .docx (TAU-Marutham)'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
