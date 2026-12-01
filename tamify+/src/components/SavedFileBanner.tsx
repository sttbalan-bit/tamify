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
      className={`bg-[#00FF66]/10 border border-[#00FF66]/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
        compact ? 'p-2.5' : 'p-3'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <CheckCircle2 className="w-4 h-4 text-[#00FF66] shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-bold text-white truncate">
            சேமிக்கப்பட்டது: <span className="text-[#00FF66]">{savedInfo.fileName}</span>
          </p>
          <p className="text-[11px] font-mono text-gray-300 truncate">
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
              className="bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
              title="Open file in Word / Excel / PDF viewer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>திற (Open)</span>
            </button>

            <button
              type="button"
              onClick={() => shareLastSavedFileSafely()}
              className="bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
              title="Share exported file"
            >
              <Share2 className="w-3 h-3" />
              <span>பகிர்</span>
            </button>

            <button
              type="button"
              onClick={() => openDownloadsFolderSafely()}
              className="bg-[#FFB800]/15 hover:bg-[#FFB800] text-[#FFB800] hover:text-black border border-[#FFB800]/40 font-bold px-2.5 py-1.5 text-[11px] uppercase flex items-center gap-1 cursor-pointer"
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
          className="bg-white/5 hover:bg-white/15 text-gray-200 border border-white/10 px-2 py-1.5 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
          title="Copy file path"
        >
          {copiedPath ? <Check className="w-3 h-3 text-[#00FF66]" /> : <Copy className="w-3 h-3" />}
          <span>{copiedPath ? 'Copied' : 'Path'}</span>
        </button>

        <button
          type="button"
          onClick={clearLastSavedFile}
          className="p-1 text-gray-400 hover:text-white cursor-pointer"
          title="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
