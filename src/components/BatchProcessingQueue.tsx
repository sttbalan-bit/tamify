import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  FileText,
  Download,
  CheckCircle2,
  AlertCircle,
  Clock,
  Trash2,
  Play,
  Eye,
  FolderArchive,
  FileSpreadsheet,
  Check,
  Sparkles
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  BatchQueueItem,
  BatchProcessSettings,
  BatchZipExportConfig,
  OCRProcessResult
} from '../types';
import { exportBatchToZip } from '../lib/batchZipExporter';
import { generateTamilDocxBlob } from '../lib/docxGenerator';
import { generateTamilXlsxBlob } from '../lib/excelGenerator';
import { downloadBlobSafely, buildExportFilename } from '../lib/androidBridge';
import { SavedFileBanner } from './SavedFileBanner';

interface BatchProcessingQueueProps {
  queue: BatchQueueItem[];
  setQueue: React.Dispatch<React.SetStateAction<BatchQueueItem[]>>;
  isProcessingBatch: boolean;
  onStartBatch: (settings: BatchProcessSettings) => void;
  onPauseBatch: () => void;
  onInspectDocument: (result: OCRProcessResult) => void;
}

export const BatchProcessingQueue: React.FC<BatchProcessingQueueProps> = ({
  queue,
  setQueue,
  isProcessingBatch,
  onStartBatch,
  onPauseBatch,
  onInspectDocument
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  // Metrics
  const totalCount = queue.length;
  const completedCount = queue.filter((i) => i.status === 'COMPLETED').length;
  const queuedCount = queue.filter((i) => i.status === 'QUEUED').length;
  const failedCount = queue.filter((i) => i.status === 'FAILED').length;

  // Handle Multi-file upload
  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const newItems: BatchQueueItem[] = [];
    const filesArray = Array.from(files);

    filesArray.forEach((file, index) => {
      const id = `item-${Date.now()}-${index}`;
      const nameLower = file.name.toLowerCase();
      const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|tiff|avif)$/i.test(nameLower);
      const isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');

      const newItem: BatchQueueItem = {
        id,
        name: file.name,
        fileSizeBytes: file.size,
        mimeType: isPdf ? 'application/pdf' : file.type || (isImage ? 'image/jpeg' : 'text/plain'),
        fileObject: file,
        sourceType: isImage ? 'IMAGE' : isPdf ? 'PDF' : 'TEXT',
        status: 'QUEUED',
        progress: 0,
        selectedEncoding: 'AUTO_DETECT',
        userHint: file.name,
        selectedForExport: true,
        addedAt: Date.now()
      };

      if (isImage || isPdf) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const base64 = e.target?.result as string;
          setQueue((prev) =>
            prev.map((q) => (q.id === id ? { ...q, imageBase64: base64, previewUrl: base64 } : q))
          );
        };
        reader.readAsDataURL(file);
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          const text = e.target?.result as string;
          setQueue((prev) =>
            prev.map((q) => (q.id === id ? { ...q, rawText: text } : q))
          );
        };
        reader.readAsText(file);
      }

      newItems.push(newItem);
    });

    setQueue((prev) => [...prev, ...newItems]);
  };

  // Remove single item
  const handleRemoveItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  // Clear all
  const handleClearAll = () => {
    if (isProcessingBatch) return;
    setQueue([]);
  };

  // Single file instant DOCX download
  const handleDownloadSingleDocx = async (item: BatchQueueItem) => {
    if (!item.result) return;
    try {
      const blob = await generateTamilDocxBlob(item.result, {
        documentTitle: item.result.metadata?.documentTitle || item.name,
        fontFamily: 'TAU-Marutham',
        fontSize: 12,
        includeHeaderLetterhead: false,
        includeDocumentMetadata: false,
        tableBorderColor: 'CBD5E0',
        lineSpacing: 1.15,
        pageOrientation: 'portrait',
        includePronunciationAppendix: false,
        includeConfidenceSummary: false
      });

      const filename = buildExportFilename(item.name.replace(/\.[^/.]+$/, ''), '_TAU_Marutham.docx');
      await downloadBlobSafely(blob, filename);
    } catch (e) {
      console.error('Failed to download single docx:', e);
    }
  };

  // Single file instant Excel (.xlsx) download
  const handleDownloadSingleXlsx = async (item: BatchQueueItem) => {
    if (!item.result) return;
    try {
      const blob = await generateTamilXlsxBlob(item.result);
      const filename = buildExportFilename(item.name.replace(/\.[^/.]+$/, ''), '_Tables.xlsx');
      await downloadBlobSafely(blob, filename);
    } catch (e) {
      console.error('Failed to download single xlsx:', e);
    }
  };

  // Export full batch as ZIP
  const handleExportZip = async () => {
    if (completedCount === 0) return;
    try {
      setIsExportingZip(true);
      const exportResult = await exportBatchToZip(
        queue,
        {
          zipFileName: `Tamil_Unicode_DOCX_Batch_TAU_Marutham_${new Date().toISOString().slice(0, 10)}`,
          fontFamily: 'TAU-Marutham',
          fontSize: 12,
          includeLetterhead: true,
          includeMetadataBox: true,
          includeAppendix: false,
          includeTextFiles: true,
          includeJsonReports: false,
          includeBatchManifest: true
        }
      );

      await downloadBlobSafely(exportResult.blob, exportResult.filename);

      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
    } catch (err: any) {
      console.error('Batch ZIP export error:', err);
      alert('ZIP export failed.');
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Persistent Saved Output File Locator Banner */}
      <SavedFileBanner />

      {/* Hidden Multi-file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.txt"
        onChange={(e) => handleFilesSelected(e.target.files)}
        className="hidden"
        id="batch-file-input"
      />

      {/* Batch Header Card */}
      <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-overlay/10">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-strong uppercase tracking-wide flex items-center gap-2">
              <FolderArchive className="w-5 h-5 text-success" />
              <span>தொகுதி செயலாக்கம் (BATCH PROCESSING)</span>
            </h1>
            <p className="text-xs text-muted mt-1">
              பல ஆவணங்களை ஒரே நேரத்தில் பதிவேற்றி, தூய ஒருங்குறி TAU-Marutham DOCX ஆக மாற்றி ZIP கோப்பாக பதிவிறக்குக.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {isProcessingBatch ? (
              <button
                id="btn-pause-batch"
                onClick={onPauseBatch}
                className="bg-amber-500/20 text-accent border border-brand/50 px-4 py-2 text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 animate-spin" />
                <span>நிறுத்து (PAUSE)</span>
              </button>
            ) : (
              <button
                id="btn-start-batch"
                disabled={queuedCount === 0 && failedCount === 0}
                onClick={() =>
                  onStartBatch({
                    concurrency: 2,
                    defaultEncoding: 'AUTO_DETECT',
                    defaultUserHint: '',
                    autoStartOnDrop: false
                  })
                }
                className={`px-5 py-2 text-xs font-extrabold uppercase tracking-wide flex items-center gap-2 transition-all cursor-pointer ${
                  queuedCount === 0 && failedCount === 0
                    ? 'bg-overlay/10 text-subtle cursor-not-allowed'
                    : 'bg-brand hover:bg-brand-hover text-black shadow-md'
                }`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>செயலாக்குக ({queuedCount + failedCount})</span>
              </button>
            )}

            <button
              id="btn-export-zip"
              disabled={completedCount === 0 || isExportingZip}
              onClick={handleExportZip}
              className={`px-5 py-2 text-xs font-extrabold uppercase tracking-wide flex items-center gap-2 transition-all cursor-pointer ${
                completedCount === 0
                  ? 'bg-overlay/10 text-subtle cursor-not-allowed'
                  : 'bg-ok hover:bg-ok-hover text-black shadow-md'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingZip ? 'உருவாகிறது...' : `ZIP பதிவிறக்கு (${completedCount})`}</span>
            </button>
          </div>
        </div>

        {/* Upload Zone */}
        <div className="pt-6 space-y-4">
          <div
            id="batch-dropzone"
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-overlay/20 hover:border-ok bg-ink-950 p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center group"
          >
            <div className="w-12 h-12 bg-overlay/5 group-hover:bg-ok/10 text-muted group-hover:text-success flex items-center justify-center rounded-lg border border-overlay/10 mb-3 transition-colors">
              <UploadCloud className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-strong uppercase group-hover:text-success">
              பல கோப்புகளை இங்கே பதிவேற்றவும் (DROP MULTIPLE FILES)
            </h3>
            <p className="text-xs text-muted mt-1 font-mono">
              ஒரே நேரத்தில் பல படங்கள் (PNG/JPG), PDFகள் அல்லது Text கோப்புகளைத் தேர்ந்தெடுக்கலாம்
            </p>
          </div>

          {/* Queue Summary Header */}
          {totalCount > 0 && (
            <div className="flex items-center justify-between text-xs font-mono text-muted pt-2">
              <div className="flex items-center gap-3">
                <span>மொத்தம்: {totalCount}</span>
                <span>•</span>
                <span className="text-success">நிறைவுற்றவை: {completedCount}</span>
                <span>•</span>
                <span className="text-accent">வரிசையில்: {queuedCount}</span>
              </div>
              <button
                onClick={handleClearAll}
                className="text-muted hover:text-rose-400 cursor-pointer"
              >
                வரிசையை அழி (Clear All)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Queue Items List */}
      {queue.length > 0 && (
        <div className="bg-ink-900 border border-overlay/10 rounded-2xl p-4 space-y-2">
          {queue.map((item, idx) => (
            <div
              key={item.id}
              className="bg-ink-950 p-3 border border-overlay/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-overlay/20 transition-colors"
            >
              {/* Item Info */}
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <span className="text-xs font-mono text-muted w-5 text-center">
                  {idx + 1}.
                </span>
                <FileText className="w-4 h-4 text-accent shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-bold text-strong truncate">{item.name}</p>
                  <p className="text-[10px] text-muted font-mono">
                    {Math.round(item.fileSizeBytes / 1024)} KB • {item.sourceType}
                  </p>
                </div>
              </div>

              {/* Status & Progress */}
              <div className="flex items-center gap-3 shrink-0">
                {item.status === 'COMPLETED' ? (
                  <span className="text-[10px] font-mono font-bold text-success bg-ok/10 px-2 py-0.5 border border-ok/30 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>நிறைவுற்றது</span>
                  </span>
                ) : item.status === 'PROCESSING' ? (
                  <span className="text-[10px] font-mono font-bold text-accent bg-brand/10 px-2 py-0.5 border border-brand/30 flex items-center gap-1">
                    <Clock className="w-3 h-3 animate-spin" />
                    <span>செயலாக்கப்படுகிறது ({item.progress}%)</span>
                  </span>
                ) : item.status === 'FAILED' ? (
                  <span className="text-[10px] font-mono font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 border border-rose-500/30 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    <span>தோல்வி</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-mono text-muted bg-overlay/5 px-2 py-0.5">
                    வரிசையில் உள்ளது
                  </span>
                )}

                {/* Per-item Download DOCX */}
                {item.status === 'COMPLETED' && item.result && (
                  <>
                    <button
                      id={`btn-download-item-${idx}`}
                      onClick={() => handleDownloadSingleDocx(item)}
                      className="bg-ok/20 hover:bg-ok text-success hover:text-black p-1.5 border border-ok/40 transition-colors cursor-pointer"
                      title="Download DOCX (TAU-Marutham)"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      id={`btn-download-item-xlsx-${idx}`}
                      onClick={() => handleDownloadSingleXlsx(item)}
                      className="bg-emerald-500/20 hover:bg-emerald-400 text-emerald-300 hover:text-black p-1.5 border border-emerald-400/40 transition-colors cursor-pointer"
                      title="Download Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onInspectDocument(item.result!)}
                      className="bg-overlay/5 hover:bg-overlay/10 text-fg hover:text-strong p-1.5 border border-overlay/10 transition-colors cursor-pointer"
                      title="Inspect in Editor"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <button
                  onClick={() => handleRemoveItem(item.id)}
                  className="text-muted hover:text-rose-400 p-1.5 cursor-pointer"
                  title="Remove"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
