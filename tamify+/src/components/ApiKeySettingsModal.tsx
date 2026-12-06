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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-settings-title"
        className="card shadow-[var(--shadow-pop)] max-w-lg w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto text-ink-2"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-5 sm:p-6 pb-4 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl brand-gradient text-white flex items-center justify-center shrink-0 shadow-[var(--shadow-glow)]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">
                {isAndroidApp() ? 'Android standalone mode' : 'Client configuration'}
              </p>
              <h3 id="api-settings-title" className="section-title">
                Tamify Mobile OCR Settings
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 -mr-2 -mt-1 rounded-xl flex items-center justify-center text-muted hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer shrink-0"
            title="Close"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-5">
          <div className="rounded-xl bg-success-soft border border-success/25 p-3.5 text-xs flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-success" />
            <div>
              <p className="font-semibold text-ink">Legacy Text (BAMINI / TSCII / TAM / TAB) Works 100% Offline</p>
              <p className="text-ink-2 mt-0.5 leading-relaxed">
                DOCX export, Tamil typography normalization, and text conversions work without any API key.
              </p>
            </div>
          </div>

          <div>
            <label className="label flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <KeyRound className="w-3.5 h-3.5 text-primary" />
              Google AI Studio Gemini API Key
              <span className="text-muted font-normal">(Image / PDF / Camera OCR)</span>
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="input font-mono"
            />
            <p className="text-xs text-muted mt-1.5">
              Get a free key at <span className="font-medium text-primary">aistudio.google.com</span>. Stored privately on this device.
            </p>
          </div>

          <div>
            <label className="label flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <Server className="w-3.5 h-3.5 text-info" />
              Optional Local Tamify Server URL
              <span className="text-muted font-normal">(LAN)</span>
            </label>
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://192.168.1.10:3000 (leave blank for standalone)"
              className="input font-mono"
            />
          </div>

          {isAndroidApp() && (
            <div className="card-inset flex items-center justify-between gap-2 text-xs text-ink-2 p-3">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate">
                  Saved to <span className="font-mono">Downloads/Tamify/</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => openDownloadsFolderSafely()}
                className="btn btn-secondary btn-sm shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Folder</span>
              </button>
            </div>
          )}

          <SavedFileBanner compact />

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-4 border-t border-line">
            <button type="button" onClick={onClose} className="btn btn-ghost">
              <span className="tamil">ரத்து</span>
              <span className="text-muted font-normal">Cancel</span>
            </button>
            <button type="submit" className="btn btn-primary">
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4" />
                  <span className="tamil">சேமிக்கப்பட்டது!</span>
                </>
              ) : (
                <>
                  <span className="tamil">சேமி</span>
                  <span className="font-normal opacity-80">Save Settings</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
