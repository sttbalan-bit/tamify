import React from 'react';
import {
  FileText,
  FileSpreadsheet,
  MailCheck,
  FolderArchive,
  Download,
  KeyRound,
  Wrench,
  Wifi,
  WifiOff,
  Share2,
  MonitorDown,
  Layers,
  Sun,
  Moon
} from 'lucide-react';
import { OCRProcessResult } from '../types';
import { useInstallPrompt, useOnlineStatus, shareApp } from '../lib/pwa';
import { useTheme } from '../lib/theme';

export type AppWorkflowTab = 'pdf_word' | 'pdf_excel' | 'pdf_tools' | 'reply' | 'batch' | 'tools';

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

interface TabDef {
  id: AppWorkflowTab;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const APP_TABS: TabDef[] = [
  { id: 'pdf_word', label: 'PDF → Word', short: 'Word', icon: FileText },
  { id: 'pdf_excel', label: 'PDF → Excel', short: 'Excel', icon: FileSpreadsheet },
  { id: 'pdf_tools', label: 'PDF கருவிகள்', short: 'PDF', icon: Layers },
  { id: 'reply', label: 'பதில் கடிதம்', short: 'பதில்', icon: MailCheck },
  { id: 'batch', label: 'தொகுதி', short: 'தொகுதி', icon: FolderArchive },
  { id: 'tools', label: 'கருவிகள்', short: 'கருவிகள்', icon: Wrench }
];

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
  const online = useOnlineStatus();
  const install = useInstallPrompt();
  const [theme, toggleTheme] = useTheme();

  const badgeFor = (id: AppWorkflowTab) =>
    id === 'batch' && batchCount > 0 ? (
      <span className="ml-1 text-[10px] leading-none px-1.5 py-0.5 rounded-full bg-ok text-black font-bold tabular-nums">
        {completedBatchCount}/{batchCount}
      </span>
    ) : null;

