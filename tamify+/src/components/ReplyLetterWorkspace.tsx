import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  ShieldCheck,
  FileUp,
  X,
  Eye,
  PencilLine,
  Loader2
} from 'lucide-react';
import { OCRProcessResult, EncodingType } from '../types';
import {
  extractLetterBrief,
  generateReturnLetterDraft,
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
import { SaveAsMenu } from './SaveAsMenu';
import { exportReplyLetter, fullLetterText, templatePages, type LetterFormat } from '../lib/letterExport';
import { fillModelLetter, readModelLetterFile, type ModelLetter } from '../lib/modelLetter';
import { buildModelTemplate } from '../lib/modelTemplate';
import { buildReplyParagraphs } from '../lib/replyLetterGenerator';
import { IncomingLetterView, LayoutLetterView, WordPageView } from './LetterPreviews';
import { DictationField, type DictationFieldHandle } from './DictationField';
import { PhraseBank } from './PhraseBank';
import { GrammarCheckPanel, useGrammarIssues } from './GrammarCheckPanel';
import { applyGrammarIssue, applyGrammarIssues } from '../lib/tamilGrammar';
import { TAU_FONTS, TVA_FONTS_URL, type TamilWordFont } from '../lib/tamilFonts';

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
  const modelInputRef = useRef<HTMLInputElement>(null);

  // Department model reply letter: memory only, never uploaded / stored, dropped once the reply is created.
  const [modelLetter, setModelLetter] = useState<ModelLetter | null>(null);
  const replyEditorRef = useRef<DictationFieldHandle>(null);
  const [wordFont, setWordFont] = useState<TamilWordFont>('TAU-Marutham');
  const [modelBusy, setModelBusy] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelUsedNote, setModelUsedNote] = useState<string | null>(null);
  const [replyView, setReplyView] = useState<'word' | 'edit'>('word');

  const [brief, setBrief] = useState<ExtractedLetterBrief>({
    originalSender: 'அனுப்புநர் / Applicant',
    originalRecipient: 'அலுவலகத் தலைவர் / Officer',
    referenceNumber: 'Reference-Not-Specified',
    letterDate: new Date().toLocaleDateString('ta-IN'),
    subject: 'அலுவலகக் கடிதம்',
    referenceLine: '',
    coreRequestSummary: ''
  });

  const [stance, setStance] = useState<ReplyStance>('ACKNOWLEDGE_REVIEW');
  const [language, setLanguage] = useState<ReplyLanguage>('TAMIL');
  const [replyFromDesignation, setReplyFromDesignation] = useState('உதவி இயக்குநர் / Authorized Officer');
  const [replyRefNumber, setReplyRefNumber] = useState(`ந.க.எண். 101/பதில்/${new Date().getFullYear()}`);
  const [customInstruction, setCustomInstruction] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [draft, setDraft] = useState<ReturnLetterDraft | null>(null);
  const [editedBody, setEditedBody] = useState('');
  // Automatic offline grammar check of the reply content and the final reply text.
  const contentIssues = useGrammarIssues(customInstruction);
  const replyIssues = useGrammarIssues(editedBody);
  const [savingFormat, setSavingFormat] = useState<LetterFormat | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync whenever sourceResult updates from PDF->Word/Excel or local extraction
  useEffect(() => {
    if (sourceResult) {
      setBrief(extractLetterBrief(sourceResult));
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
      setDraft(null);
    } catch (err: any) {
      setExtractError(err?.message || 'கடிதம் படிப்பதில் பிழை ஏற்பட்டது.');
    } finally {
      setIsExtractingLetter(false);
    }
  };

  const discardModelLetter = () => {
    setModelLetter(null);
    if (modelInputRef.current) modelInputRef.current.value = '';
  };

  const handleSelectModelLetter = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelError(null);
    setModelUsedNote(null);
    setModelBusy(true);
    try {
      setModelLetter(await readModelLetterFile(file));
    } catch (err: any) {
      discardModelLetter();
      setModelError(err?.message || 'மாதிரி கடிதத்தைப் படிக்க இயலவில்லை.');
    } finally {
      setModelBusy(false);
      if (modelInputRef.current) modelInputRef.current.value = '';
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
      if (!workingResult && (letterPastedText.trim() || letterFileDataUrl || !modelLetter)) {
        if (!modelLetter && !letterPastedText.trim() && !letterFileDataUrl) {
          setExtractError('பதில் உருவாக்க முதலில் கடிதம் ஒன்றைப் பதிவேற்றவும் அல்லது உரையை உள்ளிடவும்.');
          return;
        }
        const read = runTamifyOcrEnsemble(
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
        try {
          workingResult = await read;
          onUpdateSourceResult(workingResult);
        } catch (err) {
          // With a model letter the brief fields above are enough; only the AI/template path needs the text.
          if (!modelLetter) throw err;
        }
      }

      // Subject is one line in a letter even if typed/dictated across lines.
      const useBrief = { ...brief, subject: brief.subject.replace(/\s*\n\s*/g, ' ').trim() };
      let generated: ReturnLetterDraft;
      if (modelLetter) {
        // Department model: filled on this device only — never sent to Gemini or the server.
        // A digital-PDF model keeps its exact format; only the reply content (and the
        // பொருள் / பார்வை / ந.க.எண் / நாள் / பெறுநர் values) change.
        const now = new Date();
        const dd = (n: number) => String(n).padStart(2, '0');
        const template = modelLetter.pages
          ? buildModelTemplate(modelLetter.pages, {
              subject: useBrief.subject,
              refCite: `தங்களின் கடிதம் ${useBrief.referenceNumber}${useBrief.letterDate ? `, நாள்: ${useBrief.letterDate}` : ''}`,
              replyRef: replyRefNumber.replace(/^(ந\.?\s*க\.?\s*எண்\.?|Rc\.?\s*No\.?)\s*/i, ''),
              date: `${dd(now.getDate())}.${dd(now.getMonth() + 1)}.${now.getFullYear()}`,
              recipient: useBrief.originalSender.split(/\n|,\s*/).map((x) => x.trim()).filter(Boolean)
            })
          : null;
        const fill = fillModelLetter(modelLetter.text, useBrief, { replyFromDesignation, replyRefNumber });
        generated = template
          ? {
              title: `பதில்_கடிதம்_${useBrief.subject.slice(0, 30)}`,
              bodyText: buildReplyParagraphs({ stance, language, customInstruction }).join('\n\n'),
              generatedBy: 'MODEL_LETTER',
              brief: useBrief,
              template
            }
          : {
              title: `பதில்_கடிதம்_${useBrief.subject.slice(0, 30)}`,
              bodyText: fill.bodyText,
              generatedBy: 'MODEL_LETTER',
              brief: useBrief
            };
        const usedName = modelLetter.fileName;
        discardModelLetter(); // the model is gone the moment the letter is created
        setModelUsedNote(
          `"${usedName}" பயன்படுத்தப்பட்டு நினைவகத்திலிருந்து நீக்கப்பட்டது` +
            (fill.blanksLeft ? ` · ${fill.blanksLeft} காலியிடங்களை நிரப்பவும்` : '')
        );
      } else {
        generated = await generateReturnLetterDraft(
          workingResult,
          {
            stance,
            language,
            replyFromDesignation,
            replyRefNumber,
            customInstruction
          },
          useBrief
        );
      }
      setDraft(generated);
      setEditedBody(generated.bodyText);
      setReplyView('word');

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

  // "Save as" Word / PDF / JPEG / Excel — always from the edited text.
  const handleSaveAs = async (format: LetterFormat) => {
    if (!draft) return;
    setSavingFormat(format);
    setSaveError(null);
    try {
      const { blob, filename } = await exportReplyLetter({ ...draft, bodyText: editedBody }, format, wordFont);
      await downloadBlobSafely(blob, filename);
    } catch (err: any) {
      setSaveError(err?.message || 'Save failed. Please try again.');
    } finally {
      setSavingFormat(null);
    }
  };

  // Model-letter drafts: the edit box holds the reply content; the letter is the template around it.
  const liveDraft = useMemo(() => (draft ? { ...draft, bodyText: editedBody } : null), [draft, editedBody]);
  const layoutPages = useMemo(() => (liveDraft ? templatePages(liveDraft) : null), [liveDraft]);
  const letterText = useMemo(() => (liveDraft ? fullLetterText(liveDraft) : editedBody), [liveDraft, editedBody]);

  const handleDownloadReplyTxt = async () => {
    if (!editedBody.trim()) return;
    const blob = new Blob([letterText], { type: 'text/plain;charset=utf-8' });
    const filename = buildExportFilename(draft?.title || 'Tamify_Return_Letter', '.txt');
    await downloadBlobSafely(blob, filename);
  };

  const handleCopy = () => {
    void copyTextSafely(letterText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    await shareTextSafely(draft?.title || 'Tamify Return Letter', letterText);
  };

  const segBtn = (active: boolean) =>
    `flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 min-h-10 text-sm font-semibold transition-all duration-150 cursor-pointer ${
      active ? 'bg-surface text-ink shadow-[var(--shadow-card)]' : 'text-muted hover:text-ink'
    }`;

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

      <input
        ref={modelInputRef}
        id="input-model-letter"
        type="file"
        accept=".docx,.pdf,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleSelectModelLetter}
        className="hidden"
      />

      {/* TOP: department model reply letter — device-only */}
      <section id="model-letter-card" className="card p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Optional · Department model letter</p>
              <h2 className="section-title mt-0.5">துறையின் மாதிரி பதில் கடிதம்</h2>
              <p className="flex items-start gap-1.5 text-xs text-muted mt-1 leading-relaxed">
                <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                <span className="tamil">
                  இந்தச் சாதனத்தில் மட்டுமே படிக்கப்படும் · சேவையகத்திலோ AI-க்கோ அனுப்பப்படாது · சேமிக்கப்படாது ·
                  பதில் கடிதம் உருவானதும் நீக்கப்படும்
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
            {modelLetter ? (
              <>
                <span id="model-letter-loaded" className="chip-success max-w-[16rem]">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-mono text-xs">{modelLetter.fileName}</span>
                </span>
                <button id="btn-model-letter-remove" onClick={discardModelLetter} className="btn btn-ghost btn-sm min-h-10">
                  <X className="w-3.5 h-3.5" />
                  <span>நீக்கு</span>
                </button>
              </>
            ) : (
              <button
                id="btn-model-letter-upload"
                onClick={() => modelInputRef.current?.click()}
                disabled={modelBusy}
                className="btn btn-secondary min-h-10"
              >
                {modelBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                <span>மாதிரி கடிதம் பதிவேற்று</span>
                <span className="font-normal text-muted hidden sm:inline">.docx · PDF · .txt</span>
              </button>
            )}
          </div>
        </div>
        {modelLetter && (
          <p className="tamil text-xs text-muted mt-3 border-t border-line pt-3">
            அடுத்த “பதில் கடிதம் உருவாக்கு” இந்த மாதிரியின் சொற்களைப் பயன்படுத்தும் — பொருள், பார்வை, ந.க.எண், நாள், பெறுநர்,
            {' {{placeholders}} '}வந்த கடிதத்திலிருந்து நிரப்பப்படும். (நிலைப்பாடு / மொழி அமைப்புகள் பயன்படாது.)
          </p>
        )}
        {modelError && (
          <p role="alert" className="tamil flex items-start gap-1.5 text-xs text-danger mt-3">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{modelError}</span>
          </p>
        )}
        {modelUsedNote && !modelLetter && (
          <p id="model-letter-discarded" className="tamil flex items-start gap-1.5 text-xs text-success mt-3">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{modelUsedNote}</span>
          </p>
        )}
      </section>

      {extractError && (
        <div className="rounded-xl bg-danger-soft border border-danger/30 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
            <p className="tamil text-sm font-medium text-ink leading-relaxed break-words min-w-0">{extractError}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {extractError.includes('MISSING_GEMINI_KEY') && (
              <button onClick={onOpenSettings} className="btn btn-secondary btn-sm min-h-10">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set OCR Key</span>
              </button>
            )}
            <button onClick={() => setExtractError(null)} className="btn btn-ghost btn-sm min-h-10">
              தவிர்
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-6 items-start lg:items-stretch">
        {/* LEFT COLUMN: UPLOAD INCOMING LETTER & CONFIGURE REPLY */}
        <section className="card p-5 sm:p-6 space-y-6 min-w-0">
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="eyebrow">Step 1 · Incoming letter</p>
                <h2 className="section-title mt-0.5">வந்த கடிதம் & விவரங்கள்</h2>
                <p className="tamil text-sm text-muted mt-0.5 leading-relaxed">
                  கடிதத்தை PDF/படமாக பதிவேற்றவும் அல்லது உரையை ஒட்டவும்
                </p>
              </div>
            </div>
            <div className="flex rounded-xl bg-surface-3 p-1 self-stretch" role="tablist">
              <button
                onClick={() => setLetterInputMode('upload')}
                className={segBtn(letterInputMode === 'upload')}
                role="tab"
                aria-selected={letterInputMode === 'upload'}
              >
                <UploadCloud className="w-4 h-4" />
                <span>பதிவேற்று</span>
              </button>
              <button
                onClick={() => setLetterInputMode('paste')}
                className={segBtn(letterInputMode === 'paste')}
                role="tab"
                aria-selected={letterInputMode === 'paste'}
              >
                <FileCode className="w-4 h-4" />
                <span>உரை</span>
              </button>
            </div>
          </div>

          {letterInputMode === 'upload' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="group rounded-2xl border-2 border-dashed border-line-strong bg-surface-2 hover:border-primary hover:bg-primary-soft/40 px-4 py-6 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors duration-150 min-w-0"
                >
                  <span className="w-11 h-11 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </span>
                  <span
                    className={`text-sm font-semibold text-ink max-w-full truncate ${letterFileName ? 'font-mono text-xs' : ''}`}
                  >
                    {letterFileName ? letterFileName : 'PDF / படம் தேர்வு செய்'}
                  </span>
                  <span className="text-xs text-muted">Digital PDF (Offline) / Scan</span>
                </button>
                <button
                  onClick={() => cameraInputRef.current?.click()}
                  className="group rounded-2xl border border-line-strong bg-surface-2 hover:border-success hover:bg-success-soft/50 px-4 py-6 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors duration-150 min-w-0"
                >
                  <span className="w-11 h-11 rounded-xl bg-success-soft text-success flex items-center justify-center">
                    <Camera className="w-5 h-5" />
                  </span>
                  <span className="text-sm font-semibold text-ink">
                    கேமரா ஸ்கேன் <span className="text-muted font-normal">Camera</span>
                  </span>
                  <span className="tamil text-xs text-muted">கடிதத்தை உடனே புகைப்படம் எடு</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button onClick={handleLoadSampleLetter} className="btn btn-ghost btn-sm min-h-10 text-primary -ml-2">
                  <span>+ மாதிரி அரசு கடிதத்தை ஏற்று</span>
                  <span className="text-muted font-normal hidden sm:inline">Load sample G.O. letter</span>
                </button>
                {(letterFileDataUrl || letterPastedText.trim()) && (
                  <button
                    onClick={() => extractIncomingLetter()}
                    disabled={isExtractingLetter}
                    className="btn btn-secondary btn-sm min-h-10"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isExtractingLetter ? 'animate-spin' : ''}`} />
                    <span>{isExtractingLetter ? 'படிக்கிறது...' : 'மீண்டும் படி (Re-Extract)'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={6}
                value={letterPastedText}
                onChange={(e) => setLetterPastedText(e.target.value)}
                placeholder="பதில் எழுத வேண்டிய கடிதத்தின் உரையை இங்கே ஒட்டவும்..."
                className="input tamil leading-relaxed resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button onClick={handleLoadSampleLetter} className="btn btn-ghost btn-sm min-h-10 text-primary -ml-2">
                  <span>+ மாதிரி அரசு கடிதத்தை ஏற்று</span>
                  <span className="text-muted font-normal hidden sm:inline">Load sample</span>
                </button>
                <button
                  onClick={() => extractIncomingLetter()}
                  disabled={isExtractingLetter || !letterPastedText.trim()}
                  className="btn btn-secondary btn-sm min-h-10"
                >
                  {isExtractingLetter ? 'படிக்கிறது...' : 'விவரங்களைப் பிரித்தெடு (Extract Brief)'}
                </button>
              </div>
            </div>
          )}

          {(letterFileDataUrl || (sourceResult && letterPastedText.trim())) && (
            <div className="rounded-2xl bg-surface-2 border border-line p-2 sm:p-3">
              <p className="text-xs font-semibold text-muted px-1 pb-2 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> வந்த கடிதம் <span className="font-normal">· Incoming letter</span>
              </p>
              <div className="max-h-[70vh] overflow-y-auto pr-1">
                <IncomingLetterView dataUrl={letterFileDataUrl} mime={letterFileMime} text={letterPastedText} />
              </div>
            </div>
          )}

          {/* Extracted Brief Fields */}
          <div className="card-inset p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-success" />
              <p className="text-sm font-semibold text-ink">
                பிரித்தெடுக்கப்பட்ட கடிதச் சுருக்கம்{' '}
                <span className="text-muted font-normal">Extracted metadata</span>
              </p>
            </div>
            <div>
              <label className="label" htmlFor="field-receiver-address">
                பெறுநர் முகவரி <span className="text-muted font-normal">Receiver address · reply to</span>
              </label>
              <DictationField
                id="field-receiver-address"
                rows={3}
                value={brief.originalSender}
                onChange={(v) => setBrief({ ...brief, originalSender: v })}
                placeholder="பெயர், பதவி, அலுவலகம், ஊர்…"
              />
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div className="min-w-0">
                <label className="label">
                  பார்வை / கடித எண் <span className="text-muted font-normal">Ref no</span>
                </label>
                <input
                  type="text"
                  value={brief.referenceNumber}
                  onChange={(e) => setBrief({ ...brief, referenceNumber: e.target.value })}
                  className="input font-mono"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="field-subject">
                பொருள் <span className="text-muted font-normal">Subject</span>
              </label>
              <DictationField
                id="field-subject"
                rows={2}
                value={brief.subject}
                onChange={(v) => setBrief({ ...brief, subject: v })}
              />
            </div>
          </div>

          {/* Reply Configuration */}
          <div className="space-y-4 border-t border-line pt-5">
            <div>
              <p className="eyebrow">Step 2 · Reply settings</p>
              <h3 className="text-sm font-semibold text-ink mt-0.5">பதில் அமைப்புகள்</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="label">
                  பதில் நிலைப்பாடு <span className="text-muted font-normal">Decision / stance</span>
                </label>
                <select
                  value={stance}
                  onChange={(e) => setStance(e.target.value as ReplyStance)}
                  className="input cursor-pointer"
                >
                  <option value="APPROVE">ஒப்புதல் / அனுமதி (Approve Request)</option>
                  <option value="ACKNOWLEDGE_REVIEW">பெறப்பட்டது & பரிசீலனையில் (Acknowledge & Review)</option>
                  <option value="REQUEST_CLARIFICATION">விளக்கம் / ஆவணம் கோரல் (Request Clarification)</option>
                  <option value="DECLINE">மறுப்பு / நிராகரிப்பு (Politely Decline)</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="label">
                  பதில் மொழி <span className="text-muted font-normal">Language</span>
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ReplyLanguage)}
                  className="input cursor-pointer"
                >
                  <option value="TAMIL">தமிழ் (Formal Tamil)</option>
                  <option value="ENGLISH">English (Formal Administrative)</option>
                  <option value="BILINGUAL">இருமொழி (Tamil + English Summary)</option>
                </select>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className="label" htmlFor="field-sender-address">
                  அனுப்புநர் முகவரி <span className="text-muted font-normal">Sender address · first line = signature</span>
                </label>
                <DictationField
                  id="field-sender-address"
                  rows={3}
                  value={replyFromDesignation}
                  onChange={setReplyFromDesignation}
                  placeholder="பதவி, அலுவலகம், ஊர்…"
                />
              </div>
              <div className="min-w-0">
                <label className="label">
                  நமது ந.க. எண் <span className="text-muted font-normal">Reply ref no</span>
                </label>
                <input
                  type="text"
                  value={replyRefNumber}
                  onChange={(e) => setReplyRefNumber(e.target.value)}
                  className="input font-mono"
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="field-reply-content">
                பதில் உள்ளடக்கம் / கூடுதல் குறிப்பு <span className="text-muted font-normal">Reply content · optional</span>
              </label>
              <DictationField
                id="field-reply-content"
                rows={3}
                value={customInstruction}
                onChange={setCustomInstruction}
                placeholder="எ.கா. 15 நாட்களுக்குள் நேரில் ஆஜராகவும்..."
              />
              {customInstruction.trim() && (
                <div className="mt-2">
                  <GrammarCheckPanel
                    id="grammar-reply-content"
                    issues={contentIssues}
                    onAccept={(i) => setCustomInstruction((t) => applyGrammarIssue(t, i))}
                    onAcceptAll={(list) => setCustomInstruction((t) => applyGrammarIssues(t, list))}
                  />
                </div>
              )}
            </div>
          </div>

          <button
            id="btn-generate-reply-standalone"
            onClick={handleGenerateReply}
            disabled={isGenerating || isExtractingLetter}
            className={`btn w-full min-h-12 text-sm ${draft ? 'btn-secondary' : 'btn-primary'}`}
          >
            <Sparkles className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
            {isGenerating ? (
              <span>பதில் கடிதம் தயாராகிறது...</span>
            ) : (
              <>
                <span>பதில் கடிதம் உருவாக்கு</span>
                <span className="font-normal opacity-75 hidden sm:inline">Generate return letter</span>
              </>
            )}
          </button>
        </section>

        {/* RIGHT COLUMN: GENERATED RETURN LETTER & EXPORT */}
        <section
          ref={draftPanelRef}
          className="card p-5 sm:p-6 flex flex-col gap-5 lg:min-h-[640px] min-w-0"
        >
          <div className="flex flex-col gap-4">
            <div className="min-w-0">
              <p className="eyebrow">Step 3 · Reply letter</p>
              <h2 className="section-title mt-0.5 flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${draft ? 'bg-success' : 'bg-line-strong'}`}></span>
                <span>பதில் கடித வெளியீடு</span>
              </h2>
              <p className={`text-xs text-muted mt-1 ${draft ? 'font-mono' : 'tamil'}`}>
                {draft
                  ? `Draft via ${
                      draft.generatedBy === 'GEMINI_AI'
                        ? 'Gemini AI'
                        : draft.generatedBy === 'MODEL_LETTER'
                        ? 'Department model letter (on-device)'
                        : 'Offline Official Template'
                    } • TAU-Marutham`
                  : 'இடதுபுறம் கடிதத்தை ஏற்றி "பதில் கடிதம் உருவாக்கு" அழுத்தவும்'}
              </p>
            </div>

            {draft && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface-2 border border-line p-1.5">
                <SaveAsMenu onSave={handleSaveAs} busy={savingFormat} className="w-full sm:w-auto" />
                <select
                  id="select-reply-font"
                  value={wordFont}
                  onChange={(e) => setWordFont(e.target.value as TamilWordFont)}
                  className="input !h-10 !py-0 !w-auto text-xs cursor-pointer"
                  title="Word எழுத்துரு · font for the Word file"
                >
                  {[...TAU_FONTS, 'Nirmala UI', 'Latha'].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <a
                  href={TVA_FONTS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tamil text-[11px] text-primary underline px-1"
                  title="TAU எழுத்துருக்களை tamilvu.org-இல் பதிவிறக்கவும்"
                >
                  எழுத்துரு
                </a>
                <button onClick={handleDownloadReplyTxt} className="btn btn-secondary btn-sm min-h-10">
                  <FileText className="w-3.5 h-3.5" />
                  <span className="font-mono">.txt</span>
                </button>
                <button onClick={handleCopy} className="btn btn-ghost btn-sm min-h-10">
                  {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button onClick={handleShare} className="btn btn-ghost btn-sm min-h-10">
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              </div>
            )}
          </div>

          {draft ? (
            <div className="flex-1 flex flex-col gap-3 min-w-0">
              <SavedFileBanner compact />
              {saveError && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <div className="flex rounded-xl bg-surface-3 p-1" role="tablist">
                  <button
                    id="btn-reply-view-word"
                    onClick={() => setReplyView('word')}
                    className={segBtn(replyView === 'word')}
                    role="tab"
                    aria-selected={replyView === 'word'}
                  >
                    <FileText className="w-4 h-4" />
                    <span>Word</span>
                  </button>
                  <button
                    id="btn-reply-view-edit"
                    onClick={() => setReplyView('edit')}
                    className={segBtn(replyView === 'edit')}
                    role="tab"
                    aria-selected={replyView === 'edit'}
                  >
                    <PencilLine className="w-4 h-4" />
                    <span>திருத்து</span>
                  </button>
                </div>
                <span className="chip-muted shrink-0">
                  <span className="font-mono">{editedBody.trim().split(/\s+/).filter(Boolean).length}</span> சொற்கள்
                </span>
              </div>
              {/* Paper on a desk */}
              <div className="flex-1 flex flex-col rounded-2xl bg-surface-3 border border-line p-2 sm:p-5 overflow-x-auto">
                {replyView === 'word' ? (
                  layoutPages ? <LayoutLetterView pages={layoutPages} /> : <WordPageView text={editedBody} />
                ) : (
                  <>
                  {layoutPages && (
                    <p id="reply-edit-scope" className="tamil text-xs text-muted pb-2">
                      மாதிரிக் கடிதத்தின் வடிவம் அப்படியே இருக்கும் — பதில் உள்ளடக்கத்தை மட்டும் இங்கே திருத்தவும் (பத்திகளுக்கு இடையே ஒரு வெற்று வரி).{' '}
                      <span className="font-normal">Model format is kept; edit the reply content only.</span>
                    </p>
                  )}
                  <PhraseBank onPick={(p) => replyEditorRef.current?.insert(p)} />
                  <div className="mb-3">
                    <GrammarCheckPanel
                      id="grammar-reply"
                      issues={replyIssues}
                      onAccept={(i) => setEditedBody((t) => applyGrammarIssue(t, i))}
                      onAcceptAll={(list) => setEditedBody((t) => applyGrammarIssues(t, list))}
                    />
                  </div>
                  <DictationField
                    ref={replyEditorRef}
                    id="reply-edit-text"
                    value={editedBody}
                    onChange={setEditedBody}
                    rows={18}
                    hint="மைக்: சொல்லியபடி சேர்க்கும் · மாற்றி எழுத: வாக்கியத்தைத் தேர்ந்தெடுத்துப் பேசவும் (rephrase by voice)"
                    areaClassName="tamil w-full flex-1 bg-paper text-paper-ink rounded-sm border border-line shadow-[var(--shadow-pop)] px-5 sm:px-8 py-5 sm:py-7 text-sm sm:text-[15px] leading-[1.9] outline-none resize-y min-h-[560px]"
                  />
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col rounded-2xl bg-surface-2 border border-line p-3 sm:p-5">
              <div className="relative flex-1 flex flex-col items-center justify-center text-center bg-surface rounded-xl border border-dashed border-line-strong px-6 py-12 sm:py-16 overflow-hidden">
                {/* faint letter skeleton */}
                <div aria-hidden="true" className="hidden sm:block absolute inset-x-8 top-8 space-y-2.5 opacity-60">
                  <div className="h-2 w-1/3 rounded-full bg-surface-3" />
                  <div className="h-2 w-1/4 rounded-full bg-surface-3" />
                </div>
                <div aria-hidden="true" className="hidden sm:block absolute inset-x-8 bottom-8 space-y-2.5 opacity-60">
                  <div className="h-2 w-full rounded-full bg-surface-3" />
                  <div className="h-2 w-11/12 rounded-full bg-surface-3" />
                  <div className="h-2 w-2/3 rounded-full bg-surface-3" />
                  <div className="h-2 w-1/4 rounded-full bg-surface-3 ml-auto mt-5" />
                </div>
                <div className="relative flex flex-col items-center gap-3 py-10">
                  <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
                    <MailCheck className="w-7 h-7" />
                  </div>
                  <h3 className="text-ink font-semibold">
                    பதில் கடிதம் தயார் நிலையில் உள்ளது{' '}
                    <span className="text-muted font-normal block sm:inline text-sm">Reply studio ready</span>
                  </h3>
                  <p className="tamil text-muted text-sm max-w-sm leading-relaxed">
                    Digital PDF அல்லது கடித உரையைப் பயன்படுத்தி இணையம் இல்லாமலும் (Offline Official Template) பதில் கடிதத்தை TAU-Marutham Word (.docx) வடிவில் பெறலாம்.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
