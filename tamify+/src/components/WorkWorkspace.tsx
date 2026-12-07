import React, { useState, useRef, useEffect } from 'react';
import {
  UploadCloud,
  Camera,
  FileCode,
  Sparkles,
  Download,
  Copy,
  Check,
  Edit3,
  Trash2,
  Settings,
  FileText,
  RefreshCw,
  Eye,
  AlertCircle,
  Table as TableIcon,
  FileSpreadsheet,
  MailCheck,
  KeyRound,
  Share2,
  Search,
  ChevronDown,
  ChevronUp,
  Volume2,
  Square
} from 'lucide-react';
import { OCRProcessResult, EncodingType, LineToken, WordToken } from '../types';
import { generateTamilDocxBlob } from '../lib/docxGenerator';
import { generateTamilXlsxBlob, extractSpreadsheetTables } from '../lib/excelGenerator';
import { transliterateTamilToISO } from '../lib/tamilMorphology';
import {
  downloadBlobSafely,
  copyTextSafely,
  shareTextSafely,
  buildExportFilename
} from '../lib/androidBridge';
import { SavedFileBanner } from './SavedFileBanner';
import { useTamilSpeech } from './useTamilSpeech';
import { SAMPLE_DOCUMENTS } from '../lib/sampleDocuments';
import { GrammarCheckPanel } from './GrammarCheckPanel';
import { applyResultIssues, checkResultLines, type LineIssue } from '../lib/resultGrammar';

interface WorkWorkspaceProps {
  workflowMode?: 'pdf_word' | 'pdf_excel';
  currentResult: OCRProcessResult | null;
  onUpdateResult: (result: OCRProcessResult | null) => void;
  isProcessing: boolean;
  onProcessDocument: (payload: {
    imageBase64?: string;
    mimeType?: string;
    rawText?: string;
    requestedEncoding: EncodingType;
    userHint?: string;
  }) => void;
  selectedEncoding: EncodingType;
  setSelectedEncoding: (enc: EncodingType) => void;
  onOpenDocxModal: () => void;
  onOpenReplyModal: () => void;
  onOpenSettings?: () => void;
  onSwitchToBatch: () => void;
  errorMessage?: string | null;
  onClearError?: () => void;
}

