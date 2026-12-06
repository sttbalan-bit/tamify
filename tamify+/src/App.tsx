/**
 * Tamify • Minimalist Tamil OCR & Unicode DOCX Studio
 * Features:
 * - File Upload (Images, PDFs, Scanned Typewriter documents, Legacy Text)
 * - Camera Scan with Direct Snapshot Capture & OCR
 * - Work Output with Immediate TAU-Marutham DOCX Download
 * - Batch Upload & Parallel Processing
 * - Batch Output Download (All DOCX in ZIP & Individual DOCX)
 * - Standalone Android Native Bridge & Offline Conversion Support
 */
import React, { useState, useRef, useEffect, Suspense } from 'react';
import { Header, AppWorkflowTab } from './components/Header';
import { WorkWorkspace } from './components/WorkWorkspace';
import { ReplyLetterWorkspace } from './components/ReplyLetterWorkspace';
import { BatchProcessingQueue } from './components/BatchProcessingQueue';
import { DocxExportModal } from './components/DocxExportModal';
import { ApiKeySettingsModal } from './components/ApiKeySettingsModal';
import { ReplyLetterModal } from './components/ReplyLetterModal';
import { OCRProcessResult, EncodingType, BatchQueueItem, BatchProcessSettings } from './types';
import { runTamifyOcrEnsemble, runDeterministicOfflineOcr } from './lib/clientOcrEngine';
import { getStoredGeminiKey, getStoredServerUrl } from './lib/androidBridge';
import { installEarlyReaderDispatcher } from './reader/readerBridge';

const ReaderWorkspace = React.lazy(() => import('./reader/ReaderWorkspace'));
const OrganizerWorkspace = React.lazy(() => import('./organizer/OrganizerWorkspace'));
const SearchableWorkspace = React.lazy(() => import('./searchable/SearchableWorkspace'));

