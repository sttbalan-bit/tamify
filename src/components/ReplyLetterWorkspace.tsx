import React, { useState, useEffect, useRef } from 'react';
import {
  MailCheck,
  UploadCloud,
  Camera,
  FileCode,
  Sparkles,
  Download,
  Copy,
  Check,
  FileText,
  AlertCircle,
  Share2,
  KeyRound,
  RefreshCw,
  Mic
} from 'lucide-react';
import { OCRProcessResult, EncodingType } from '../types';
import { VoiceInputButton } from './VoiceInputButton';
import { LetterPreview } from './LetterPreview';
import { appendDictation } from '../lib/voiceInput';
import {
  extractLetterBrief,
  generateReturnLetterDraft,
  generateReturnLetterDocxBlob,
  ExtractedLetterBrief,
  ReplyStance,
  ReplyLanguage,
  ReturnLetterDraft
} from '../lib/replyLetterGenerator';
import { runTamifyOcrEnsemble } from '../lib/clientOcrEngine';
import {
  downloadBlobSafely,
  copyTextSafely,
  shareTextSafely,
  buildExportFilename
} from '../lib/androidBridge';
import { SAMPLE_DOCUMENTS } from '../lib/sampleDocuments';
import { SavedFileBanner } from './SavedFileBanner';

interface ReplyLetterWorkspaceProps {
  sourceResult: OCRProcessResult | null;
  onUpdateSourceResult: (result: OCRProcessResult) => void;
  selectedEncoding: EncodingType;
  onOpenSettings: () => void;
}