export const WorkWorkspace: React.FC<WorkWorkspaceProps> = ({
  workflowMode = 'pdf_word',
  currentResult,
  onUpdateResult,
  isProcessing,
  onProcessDocument,
  selectedEncoding,
  setSelectedEncoding,
  onOpenDocxModal,
  onOpenReplyModal,
  onOpenSettings,
  onSwitchToBatch,
  errorMessage,
  onClearError
}) => {
  // Input State
  const [inputMode, setInputMode] = useState<'upload' | 'camera' | 'paste'>('upload');
  const [uploadedFile, setUploadedFile] = useState<{
    name: string;
    preview: string | null;
    rawText?: string;
    mimeType?: string;
  } | null>(null);
  const [pastedText, setPastedText] = useState<string>('');

  // Camera stream state
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // File input refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const outputSectionRef = useRef<HTMLDivElement>(null);
  const prevResultRef = useRef<OCRProcessResult | null>(null);

  // Output State
  const [isDownloadingDocx, setIsDownloadingDocx] = useState<boolean>(false);
  const [isDownloadingXlsx, setIsDownloadingXlsx] = useState<boolean>(false);
  const [copiedNotification, setCopiedNotification] = useState<boolean>(false);
  // Tamil voice-over (native TTS in the Android app, Web Speech in browsers)
  const { playingId, toggle: toggleSpeech, Notice: SpeechNotice } = useTamilSpeech();
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [lineEditText, setLineEditText] = useState<string>('');
  const [outputSearchQuery, setOutputSearchQuery] = useState<string>('');
  // Automatic offline grammar check of the converted text (line by line).
  const docIssues = React.useMemo(() => checkResultLines(currentResult), [currentResult]);
  const [layoutLost, setLayoutLost] = useState(false);
  useEffect(() => setLayoutLost(false), [currentResult?.metadata]); // a new document
  const acceptDocIssues = (list: LineIssue[]) => {
    if (!currentResult) return;
    const { result, layoutKept } = applyResultIssues(currentResult, list);
    if (currentResult.pdfLayout && !layoutKept) setLayoutLost(true);
    onUpdateResult(result);
  };
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  // Auto-scroll to Work Output on mobile when a conversion completes
  useEffect(() => {
    if (currentResult && currentResult !== prevResultRef.current) {
      setOutputSearchQuery('');
      setExpandedTables({});
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setTimeout(() => {
          outputSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    }
    prevResultRef.current = currentResult;
  }, [currentResult]);

  // Stop camera when switching mode or unmounting
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (inputMode !== 'camera') {
      stopCamera();
    }
  }, [inputMode]);

  const startCamera = async () => {
    setCameraError(null);
    setIsCameraActive(true);
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      } else {
        throw new Error('Camera not supported by browser');
      }
    } catch (err: any) {
      console.warn('WebRTC camera error; using native camera capture fallback:', err);
      setCameraError('Camera stream unavailable. Use direct photo capture.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      setUploadedFile({
        name: `Camera_Scan_${Date.now()}.jpg`,
        preview: dataUrl,
        mimeType: 'image/jpeg'
      });
      stopCamera();
    }
  };

  // Handle single file upload
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const nameLower = file.name.toLowerCase();
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|tiff|avif)$/i.test(nameLower);
    const isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');

    if (isImage || isPdf) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setUploadedFile({
          name: file.name,
          preview: base64,
          mimeType: isPdf ? 'application/pdf' : file.type || 'image/jpeg'
        });
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        setUploadedFile({
          name: file.name,
          preview: null,
          rawText: text
        });
        setPastedText(text);
      };
      reader.readAsText(file);
    }
  };

  // Handle native camera capture input
  const handleNativeCameraCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setUploadedFile({
        name: `Camera_Scan_${Date.now()}.jpg`,
        preview: base64,
        mimeType: file.type || 'image/jpeg'
      });
    };
    reader.readAsDataURL(file);
  };

  // Execute OCR / Conversion
  const handleConvert = () => {
    if (inputMode === 'upload' || inputMode === 'camera') {
      if (uploadedFile?.preview) {
        onProcessDocument({
          imageBase64: uploadedFile.preview,
          mimeType: uploadedFile.mimeType || 'image/jpeg',
          requestedEncoding: selectedEncoding,
          userHint: uploadedFile.name
        });
      } else if (uploadedFile?.rawText) {
        onProcessDocument({
          rawText: uploadedFile.rawText,
          requestedEncoding: selectedEncoding,
          userHint: uploadedFile.name
        });
      }
    } else if (inputMode === 'paste' && pastedText.trim()) {
      onProcessDocument({
        rawText: pastedText,
        requestedEncoding: selectedEncoding,
        userHint: 'Pasted Tamil Text'
      });
    }
  };

  // 1-Click direct DOCX download with TAU-Marutham font
  const handleDownloadDocx = async () => {
    if (!currentResult) return;
    try {
      setIsDownloadingDocx(true);
      const blob = await generateTamilDocxBlob(currentResult, {
        documentTitle: currentResult.metadata?.documentTitle || 'தமிழ் ஆவணம்',
        fontSize: 12,
        fontFamily: 'TAU-Marutham',
        includeHeaderLetterhead: false,
        includeDocumentMetadata: false,
        tableBorderColor: 'CBD5E0',
        lineSpacing: 1.15,
        pageOrientation: 'portrait',
        includePronunciationAppendix: false,
        includeConfidenceSummary: false
      });

      const filename = buildExportFilename(
        currentResult.metadata?.documentTitle || 'Tamil_Document',
        '_TAU_Marutham.docx'
      );
      await downloadBlobSafely(blob, filename);
    } catch (err) {
      console.error('Failed to generate DOCX:', err);
    } finally {
      setIsDownloadingDocx(false);
    }
  };

  // 1-Click Excel (.xlsx) download for extracted tables & lines
  const handleDownloadXlsx = async () => {
    if (!currentResult) return;
    try {
      setIsDownloadingXlsx(true);
      const blob = await generateTamilXlsxBlob(currentResult);
      const filename = buildExportFilename(
        currentResult.metadata?.documentTitle || 'Tamil_Document',
        '_Tables.xlsx'
      );
      await downloadBlobSafely(blob, filename);
    } catch (err) {
      console.error('Failed to generate XLSX:', err);
    } finally {
      setIsDownloadingXlsx(false);
    }
  };

  // Download raw Unicode text file
  const handleDownloadTxt = async () => {
    if (!currentResult) return;
    const text = currentResult.lines.map((l) => l.tamilText).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const filename = buildExportFilename(
      currentResult.metadata?.documentTitle || 'Tamil_Text',
      '_Unicode.txt'
    );
    await downloadBlobSafely(blob, filename);
  };

  // Copy Unicode Text to clipboard
  const handleCopyText = () => {
    if (!currentResult) return;
    const text = currentResult.lines.map((l) => l.tamilText).join('\n');
    void copyTextSafely(text);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  // Share Unicode Text natively
  const handleShareText = () => {
    if (!currentResult) return;
    const text = currentResult.lines.map((l) => l.tamilText).join('\n');
    void shareTextSafely(text, currentResult.metadata?.documentTitle || 'Tamify Tamil Unicode');
  };

  // Save edited line
  const handleSaveLine = (lineId: string) => {
    if (!currentResult) return;
    const updatedLines = currentResult.lines.map((l) => {
      if (l.id === lineId) {
        const words = lineEditText.split(/\s+/).filter(Boolean);
        const wordTokens: WordToken[] = words.map((w, widx) => ({
          id: `w-edit-${widx}`,
          text: w,
          confidence: 1.0,
          isoTransliteration: transliterateTamilToISO(w),
          phonetic: transliterateTamilToISO(w),
          isCorrected: true
        }));
        return { ...l, tamilText: lineEditText, words: wordTokens };
      }
      return l;
    });

    onUpdateResult({
      ...currentResult,
      lines: updatedLines,
      fullUnicodeText: updatedLines.map((l) => l.tamilText).join('\n')
    });
    setEditingLineId(null);
  };

  // Delete line
  const handleDeleteLine = (lineId: string) => {
    if (!currentResult) return;
    const updatedLines = currentResult.lines.filter((l) => l.id !== lineId);
    onUpdateResult({
      ...currentResult,
      lines: updatedLines,
      fullUnicodeText: updatedLines.map((l) => l.tamilText).join('\n')
    });
  };

  const hasValidInput =
    (inputMode === 'upload' && (uploadedFile?.preview || uploadedFile?.rawText)) ||
    (inputMode === 'camera' && uploadedFile?.preview) ||
    (inputMode === 'paste' && pastedText.trim().length > 0);

  const handleLoadQuickSample = (sampleId: string) => {
    const sample = SAMPLE_DOCUMENTS.find((s) => s.id === sampleId) || SAMPLE_DOCUMENTS[0];
    setInputMode('paste');
    setPastedText(sample.rawText);
    const enc: EncodingType =
      sample.defaultEncoding === 'BAMINI' ? 'BAMINI' : 'AUTO_DETECT';
    setSelectedEncoding(enc);
    onProcessDocument({
      rawText: sample.rawText,
      requestedEncoding: enc,
      userHint: sample.title
    });
  };

  const previewTables = currentResult ? extractSpreadsheetTables(currentResult) : [];

  // Presentation-only: small Tamil labels for structural line types.
  const LINE_TYPE_LABEL: Partial<Record<LineToken['type'], string>> = {
    HEADER: 'தலைப்பு',
    SUBJECT: 'பொருள்',
    REFERENCE: 'பார்வை',
    SIGNATURE: 'கையொப்பம்',
    SEAL_METADATA: 'முத்திரை'
  };

  const segBtn = (active: boolean) =>
    `flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${
      active
        ? 'bg-surface text-ink shadow-[var(--shadow-card)] ring-1 ring-line'
        : 'text-muted hover:text-ink'
    }`;

  return (
    <div className="space-y-6">
      {/* Hidden File & Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf,.txt"
        onChange={handleFileSelect}
        className="hidden"
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleNativeCameraCapture}
        className="hidden"
      />

      {/* Workflow Mode Banner */}
      <div className="card px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              workflowMode === 'pdf_excel' ? 'bg-success-soft text-success' : 'bg-primary-soft text-primary'
            }`}
          >
            {workflowMode === 'pdf_excel' ? (
              <FileSpreadsheet className="w-5 h-5" />
            ) : (
              <FileText className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-ink tracking-tight">
              {workflowMode === 'pdf_excel'
                ? 'PDF / அட்டவணை → Excel (.xlsx) மாற்றி'
                : 'PDF / படம் → Word (.docx • TAU-Marutham) மாற்றி'}
            </h2>
            <p className="text-xs text-muted mt-0.5 leading-relaxed">
              {workflowMode === 'pdf_excel'
                ? 'Digital PDF அட்டவணைகள் ஒரே Excel தாளில் (Single Header, காலி வரி இன்றி) .xlsx ஆக மாறும்; ஸ்கேன் படத்திற்கு Gemini Key தேவை.'
                : 'Digital PDF & BAMINI/TSCII உரை ஆஃப்லைனில் TAU-Marutham .docx ஆக மாறும்; ஸ்கேன் படத்திற்கு Gemini Key தேவை.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="eyebrow mr-1 hidden md:inline">மாதிரி</span>
          <button
            onClick={() => handleLoadQuickSample('sample-tn-go-1986')}
            disabled={isProcessing}
            className="btn btn-secondary btn-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span>மாதிரி அரசாணை / Table</span>
          </button>
          <button
            onClick={() => handleLoadQuickSample('sample-bamini-legacy')}
            disabled={isProcessing}
            className="btn btn-secondary btn-sm"
          >
            <FileCode className="w-3.5 h-3.5 text-primary" />
            <span>மாதிரி BAMINI</span>
          </button>
        </div>
      </div>

      {/* Error Alert Banner if OCR engine encounters high demand or failure */}
      {errorMessage && (
        <div className="bg-danger-soft border border-danger/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-danger break-words">{errorMessage}</p>
              <p className="text-xs text-ink-2 mt-1 leading-relaxed">
                Digital PDF-கள் கீ இல்லாமல் ஆஃப்லைனில் இயங்கும்; ஸ்கேன் செய்யப்பட்ட PDF/புகைப்படத்திற்கு அமைப்புகளில் Gemini API Key-ஐ சேர்க்கவும்.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
            {onOpenSettings && errorMessage.includes('MISSING_GEMINI_KEY') && (
              <button onClick={onOpenSettings} className="btn btn-secondary btn-sm">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set OCR Key</span>
              </button>
            )}
            <button onClick={handleConvert} disabled={isProcessing} className="btn btn-danger btn-sm">
              <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
              <span>மீண்டும் முயற்சி</span>
              <span className="font-normal opacity-75">Retry</span>
            </button>
            {onClearError && (
              <button onClick={onClearError} className="btn btn-ghost btn-sm">
                தவிர்
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Dual Workspace: Work Input (Left) & Work Output (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6 items-start">
        {/* ========================================================================= */}
        {/* 1. WORK INPUT (பணி உள்ளீடு) */}
        {/* ========================================================================= */}
        <div className="card p-5 sm:p-6 flex flex-col justify-between lg:min-h-[580px]">
          <div className="space-y-5">
            {/* Input Header & Mode Selector */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center text-sm font-bold shrink-0">
                  1
                </div>
                <div className="min-w-0">
                  <h2 className="section-title flex items-baseline gap-2">
                    <span>பணி உள்ளீடு</span>
                    <span className="text-xs font-medium text-muted">Work input</span>
                  </h2>
                  <p className="text-xs text-muted mt-0.5">
                    கோப்பு பதிவேற்றம் அல்லது கேமரா மூலம் ஸ்கேன் செய்க
                  </p>
                </div>
              </div>

              {/* Mode Switcher (segmented control) */}
              <div className="flex w-full sm:w-auto sm:self-start bg-surface-2 p-1 border border-line rounded-xl gap-1">
                <button
                  id="tab-input-upload"
                  onClick={() => setInputMode('upload')}
                  className={segBtn(inputMode === 'upload')}
                >
                  <UploadCloud className={`w-4 h-4 ${inputMode === 'upload' ? 'text-primary' : ''}`} />
                  <span>பதிவேற்றம்</span>
                </button>

                <button
                  id="tab-input-camera"
                  onClick={() => {
                    setInputMode('camera');
                    startCamera();
                  }}
                  className={segBtn(inputMode === 'camera')}
                >
                  <Camera className={`w-4 h-4 ${inputMode === 'camera' ? 'text-primary' : ''}`} />
                  <span>கேமரா</span>
                </button>

                <button
                  id="tab-input-paste"
                  onClick={() => setInputMode('paste')}
                  className={segBtn(inputMode === 'paste')}
                >
                  <FileCode className={`w-4 h-4 ${inputMode === 'paste' ? 'text-primary' : ''}`} />
                  <span>உரை</span>
                </button>
              </div>
            </div>

            {/* Input Content Area */}
            {/* Mode A: File Upload */}
            {inputMode === 'upload' && (
              <div className="space-y-3">
                <div
                  id="dropzone-file-upload"
                  onClick={() => fileInputRef.current?.click()}
                  className="group rounded-2xl border-2 border-dashed border-line-strong hover:border-primary bg-surface-2 hover:bg-primary-soft/60 px-6 py-10 text-center cursor-pointer transition-all duration-150 flex flex-col items-center justify-center min-h-[220px]"
                >
                  <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-4 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-105">
                    <UploadCloud className="w-7 h-7" />
                  </div>
                  <h3 className="text-sm font-semibold text-ink group-hover:text-primary break-all">
                    {uploadedFile?.name ? uploadedFile.name : 'கோப்பை இங்கே பதிவேற்றவும்'}
                  </h3>
                  {!uploadedFile?.name && (
                    <p className="text-xs text-muted mt-1">
                      Drop a file or <span className="text-primary font-semibold">browse</span>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-1.5 mt-4">
                    {['PNG', 'JPG', 'PDF', 'TIFF', 'TXT'].map((ext) => (
                      <span key={ext} className="chip-muted font-mono">
                        {ext}
                      </span>
                    ))}
                  </div>
                </div>

                {uploadedFile && (uploadedFile.preview || uploadedFile.rawText) && (
                  <div className="card-inset p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {uploadedFile.mimeType === 'application/pdf' ? (
                        <div className="w-11 h-11 rounded-xl bg-danger-soft text-danger flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                          PDF
                        </div>
                      ) : uploadedFile.preview ? (
                        <img
                          src={uploadedFile.preview}
                          alt="Preview"
                          className="w-11 h-11 object-cover border border-line rounded-xl shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-info-soft text-info flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                          TXT
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate max-w-[180px] sm:max-w-xs font-mono">
                          {uploadedFile.name}
                        </p>
                        <p className="text-xs text-success flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>ஆவணம் தயார்</span>
                          <span className="text-muted">Ready</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={handleConvert}
                        disabled={isProcessing}
                        className="btn btn-ghost btn-sm text-primary"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isProcessing ? 'செயலாக்கம்...' : 'மாற்றுக'}</span>
                      </button>
                      <button
                        onClick={() => setUploadedFile(null)}
                        className="btn btn-ghost btn-sm text-danger hover:text-danger"
                      >
                        நீக்கு
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mode B: Camera Scan */}
            {inputMode === 'camera' && (
              <div className="space-y-4">
                {isCameraActive ? (
                  <div className="relative bg-surface-3 border border-line rounded-2xl overflow-hidden aspect-video flex items-center justify-center">
                    <video ref={videoRef} className="w-full h-full object-cover" autoPlay playsInline muted />
                    <div className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-3 px-4">
                      <button id="btn-capture-photo" onClick={capturePhoto} className="btn btn-success shadow-[var(--shadow-pop)]">
                        <Camera className="w-4 h-4" />
                        <span>புகைப்படம் எடு</span>
                      </button>
                      <button onClick={stopCamera} className="btn btn-secondary">
                        நிறுத்து
                      </button>
                    </div>
                  </div>
                ) : uploadedFile?.preview ? (
                  <div className="card-inset p-4 space-y-4 text-center">
                    <img
                      src={uploadedFile.preview}
                      alt="Captured document"
                      className="max-h-56 mx-auto object-contain rounded-xl border border-line"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button onClick={startCamera} className="btn btn-secondary btn-sm">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>மீண்டும் புகைப்படம் எடு</span>
                      </button>
                      <button onClick={() => nativeCameraInputRef.current?.click()} className="btn btn-secondary btn-sm">
                        <Camera className="w-3.5 h-3.5 text-success" />
                        <span>நேரடி கேமரா</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border-2 border-dashed border-line-strong bg-surface-2 px-6 py-10 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-success-soft text-success mx-auto flex items-center justify-center">
                      <Camera className="w-7 h-7" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-ink">கேமரா மூலம் ஆவணத்தை ஸ்கேன் செய்க</h3>
                      <p className="text-xs text-muted mt-1">நேரடி வீடியோ அல்லது மொபைல் கேமரா மூலம் படம்பிடிக்கலாம்</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button id="btn-start-camera-stream" onClick={startCamera} className="btn btn-success">
                        <Camera className="w-4 h-4" />
                        <span>லைவ் கேமரா தொடங்கு</span>
                      </button>
                      <button
                        id="btn-native-camera-capture"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="btn btn-secondary"
                      >
                        <span>நேரடி படம்</span>
                        <span className="text-muted font-normal">Direct photo</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mode C: Paste Text */}
            {inputMode === 'paste' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="textarea-work-paste" className="label mb-0">
                    பாமினி / TSCII / TAM உரை
                  </label>
                  <span className="text-[11px] text-muted font-mono">{pastedText.length} எழுத்துக்கள்</span>
                </div>
                <textarea
                  id="textarea-work-paste"
                  rows={9}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="e.g. md;ghd jkpœ kf;fs;... (Bamini) அல்லது தட்டச்சு உரை..."
                  className="input tamil text-sm leading-relaxed resize-y min-h-[200px]"
                />
              </div>
            )}

            {/* Encoding Selector */}
            <div>
              <label htmlFor="select-work-encoding" className="label">
                எழுத்துரு வகை <span className="text-muted font-normal">Encoding format</span>
              </label>
              <select
                id="select-work-encoding"
                value={selectedEncoding}
                onChange={(e) => setSelectedEncoding(e.target.value as EncodingType)}
                className="input cursor-pointer"
              >
                <option value="AUTO_DETECT">தானியங்கி கண்டறிதல் (Auto-Detect Encoding & OCR)</option>
                <option value="BAMINI">பாமினி (BAMINI)</option>
                <option value="TSCII">TSCII (தமிழ் ஸ்டாண்டர்ட்)</option>
                <option value="TAM">TAM / TAB</option>
                <option value="SHREELIPI">ShreeLipi / Shree-Tam</option>
                <option value="SCANNED_IMAGE_OCR">ஸ்கேன் ஆவணம் (Scanned Image OCR)</option>
              </select>
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="pt-5 border-t border-line mt-6 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button onClick={onSwitchToBatch} className="btn btn-ghost btn-sm whitespace-nowrap self-center sm:self-auto">
              <span>தொகுதி முறைக்கு மாறுக</span>
              <span aria-hidden="true">→</span>
            </button>

            <button
              id="btn-work-convert"
              disabled={isProcessing || !hasValidInput}
              onClick={handleConvert}
              className="btn btn-primary w-full sm:w-auto px-6 py-3 text-sm"
            >
              {isProcessing ? (
                <>
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                  <span>செயலாக்கப்படுகிறது...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>மாற்றுக</span>
                  <span className="font-normal opacity-75">Convert</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 2. WORK OUTPUT (பணி வெளியீடு) */}
        {/* ========================================================================= */}
        <div ref={outputSectionRef} className="card p-5 sm:p-6 flex flex-col justify-between lg:min-h-[580px] scroll-mt-4">
          {currentResult ? (
            <div className="space-y-5 flex-1 flex flex-col">
              {/* Output Header */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-success-soft text-success flex items-center justify-center shrink-0">
                      <Check className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="section-title flex flex-wrap items-baseline gap-x-2">
                        <span>பணி வெளியீடு</span>
                        <span className="text-xs font-medium text-muted">Work output</span>
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="chip-success">
                          {workflowMode === 'pdf_excel' ? 'Excel .xlsx ready' : 'TAU-Marutham Unicode'}
                        </span>
                        <span className="chip-muted">
                          <span className="font-mono">{currentResult.lines.length}</span> வரிகள்
                        </span>
                        <span className="chip-muted">
                          <span className="font-mono">{previewTables.length}</span> அட்டவணைகள்
                        </span>
                        <span className="chip-primary">
                          <span className="font-mono">{Math.round((currentResult.overallConfidence || 0.92) * 100)}%</span> துல்லியம்
                        </span>
                        {currentResult.provenance?.selectedGeminiModel ? (
                          <span className="chip-accent font-mono">{currentResult.provenance.selectedGeminiModel}</span>
                        ) : currentResult.processingMethod === 'DETERMINISTIC_ONLY' ? (
                          <span className="chip-accent">Offline</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary Output Actions: DOCX, Excel (.xlsx), Return Letter */}
                <div className="flex flex-wrap items-center gap-2">
                  {workflowMode === 'pdf_excel' ? (
                    <>
                      <button
                        id="btn-work-download-xlsx"
                        disabled={isDownloadingXlsx}
                        onClick={handleDownloadXlsx}
                        className="btn btn-primary"
                        title="Export Consolidated Single-Sheet Excel (.xlsx)"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>{isDownloadingXlsx ? 'உருவாகிறது...' : 'Excel (.xlsx)'}</span>
                      </button>

                      <button
                        id="btn-work-download-docx"
                        disabled={isDownloadingDocx}
                        onClick={handleDownloadDocx}
                        className="btn btn-secondary"
                        title="Download formatted DOCX with TAU-Marutham font"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isDownloadingDocx ? '...' : 'Word (.docx)'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        id="btn-work-download-docx"
                        disabled={isDownloadingDocx}
                        onClick={handleDownloadDocx}
                        className="btn btn-primary"
                        title="Download formatted DOCX with TAU-Marutham font"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isDownloadingDocx ? 'உருவாகிறது...' : 'Word (.docx)'}</span>
                      </button>

                      <button
                        id="btn-work-download-xlsx"
                        disabled={isDownloadingXlsx}
                        onClick={handleDownloadXlsx}
                        className="btn btn-secondary"
                        title="Export Consolidated Single-Sheet Excel (.xlsx)"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-success" />
                        <span>{isDownloadingXlsx ? '...' : 'Excel (.xlsx)'}</span>
                      </button>
                    </>
                  )}

                  <button
                    id="btn-work-reply-letter"
                    onClick={onOpenReplyModal}
                    className="btn btn-secondary"
                    title="Open Return / Reply Letter Studio with this document"
                  >
                    <MailCheck className="w-4 h-4 text-primary" />
                    <span>பதில் கடிதம்</span>
                  </button>

                  <button
                    id="btn-work-docx-options"
                    onClick={onOpenDocxModal}
                    className="btn btn-ghost px-2.5"
                    title="DOCX Layout & TAU-Marutham Options"
                    aria-label="DOCX Layout & TAU-Marutham Options"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Persistent Saved Output File Locator Banner */}
              <SavedFileBanner />

              {/* Compact Extracted Metadata Summary */}
              {(currentResult.metadata?.orderNumber ||
                currentResult.metadata?.dateStr ||
                currentResult.metadata?.subject ||
                currentResult.metadata?.reference) && (
                <dl className="card-inset p-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  {currentResult.metadata.orderNumber && (
                    <>
                      <dt className="text-xs font-semibold text-muted pt-0.5">ந.க.எண்</dt>
                      <dd className="tamil text-ink break-words">{currentResult.metadata.orderNumber}</dd>
                    </>
                  )}
                  {currentResult.metadata.dateStr && (
                    <>
                      <dt className="text-xs font-semibold text-muted pt-0.5">நாள்</dt>
                      <dd className="font-mono text-[13px] text-ink pt-0.5">{currentResult.metadata.dateStr}</dd>
                    </>
                  )}
                  {currentResult.metadata.subject && (
                    <>
                      <dt className="text-xs font-semibold text-muted pt-0.5">பொருள்</dt>
                      <dd className="tamil text-ink leading-relaxed">{currentResult.metadata.subject}</dd>
                    </>
                  )}
                  {currentResult.metadata.reference && (
                    <>
                      <dt className="text-xs font-semibold text-muted pt-0.5">பார்வை</dt>
                      <dd className="tamil text-ink-2 leading-relaxed">{currentResult.metadata.reference}</dd>
                    </>
                  )}
                </dl>
              )}

              <SpeechNotice />

              {/* Utility Sub-actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-2">
                <span className="text-xs text-muted pl-1">
                  எழுத்துரு: <span className="text-ink-2 font-medium">TAU-Marutham (மருதம்)</span>
                </span>
                <div className="flex flex-wrap items-center gap-0.5">
                  <button
                    id="btn-work-listen-all"
                    onClick={() =>
                      toggleSpeech(
                        currentResult.lines.map((l) => l.tamilText).join('. '),
                        '__all__'
                      )
                    }
                    className={`btn btn-ghost btn-sm ${playingId === '__all__' ? 'bg-primary-soft text-primary' : ''}`}
                    title="Read the whole document aloud"
                  >
                    {playingId === '__all__' ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{playingId === '__all__' ? 'நிறுத்து' : 'கேள்'}</span>
                  </button>
                  <button onClick={handleCopyText} className="btn btn-ghost btn-sm">
                    {copiedNotification ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedNotification ? 'நகலெடுக்கப்பட்டது' : 'நகலெடு'}</span>
                  </button>
                  <button onClick={handleShareText} className="btn btn-ghost btn-sm" title="Share extracted Unicode text">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>பகிர்</span>
                  </button>
                  <button onClick={handleDownloadTxt} className="btn btn-ghost btn-sm">
                    <FileText className="w-3.5 h-3.5" />
                    <span className="font-mono">.txt</span>
                  </button>
                </div>
              </div>

              {/* Quick Filter for long documents / school lists */}
              {currentResult.lines.length > 6 && (
                <div className="relative">
                  <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={outputSearchQuery}
                    onChange={(e) => setOutputSearchQuery(e.target.value)}
                    placeholder="வரிகளைத் தேடு (Filter text, school name, ref no...)"
                    className="input pl-10 py-2"
                  />
                </div>
              )}

              <GrammarCheckPanel
                id="grammar-document"
                issues={docIssues}
                onAccept={(i) => acceptDocIssues([i as LineIssue])}
                onAcceptAll={(list) => acceptDocIssues(list as LineIssue[])}
              />
              {layoutLost && (
                <p className="tamil text-[11px] text-muted -mt-1">
                  ஒரு திருத்தத்தை PDF வடிவத்தில் பொருத்த முடியவில்லை; Word கோப்பு எளிய வடிவில் உருவாகும். · Exact PDF layout is off after this edit.
                </p>
              )}

              {/* Converted Unicode Text Lines Area */}
              <div className="flex-1 max-h-[460px] overflow-y-auto -mx-2 px-2">
                {currentResult.lines
                  .filter((line) =>
                    !outputSearchQuery.trim()
                      ? true
                      : line.tamilText.toLowerCase().includes(outputSearchQuery.trim().toLowerCase())
                  )
                  .map((line, idx) => {
                    const isBlank = !line.tamilText.trim() && editingLineId !== line.id;
                    if (isBlank) {
                      // Keep blank lines as a quiet spacer (data untouched).
                      return <div key={line.id || `line-${idx}`} aria-hidden="true" className="h-2" />;
                    }
                    const typeLabel = LINE_TYPE_LABEL[line.type];
                    return (
                      <div
                        key={line.id || `line-${idx}`}
                        className="group relative flex gap-3 px-2 py-2.5 rounded-xl hover:bg-ink/[0.03] transition-colors border-b border-line/70 last:border-b-0"
                      >
                        <span className="hidden sm:block w-6 shrink-0 text-right font-mono text-[11px] text-muted pt-1 select-none">
                          {line.lineNumber || idx + 1}
                        </span>
                        {editingLineId === line.id ? (
                          <div className="flex-1 space-y-2">
                            <textarea
                              rows={2}
                              value={lineEditText}
                              onChange={(e) => setLineEditText(e.target.value)}
                              className="input tamil text-sm leading-relaxed border-primary"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => setEditingLineId(null)} className="btn btn-ghost btn-sm">
                                ரத்து
                              </button>
                              <button onClick={() => handleSaveLine(line.id)} className="btn btn-success btn-sm">
                                <Check className="w-3.5 h-3.5" />
                                சேமி
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex-1 min-w-0">
                            <div className="float-right ml-2 -mt-0.5 flex items-start gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <button
                                onClick={() => toggleSpeech(line.tamilText, line.id)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors hover:bg-ink/5 ${
                                  playingId === line.id ? 'text-primary bg-primary-soft sm:opacity-100' : 'text-muted hover:text-primary'
                                }`}
                                title={playingId === line.id ? 'நிறுத்து (Stop)' : 'கேள் (Listen)'}
                              >
                                {playingId === line.id ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-4 h-4" />}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingLineId(line.id);
                                  setLineEditText(line.tamilText);
                                }}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-primary hover:bg-ink/5 cursor-pointer transition-colors"
                                title="திருத்து (Edit line)"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteLine(line.id)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-danger hover:bg-danger-soft cursor-pointer transition-colors"
                                title="நீக்கு (Delete line)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                              {typeLabel && (
                                <span className="chip-muted text-[10px] py-0 mb-1">{typeLabel}</span>
                              )}
                              <p
                                className={`tamil text-[15px] leading-relaxed text-ink break-words ${
                                  line.type === 'HEADER' ? 'font-semibold' : ''
                                } ${line.type === 'SIGNATURE' ? 'text-ink-2' : ''}`}
                              >
                                {line.tamilText}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>

              {/* Table Extracted Preview (all detected spreadsheet tables) */}
              {previewTables.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-success-soft text-success flex items-center justify-center">
                      <TableIcon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-ink">கண்டறியப்பட்ட அட்டவணைகள்</h3>
                    <span className="chip-muted font-mono">{previewTables.length}</span>
                  </div>
                  {previewTables.map((tbl, tIdx) => {
                    const tableKey = tbl.id || String(tIdx);
                    const isExpanded = Boolean(expandedTables[tableKey]);
                    const visibleRows = isExpanded ? tbl.rows : tbl.rows.slice(0, 12);
                    return (
                      <div key={tableKey} className="space-y-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="truncate font-semibold text-ink-2 tamil">
                            {tbl.caption || `அட்டவணை ${tIdx + 1}`}
                          </span>
                          <span className="text-muted shrink-0">
                            <span className="font-mono">{visibleRows.length} / {tbl.rows.length}</span> வரிகள்
                          </span>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-line">
                          <table className="w-full text-sm text-left border-collapse">
                            <thead>
                              <tr className="bg-surface-2">
                                {tbl.headers.map((h, i) => (
                                  <th
                                    key={i}
                                    className="px-3 py-2.5 text-xs font-semibold text-ink-2 tamil whitespace-nowrap border-b border-line-strong"
                                  >
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {visibleRows.map((r, ri) => (
                                <tr
                                  key={ri}
                                  className="border-b border-line last:border-b-0 even:bg-surface-2/60 hover:bg-primary-soft/50 transition-colors"
                                >
                                  {r.map((c, ci) => (
                                    <td key={ci} className="px-3 py-2 text-ink tamil align-top">
                                      {c}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {tbl.rows.length > 12 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTables((prev) => ({
                                ...prev,
                                [tableKey]: !prev[tableKey]
                              }))
                            }
                            className="btn btn-ghost btn-sm text-primary"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>சுருக்கு</span>
                                <span className="font-normal text-muted">Show first 12 rows</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>அனைத்து {tbl.rows.length} வரிசைகளையும் காண்க</span>
                                <span className="font-normal text-muted">Show all</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Quick Status */}
              <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>வெளியீட்டு எழுத்துரு: TAU-Marutham (மருதம்)</span>
                <span className="text-success font-medium flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  ஒருங்குறி மாற்றம் நிறைவுற்றது
                </span>
              </div>
            </div>
          ) : (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-1">
                {workflowMode === 'pdf_excel' ? <FileSpreadsheet className="w-7 h-7" /> : <FileText className="w-7 h-7" />}
              </div>
              <h3 className="text-ink font-semibold">
                வெளியீடு காத்திருக்கிறது <span className="text-muted font-normal text-sm">Awaiting output</span>
              </h3>
              <p className="text-muted text-sm max-w-sm leading-relaxed">
                இடதுபுறம் உள்ள பகுதியில் ஆவணத்தை பதிவேற்றி அல்லது கேமரா மூலம் படம்பிடித்து மாற்றவும். தூய ஒருங்குறி DOCX வடிவில் உடனடியாக பதிவிறக்கலாம்.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                <span className="chip-muted">Word .docx</span>
                <span className="chip-muted">Excel .xlsx</span>
                <span className="chip-muted">Unicode .txt</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
