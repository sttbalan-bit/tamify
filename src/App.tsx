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
import React, { useState, useRef, useEffect, Suspense, lazy } from 'react';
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
const ToolsHub = lazy(() => import('./components/ToolsHub').then((m) => ({ default: m.ToolsHub })));
const PdfStudio = lazy(() => import('./organizer/PdfStudio'));
import type { StudioMode } from './organizer/PdfStudio';
import { installEarlyReaderDispatcher } from './reader/readerBridge';
import { WelcomeHero } from './components/WelcomeHero';
import type { OfflineOcrProgress } from './lib/offlineOcrEngine';
import { Loader2, Share2 } from 'lucide-react';
import { shareApp } from './lib/pwa';

const VALID_TABS: AppWorkflowTab[] = ['pdf_word', 'pdf_excel', 'pdf_tools', 'reply', 'batch', 'tools'];
const STUDIO_MODES: StudioMode[] = ['merge', 'split', 'extract', 'organize', 'read'];

function readInitialUrlState(): { tab: AppWorkflowTab; sharedText: string; studioMode: StudioMode } {
  if (typeof window === 'undefined') return { tab: 'pdf_word', sharedText: '', studioMode: 'merge' };
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab') as AppWorkflowTab | null;
  const sharedText = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n');
  return {
    tab: params.get('share') && sharedText ? 'tools' : tab && VALID_TABS.includes(tab) ? tab : 'pdf_word',
    sharedText: params.get('share') ? sharedText : '',
    studioMode: STUDIO_MODES.includes(params.get('mode') as StudioMode) ? (params.get('mode') as StudioMode) : 'merge'
  };
}

export default function App() {
  const [currentResult, setCurrentResult] = useState<OCRProcessResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [initialUrlState] = useState(readInitialUrlState);
  const [activeTab, setActiveTabState] = useState<AppWorkflowTab>(initialUrlState.tab);
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);
  const [studio, setStudio] = useState<{ mode: StudioMode; key: number }>({ mode: initialUrlState.studioMode, key: 0 });

  // Android: a PDF opened from another app (VIEW / SEND) brings the reader forward.
  useEffect(
    () =>
      installEarlyReaderDispatcher(() => {
        setStudio((s) => (s.mode === 'read' ? s : { mode: 'read', key: s.key + 1 }));
        setActiveTabState('pdf_tools');
      }),
    []
  );

  const setActiveTab = (tab: AppWorkflowTab) => {
    setActiveTabState(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('share');
      url.searchParams.delete('text');
      url.searchParams.delete('title');
      url.searchParams.delete('url');
      url.searchParams.set('tab', tab);
      window.history.replaceState(null, '', url);
    } catch {
      /* non-browser */
    }
  };

  const reportOcrProgress: OfflineOcrProgress = ({ stage, progress, page, totalPages }) => {
    const pct = Math.round((progress || 0) * 100);
    setOcrProgress(
      page && totalPages
        ? `சாதன OCR: பக்கம் ${page}/${totalPages}`
        : `சாதன OCR தயாராகிறது: ${stage} ${pct ? pct + '%' : ''}`
    );
  };

  // Load text produced by a tool into the main Word/Excel workspace
  const handleApplyToolText = (text: string, title?: string) => {
    if (!text.trim()) return;
    setCurrentResult(runDeterministicOfflineOcr(text, 'AUTO_DETECT', title || 'Tamify ஆவணம்'));
    setActiveTab('pdf_word');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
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
        userHint: item.userHint || item.name,
        onProgress: reportOcrProgress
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
    setOcrProgress(null);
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
        userHint: payload.userHint,
        onProgress: reportOcrProgress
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
      setOcrProgress(null);
    }
  };

  // Support Android Share Intent (ACTION_SEND / ACTION_VIEW)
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
    <div className="min-h-screen text-fg flex flex-col font-sans">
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
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8 pb-28 md:pb-10 space-y-6">
        {!currentResult && (activeTab === 'pdf_word' || activeTab === 'pdf_excel') && (
          <WelcomeHero mode={activeTab} />
        )}
        {activeTab === 'pdf_tools' ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-muted">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            }
          >
            <PdfStudio key={studio.key} initialMode={studio.mode} />
          </Suspense>
        ) : activeTab === 'tools' ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-muted">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            }
          >
            <ToolsHub
              currentResult={currentResult}
              onApplyText={handleApplyToolText}
              initialTool={initialUrlState.sharedText ? 'text' : null}
              initialText={initialUrlState.sharedText}
            />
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

      {/* Footer */}
      <footer className="hidden md:block border-t border-overlay/10 py-6 text-xs text-muted">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-center sm:text-left">
            <div className="font-bold text-strong">
              Tamify <span className="text-accent font-tamil">தமிழ்</span>
            </div>
            <div className="text-subtle mt-0.5">
              இலவச தமிழ் OCR • Unicode மாற்றி • ஆஃப்லைனிலும் இயங்கும் — Output font: TAU-Marutham
            </div>
          </div>
          <button
            onClick={() => void shareApp()}
            className="inline-flex items-center gap-2 px-4 py-2 font-semibold text-strong bg-overlay/[0.06] hover:bg-overlay/[0.12] ring-1 ring-overlay/15 cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-accent" />
            நண்பர்களுடன் பகிருங்கள் (Share Tamify)
          </button>
        </div>
      </footer>

      {/* On-device OCR progress toast */}
      {ocrProgress && (
        <div
          role="status"
          aria-live="polite"
          className="fixed z-50 left-1/2 -translate-x-1/2 bottom-24 md:bottom-6 glass ring-1 ring-ok/40 text-success text-sm font-semibold px-4 py-2.5 rounded-full shadow-xl flex items-center gap-2 max-w-[92vw]"
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span className="truncate font-tamil">{ocrProgress}</span>
        </div>
      )}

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
