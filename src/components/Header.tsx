import React, { useState } from 'react';
import {
  FileText,
  FolderArchive,
  Download,
  Terminal,
  Sparkles
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import { downloadPythonOfflineSuiteZip } from '../lib/offlinePythonBundle';

interface HeaderProps {
  currentResult: OCRProcessResult | null;
  isProcessing: boolean;
  onOpenDocxModal: () => void;
  onReset: () => void;
  activeTab: 'editor' | 'batch';
  setActiveTab: (tab: 'editor' | 'batch') => void;
  batchCount?: number;
  completedBatchCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentResult,
  isProcessing,
  onOpenDocxModal,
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20">
          {/* Tamify Brand */}
          <div
            className="flex items-center gap-3 cursor-pointer group"
            onClick={onReset}
            title="Tamify • முகப்பு"
          >
            <div className="flex items-center justify-center h-10 sm:h-12 px-2 py-1 bg-white rounded-lg border border-white/20 shadow-md group-hover:border-[#FFB800] transition-colors">
              <img
                src="/tamify-logo.svg"
                alt="Tamify Logo"
                className="h-8 sm:h-9 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-1">
                  <span>Tamify</span>
                  <span className="text-xs sm:text-sm font-semibold text-[#FFB800] font-sans">தமிழ்</span>
                </h1>
              </div>
              <p className="text-[10px] text-gray-400 font-mono tracking-wider hidden sm:block">
                TAMIL OCR & UNICODE DOCX
              </p>
            </div>
          </div>

          {/* Navigation Controls: Single Document, Batch Processing, and Offline Python Exporter */}
          <div className="flex items-center gap-2 sm:gap-3">
            <nav className="flex items-center bg-[#12141A] p-1 border border-white/10">
              <button
                id="nav-tab-single"
                onClick={() => setActiveTab('editor')}
                className={`px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-white/10 text-white border border-[#FFB800]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-[#FFB800]" />
                <span>ஒற்றை ஆவணம்</span>
              </button>

              <button
                id="nav-tab-batch"
                onClick={() => setActiveTab('batch')}
                className={`px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'batch'
                    ? 'bg-white/10 text-white border border-[#00FF66]/60 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <FolderArchive className="w-3.5 h-3.5 text-[#00FF66]" />
                <span>தொகுதி மாற்றம்</span>
                {batchCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 bg-[#00FF66] text-black font-mono font-bold">
                    {completedBatchCount}/{batchCount}
                  </span>
                )}
              </button>
            </nav>

            {/* Offline Python Suite Download */}
            <button
              id="btn-download-python-suite"
              onClick={handleDownloadPython}
              disabled={downloadingPython}
              className="flex items-center gap-1.5 bg-[#1E293B] hover:bg-[#334155] border border-blue-500/40 text-blue-300 font-bold px-3 py-2 text-xs tracking-wider transition-all cursor-pointer shadow-sm rounded-none"
              title="Download 100% Offline Python Desktop Application & Standalone Executable Scripts"
            >
              <Terminal className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden md:inline">ஆஃப்லைன் Python ஆப் (.ZIP)</span>
              <span className="md:hidden">Python (.ZIP)</span>
            </button>

            {/* Quick Export DOCX Header Action */}
            {currentResult && activeTab === 'editor' && (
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
