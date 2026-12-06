import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Share2,
  Copy,
  Check,
  X
} from 'lucide-react';
import {
  LastSavedFileInfo,
  getLastSavedFileInfo,
  subscribeLastSavedFile,
  clearLastSavedFile,
  openLastSavedFileSafely,
  shareLastSavedFileSafely,
  openDownloadsFolderSafely,
  copyTextSafely
} from '../lib/androidBridge';

interface SavedFileBannerProps {
  compact?: boolean;
}

/**
 * Persistent banner displaying the exact saved file path (`Downloads/Tamify/...`)
 * along with Open, Share, and Open Folder actions.
 */
export const SavedFileBanner: React.FC<SavedFileBannerProps> = ({ compact = false }) => {
  const [savedInfo, setSavedInfo] = useState<LastSavedFileInfo | null>(() =>
    getLastSavedFileInfo()
  );
  const [copiedPath, setCopiedPath] = useState(false);

  useEffect(() => {
    const sync = () => setSavedInfo(getLastSavedFileInfo());
    sync();
    return subscribeLastSavedFile(sync);
  }, []);

  if (!savedInfo) return null;

  const handleCopyPath = async () => {
    await copyTextSafely(savedInfo.displayLocation);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 1800);
  };

  return (
    <div
      role="status"
      className={`rounded-xl bg-success-soft border border-success/25 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        compact ? 'p-3' : 'p-3.5'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-success/15 text-success flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-ink truncate">
            <span className="tamil">சேமிக்கப்பட்டது:</span>{' '}
            <span className="font-mono text-success">{savedInfo.fileName}</span>
          </p>
          <p className="text-[11px] text-muted truncate">
            <span className="tamil">இடம்:</span> <span className="font-mono">{savedInfo.displayLocation}</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {savedInfo.isAndroidNative && (
          <>
            <button
              type="button"
              onClick={() => openLastSavedFileSafely()}
              className="btn btn-success btn-sm"
              title="Open file in Word / Excel / PDF viewer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="tamil">திற</span>
              <span className="font-normal opacity-80">Open</span>
            </button>

            <button
              type="button"
              onClick={() => shareLastSavedFileSafely()}
              className="btn btn-secondary btn-sm"
              title="Share exported file"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="tamil">பகிர்</span>
            </button>

            <button
              type="button"
              onClick={() => openDownloadsFolderSafely()}
              className="btn btn-secondary btn-sm"
              title="Open Downloads folder"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="tamil">கோப்புறை</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={handleCopyPath}
          className="btn btn-ghost btn-sm"
          title="Copy file path"
        >
          {copiedPath ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedPath ? 'Copied' : 'Path'}</span>
        </button>

        <button
          type="button"
          onClick={clearLastSavedFile}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer"
          title="Dismiss"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
