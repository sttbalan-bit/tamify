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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-ink-900 border border-overlay/15 rounded-2xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl text-fg">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-overlay/10 bg-ink-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-ok text-black flex items-center justify-center font-extrabold">
              <MailCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-strong uppercase tracking-tight">
                பதில் கடிதம் உருவாக்கி (Return Letter Generator)
              </h3>
              <p className="text-[11px] text-muted font-mono">
                AUTO-PARSES FROM/TO/REF/SUBJECT • EXPORTS TO TAU-MARUTHAM DOCX
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-muted hover:text-strong hover:bg-overlay/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Extracted Metadata & Reply Controls */}
          <div className="space-y-4">
            <div className="bg-ink-950 border border-overlay/10 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-extrabold text-accent uppercase">
                1. பிரித்தெடுக்கப்பட்ட கடித விவரங்கள் (Extracted Letter Brief)
              </h4>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <div>
                  <label className="text-[10px] text-muted font-mono">ORIGINAL SENDER (இப்போது பெறுநர் / Reply To):</label>
                  <input
                    type="text"
                    value={brief.originalSender}
                    onChange={(e) => setBrief({ ...brief, originalSender: e.target.value })}
                    className="w-full mt-0.5 bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-muted font-mono">REF NO:</label>
                    <input
                      type="text"
                      value={brief.referenceNumber}
                      onChange={(e) => setBrief({ ...brief, referenceNumber: e.target.value })}
                      className="w-full mt-0.5 bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted font-mono">DATE:</label>
                    <input
                      type="text"
                      value={brief.letterDate}
                      onChange={(e) => setBrief({ ...brief, letterDate: e.target.value })}
                      className="w-full mt-0.5 bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-muted font-mono">SUBJECT (பொருள்):</label>
                  <input
                    type="text"
                    value={brief.subject}
                    onChange={(e) => setBrief({ ...brief, subject: e.target.value })}
                    className="w-full mt-0.5 bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                  />
                </div>
              </div>
            </div>

            <div className="bg-ink-950 border border-overlay/10 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-extrabold text-success uppercase">
                2. பதில் முடிவு & மொழி (Reply Configuration)
              </h4>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-muted font-mono block mb-1">STANCE / DECISION:</label>
                  <select
                    value={stance}
                    onChange={(e) => setStance(e.target.value as ReplyStance)}
                    className="w-full bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-2 text-xs text-strong outline-none"
                  >
                    <option value="APPROVE">ஒப்புதல் (Approve)</option>
                    <option value="ACKNOWLEDGE_REVIEW">பெற்றோம் / ஆய்வு (Review)</option>
                    <option value="REQUEST_CLARIFICATION">விளக்கம் கோரல் (Clarify)</option>
                    <option value="DECLINE">நிராகரிப்பு (Decline)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-muted font-mono block mb-1">LANGUAGE:</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as ReplyLanguage)}
                    className="w-full bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-2 text-xs text-strong outline-none"
                  >
                    <option value="TAMIL">தமிழ் (Official Tamil)</option>
                    <option value="ENGLISH">English (Official)</option>
                    <option value="BILINGUAL">Bilingual (Tamil + Eng)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="உங்கள் பெயர் (Your Name)"
                  value={replyFromName}
                  onChange={(e) => setReplyFromName(e.target.value)}
                  className="bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none"
                />
                <input
                  type="text"
                  placeholder="பதவி / அலுவலகம் (Designation)"
                  value={replyFromDesignation}
                  onChange={(e) => setReplyFromDesignation(e.target.value)}
                  className="bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none"
                />
              </div>

              <textarea
                rows={2}
                placeholder="கூடுதல் விவரம் / கட்டளை (Optional remarks for the reply)..."
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                className="w-full bg-ink-900 border border-overlay/15 rounded-2xl p-2.5 text-xs text-strong outline-none resize-none"
              />

              <button
                id="btn-generate-reply-draft"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full py-2.5 bg-brand hover:bg-brand-hover text-black font-extrabold text-xs uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isGenerating ? 'உருவாகிறது...' : 'பதில் கடிதம் உருவாக்கு (GENERATE REPLY)'}</span>
              </button>
            </div>
          </div>

          {/* Right: Live Editable Draft & Exports */}
          <div className="bg-ink-950 border border-overlay/10 rounded-xl p-4 flex flex-col justify-between space-y-3 min-h-[380px]">
            <div className="flex items-center justify-between border-b border-overlay/10 pb-2">
              <span className="text-xs font-bold text-strong font-mono">
                {draft
                  ? `DRAFT READY (${draft.generatedBy === 'GEMINI_AI' ? 'Gemini AI' : 'Offline Template'})`
                  : 'DRAFT PREVIEW'}
              </span>
              {editableText && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopy}
                    className="text-xs text-fg hover:text-strong flex items-center gap-1 px-2 py-1 bg-overlay/5 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={() => void shareTextSafely(editableText, draft?.title || 'Reply Letter')}
                    className="text-xs text-fg hover:text-strong flex items-center gap-1 px-2 py-1 bg-overlay/5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-accent" />
                    <span>Share</span>
                  </button>
                </div>
              )}
            </div>

            <textarea
              value={editableText}
              onChange={(e) => setEditableText(e.target.value)}
              placeholder="இடதுபுறம் உள்ள 'பதில் கடிதம் உருவாக்கு' பொத்தானை அழுத்தவும்..."
              className="flex-1 w-full bg-ink-900 border border-overlay/10 rounded-2xl p-3 text-xs text-strong font-sans leading-relaxed outline-none resize-none min-h-[260px]"
            />

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-overlay/10">
              <button
                onClick={handleExportTxt}
                disabled={!editableText.trim()}
                className="px-3 py-2 text-xs font-bold bg-overlay/10 hover:bg-overlay/20 text-strong flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <FileCode className="w-3.5 h-3.5 text-accent" />
                <span>.TXT</span>
              </button>
              <button
                id="btn-export-reply-docx"
                onClick={handleExportDocx}
                disabled={!editableText.trim() || isExporting}
                className="px-4 py-2 text-xs font-extrabold bg-ok hover:bg-ok-hover text-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Exporting...' : 'Reply .DOCX (TAU-Marutham)'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
