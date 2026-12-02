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
      className={`bg-ok/10 border border-ok/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
        compact ? 'p-2.5' : 'p-3'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-bold text-strong truncate">
            சேமிக்கப்பட்டது: <span className="text-success">{savedInfo.fileName}</span>
          </p>
          <p className="text-[11px] font-mono text-fg truncate">
            இடம்: {savedInfo.displayLocation}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {savedInfo.isAndroidNative && (
          <>
            <button
              type="button"
              onClick={() => openLastSavedFileSafely()}
              className="bg-ok hover:bg-ok-hover text-black font-extrabold px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
              title="Open file in Word / Excel / PDF viewer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>திற (Open)</span>
            </button>

            <button
              type="button"
              onClick={() => shareLastSavedFileSafely()}
              className="bg-overlay/10 hover:bg-overlay/20 text-strong border border-overlay/15 font-bold px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
              title="Share exported file"
            >
              <Share2 className="w-3 h-3" />
              <span>பகிர்</span>
            </button>

            <button
              type="button"
              onClick={() => openDownloadsFolderSafely()}
              className="bg-brand/15 hover:bg-brand text-accent hover:text-black border border-brand/40 font-bold px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
              title="Open Downloads folder"
            >
              <FolderOpen className="w-3 h-3" />
              <span>கோப்புறை</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={handleCopyPath}
          className="bg-overlay/5 hover:bg-overlay/15 text-strong border border-overlay/10 px-2 py-1.5 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
          title="Copy file path"
        >
          {copiedPath ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
          <span>{copiedPath ? 'Copied' : 'Path'}</span>
        </button>

        <button
          type="button"
          onClick={clearLastSavedFile}
          className="p-1 text-muted hover:text-strong cursor-pointer"
          title="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
