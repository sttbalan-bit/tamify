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
  Layers
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import { downloadPythonOfflineSuiteZip } from '../lib/offlinePythonBundle';
import { isAndroidApp } from '../lib/androidBridge';

export type AppWorkflowTab = 'pdf_word' | 'pdf_excel' | 'reply' | 'batch' | 'reader' | 'organizer';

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

  return (
    <header className="bg-[#0F1115] border-b border-white/10 text-[#D1D5DB] sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between py-2 sm:py-0 sm:h-20 gap-2">
          {/* Tamify Brand */}
          <div
            className="flex items-center gap-2 sm:gap-3 cursor-pointer group shrink-0"
            onClick={onReset}
            title="Tamify • முகப்பு"
          >
            <div className="flex items-center justify-center h-9 sm:h-12 px-1.5 sm:px-2 py-1 bg-white rounded-lg border border-white/20 shadow-md group-hover:border-[#FFB800] transition-colors">
              <img
                src="./tamify-logo.svg"
                alt="Tamify Logo"
                className="h-7 sm:h-9 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white flex items-center gap-1">
                  <span>Tamify</span>
                  <span className="text-[11px] sm:text-sm font-semibold text-[#FFB800] font-sans">தமிழ்</span>
                </h1>
              </div>
              <p className="text-[9px] sm:text-[10px] text-gray-400 font-mono tracking-wider hidden sm:block">
                PDF → WORD • EXCEL • REPLY LETTER
              </p>
            </div>
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
            <nav className="flex items-center bg-[#12141A] p-0.5 sm:p-1 border border-white/10">
              <button
                id="nav-tab-pdf-word"
                onClick={() => setActiveTab('pdf_word')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'pdf_word'
                    ? 'bg-white/10 text-white border border-[#FFB800]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-[#FFB800]" />
                <span>PDF→Word</span>
              </button>

              <button
                id="nav-tab-pdf-excel"
                onClick={() => setActiveTab('pdf_excel')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'pdf_excel'
                    ? 'bg-white/10 text-white border border-[#34D399]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#34D399]" />
                <span>PDF→Excel</span>
              </button>

              <button
                id="nav-tab-reply"
                onClick={() => setActiveTab('reply')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'reply'
                    ? 'bg-white/10 text-white border border-[#FFB800]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <MailCheck className="w-3.5 h-3.5 text-[#FFB800]" />
                <span>பதில்</span>
              </button>

              <button
                id="nav-tab-batch"
                onClick={() => setActiveTab('batch')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'batch'
                    ? 'bg-white/10 text-white border border-[#00FF66]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <FolderArchive className="w-3.5 h-3.5 text-[#00FF66]" />
                <span>தொகுதி</span>
                {batchCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 bg-[#00FF66] text-black font-mono font-bold">
                    {completedBatchCount}/{batchCount}
                  </span>
                )}
              </button>

              <button
                id="nav-tab-reader"
                onClick={() => setActiveTab('reader')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'reader'
                    ? 'bg-white/10 text-white border border-[#FFB800]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#FFB800]" />
                <span>Reader</span>
              </button>

              <button
                id="nav-tab-organizer"
                onClick={() => setActiveTab('organizer')}
                className={`px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  activeTab === 'organizer'
                    ? 'bg-white/10 text-white border border-[#00FF66]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-[#00FF66]" />
                <span>Organize</span>
              </button>
            </nav>

            {/* OCR API Key / Mobile Settings Button */}
            <button
              id="btn-header-api-settings"
              onClick={onOpenSettings}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                hasApiKey
                  ? 'bg-[#00FF66]/10 border-[#00FF66]/40 text-[#00FF66]'
                  : 'bg-[#FFB800]/10 border-[#FFB800]/40 text-[#FFB800]'
              }`}
              title="Configure Gemini API Key for Image/PDF OCR"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{hasApiKey ? 'OCR Key Ready' : 'Set OCR Key'}</span>
            </button>

            {/* Offline Python Suite Download (Web/Desktop only) */}
            {!isAndroidApp() && (
              <button
                id="btn-download-python-suite"
                onClick={handleDownloadPython}
                disabled={downloadingPython}
                className="hidden sm:flex items-center gap-1.5 bg-[#1E293B] hover:bg-[#334155] border border-blue-500/40 text-blue-300 font-bold px-3 py-2 text-xs tracking-wider transition-all cursor-pointer shadow-sm rounded-none"
                title="Download 100% Offline Python Desktop Application & Standalone Executable Scripts"
              >
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden md:inline">ஆஃப்லைன் Python ஆப் (.ZIP)</span>
                <span className="md:hidden">Python (.ZIP)</span>
              </button>
            )}

            {/* Quick Export DOCX Header Action */}
            {currentResult && (activeTab === 'pdf_word' || activeTab === 'pdf_excel') && (
              <button
                id="btn-header-docx-modal"
                onClick={onOpenDocxModal}
                className="hidden sm:flex items-center gap-2 bg-[#00FF66] hover:bg-[#00e65c] text-black font-black px-3.5 py-2 text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md"
                title="Download formatted DOCX"
              >
                <Download className="w-3.5 h-3.5" />
                <span>DOCX பதிவிறக்கு</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
