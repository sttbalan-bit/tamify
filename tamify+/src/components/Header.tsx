import React, { useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  MailCheck,
  FolderArchive,
  Download,
  Terminal,
  KeyRound,
  BookOpen,
  Layers,
  ScanText
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import { downloadPythonOfflineSuiteZip } from '../lib/offlinePythonBundle';
import { isAndroidApp } from '../lib/androidBridge';
import { ThemeToggle } from './ThemeToggle';
import { DownloadsButton } from './DownloadsButton';

export type AppWorkflowTab = 'pdf_word' | 'pdf_excel' | 'reply' | 'batch' | 'reader' | 'organizer' | 'searchable';

interface HeaderProps {
  currentResult: OCRProcessResult | null;
  isProcessing: boolean;
  onOpenDocxModal: () => void;
  onOpenSettings: () => void;
  hasApiKey: boolean;
  onReset: () => void;
  activeTab: AppWorkflowTab;
  setActiveTab: (tab: AppWorkflowTab) => void;
  batchCount?: number;
  completedBatchCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentResult,
  onOpenDocxModal,
  onOpenSettings,
  hasApiKey,
  onReset,
  activeTab,
  setActiveTab,
  batchCount = 0,
  completedBatchCount = 0
}) => {
  const [downloadingPython, setDownloadingPython] = useState(false);

  const handleDownloadPython = async () => {
    try {
      setDownloadingPython(true);
      await downloadPythonOfflineSuiteZip();
    } catch (e) {
      console.error(e);
    } finally {
      setDownloadingPython(false);
    }
  };

  const tabs: Array<{
    id: string;
    tab: AppWorkflowTab;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    tamil?: boolean;
  }> = [
    { id: 'nav-tab-pdf-word', tab: 'pdf_word', icon: FileText, label: 'PDF→Word' },
    { id: 'nav-tab-pdf-excel', tab: 'pdf_excel', icon: FileSpreadsheet, label: 'PDF→Excel' },
    { id: 'nav-tab-reply', tab: 'reply', icon: MailCheck, label: 'பதில்', tamil: true },
    { id: 'nav-tab-batch', tab: 'batch', icon: FolderArchive, label: 'தொகுதி', tamil: true },
    { id: 'nav-tab-reader', tab: 'reader', icon: BookOpen, label: 'Reader' },
    { id: 'nav-tab-organizer', tab: 'organizer', icon: Layers, label: 'Organize' },
    { id: 'nav-tab-searchable', tab: 'searchable', icon: ScanText, label: 'Searchable' }
  ];

  return (
    <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-md border-b border-line text-ink-2 shadow-[0_1px_0_0_var(--line)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Top bar: brand + actions */}
        <div className="flex items-center justify-between gap-3 h-16">
          <div
            className="flex items-center gap-3 cursor-pointer group min-w-0"
            onClick={onReset}
            title="Tamify • முகப்பு"
          >
            <div className="brand-gradient p-[2px] rounded-xl shadow-[var(--shadow-glow)] group-hover:scale-105 transition-transform duration-150 shrink-0">
              <img
                src="./icon.svg"
                alt="Tamify Logo"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] object-contain block"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <h1 className="flex items-baseline gap-1.5 text-lg sm:text-xl font-bold tracking-tight text-ink">
                <span>Tamify</span>
                <span className="tamil text-sm font-semibold text-accent">தமிழ்</span>
              </h1>
              <p className="tamil text-[11px] sm:text-xs text-muted truncate">
                ஆவண மாற்றம் <span className="hidden sm:inline">· PDF → Word, Excel, பதில் கடிதம்</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Quick Export DOCX Header Action */}
            {currentResult && (activeTab === 'pdf_word' || activeTab === 'pdf_excel') && (
              <button
                id="btn-header-docx-modal"
                onClick={onOpenDocxModal}
                className="hidden sm:inline-flex btn btn-secondary btn-sm h-10 !px-3"
                title="Download formatted DOCX"
              >
                <Download className="w-4 h-4 text-success" />
                <span className="tamil hidden lg:inline">DOCX பதிவிறக்கு</span>
                <span className="lg:hidden">DOCX</span>
              </button>
            )}

            {/* Shortcut to downloaded files */}
            <DownloadsButton />

            {/* OCR API Key / Mobile Settings Button */}
            <button
              id="btn-header-api-settings"
              onClick={onOpenSettings}
              className={`btn btn-sm h-10 !px-3 border ${
                hasApiKey
                  ? 'bg-success-soft border-success/30 text-success hover:border-success/60'
                  : 'bg-primary-soft border-primary/30 text-primary hover:border-primary/60'
              }`}
              title="Configure Gemini API Key for Image/PDF OCR"
            >
              <KeyRound className="w-4 h-4" />
              <span className="hidden md:inline">{hasApiKey ? 'OCR Key Ready' : 'Set OCR Key'}</span>
            </button>

            {/* Offline Python Suite Download (Web/Desktop only) */}
            {!isAndroidApp() && (
              <button
                id="btn-download-python-suite"
                onClick={handleDownloadPython}
                disabled={downloadingPython}
                className="hidden sm:inline-flex btn btn-ghost btn-sm h-10 !px-3"
                title="Download 100% Offline Python Desktop Application & Standalone Executable Scripts"
              >
                <Terminal className="w-4 h-4 text-muted" />
                <span className="hidden lg:inline">
                  <span className="tamil">ஆஃப்லைன்</span>{' '}
                  <span className="text-muted font-normal">Python .zip</span>
                </span>
              </button>
            )}

            <span className="w-px h-6 bg-line mx-0.5 hidden sm:block" aria-hidden="true" />
            <ThemeToggle className="h-10 w-10" />
          </div>
        </div>

        {/* Workflow tabs */}
        <nav
          aria-label="Workflows"
          className="-mx-3 px-3 sm:mx-0 sm:px-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,black_88%,transparent)] sm:[mask-image:none]"
        >
          <div className="flex w-max items-center gap-1">
            {tabs.map(({ id, tab, icon: Icon, label, tamil }) => {
              const active = activeTab === tab;
              return (
                <button
                  key={id}
                  id={id}
                  onClick={() => setActiveTab(tab)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative h-11 px-3 sm:px-3.5 text-[13px] sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-2 cursor-pointer whitespace-nowrap rounded-t-lg after:absolute after:left-2 after:right-2 after:bottom-0 after:h-[3px] after:rounded-full after:transition-colors ${
                    active
                      ? 'text-primary after:bg-primary'
                      : 'text-ink-2 hover:text-ink hover:bg-ink/5 after:bg-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-primary' : 'text-muted'}`} />
                  <span className={tamil ? 'tamil' : undefined}>{label}</span>
                  {tab === 'batch' && batchCount > 0 && (
                    <span className="chip-success font-mono">
                      {completedBatchCount}/{batchCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
};
