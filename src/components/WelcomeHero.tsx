import React, { useState } from 'react';
import { WifiOff, ShieldCheck, BadgeIndianRupee, Smartphone, Upload, Wand2, Download, MonitorDown, X, Sparkles } from 'lucide-react';
import { useInstallPrompt } from '../lib/pwa';

const FEATURES = [
  { icon: BadgeIndianRupee, label: 'முற்றிலும் இலவசம்', sub: 'Free, no sign-up' },
  { icon: WifiOff, label: 'ஆஃப்லைனிலும் இயங்கும்', sub: 'Works without internet' },
  { icon: ShieldCheck, label: 'உங்கள் கோப்பு உங்களிடமே', sub: 'Processed on your device*' },
  { icon: Smartphone, label: 'மொபைல் & கணினி', sub: 'Phone, tablet, desktop' }
];

const STEPS = [
  { icon: Upload, title: 'பதிவேற்று', sub: 'PDF, படம், கேமரா அல்லது BAMINI உரை' },
  { icon: Wand2, title: 'மாற்று', sub: 'தானியங்கு எழுத்துரு கண்டறிதல் & OCR' },
  { icon: Download, title: 'பதிவிறக்கு', sub: 'Unicode Word (.docx) / Excel (.xlsx)' }
];

const DISMISS_KEY = 'tamify_hero_dismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export const WelcomeHero: React.FC<{ mode: 'pdf_word' | 'pdf_excel' }> = ({ mode }) => {
  const install = useInstallPrompt();
  const [dismissed, setDismissed] = useState(readDismissed);

  const setHidden = (hidden: boolean) => {
    setDismissed(hidden);
    try {
      localStorage.setItem(DISMISS_KEY, hidden ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  };

  if (dismissed) {
    return (
      <button
        onClick={() => setHidden(false)}
        className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5" /> Tamify எப்படி வேலை செய்கிறது? (How it works)
      </button>
    );
  }

  return (
    <section className="relative overflow-hidden rounded-3xl ring-1 ring-overlay/10 bg-gradient-to-br from-ink-850 via-ink-900 to-ink-950 px-5 py-6 sm:px-8 sm:py-8 animate-fade-up">
      <button
        onClick={() => setHidden(true)}
        className="absolute top-3 right-3 z-10 p-2 text-subtle hover:text-strong hover:bg-overlay/10 cursor-pointer"
        aria-label="Hide introduction"
        title="மறை (Hide)"
      >
        <X className="w-4 h-4" />
      </button>
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 w-72 h-72 rounded-full bg-brand/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -left-20 bottom-0 w-64 h-64 rounded-full bg-ok/10 blur-3xl" />

      <div className="relative grid lg:grid-cols-[1.3fr_1fr] gap-8 items-center">
        <div>
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-accent bg-brand/10 ring-1 ring-brand/30 px-3 py-1 rounded-full">
            தமிழ் ஆவண மாற்றி • Tamil Document Converter
          </span>
          <h1 className="mt-4 text-[24px] leading-[1.4] sm:text-[32px] sm:leading-[1.35] font-extrabold text-strong tracking-tight font-tamil">
            பழைய தமிழ் ஆவணங்களை{' '}
            <span className="text-gradient-brand">
              {mode === 'pdf_excel' ? 'Unicode Excel' : 'Unicode Word'}
            </span>{' '}
            ஆக நொடியில் மாற்றுங்கள்
          </h1>
          <p className="mt-3 text-sm sm:text-base text-muted max-w-xl">
            அரசாணைகள், தட்டச்சு ஸ்கேன்கள், BAMINI / TSCII எழுத்துருக்கள் — எல்லாம் சுத்தமான, திருத்தக்கூடிய ஒருங்குறியாக.
            <span className="block text-subtle text-[13px] mt-1">
              Convert Tamil PDFs, scans and legacy-font text into clean, editable Unicode.
            </span>
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2 max-w-xl">
            {FEATURES.map(({ icon: Icon, label, sub }) => (
              <div key={label} className="flex items-center gap-2.5 bg-overlay/[0.03] ring-1 ring-overlay/10 rounded-xl px-3 py-2">
                <Icon className="w-4 h-4 text-success shrink-0" />
                <div className="min-w-0">
                  <div className="text-[12px] sm:text-[12.5px] font-semibold text-strong font-tamil leading-snug">{label}</div>
                  <div className="text-[10.5px] text-subtle leading-snug">{sub}</div>
                </div>
              </div>
            ))}
          </div>

          {install && (
            <button
              onClick={() => void install()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold bg-brand text-black hover:bg-brand-hover cursor-pointer"
            >
              <MonitorDown className="w-4 h-4" /> ஆப்-ஆக நிறுவுங்கள் (Install app)
            </button>
          )}
        </div>

        <ol className="hidden sm:grid gap-3">
          {STEPS.map(({ icon: Icon, title, sub }, i) => (
            <li key={title} className="flex items-center gap-4 bg-ink-950/60 ring-1 ring-overlay/10 rounded-2xl p-4">
              <span className="relative w-11 h-11 rounded-xl bg-brand/15 text-accent flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
                <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-brand text-black text-[11px] font-bold flex items-center justify-center">
                  {i + 1}
                </span>
              </span>
              <div>
                <div className="text-sm font-bold text-strong font-tamil">{title}</div>
                <div className="text-xs text-muted">{sub}</div>
              </div>
            </li>
          ))}
          <li className="text-[10.5px] text-subtle px-1">
            * Digital PDFs, the Tools tab and on-device OCR never leave your device. Scans and pasted text may be sent to Google Gemini for higher-accuracy OCR when you are online.
          </li>
        </ol>
      </div>
    </section>
  );
};
