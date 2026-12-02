import React, { useState, useEffect } from 'react';
import { X, KeyRound, Server, ShieldCheck, Check, Smartphone, FolderOpen } from 'lucide-react';
import {
  getStoredGeminiKey,
  saveGeminiKey,
  getStoredServerUrl,
  saveServerUrl,
  isAndroidApp,
  openDownloadsFolderSafely
} from '../lib/androidBridge';
import { SavedFileBanner } from './SavedFileBanner';

interface ApiKeySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export const ApiKeySettingsModal: React.FC<ApiKeySettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved
}) => {
  const [apiKey, setApiKey] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setApiKey(getStoredGeminiKey());
      setServerUrl(getStoredServerUrl());
      setSavedNotice(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(apiKey);
    saveServerUrl(serverUrl);
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      onSaved?.();
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-ink-900 border border-overlay/15 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl text-fg">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-overlay/10 bg-ink-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-brand text-black flex items-center justify-center font-bold">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-strong uppercase tracking-wide">
                Tamify Mobile OCR Settings
              </h3>
              <p className="text-[11px] text-muted font-mono">
                {isAndroidApp() ? 'ANDROID STANDALONE MODE' : 'CLIENT CONFIGURATION'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-muted hover:text-strong hover:bg-overlay/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="bg-ok/10 border border-ok/30 p-3 text-xs text-success flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Legacy Text (BAMINI / TSCII / TAM / TAB) Works 100% Offline</p>
              <p className="text-[11px] text-fg mt-0.5">
                DOCX export, Tamil typography normalization, and text conversions work without any API key.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-accent uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              Google AI Studio Gemini API Key (For Image / PDF / Camera OCR)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full bg-ink-950 border border-overlay/15 rounded-xl px-3 py-2.5 text-sm text-strong font-mono focus:outline-none focus:border-brand"
            />
            <p className="text-[11px] text-muted mt-1">
              Get a free key at <span className="text-cyan-400">aistudio.google.com</span>. Stored privately on this device.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-fg uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-cyan-400" />
              Optional Local Tamify Server URL (LAN)
            </label>
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://192.168.1.10:3000 (leave blank for standalone)"
              className="w-full bg-ink-950 border border-overlay/15 rounded-xl px-3 py-2.5 text-sm text-strong font-mono focus:outline-none focus:border-cyan-400"
            />
          </div>

          {isAndroidApp() && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-fg bg-ink-950 border border-overlay/10 rounded-xl p-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="truncate">Saved to Downloads/Tamify/</span>
              </div>
              <button
                type="button"
                onClick={() => openDownloadsFolderSafely()}
                className="px-2.5 py-1 bg-brand/15 hover:bg-brand text-accent hover:text-black border border-brand/40 font-bold uppercase text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3 h-3" />
                <span>Open Folder</span>
              </button>
            </div>
          )}

          <SavedFileBanner compact />

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-overlay/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-fg bg-overlay/5 hover:bg-overlay/10 cursor-pointer"
            >
              ரத்து (Cancel)
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-extrabold text-black bg-brand hover:bg-brand-hover flex items-center gap-1.5 cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>சேமிக்கப்பட்டது!</span>
                </>
              ) : (
                <span>சேமி (Save Settings)</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