export default function App() {
  const [currentResult, setCurrentResult] = useState<OCRProcessResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AppWorkflowTab>('pdf_word');
  const [selectedEncoding, setSelectedEncoding] = useState<EncodingType>('AUTO_DETECT');
  const [isDocxModalOpen, setIsDocxModalOpen] = useState<boolean>(false);
  const [isReplyModalOpen, setIsReplyModalOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [hasApiKey, setHasApiKey] = useState<boolean>(() =>
    Boolean(getStoredGeminiKey() || getStoredServerUrl())
  );

  // Batch Queue State
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [isProcessingBatch, setIsProcessingBatch] = useState<boolean>(false);
  const isBatchPausedRef = useRef<boolean>(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Refresh key indicator
  const refreshKeyStatus = () => {
    setHasApiKey(Boolean(getStoredGeminiKey() || getStoredServerUrl()));
  };

  // Process a single queue item
  const processSingleQueueItem = async (item: BatchQueueItem): Promise<OCRProcessResult> => {
    try {
      let imageBase64 = item.imageBase64;
      let rawText = item.rawText;
      let mimeType = item.mimeType;

      if (!imageBase64 && !rawText && item.fileObject) {
        const isPdf =
          item.fileObject.type === 'application/pdf' ||
          item.fileObject.name.toLowerCase().endsWith('.pdf');
        const isImg =
          item.fileObject.type.startsWith('image/') ||
          /\.(jpe?g|png|webp|gif|bmp|tiff|avif)$/i.test(item.fileObject.name);
        if (isPdf || isImg) {
          imageBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(item.fileObject!);
          });
          mimeType = isPdf ? 'application/pdf' : item.fileObject.type || 'image/jpeg';
        } else {
          rawText = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsText(item.fileObject!);
          });
        }
      }

      return await runTamifyOcrEnsemble({
        imageBase64,
        mimeType,
        rawText,
        requestedEncoding: item.selectedEncoding || 'AUTO_DETECT',
        userHint: item.userHint || item.name
      });
    } catch (err: any) {
      console.warn(`Falling back to client engine for ${item.name}:`, err);
      if (item.rawText && item.rawText.trim().length > 0) {
        return runDeterministicOfflineOcr(item.rawText, item.selectedEncoding, item.name);
      }
      throw err;
    }
  };

  // Start Batch Execution
  const handleStartBatch = async (settings: BatchProcessSettings) => {
    if (isProcessingBatch) return;

    setIsProcessingBatch(true);
    isBatchPausedRef.current = false;

    const itemsToProcess = batchQueue.filter(
      (item) => item.status === 'QUEUED' || item.status === 'FAILED'
    );

    if (itemsToProcess.length === 0) {
      setIsProcessingBatch(false);
      return;
    }

    const concurrency = Math.max(1, Math.min(4, settings.concurrency || 2));
    let cursor = 0;

    const worker = async () => {
      while (cursor < itemsToProcess.length && !isBatchPausedRef.current) {
        const itemIndex = cursor++;
        const currentItem = itemsToProcess[itemIndex];
        if (!currentItem) break;

        const startTime = Date.now();

        setBatchQueue((prev) =>
          prev.map((q) =>
            q.id === currentItem.id
              ? { ...q, status: 'PROCESSING', progress: 30, error: undefined }
              : q
          )
        );

        try {
          const result = await processSingleQueueItem(currentItem);
          const duration = Date.now() - startTime;

          setBatchQueue((prev) =>
            prev.map((q) =>
              q.id === currentItem.id
                ? {
                    ...q,
                    status: 'COMPLETED',
                    progress: 100,
                    result,
                    durationMs: duration,
                    completedAt: Date.now()
                  }
                : q
            )
          );
        } catch (err: any) {
          if (err?.message?.includes('MISSING_GEMINI_KEY')) {
            setIsSettingsOpen(true);
          }
          setBatchQueue((prev) =>
            prev.map((q) =>
              q.id === currentItem.id
                ? {
                    ...q,
                    status: 'FAILED',
                    progress: 0,
                    error: err.message || 'Processing failed'
                  }
                : q
            )
          );
        }
      }
    };

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);
    setIsProcessingBatch(false);
  };

  const handlePauseBatch = () => {
    isBatchPausedRef.current = true;
    setIsProcessingBatch(false);
  };

  // Inspect item from batch queue in the main workspace
  const handleInspectBatchItem = (result: OCRProcessResult) => {
    setCurrentResult(result);
    setActiveTab('pdf_word');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Main Single Processing Handler (Upload, Camera Scan & Offline Legacy)
  const handleProcessDocument = async (payload: {
    imageBase64?: string;
    mimeType?: string;
    rawText?: string;
    requestedEncoding: EncodingType;
    userHint?: string;
  }) => {
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const data = await runTamifyOcrEnsemble({
        imageBase64: payload.imageBase64,
        mimeType: payload.mimeType,
        rawText: payload.rawText,
        requestedEncoding: payload.requestedEncoding,
        userHint: payload.userHint
      });
      setCurrentResult(data);
      setErrorMessage(null);
    } catch (err: any) {
      console.warn('OCR processing failed:', err);
      if (err?.message?.includes('MISSING_GEMINI_KEY')) {
        setIsSettingsOpen(true);
      }
      if (payload.rawText && payload.rawText.trim().length > 0 && !payload.imageBase64) {
        const fallback = runDeterministicOfflineOcr(
          payload.rawText,
          payload.requestedEncoding,
          payload.userHint
        );
        setCurrentResult(fallback);
        setErrorMessage(null);
      } else {
        setErrorMessage(err.message || 'ஆவண செயலாக்கம் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Route Android Reader intents cleanly even before the lazy Reader tab mounts
  useEffect(() => {
    return installEarlyReaderDispatcher(() => setActiveTab('reader'));
  }, []);

  // Support Android Share Intent (ACTION_SEND / ACTION_VIEW) for images/text workflows
  useEffect(() => {
    window.onAndroidSharedFile = (shared) => {
      setActiveTab('pdf_word');
      void handleProcessDocument({
        imageBase64: shared.base64Data
          ? `data:${shared.mimeType};base64,${shared.base64Data}`
          : undefined,
        mimeType: shared.mimeType,
        rawText: shared.rawText,
        requestedEncoding: selectedEncoding,
        userHint: shared.name
      });
    };
    return () => {
      delete window.onAndroidSharedFile;
    };
  }, [selectedEncoding]);

  const completedCount = batchQueue.filter((i) => i.status === 'COMPLETED').length;

  return (
    <div className="min-h-screen bg-bg text-ink-2 flex flex-col font-sans overflow-x-clip">
      {/* Header with 4 Core Workflows */}
      <Header
        currentResult={currentResult}
        isProcessing={isProcessing}
        onOpenDocxModal={() => setIsDocxModalOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        hasApiKey={hasApiKey}
        onReset={() => {
          setActiveTab('pdf_word');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        batchCount={batchQueue.length}
        completedBatchCount={completedCount}
      />

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8">
        {activeTab === 'reader' ? (
          <Suspense
            fallback={
              <WorkspaceLoading label="PDF Reader" />
            }
          >
            <ReaderWorkspace />
          </Suspense>
        ) : activeTab === 'organizer' ? (
          <Suspense
            fallback={
              <WorkspaceLoading label="PDF Organizer" />
            }
          >
            <OrganizerWorkspace />
          </Suspense>
        ) : activeTab === 'searchable' ? (
          <Suspense
            fallback={
              <WorkspaceLoading label="Searchable PDF" />
            }
          >
            <SearchableWorkspace />
          </Suspense>
        ) : activeTab === 'batch' ? (
          <BatchProcessingQueue
            queue={batchQueue}
            setQueue={setBatchQueue}
            isProcessingBatch={isProcessingBatch}
            onStartBatch={handleStartBatch}
            onPauseBatch={handlePauseBatch}
            onInspectDocument={handleInspectBatchItem}
          />
        ) : activeTab === 'reply' ? (
          <ReplyLetterWorkspace
            sourceResult={currentResult}
            onUpdateSourceResult={setCurrentResult}
            selectedEncoding={selectedEncoding}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : (
          <WorkWorkspace
            workflowMode={activeTab === 'pdf_excel' ? 'pdf_excel' : 'pdf_word'}
            currentResult={currentResult}
            onUpdateResult={setCurrentResult}
            isProcessing={isProcessing}
            onProcessDocument={handleProcessDocument}
            selectedEncoding={selectedEncoding}
            setSelectedEncoding={setSelectedEncoding}
            onOpenDocxModal={() => setIsDocxModalOpen(true)}
            onOpenReplyModal={() => setActiveTab('reply')}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSwitchToBatch={() => setActiveTab('batch')}
            errorMessage={errorMessage}
            onClearError={() => setErrorMessage(null)}
          />
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-line py-4 text-xs text-muted">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1 text-center">
          <p>
            <span className="font-semibold text-ink-2">Tamify</span>
            <span className="mx-1.5">·</span>
            <span>Tamil Document OCR &amp; TAU-Marutham Unicode DOCX</span>
          </p>
          <p>
            Font: <span className="tamil font-medium text-ink-2">TAU-Marutham (மருதம்)</span>
          </p>
        </div>
      </footer>

      {/* DOCX Settings Modal */}
      {currentResult && (
        <DocxExportModal
          isOpen={isDocxModalOpen}
          onClose={() => setIsDocxModalOpen(false)}
          result={currentResult}
        />
      )}

      {/* Return / Reply Letter Generator Modal */}
      {currentResult && (
        <ReplyLetterModal
          isOpen={isReplyModalOpen}
          onClose={() => setIsReplyModalOpen(false)}
          sourceResult={currentResult}
        />
      )}

      {/* Mobile / API Key Settings Modal */}
      <ApiKeySettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSaved={refreshKeyStatus}
      />
    </div>
  );
}

function WorkspaceLoading({ label }: { label: string }) {
  return (
    <div className="card p-10 flex flex-col items-center justify-center gap-3 text-center" role="status">
      <div className="w-12 h-12 rounded-2xl bg-primary-soft flex items-center justify-center">
        <span className="w-5 h-5 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
      </div>
      <p className="text-sm font-semibold text-ink">Loading {label}…</p>
      <p className="tamil text-xs text-muted">ஏற்றுகிறது…</p>
    </div>
  );
}
