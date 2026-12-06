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

  // Presentation only: the ZIP export becomes the main action once nothing is left to process.
  const zipIsPrimary = completedCount > 0 && queuedCount + failedCount === 0 && !isProcessingBatch;
  const processingCount = queue.filter((i) => i.status === 'PROCESSING').length;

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
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 shrink-0 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
              <FolderArchive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Batch · DOCX → ZIP</p>
              <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight mt-0.5">
                <span>தொகுதி செயலாக்கம்</span>{' '}
                <span className="text-muted font-normal text-base whitespace-nowrap">Batch processing</span>
              </h1>
              <p className="tamil text-sm text-ink-2 leading-relaxed mt-1 max-w-2xl">
                பல ஆவணங்களை ஒரே நேரத்தில் பதிவேற்றி, தூய ஒருங்குறி TAU-Marutham DOCX ஆக மாற்றி ZIP கோப்பாக பதிவிறக்குக.
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:flex md:flex-wrap items-center gap-2 shrink-0">
            {isProcessingBatch ? (
              <button
                id="btn-pause-batch"
                onClick={onPauseBatch}
                className="btn btn-secondary min-h-10"
              >
                <Clock className="w-4 h-4 animate-spin text-primary" />
                <span>நிறுத்து</span>
                <span className="text-muted font-normal">Pause</span>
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
                className={`btn min-h-10 ${zipIsPrimary ? 'btn-secondary' : 'btn-primary'}`}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>செயலாக்குக</span>
                <span className="font-mono text-xs opacity-80">({queuedCount + failedCount})</span>
              </button>
            )}

            <button
              id="btn-export-zip"
              disabled={completedCount === 0 || isExportingZip}
              onClick={handleExportZip}
              className={`btn min-h-10 ${zipIsPrimary ? 'btn-primary' : 'btn-secondary'}`}
            >
              <Download className="w-4 h-4" />
              {isExportingZip ? (
                <span>உருவாகிறது...</span>
              ) : (
                <>
                  <span>ZIP பதிவிறக்கு</span>
                  <span className="font-mono text-xs opacity-80">({completedCount})</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Upload Zone */}
        <div className="mt-5">
          <div
            id="batch-dropzone"
            onClick={() => fileInputRef.current?.click()}
            className="group rounded-2xl border-2 border-dashed border-line-strong bg-surface-2 hover:border-primary hover:bg-primary-soft/40 px-5 py-9 sm:py-11 text-center cursor-pointer transition-colors duration-150 flex flex-col items-center justify-center"
          >
            <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-4 transition-transform duration-150 group-hover:-translate-y-0.5">
              <UploadCloud className="w-7 h-7" />
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-ink">
              <span>பல கோப்புகளை இங்கே பதிவேற்றவும்</span>{' '}
              <span className="text-muted font-normal">Drop multiple files</span>
            </h3>
            <p className="tamil text-sm text-muted mt-1.5 max-w-md leading-relaxed">
              ஒரே நேரத்தில் பல படங்கள் (PNG/JPG), PDFகள் அல்லது Text கோப்புகளைத் தேர்ந்தெடுக்கலாம்
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-4">
              <span className="chip-muted font-mono">PDF</span>
              <span className="chip-muted font-mono">PNG · JPG</span>
              <span className="chip-muted font-mono">TXT</span>
            </div>
          </div>
        </div>
      </section>

      {/* Queue Items List */}
      {queue.length > 0 && (
        <section className="card overflow-hidden">
          {/* Queue Summary Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-line">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="section-title mr-1">
                <span>வரிசை</span> <span className="text-muted font-normal text-sm">Queue</span>
              </h2>
              <span className="chip-muted">
                மொத்தம் <span className="font-mono">{totalCount}</span>
              </span>
              <span className="chip-success">
                நிறைவுற்றவை <span className="font-mono">{completedCount}</span>
              </span>
              <span className="chip-primary">
                வரிசையில் <span className="font-mono">{queuedCount}</span>
              </span>
              {processingCount > 0 && (
                <span className="chip-accent">
                  <Clock className="w-3 h-3 animate-spin" />
                  <span className="font-mono">{processingCount}</span>
                </span>
              )}
              {failedCount > 0 && (
                <span className="chip-danger">
                  தோல்வி <span className="font-mono">{failedCount}</span>
                </span>
              )}
            </div>
            <button
              onClick={handleClearAll}
              disabled={isProcessingBatch}
              className="btn btn-ghost btn-sm min-h-10 self-start sm:self-auto hover:text-danger"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>வரிசையை அழி</span>
              <span className="text-muted font-normal">Clear all</span>
            </button>
          </div>

          <ul className="divide-y divide-line">
            {queue.map((item, idx) => (
              <li
                key={item.id}
                className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-ink/[0.02] transition-colors"
              >
                {/* Item Info */}
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <span className="text-xs font-mono text-muted w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <div
                    className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                      item.status === 'COMPLETED'
                        ? 'bg-success-soft text-success'
                        : item.status === 'FAILED'
                        ? 'bg-danger-soft text-danger'
                        : 'bg-primary-soft text-primary'
                    }`}
                  >
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink truncate font-mono" title={item.name}>
                      {item.name}
                    </p>
                    <p className="text-xs text-muted font-mono mt-0.5">
                      {Math.round(item.fileSizeBytes / 1024)} KB · {item.sourceType}
                    </p>
                    {(item.status === 'PROCESSING' || item.status === 'COMPLETED') && (
                      <div className="mt-2 h-1.5 w-full max-w-xs rounded-full bg-surface-3 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            item.status === 'COMPLETED' ? 'bg-success' : 'bg-primary'
                          }`}
                          style={{ width: `${item.status === 'COMPLETED' ? 100 : Math.max(4, item.progress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Status & Progress */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-0">
                  {item.status === 'COMPLETED' ? (
                    <span className="chip-success">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>நிறைவுற்றது</span>
                    </span>
                  ) : item.status === 'PROCESSING' ? (
                    <span className="chip-primary">
                      <Clock className="w-3 h-3 animate-spin" />
                      <span>செயலாக்கப்படுகிறது</span>
                      <span className="font-mono">{item.progress}%</span>
                    </span>
                  ) : item.status === 'FAILED' ? (
                    <span className="chip-danger">
                      <AlertCircle className="w-3 h-3" />
                      <span>தோல்வி</span>
                    </span>
                  ) : (
                    <span className="chip-muted">வரிசையில் உள்ளது</span>
                  )}

                  <div className="flex items-center gap-1 ml-auto sm:ml-1">
                    {/* Per-item Download DOCX */}
                    {item.status === 'COMPLETED' && item.result && (
                      <>
                        <button
                          id={`btn-download-item-${idx}`}
                          onClick={() => handleDownloadSingleDocx(item)}
                          className="btn btn-secondary btn-sm min-h-10"
                          title="Download DOCX (TAU-Marutham)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>DOCX</span>
                        </button>
                        <button
                          id={`btn-download-item-xlsx-${idx}`}
                          onClick={() => handleDownloadSingleXlsx(item)}
                          className="btn btn-ghost btn-sm min-h-10 min-w-10"
                          title="Download Excel (.xlsx)"
                          aria-label="Download Excel (.xlsx)"
                        >
                          <FileSpreadsheet className="w-4 h-4 text-success" />
                        </button>
                        <button
                          onClick={() => onInspectDocument(item.result!)}
                          className="btn btn-ghost btn-sm min-h-10 min-w-10"
                          title="Inspect in Editor"
                          aria-label="Inspect in Editor"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <button
                      onClick={() => handleRemoveItem(item.id)}
                      className="btn btn-ghost btn-sm min-h-10 min-w-10 text-muted hover:text-danger"
                      title="Remove"
                      aria-label="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