  return (
    <>
      <header
        className="glass border-b border-overlay/10 sticky z-40"
        style={{ top: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-[72px] gap-3">
            {/* Brand */}
            <button
              type="button"
              className="flex items-center gap-2.5 shrink-0 group !rounded-xl cursor-pointer"
              onClick={onReset}
              title="Tamify • முகப்பு"
            >
              <span className="flex items-center justify-center h-10 w-10 sm:h-11 sm:w-11 bg-white rounded-xl shadow-md shadow-black/15 ring-1 ring-overlay/15 group-hover:ring-brand transition">
                <img src="./tamify-logo.svg" alt="" className="h-7 sm:h-8 w-auto object-contain" />
              </span>
              <span className="text-left leading-tight">
                <span className="block text-lg sm:text-xl font-extrabold tracking-tight text-strong">
                  Tamify <span className="text-accent font-tamil text-sm sm:text-base font-semibold">தமிழ்</span>
                </span>
                <span className="hidden min-[1700px]:block text-[11px] text-muted">
                  தமிழ் ஆவணங்களை Unicode ஆக மாற்றுங்கள்
                </span>
              </span>
            </button>

            {/* Desktop tabs */}
            <nav aria-label="Main" className="hidden md:flex items-center gap-1 bg-overlay/[0.04] p-1 rounded-2xl ring-1 ring-overlay/10">
              {APP_TABS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    id={`nav-tab-${id.replace('_', '-')}`}
                    onClick={() => setActiveTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`px-2.5 xl:px-3 py-2 text-[12.5px] xl:text-[13px] font-semibold flex items-center gap-1.5 whitespace-nowrap transition !rounded-xl cursor-pointer ${
                      active
                        ? 'bg-brand text-black shadow-md shadow-brand/20'
                        : 'text-fg hover:text-strong hover:bg-overlay/[0.06]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="hidden xl:inline">{label}</span>
                    <span className="xl:hidden font-tamil">{APP_TABS.find((t) => t.id === id)?.short}</span>
                    {badgeFor(id)}
                  </button>
                );
              })}
            </nav>

            {/* Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span
                className={`hidden min-[1700px]:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full ring-1 ${
                  online ? 'text-success ring-ok/30 bg-ok/10' : 'text-accent ring-brand/40 bg-brand/10'
                }`}
                title={online ? 'இணைய இணைப்பு உள்ளது' : 'ஆஃப்லைன் — சாதனத்திலேயே செயலாக்கம்'}
              >
                {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {online ? 'Online' : 'Offline'}
              </span>

              {install && (
                <button
                  onClick={() => void install()}
                  className="hidden sm:inline-flex items-center gap-1.5 p-2.5 text-xs font-semibold text-strong bg-overlay/[0.06] hover:bg-overlay/[0.12] ring-1 ring-overlay/15 cursor-pointer whitespace-nowrap"
                  title="Tamify-ஐ உங்கள் சாதனத்தில் நிறுவுங்கள் (Install app)"
                  aria-label="Install app"
                >
                  <MonitorDown className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={toggleTheme}
                className="p-2.5 text-fg hover:text-strong bg-overlay/[0.04] hover:bg-overlay/[0.1] ring-1 ring-overlay/10 cursor-pointer"
                title={theme === 'light' ? 'இருண்ட தோற்றம் (Dark theme)' : 'வெளிர் தோற்றம் (Light theme)'}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>

              <button
                onClick={() => void shareApp()}
                className="p-2.5 text-fg hover:text-strong bg-overlay/[0.04] hover:bg-overlay/[0.1] ring-1 ring-overlay/10 cursor-pointer"
                title="Tamify-ஐ பகிருங்கள் (Share)"
                aria-label="Share Tamify"
              >
                <Share2 className="w-4 h-4" />
              </button>

              <button
                id="btn-header-api-settings"
                onClick={onOpenSettings}
                className={`flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold ring-1 cursor-pointer ${
                  hasApiKey ? 'bg-ok/10 ring-ok/40 text-success' : 'bg-brand/10 ring-brand/40 text-accent'
                }`}
                title="அமைப்புகள் — Gemini OCR Key"
                aria-label="Settings"
              >
                <KeyRound className="w-4 h-4" />
                <span className="hidden 2xl:inline whitespace-nowrap">{hasApiKey ? 'OCR Key ✓' : 'அமைப்புகள்'}</span>
              </button>

              {currentResult && (activeTab === 'pdf_word' || activeTab === 'pdf_excel') && (
                <button
                  id="btn-header-docx-modal"
                  onClick={onOpenDocxModal}
                  className="hidden sm:flex items-center gap-1.5 bg-ok hover:bg-ok-hover text-black font-bold px-3.5 py-2 text-xs cursor-pointer shadow-md shadow-ok/20"
                  title="Download formatted DOCX"
                >
                  <Download className="w-4 h-4" />
                  <span>DOCX</span>
                </button>
              )}
            </div>
          </div>
        </div>
        {!online && (
          <div className="bg-brand/15 border-t border-brand/30 text-accent text-[12px] text-center px-4 py-1.5">
            ஆஃப்லைன் பயன்முறை — Digital PDF, BAMINI/TSCII மாற்றம், Word/Excel ஏற்றுமதி மற்றும் சாதன OCR இயங்கும்.
          </div>
        )}
      </header>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Main mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 glass border-t border-overlay/10"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-6">
          {APP_TABS.map(({ id, short, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10.5px] font-semibold !rounded-none cursor-pointer ${
                  active ? 'text-accent' : 'text-muted'
                }`}
              >
                {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand" />}
                <Icon className="w-5 h-5" />
                <span className="font-tamil leading-tight">{short}</span>
                {id === 'batch' && batchCount > 0 && (
                  <span className="absolute top-1 right-[22%] min-w-4 h-4 px-1 rounded-full bg-ok text-black text-[9px] font-bold flex items-center justify-center">
                    {batchCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
