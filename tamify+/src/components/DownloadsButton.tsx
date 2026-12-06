import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, FolderDown, X } from 'lucide-react';
import {
  getRecentDownloads,
  isAndroidApp,
  openDownloadsFolderSafely,
  subscribeRecentDownloads,
  type RecentDownload,
} from '../lib/androidBridge';

const VIEWABLE = /\.(pdf|jpe?g|png|txt)$/i;

function saveAgain(d: RecentDownload) {
  if (!d.blob) return;
  const url = URL.createObjectURL(d.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = d.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openInTab(d: RecentDownload) {
  if (!d.blob) return;
  const url = URL.createObjectURL(d.blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Shortcut to the downloaded files. Android: opens Downloads/Tamify in the Files
 * app. Browser: a page cannot open folders, so it lists this session's files
 * (open / save again) and points to the browser's own Downloads list.
 */
export function DownloadsButton() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<RecentDownload[]>(getRecentDownloads);
  const box = useRef<HTMLDivElement>(null);
  const android = isAndroidApp();

  useEffect(() => subscribeRecentDownloads(() => setItems(getRecentDownloads())), []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const onClick = () => {
    if (android && openDownloadsFolderSafely()) return;
    setOpen((o) => !o);
  };

  return (
    <div ref={box} className="relative">
      <button
        id="btn-header-downloads"
        type="button"
        onClick={onClick}
        aria-expanded={android ? undefined : open}
        className="btn btn-ghost btn-sm h-10 !px-3 relative"
        title="பதிவிறக்கங்கள் · Downloads folder"
      >
        <FolderDown className="w-4 h-4 text-primary" />
        <span className="tamil hidden md:inline">பதிவிறக்கம்</span>
        {items.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-accent text-on-accent text-[10px] font-bold leading-4 text-center">
            {items.length}
          </span>
        )}
      </button>
      {open && (
        <div
          id="downloads-panel"
          role="dialog"
          aria-label="Downloads"
          className="absolute right-0 top-12 w-[min(92vw,380px)] rounded-2xl border border-line bg-surface shadow-[var(--shadow-pop)] p-3 z-50"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <p className="text-sm font-semibold text-ink">
              <span className="tamil">பதிவிறக்கங்கள்</span> <span className="text-xs font-normal text-muted">this session</span>
            </p>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm h-8 !px-2" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          </div>
          {items.length === 0 ? (
            <p className="tamil text-xs text-muted py-3">இந்த அமர்வில் இன்னும் கோப்பு எதுவும் சேமிக்கப்படவில்லை.</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-line">
              {items.map((d) => (
                <li key={d.savedAt + d.fileName} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs text-ink truncate" title={d.fileName}>
                      {d.fileName}
                    </p>
                    <p className="text-[11px] text-muted">{new Date(d.savedAt).toLocaleTimeString()}</p>
                  </div>
                  {d.blob && VIEWABLE.test(d.fileName) && (
                    <button type="button" onClick={() => openInTab(d)} className="btn btn-ghost btn-sm h-8 !px-2" title="திற · Open">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {d.blob && (
                    <button type="button" onClick={() => saveAgain(d)} className="btn btn-secondary btn-sm h-8 !px-2" title="மீண்டும் சேமி · Save again">
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="tamil text-[11px] text-muted border-t border-line pt-2 mt-1">
            கணினியில் உள்ள Downloads கோப்புறையைக் காண உலாவியில் <span className="font-mono">Ctrl+J</span> (Mac:{' '}
            <span className="font-mono">⌥⌘L</span>) அழுத்தவும்.
          </p>
        </div>
      )}
    </div>
  );
}