export const ReplyLetterWorkspace: React.FC<ReplyLetterWorkspaceProps> = ({
  sourceResult,
  onUpdateSourceResult,
  selectedEncoding,
  onOpenSettings
}) => {
  const [letterInputMode, setLetterInputMode] = useState<'upload' | 'paste'>('upload');
  const [letterFileName, setLetterFileName] = useState<string | null>(null);
  const [letterFileDataUrl, setLetterFileDataUrl] = useState<string | null>(null);
  const [letterFileMime, setLetterFileMime] = useState<string>('application/pdf');
  const [letterPastedText, setLetterPastedText] = useState<string>('');
  const [isExtractingLetter, setIsExtractingLetter] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const draftPanelRef = useRef<HTMLDivElement>(null);

  const [brief, setBrief] = useState<ExtractedLetterBrief>({
    originalSender: 'அனுப்புநர் / Applicant',
    originalRecipient: 'அலுவலகத் தலைவர் / Officer',
    referenceNumber: 'Reference-Not-Specified',
    letterDate: new Date().toLocaleDateString('ta-IN'),
    subject: 'அலுவலகக் கடிதம்',
    referenceLine: '',
    coreRequestSummary: ''
  });

  const [stance, setStance] = useState<ReplyStance>('SUBMIT_DETAILS');
  const [enclosure, setEnclosure] = useState('');
  const [addressesSwapped, setAddressesSwapped] = useState(false);
  const [draftView, setDraftView] = useState<'preview' | 'edit'>('preview');
  const [language, setLanguage] = useState<ReplyLanguage>('TAMIL');
  const [replyFromDesignation, setReplyFromDesignation] = useState('');
  const [replyRefNumber, setReplyRefNumber] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  // Our own office address is remembered on this device; the recipient changes per letter.
  const [fromAddress, setFromAddress] = useState<string>(() => {
    try {
      return localStorage.getItem('tamify_reply_from_address') || '';
    } catch {
      return '';
    }
  });
  const [toAddress, setToAddress] = useState('');
  useEffect(() => {
    try {
      localStorage.setItem('tamify_reply_from_address', fromAddress);
    } catch {
      /* ignore */
    }
  }, [fromAddress]);

  // Reply addresses come from the uploaded letter: its பெறுநர் (us) becomes our அனுப்புநர்,
  // and its அனுப்புநர் becomes our பெறுநர். The user can still edit or dictate either one.
  const applySwappedAddresses = (b: ExtractedLetterBrief) => {
    const ours = b.recipientLines?.filter(Boolean) ?? [];
    const theirs = b.senderLines?.filter(Boolean) ?? [];
    if (ours.length) setFromAddress(ours.join('\n'));
    if (theirs.length) setToAddress(theirs.join('\n'));
    setAddressesSwapped(ours.length > 0 || theirs.length > 0);
  };

  const [isGenerating, setIsGenerating] = useState(false);
  const [draft, setDraft] = useState<ReturnLetterDraft | null>(null);
  const [editedBody, setEditedBody] = useState('');
  const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync whenever sourceResult updates from PDF->Word/Excel or local extraction
  useEffect(() => {
    if (sourceResult) {
      const b = extractLetterBrief(sourceResult);
      setBrief(b);
      applySwappedAddresses(b);
      if (!letterPastedText && sourceResult.fullUnicodeText) {
        setLetterPastedText(sourceResult.fullUnicodeText);
      }
      setExtractError(null);
    }
  }, [sourceResult]);

  const handleSelectLetterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractError(null);
    setLetterFileName(file.name);
    setLetterFileMime(file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));

    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
      const txt = await file.text();
      setLetterPastedText(txt);
      setLetterFileDataUrl(null);
      await extractIncomingLetter({ rawText: txt, userHint: file.name });
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setLetterFileDataUrl(dataUrl);
      await extractIncomingLetter({
        imageBase64: dataUrl,
        mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        userHint: file.name
      });
    };
    reader.readAsDataURL(file);
  };

  const extractIncomingLetter = async (overridePayload?: {
    imageBase64?: string;
    mimeType?: string;
    rawText?: string;
    userHint?: string;
  }) => {
    setIsExtractingLetter(true);
    setExtractError(null);
    try {
      const payload = overridePayload
        ? {
            ...overridePayload,
            requestedEncoding: selectedEncoding
          }
        : letterInputMode === 'paste' || (!letterFileDataUrl && letterPastedText.trim())
        ? {
            rawText: letterPastedText,
            requestedEncoding: selectedEncoding,
            userHint: letterFileName || 'Uploaded Letter Text'
          }
        : letterFileDataUrl
        ? {
            imageBase64: letterFileDataUrl,
            mimeType: letterFileMime,
            requestedEncoding: selectedEncoding,
            userHint: letterFileName || 'Uploaded Letter'
          }
        : null;

      if (!payload) {
        setExtractError('முதலில் கடிதம் (PDF / புகைப்படம்) பதிவேற்றவும் அல்லது கடித உரையை ஒட்டவும்.');
        return;
      }

      const ocrResult = await runTamifyOcrEnsemble(payload);
      onUpdateSourceResult(ocrResult);
      const parsedBrief = extractLetterBrief(ocrResult);
      setBrief(parsedBrief);
      applySwappedAddresses(parsedBrief);
      setDraft(null);
    } catch (err: any) {
      setExtractError(err?.message || 'கடிதம் படிப்பதில் பிழை ஏற்பட்டது.');
    } finally {
      setIsExtractingLetter(false);
    }
  };

  const handleLoadSampleLetter = async () => {
    const goSample = SAMPLE_DOCUMENTS.find((s) => s.id === 'sample-tn-go-1986') || SAMPLE_DOCUMENTS[0];
    setLetterInputMode('paste');
    setLetterFileName(goSample.tamilTitle);
    setLetterPastedText(goSample.rawText);
    await extractIncomingLetter({
      rawText: goSample.rawText,
      userHint: goSample.title
    });
  };

  const handleGenerateReply = async () => {
    setIsGenerating(true);
    setExtractError(null);
    try {
      let workingResult = sourceResult;
      if (!workingResult) {
        if (!letterPastedText.trim() && !letterFileDataUrl) {
          setExtractError('பதில் உருவாக்க முதலில் கடிதம் ஒன்றைப் பதிவேற்றவும் அல்லது உரையை உள்ளிடவும்.');
          return;
        }
        workingResult = await runTamifyOcrEnsemble(
          letterFileDataUrl
            ? {
                imageBase64: letterFileDataUrl,
                mimeType: letterFileMime,
                requestedEncoding: selectedEncoding,
                userHint: letterFileName || 'Uploaded Letter'
              }
            : {
                rawText: letterPastedText,
                requestedEncoding: selectedEncoding,
                userHint: letterFileName || 'Uploaded Letter'
              }
        );
        onUpdateSourceResult(workingResult);
      }

      const generated = await generateReturnLetterDraft(
        workingResult,
        {
          stance,
          language,
          replyFromDesignation,
          replyRefNumber,
          customInstruction,
          enclosure,
          fromAddress: fromAddress.trim() || undefined,
          toAddress: toAddress.trim() || undefined
        },
        brief
      );
      setDraft(generated);
      setEditedBody(generated.bodyText);
      setDraftView('preview');

      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setTimeout(() => {
          draftPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    } catch (err: any) {
      setExtractError(err?.message || 'பதில் கடிதம் உருவாக்குவதில் பிழை ஏற்பட்டது.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadReplyDocx = async () => {
    if (!draft) return;
    setIsDownloadingDocx(true);
    try {
      const updatedDraft: ReturnLetterDraft = { ...draft, bodyText: editedBody };
      const blob = await generateReturnLetterDocxBlob(updatedDraft, 'TAU-Marutham');
      const filename = buildExportFilename(updatedDraft.title || 'Tamify_Return_Letter', '.docx');
      await downloadBlobSafely(blob, filename);
    } finally {
      setIsDownloadingDocx(false);
    }
  };

  const handleDownloadReplyTxt = async () => {
    if (!editedBody.trim()) return;
    const blob = new Blob([editedBody], { type: 'text/plain;charset=utf-8' });
    const filename = buildExportFilename(draft?.title || 'Tamify_Return_Letter', '.txt');
    await downloadBlobSafely(blob, filename);
  };

  const handleCopy = () => {
    void copyTextSafely(editedBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    await shareTextSafely(draft?.title || 'Tamify Return Letter', editedBody);
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf,.txt"
        onChange={handleSelectLetterFile}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleSelectLetterFile}
        className="hidden"
      />

      {extractError && (
        <div className="bg-red-500/10 border border-red-500/30 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm font-semibold text-red-200">{extractError}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {extractError.includes('MISSING_GEMINI_KEY') && (
              <button
                onClick={onOpenSettings}
                className="px-3 py-1.5 bg-brand text-black text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set OCR Key</span>
              </button>
            )}
            <button
              onClick={() => setExtractError(null)}
              className="px-2.5 py-1.5 text-xs text-muted hover:text-strong cursor-pointer"
            >
              தவிர்
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* LEFT COLUMN: UPLOAD INCOMING LETTER & CONFIGURE REPLY */}
        <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-overlay/10 pb-4">
            <div>
              <h2 className="text-sm font-extrabold text-strong uppercase tracking-wide flex items-center gap-2">
                <MailCheck className="w-4 h-4 text-accent" />
                <span>1. வந்த கடிதம் & விவரங்கள் (INCOMING LETTER)</span>
              </h2>
              <p className="text-xs text-muted mt-0.5">
                கடிதத்தை PDF/படமாக பதிவேற்றவும் அல்லது உரையை ஒட்டவும்
              </p>
            </div>
            <div className="flex bg-ink-950 p-1 border border-overlay/10 self-start">
              <button
                onClick={() => setLetterInputMode('upload')}
                className={`px-3 py-1.5 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer ${
                  letterInputMode === 'upload'
                    ? 'bg-overlay/10 text-strong border border-brand/50'
                    : 'text-muted hover:text-strong'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5 text-accent" />
                <span>பதிவேற்று</span>
              </button>
              <button
                onClick={() => setLetterInputMode('paste')}
                className={`px-3 py-1.5 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer ${
                  letterInputMode === 'paste'
                    ? 'bg-overlay/10 text-strong border border-brand/50'
                    : 'text-muted hover:text-strong'
                }`}
              >
                <FileCode className="w-3.5 h-3.5 text-accent" />
                <span>உரை</span>
              </button>
            </div>
          </div>

          {letterInputMode === 'upload' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-ink-950 hover:border-brand border-2 border-dashed border-overlay/20 p-4 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <UploadCloud className="w-6 h-6 text-accent" />
                  <span className="text-xs font-bold text-strong uppercase">
                    {letterFileName ? letterFileName : 'PDF / படம் தேர்வு செய்'}
                  </span>
                  <span className="text-[10px] text-muted font-mono">Digital PDF (Offline) / Scan</span>
                </button>
                <button
                  onClick={() => cameraInputRef.current?.click()}
                  className="bg-ink-950 hover:border-ok border border-overlay/15 p-4 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Camera className="w-6 h-6 text-success" />
                  <span className="text-xs font-bold text-strong uppercase">கேமரா ஸ்கேன் (Camera)</span>
                  <span className="text-[10px] text-muted font-mono">கடிதத்தை உடனே புகைப்படம் எடு</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={handleLoadSampleLetter}
                  className="text-xs text-accent hover:underline font-mono cursor-pointer"
                >
                  + மாதிரி அரசு கடிதத்தை ஏற்று (Load Sample G.O. Letter)
                </button>
                {(letterFileDataUrl || letterPastedText.trim()) && (
                  <button
                    onClick={() => extractIncomingLetter()}
                    disabled={isExtractingLetter}
                    className="px-3 py-1.5 bg-overlay/10 hover:bg-overlay/20 text-strong text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isExtractingLetter ? 'animate-spin' : ''}`} />
                    <span>{isExtractingLetter ? 'படிக்கிறது...' : 'மீண்டும் படி (Re-Extract)'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex justify-end">
                <VoiceInputButton fieldLabel="கடித உரை" onText={(t) => setLetterPastedText((v) => appendDictation(v, t))} />
              </div>
              <textarea
                rows={5}
                value={letterPastedText}
                onChange={(e) => setLetterPastedText(e.target.value)}
                placeholder="பதில் எழுத வேண்டிய கடிதத்தின் உரையை இங்கே ஒட்டவும்..."
                className="w-full bg-ink-950 border border-overlay/20 focus:border-brand p-3 text-xs text-strong font-sans outline-none resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={handleLoadSampleLetter}
                  className="text-xs text-accent hover:underline font-mono cursor-pointer"
                >
                  + மாதிரி அரசு கடிதத்தை ஏற்று (Load Sample)
                </button>
                <button
                  onClick={() => extractIncomingLetter()}
                  disabled={isExtractingLetter || !letterPastedText.trim()}
                  className="px-3 py-1.5 bg-overlay/10 hover:bg-overlay/20 text-strong text-xs font-bold uppercase cursor-pointer disabled:opacity-40"
                >
                  {isExtractingLetter ? 'படிக்கிறது...' : 'விவரங்களைப் பிரித்தெடு (Extract Brief)'}
                </button>
              </div>
            </div>
          )}

          {/* Extracted Brief Fields */}
          <div className="bg-ink-950 border border-overlay/10 rounded-xl p-3.5 space-y-2.5">
            <div className="text-[11px] uppercase text-success">
              பிரித்தெடுக்கப்பட்ட கடிதச் சுருக்கம் (Extracted Metadata):
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-mono text-muted block mb-1">
                  வந்த கடித அனுப்புநர் (Reply To):
                </label>
                <input
                  type="text"
                  value={brief.originalSender}
                  onChange={(e) => setBrief({ ...brief, originalSender: e.target.value })}
                  className="w-full bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-muted block mb-1">
                  பார்வை / கடித எண் (Ref No):
                </label>
                <input
                  type="text"
                  value={brief.referenceNumber}
                  onChange={(e) => setBrief({ ...brief, referenceNumber: e.target.value })}
                  className="w-full bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-mono text-muted block mb-1">
                பொருள் (Subject):
              </label>
              <input
                type="text"
                value={brief.subject}
                onChange={(e) => setBrief({ ...brief, subject: e.target.value })}
                className="w-full bg-ink-900 border border-overlay/15 rounded-2xl px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
              />
            </div>
          </div>

          {/* From / To addresses — typed or dictated */}
          <div className="rounded-2xl ring-1 ring-overlay/10 bg-ink-850 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-strong">முகவரிகள் · Addresses</p>
                {addressesSwapped && (
                  <p className="mt-1 mb-1 text-[11.5px] text-success">
                    ✓ வந்த கடிதத்திலிருந்து தானாக நிரப்பப்பட்டது: அதன் பெறுநர் → நமது அனுப்புநர், அதன் அனுப்புநர் → நமது பெறுநர்.
                  </p>
                )}
                <p className="text-[11.5px] text-muted">
                  தட்டச்சு செய்யவும் அல்லது <Mic className="inline w-3.5 h-3.5 -mt-0.5 text-accent" /> அழுத்திப் பேசவும். “அடுத்த வரி” = புதிய வரி, “கமா” = ,
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(
                [
                  ['அனுப்புநர் முகவரி', 'From address', fromAddress, setFromAddress, 'எ.கா. உதவி இயக்குநர்,\nவட்டார வளர்ச்சி அலுவலகம்,\nகாஞ்சிபுரம் – 631 501.', 'reply-from-address'],
                  ['பெறுநர் முகவரி', 'To address', toAddress, setToAddress, 'எ.கா. திரு. க. முருகன்,\n12, பெரிய தெரு,\nசெங்கல்பட்டு – 603 001.', 'reply-to-address']
                ] as [string, string, string, React.Dispatch<React.SetStateAction<string>>, string, string][]
              ).map(([ta, en, value, set, ph, id]) => (
                <div key={id}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor={id} className="text-[12px] font-semibold text-fg">
                      {ta} <span className="text-subtle font-normal">({en})</span>
                    </label>
                    <VoiceInputButton fieldLabel={ta} onText={(t) => set((v) => appendDictation(v, t))} />
                  </div>
                  <textarea
                    id={id}
                    rows={4}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    placeholder={ph}
                    className="w-full bg-ink-900 ring-1 ring-overlay/15 focus:ring-brand px-3 py-2.5 text-[13px] leading-relaxed text-strong font-tamil outline-none resize-y"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Reply Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-muted block mb-1 uppercase">
                பதில் நிலைப்பாடு (Decision / Stance)
              </label>
              <select
                value={stance}
                onChange={(e) => setStance(e.target.value as ReplyStance)}
                className="w-full bg-ink-950 border border-overlay/20 px-2.5 py-2 text-xs text-strong outline-none focus:border-brand"
              >
                <option value="SUBMIT_DETAILS">விவரம் அனுப்புதல் (Send requested details)</option>
                <option value="APPROVE">ஒப்புதல் / அனுமதி (Approve Request)</option>
                <option value="ACKNOWLEDGE_REVIEW">பெறப்பட்டது & பரிசீலனையில் (Acknowledge & Review)</option>
                <option value="REQUEST_CLARIFICATION">விளக்கம் / ஆவணம் கோரல் (Request Clarification)</option>
                <option value="DECLINE">மறுப்பு / நிராகரிப்பு (Politely Decline)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-muted block mb-1 uppercase">
                பதில் மொழி (Language)
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as ReplyLanguage)}
                className="w-full bg-ink-950 border border-overlay/20 px-2.5 py-2 text-xs text-strong outline-none focus:border-brand"
              >
                <option value="TAMIL">தமிழ் (Formal Tamil)</option>
                <option value="ENGLISH">English (Formal Administrative)</option>
                <option value="BILINGUAL">இருமொழி (Tamil + English Summary)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-muted block mb-1 uppercase">
                இணைப்பு (Enclosure)
              </label>
              <input
                type="text"
                value={enclosure}
                onChange={(e) => setEnclosure(e.target.value)}
                placeholder="எ.கா. 1. மாணவர்கள் விவரங்கள் பட்டியல்"
                className="w-full bg-ink-950 border border-overlay/20 px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="text-[10px] text-muted block mb-1 uppercase">
                நமது ந.க. எண் (Reply Ref No)
              </label>
              <input
                type="text"
                value={replyRefNumber}
                onChange={(e) => setReplyRefNumber(e.target.value)}
                placeholder="எ.கா. 130/2026"
                className="w-full bg-ink-950 border border-overlay/20 px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[10px] text-muted block uppercase">
                கூடுதல் குறிப்பு (Custom Instructions - Optional)
              </label>
              <VoiceInputButton fieldLabel="கூடுதல் குறிப்பு" onText={(t) => setCustomInstruction((v) => appendDictation(v, t))} />
            </div>
            <input
              type="text"
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="எ.கா. 15 நாட்களுக்குள் நேரில் ஆஜராகவும்..."
              className="w-full bg-ink-950 border border-overlay/20 px-2.5 py-1.5 text-xs text-strong outline-none focus:border-brand"
            />
          </div>

          <button
            id="btn-generate-reply-standalone"
            onClick={handleGenerateReply}
            disabled={isGenerating || isExtractingLetter}
            className="w-full bg-brand hover:bg-brand-hover text-black font-extrabold px-5 py-3 text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 shadow-lg"
          >
            <Sparkles className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
            <span>
              {isGenerating
                ? 'பதில் கடிதம் தயாராகிறது...'
                : 'பதில் கடிதம் உருவாக்கு (GENERATE RETURN LETTER)'}
            </span>
          </button>
        </div>

        {/* RIGHT COLUMN: GENERATED RETURN LETTER & EXPORT */}
        <div
          ref={draftPanelRef}
          className="bg-ink-900 border border-overlay/10 rounded-2xl p-5 sm:p-6 flex flex-col justify-between min-h-[580px] shadow-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-overlay/10 pb-4">
            <div>
              <h2 className="text-sm font-extrabold text-strong uppercase tracking-wide flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-ok"></span>
                <span>2. பதில் கடித வெளியீடு (REPLY LETTER OUTPUT)</span>
              </h2>
              <p className="text-xs text-muted mt-0.5 font-mono">
                {draft
                  ? `Draft via ${draft.generatedBy === 'GEMINI_AI' ? 'Gemini AI' : 'Offline Official Template'} • TAU-Marutham`
                  : 'இடதுபுறம் கடிதத்தை ஏற்றி "பதில் கடிதம் உருவாக்கு" அழுத்தவும்'}
              </p>
            </div>

            {draft && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleDownloadReplyDocx}
                  disabled={isDownloadingDocx}
                  className="bg-ok hover:bg-ok-hover text-black font-extrabold px-3.5 py-2 text-xs uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloadingDocx ? 'உருவாகிறது...' : 'WORD (.DOCX)'}</span>
                </button>
                <button
                  onClick={handleDownloadReplyTxt}
                  className="bg-ink-950 hover:bg-overlay/10 text-strong border border-overlay/15 px-3 py-2 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>.TXT</span>
                </button>
                <button
                  onClick={handleCopy}
                  className="bg-ink-950 hover:bg-overlay/10 text-strong border border-overlay/15 px-2.5 py-2 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  onClick={handleShare}
                  className="bg-ink-950 hover:bg-overlay/10 text-strong border border-overlay/15 px-2.5 py-2 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              </div>
            )}
          </div>

          {draft ? (
            <div className="flex-1 flex flex-col space-y-3">
              <SavedFileBanner compact />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted bg-ink-950 px-3 py-1.5 border border-overlay/5">
                <span className="truncate">அனுப்புநர்: {brief.originalSender}</span>
                <span>{editedBody.trim().split(/\s+/).filter(Boolean).length} சொற்கள்</span>
              </div>
              <div role="tablist" className="inline-flex self-start p-1 gap-1 rounded-xl bg-overlay/[0.05] ring-1 ring-overlay/10">
                {(
                  [
                    ['preview', 'பக்க முன்னோட்டம் (Page preview)'],
                    ['edit', 'உரையைத் திருத்து (Edit text)']
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={draftView === id}
                    onClick={() => setDraftView(id)}
                    className={`px-3 py-1.5 text-xs font-semibold !rounded-lg cursor-pointer ${
                      draftView === id ? 'bg-ink-900 text-strong shadow ring-1 ring-overlay/10' : 'text-muted hover:text-strong'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {draftView === 'preview' ? (
                <LetterPreview text={editedBody} />
              ) : (
                <textarea
                  value={editedBody}
                  onChange={(e) => setEditedBody(e.target.value)}
                  rows={18}
                  className="w-full flex-1 bg-ink-950 border border-overlay/20 p-4 text-xs sm:text-sm text-strong font-sans leading-relaxed outline-none focus:border-ok resize-y"
                />
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted space-y-3">
              <div className="w-14 h-14 rounded-full bg-overlay/5 border border-overlay/10 flex items-center justify-center text-accent">
                <MailCheck className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-strong uppercase">
                பதில் கடிதம் தயார் நிலையில் உள்ளது (Reply Studio Ready)
              </h3>
              <p className="text-xs text-muted max-w-sm">
                Digital PDF அல்லது கடித உரையைப் பயன்படுத்தி இணையம் இல்லாமலும் (Offline Official Template) பதில் கடிதத்தை TAU-Marutham Word (.docx) வடிவில் பெறலாம்.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
