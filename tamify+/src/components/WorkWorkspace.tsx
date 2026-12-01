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
  ChevronUp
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
import { SAMPLE_DOCUMENTS } from '../lib/sampleDocuments';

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
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [lineEditText, setLineEditText] = useState<string>('');
  const [outputSearchQuery, setOutputSearchQuery] = useState<string>('');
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
      <div className="bg-[#12141A] border border-white/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {workflowMode === 'pdf_excel' ? (
            <FileSpreadsheet className="w-5 h-5 text-[#34D399] shrink-0" />
          ) : (
            <FileText className="w-5 h-5 text-[#FFB800] shrink-0" />
          )}
          <div>
            <h2 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider">
              {workflowMode === 'pdf_excel'
                ? 'PDF / அட்டவணை → Excel (.xlsx) மாற்றி'
                : 'PDF / படம் → Word (.docx • TAU-Marutham) மாற்றி'}
            </h2>
            <p className="text-[11px] text-gray-400">
              {workflowMode === 'pdf_excel'
                ? 'Digital PDF அட்டவணைகள் ஒரே Excel தாளில் (Single Header, காலி வரி இன்றி) .xlsx ஆக மாறும்; ஸ்கேன் படத்திற்கு Gemini Key தேவை.'
                : 'Digital PDF & BAMINI/TSCII உரை ஆஃப்லைனில் TAU-Marutham .docx ஆக மாறும்; ஸ்கேன் படத்திற்கு Gemini Key தேவை.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleLoadQuickSample('sample-tn-go-1986')}
            disabled={isProcessing}
            className="text-[11px] font-mono px-2.5 py-1 bg-white/5 hover:bg-white/15 border border-white/15 text-[#FFB800] cursor-pointer"
          >
            + மாதிரி அரசாணை / Table
          </button>
          <button
            onClick={() => handleLoadQuickSample('sample-bamini-legacy')}
            disabled={isProcessing}
            className="text-[11px] font-mono px-2.5 py-1 bg-white/5 hover:bg-white/15 border border-white/15 text-[#00FF66] cursor-pointer"
          >
            + மாதிரி BAMINI
          </button>
        </div>
      </div>

      {/* Error Alert Banner if OCR engine encounters high demand or failure */}
      {errorMessage && (
        <div className="bg-red-500/10 border border-red-500/30 p-4 rounded-none flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-200">{errorMessage}</p>
              <p className="text-xs text-red-300/80 mt-0.5">
                Digital PDF-கள் கீ இல்லாமல் ஆஃப்லைனில் இயங்கும்; ஸ்கேன் செய்யப்பட்ட PDF/புகைப்படத்திற்கு அமைப்புகளில் Gemini API Key-ஐ சேர்க்கவும்.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
            {onOpenSettings && errorMessage.includes('MISSING_GEMINI_KEY') && (
              <button
                onClick={onOpenSettings}
                className="px-3.5 py-1.5 bg-[#FFB800] hover:bg-[#ffc633] text-black text-xs font-black uppercase transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set OCR Key</span>
              </button>
            )}
            <button
              onClick={handleConvert}
              disabled={isProcessing}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
              <span>மீண்டும் முயற்சி (Retry)</span>
            </button>
            {onClearError && (
              <button
                onClick={onClearError}
                className="px-2.5 py-1.5 text-xs text-gray-400 hover:text-white cursor-pointer"
              >
                தவிர்
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Dual Workspace: Work Input (Left) & Work Output (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* ========================================================================= */}
        {/* 1. WORK INPUT (பணி உள்ளீடு) */}
        {/* ========================================================================= */}
        <div className="bg-[#12141A] border border-white/10 p-6 flex flex-col justify-between min-h-[580px] shadow-xl">
          <div className="space-y-5">
            {/* Input Header & Mode Selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#FFB800]"></span>
                  <span>பணி உள்ளீடு (WORK INPUT)</span>
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  கோப்பு பதிவேற்றம் அல்லது கேமரா மூலம் ஸ்கேன் செய்க
                </p>
              </div>

              {/* Mode Switcher */}
              <div className="flex bg-[#0A0B0E] p-1 border border-white/10">
                <button
                  id="tab-input-upload"
                  onClick={() => setInputMode('upload')}
                  className={`px-3 py-1.5 text-xs font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer ${
                    inputMode === 'upload'
                      ? 'bg-white/10 text-white border border-[#FFB800]/50'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5 text-[#FFB800]" />
                  <span>பதிவேற்றம்</span>
                </button>

                <button
                  id="tab-input-camera"
                  onClick={() => {
                    setInputMode('camera');
                    startCamera();
                  }}
                  className={`px-3 py-1.5 text-xs font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer ${
                    inputMode === 'camera'
                      ? 'bg-white/10 text-white border border-[#00FF66]/50'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-[#00FF66]" />
                  <span>கேமரா</span>
                </button>

                <button
                  id="tab-input-paste"
                  onClick={() => setInputMode('paste')}
                  className={`px-3 py-1.5 text-xs font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer ${
                    inputMode === 'paste'
                      ? 'bg-white/10 text-white border border-[#FFB800]/50'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 text-[#FFB800]" />
                  <span>உரை</span>
                </button>
              </div>
            </div>

            {/* Input Content Area */}
            {/* Mode A: File Upload */}
            {inputMode === 'upload' && (
              <div className="space-y-4">
                <div
                  id="dropzone-file-upload"
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-white/20 hover:border-[#FFB800] bg-[#0A0B0E] p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center min-h-[220px] group"
                >
                  <div className="w-12 h-12 bg-white/5 group-hover:bg-[#FFB800]/10 text-gray-400 group-hover:text-[#FFB800] flex items-center justify-center rounded-lg border border-white/10 mb-3 transition-colors">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-bold text-white uppercase group-hover:text-[#FFB800]">
                    {uploadedFile?.name ? uploadedFile.name : 'கோப்பை இங்கே பதிவேற்றவும் (DROP FILE)'}
                  </h3>
                  <p className="text-xs text-gray-400 mt-1 font-mono">
                    PNG, JPG, PDF, Scanned TIFF அல்லது Text கோப்பு
                  </p>
                </div>

                {uploadedFile && (uploadedFile.preview || uploadedFile.rawText) && (
                  <div className="bg-[#0A0B0E] p-3 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {uploadedFile.mimeType === 'application/pdf' ? (
                        <div className="w-11 h-11 bg-red-600/20 border border-red-500/40 rounded flex items-center justify-center text-red-400 font-mono text-[10px] font-black shrink-0">
                          PDF
                        </div>
                      ) : uploadedFile.preview ? (
                        <img
                          src={uploadedFile.preview}
                          alt="Preview"
                          className="w-11 h-11 object-cover border border-white/20 rounded shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 bg-blue-600/20 border border-blue-500/40 rounded flex items-center justify-center text-blue-300 font-mono text-[10px] font-black shrink-0">
                          TXT
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate max-w-[180px] sm:max-w-xs">{uploadedFile.name}</p>
                        <p className="text-[10px] text-[#00FF66] font-mono">ஆவணம் தயார் (Ready)</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={handleConvert}
                        disabled={isProcessing}
                        className="bg-[#FFB800] hover:bg-[#ffc833] text-black text-xs font-black uppercase px-3 py-1.5 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isProcessing ? 'செயலாக்கம்...' : 'மாற்றுக'}</span>
                      </button>
                      <button
                        onClick={() => setUploadedFile(null)}
                        className="text-xs text-rose-400 hover:text-rose-300 px-2 py-1 cursor-pointer"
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
                  <div className="relative bg-black border border-white/20 overflow-hidden aspect-video flex items-center justify-center">
                    <video ref={videoRef} className="w-full h-full object-cover" autoPlay playsInline muted />
                    <div className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-3 px-4">
                      <button
                        id="btn-capture-photo"
                        onClick={capturePhoto}
                        className="bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-6 py-2.5 text-xs uppercase tracking-wider flex items-center gap-2 shadow-xl cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>புகைப்படம் எடு (CAPTURE PHOTO)</span>
                      </button>
                      <button
                        onClick={stopCamera}
                        className="bg-black/80 hover:bg-black text-white px-4 py-2.5 text-xs uppercase border border-white/20 cursor-pointer"
                      >
                        நிறுத்து
                      </button>
                    </div>
                  </div>
                ) : uploadedFile?.preview ? (
                  <div className="bg-[#0A0B0E] p-4 border border-white/10 space-y-3 text-center">
                    <img
                      src={uploadedFile.preview}
                      alt="Captured document"
                      className="max-h-56 mx-auto object-contain border border-white/20"
                    />
                    <div className="flex items-center justify-center gap-3">
                      <button
                        onClick={startCamera}
                        className="bg-white/10 hover:bg-white/20 text-white text-xs px-3 py-1.5 uppercase font-bold border border-white/20 flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>மீண்டும் புகைப்படம் எடு</span>
                      </button>
                      <button
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="bg-white/10 hover:bg-white/20 text-[#00FF66] text-xs px-3 py-1.5 uppercase font-bold border border-white/20 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>நேரடி கேமரா</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#0A0B0E] p-8 border border-white/10 text-center space-y-4">
                    <div className="w-12 h-12 rounded-full bg-[#00FF66]/10 border border-[#00FF66] mx-auto flex items-center justify-center text-[#00FF66]">
                      <Camera className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase">கேமரா மூலம் ஆவணத்தை ஸ்கேன் செய்க</h3>
                      <p className="text-xs text-gray-400 mt-1">நேரடி வீடியோ அல்லது மொபைல் கேமரா மூலம் படம்பிடிக்கலாம்</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        id="btn-start-camera-stream"
                        onClick={startCamera}
                        className="bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-5 py-2.5 text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>லைவ் கேமரா தொடங்கு</span>
                      </button>
                      <button
                        id="btn-native-camera-capture"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="bg-white/10 hover:bg-white/20 text-white font-bold px-4 py-2.5 text-xs uppercase border border-white/20 cursor-pointer"
                      >
                        நேரடி படம் (Direct Photo)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mode C: Paste Text */}
            {inputMode === 'paste' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-gray-400 font-mono">
                  <span>பாமினி / TSCII / TAM உரை:</span>
                  <span>{pastedText.length} எழுத்துக்கள்</span>
                </div>
                <textarea
                  id="textarea-work-paste"
                  rows={8}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="e.g. md;ghd jkpœ kf;fs;... (Bamini) அல்லது தட்டச்சு உரை..."
                  className="w-full bg-[#0A0B0E] border border-white/10 focus:border-[#FFB800] p-3 text-xs font-mono text-gray-200 outline-none resize-none leading-relaxed"
                />
              </div>
            )}

            {/* Encoding Selector */}
            <div className="pt-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5 font-mono">
                எழுத்துரு வகை (Encoding Format):
              </label>
              <select
                id="select-work-encoding"
                value={selectedEncoding}
                onChange={(e) => setSelectedEncoding(e.target.value as EncodingType)}
                className="w-full bg-[#0A0B0E] border border-white/20 focus:border-[#FFB800] px-3 py-2 text-xs text-white outline-none"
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
          <div className="pt-6 border-t border-white/10 mt-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              onClick={onSwitchToBatch}
              className="text-xs text-gray-400 hover:text-white font-mono uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <span>தொகுதி முறைக்கு மாறுக (Batch Mode) →</span>
            </button>

            <button
              id="btn-work-convert"
              disabled={isProcessing || !hasValidInput}
              onClick={handleConvert}
              className={`w-full sm:w-auto px-6 py-3 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isProcessing
                  ? 'bg-white/10 text-gray-500 cursor-not-allowed'
                  : hasValidInput
                  ? 'bg-[#FFB800] hover:bg-[#ffc833] text-black shadow-lg shadow-[#FFB800]/20'
                  : 'bg-white/10 text-gray-400 cursor-not-allowed'
              }`}
            >
              {isProcessing ? (
                <>
                  <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
                  <span>செயலாக்கப்படுகிறது...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>மாற்றுக (CONVERT)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 2. WORK OUTPUT (பணி வெளியீடு) */}
        {/* ========================================================================= */}
        <div
          ref={outputSectionRef}
          className="bg-[#12141A] border border-white/10 p-6 flex flex-col justify-between min-h-[580px] shadow-xl"
        >
          {currentResult ? (
            <div className="space-y-5 flex-1 flex flex-col">
              {/* Output Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#00FF66]"></span>
                    <h2 className="text-sm font-black text-white uppercase tracking-wider">
                      பணி வெளியீடு (WORK OUTPUT)
                    </h2>
                    <span className="text-[10px] font-mono text-[#00FF66] bg-[#00FF66]/10 px-2 py-0.5 border border-[#00FF66]/30">
                      {workflowMode === 'pdf_excel' ? 'EXCEL .XLSX READY' : 'TAU-MARUTHAM UNICODE'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5 font-mono">
                    {currentResult.lines.length} வரிகள் • {previewTables.length} அட்டவணைகள் •{' '}
                    {Math.round((currentResult.overallConfidence || 0.92) * 100)}% துல்லியம்
                    {currentResult.provenance?.selectedGeminiModel
                      ? ` • ${currentResult.provenance.selectedGeminiModel}`
                      : currentResult.processingMethod === 'DETERMINISTIC_ONLY'
                      ? ' • Offline'
                      : ''}
                  </p>
                </div>

                {/* Primary Output Actions: DOCX, Excel (.xlsx), Return Letter */}
                <div className="flex flex-wrap items-center gap-2">
                  {workflowMode === 'pdf_excel' ? (
                    <>
                      <button
                        id="btn-work-download-xlsx"
                        disabled={isDownloadingXlsx}
                        onClick={handleDownloadXlsx}
                        className="bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-3.5 py-2 text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-lg"
                        title="Export Consolidated Single-Sheet Excel (.xlsx)"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>{isDownloadingXlsx ? 'உருவாகிறது...' : 'EXCEL (.XLSX)'}</span>
                      </button>

                      <button
                        id="btn-work-download-docx"
                        disabled={isDownloadingDocx}
                        onClick={handleDownloadDocx}
                        className="bg-[#10B981]/15 hover:bg-[#10B981] text-[#34D399] hover:text-black border border-[#10B981]/40 font-black px-3 py-2 text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                        title="Download formatted DOCX with TAU-Marutham font"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isDownloadingDocx ? '...' : 'WORD (.DOCX)'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        id="btn-work-download-docx"
                        disabled={isDownloadingDocx}
                        onClick={handleDownloadDocx}
                        className="bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-3.5 py-2 text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-lg"
                        title="Download formatted DOCX with TAU-Marutham font"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isDownloadingDocx ? 'உருவாகிறது...' : 'WORD (.DOCX)'}</span>
                      </button>

                      <button
                        id="btn-work-download-xlsx"
                        disabled={isDownloadingXlsx}
                        onClick={handleDownloadXlsx}
                        className="bg-[#10B981]/20 hover:bg-[#10B981] text-[#34D399] hover:text-black border border-[#10B981]/40 font-black px-3 py-2 text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                        title="Export Consolidated Single-Sheet Excel (.xlsx)"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>{isDownloadingXlsx ? '...' : 'EXCEL (.XLSX)'}</span>
                      </button>
                    </>
                  )}

                  <button
                    id="btn-work-reply-letter"
                    onClick={onOpenReplyModal}
                    className="bg-[#FFB800] hover:bg-[#ffc633] text-black font-black px-3 py-2 text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                    title="Open Return / Reply Letter Studio with this document"
                  >
                    <MailCheck className="w-3.5 h-3.5" />
                    <span>பதில் கடிதம்</span>
                  </button>

                  <button
                    id="btn-work-docx-options"
                    onClick={onOpenDocxModal}
                    className="bg-[#0A0B0E] hover:bg-white/10 text-gray-300 hover:text-white p-2 border border-white/10 cursor-pointer"
                    title="DOCX Layout & TAU-Marutham Options"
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
                <div className="bg-[#0A0B0E] border border-white/10 p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-gray-300">
                    {currentResult.metadata.orderNumber && (
                      <span>
                        <strong className="text-[#FFB800]">ந.க.எண்:</strong>{' '}
                        {currentResult.metadata.orderNumber}
                      </span>
                    )}
                    {currentResult.metadata.dateStr && (
                      <span>
                        <strong className="text-[#FFB800]">நாள்:</strong>{' '}
                        {currentResult.metadata.dateStr}
                      </span>
                    )}
                  </div>
                  {currentResult.metadata.subject && (
                    <p className="text-[11px] text-gray-200 leading-snug">
                      <strong className="text-[#FFB800]">பொருள்:</strong>{' '}
                      {currentResult.metadata.subject}
                    </p>
                  )}
                  {currentResult.metadata.reference && (
                    <p className="text-[11px] text-gray-300 leading-snug">
                      <strong className="text-[#FFB800]">பார்வை:</strong>{' '}
                      {currentResult.metadata.reference}
                    </p>
                  )}
                </div>
              )}

              {/* Utility Sub-actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-gray-400 bg-[#0A0B0E] p-2 border border-white/5">
                <span className="text-[11px]">எழுத்துரு: TAU-Marutham (மருதம்)</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyText}
                    className="hover:text-white flex items-center gap-1 cursor-pointer px-2 py-1 hover:bg-white/5"
                  >
                    {copiedNotification ? <Check className="w-3.5 h-3.5 text-[#00FF66]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedNotification ? 'நகலெடுக்கப்பட்டது' : 'நகலெடு'}</span>
                  </button>
                  <span>•</span>
                  <button
                    onClick={handleShareText}
                    className="hover:text-white flex items-center gap-1 cursor-pointer px-2 py-1 hover:bg-white/5"
                    title="Share extracted Unicode text"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>பகிர்</span>
                  </button>
                  <span>•</span>
                  <button
                    onClick={handleDownloadTxt}
                    className="hover:text-white flex items-center gap-1 cursor-pointer px-2 py-1 hover:bg-white/5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>.TXT</span>
                  </button>
                </div>
              </div>

              {/* Quick Filter for long documents / school lists */}
              {currentResult.lines.length > 6 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={outputSearchQuery}
                    onChange={(e) => setOutputSearchQuery(e.target.value)}
                    placeholder="வரிகளைத் தேடு (Filter text, school name, ref no...)"
                    className="w-full bg-[#0A0B0E] border border-white/10 focus:border-[#FFB800] pl-8 pr-3 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              )}

              {/* Converted Unicode Text Lines Area */}
              <div className="flex-1 max-h-[380px] overflow-y-auto space-y-2 pr-1">
                {currentResult.lines
                  .filter((line) =>
                    !outputSearchQuery.trim()
                      ? true
                      : line.tamilText.toLowerCase().includes(outputSearchQuery.trim().toLowerCase())
                  )
                  .map((line, idx) => (
                  <div
                    key={line.id || `line-${idx}`}
                    className="group bg-[#0A0B0E] hover:bg-black/60 p-3 border border-white/5 hover:border-white/20 transition-colors"
                  >
                    {editingLineId === line.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={lineEditText}
                          onChange={(e) => setLineEditText(e.target.value)}
                          className="w-full bg-[#12141A] border border-[#FFB800] p-2 text-xs text-white font-sans outline-none leading-relaxed"
                        />
                        <div className="flex items-center justify-end gap-2 text-xs">
                          <button
                            onClick={() => setEditingLineId(null)}
                            className="px-2.5 py-1 text-gray-400 hover:text-white uppercase font-mono"
                          >
                            ரத்து
                          </button>
                          <button
                            onClick={() => handleSaveLine(line.id)}
                            className="bg-[#00FF66] text-black font-bold px-3 py-1 uppercase"
                          >
                            சேமி
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="text-xs sm:text-sm text-gray-200 font-sans leading-relaxed flex-1">
                          {line.tamilText}
                        </div>
                        <div className="opacity-85 sm:opacity-0 sm:group-hover:opacity-100 flex items-center gap-1 transition-opacity shrink-0">
                          <button
                            onClick={() => {
                              setEditingLineId(line.id);
                              setLineEditText(line.tamilText);
                            }}
                            className="p-1 hover:text-[#FFB800] text-gray-400 cursor-pointer"
                            title="திருத்து (Edit line)"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteLine(line.id)}
                            className="p-1 hover:text-rose-400 text-gray-400 cursor-pointer"
                            title="நீக்கு (Delete line)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* Table Extracted Preview (all detected spreadsheet tables) */}
                {previewTables.length > 0 && (
                  <div className="bg-[#0A0B0E] p-3 border border-white/10 space-y-3 mt-3">
                    <div className="flex items-center justify-between gap-1.5 text-xs font-mono text-[#FFB800]">
                      <span className="flex items-center gap-1.5">
                        <TableIcon className="w-3.5 h-3.5" />
                        <span>கண்டறியப்பட்ட அட்டவணைகள் ({previewTables.length}):</span>
                      </span>
                    </div>
                    {previewTables.map((tbl, tIdx) => {
                      const tableKey = tbl.id || String(tIdx);
                      const isExpanded = Boolean(expandedTables[tableKey]);
                      const visibleRows = isExpanded ? tbl.rows : tbl.rows.slice(0, 12);
                      return (
                        <div key={tableKey} className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-mono text-gray-300">
                            <span className="truncate font-bold text-white">
                              {tbl.caption || `அட்டவணை ${tIdx + 1}`}
                            </span>
                            <span className="text-gray-400 shrink-0">
                              {visibleRows.length} / {tbl.rows.length} வரிகள்
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse border border-white/10">
                              <thead>
                                <tr className="bg-white/5 text-gray-300">
                                  {tbl.headers.map((h, i) => (
                                    <th key={i} className="p-2 border border-white/10 font-bold">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {visibleRows.map((r, ri) => (
                                  <tr key={ri} className="border-b border-white/5 hover:bg-white/5">
                                    {r.map((c, ci) => (
                                      <td key={ci} className="p-2 border border-white/10 text-gray-200">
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
                              className="text-[11px] font-mono text-[#FFB800] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="w-3.5 h-3.5" />
                                  <span>சுருக்கு (Show first 12 rows)</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  <span>அனைத்து {tbl.rows.length} வரிசைகளையும் காண்க (Show all rows)</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bottom Quick Status */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-gray-400">
                <span>வெளியீட்டு எழுத்துரு: TAU-Marutham (மருதம்)</span>
                <span className="text-[#00FF66]">ஒருங்குறி மாற்றம் நிறைவுற்றது</span>
              </div>
            </div>
          ) : (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400 space-y-3">
              <div className="w-14 h-14 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-gray-500">
                <FileText className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-white uppercase">வெளியீடு காத்திருக்கிறது (Awaiting Output)</h3>
              <p className="text-xs text-gray-400 max-w-sm">
                இடதுபுறம் உள்ள பகுதியில் ஆவணத்தை பதிவேற்றி அல்லது கேமரா மூலம் படம்பிடித்து மாற்றவும். தூய ஒருங்குறி DOCX வடிவில் உடனடியாக பதிவிறக்கலாம்.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
