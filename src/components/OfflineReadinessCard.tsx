import React, { useState } from 'react';
import { CloudDownload, CheckCircle2, Loader2, ShieldCheck, Terminal } from 'lucide-react';
import { isOfflineOcrPrepared, prepareOfflineOcr } from '../lib/offlineOcrEngine';
import { downloadPythonOfflineSuiteZip } from '../lib/offlinePythonBundle';
import { isAndroidApp } from '../lib/androidBridge';
import { useOnlineStatus } from '../lib/pwa';

const OFFLINE_FEATURES = [
  'BAMINI / TSCII / TAM / TAB / Shreelipi → Unicode',
  'Digital PDF → Word (.docx) & Excel (.xlsx)',
  'ஸ்கேன் / புகைப்பட OCR (சாதனத்திலேயே — Tesseract)',
  'தமிழ் தட்டச்சு, உரை கருவிகள், எழுத்துப்பெயர்ப்பு'
];

/** Lets the user pre-download the on-device OCR engine so scans work with no connection. */
export const OfflineReadinessCard: React.FC = () => {
  const online = useOnlineStatus();
  const [ready, setReady] = useState(isOfflineOcrPrepared());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ stage: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      await prepareOfflineOcr((p) => setProgress(p));
      setReady(true);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="rounded-2xl ring-1 ring-ok/30 bg-gradient-to-br from-ok/10 via-ink-900 to-ink-900 p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start gap-4">
        <div className="w-11 h-11 rounded-xl bg-ok/15 text-success flex items-center justify-center shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-strong">இணையம் இல்லாமல் பயன்படுத்துங்கள் (Offline mode)</h3>
          <p className="text-sm text-muted mt-1">
            உங்கள் கோப்புகள் சாதனத்தை விட்டு வெளியே செல்லாது. கீழ்க்கண்டவை இணையம் இல்லாமலே இயங்கும்:
          </p>
          <ul className="mt-3 grid sm:grid-cols-2 gap-1.5 text-[13px] text-fg">
            {OFFLINE_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {ready ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                <CheckCircle2 className="w-4 h-4" /> சாதன OCR தயார் (Offline OCR ready)
              </span>
            ) : (
              <button
                onClick={prepare}
                disabled={busy || !online}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold bg-ok hover:bg-ok-hover text-black disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
                {busy ? 'பதிவிறக்குகிறது…' : 'Offline OCR தயார் செய் (ஒருமுறை பதிவிறக்கம்)'}
              </button>
            )}
            {!isAndroidApp() && (
              <button
                onClick={async () => {
                  setZipBusy(true);
                  try {
                    await downloadPythonOfflineSuiteZip();
                  } finally {
                    setZipBusy(false);
                  }
                }}
                disabled={zipBusy}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-strong bg-overlay/[0.05] hover:bg-overlay/[0.1] ring-1 ring-overlay/10 cursor-pointer"
                title="Windows/Linux desktop app with Python + Tesseract"
              >
                <Terminal className="w-4 h-4 text-accent" />
                Desktop Python ஆப் (.zip)
              </button>
            )}
          </div>

          {busy && progress && (
            <div className="mt-3">
              <div className="h-1.5 rounded-full bg-overlay/10 overflow-hidden">
                <div className="h-full bg-ok transition-all" style={{ width: `${Math.round(progress.progress * 100)}%` }} />
              </div>
              <p className="text-[11px] text-muted mt-1">{progress.stage}</p>
            </div>
          )}
          {!online && !ready && (
            <p className="text-xs text-accent mt-2">முதல் முறை பதிவிறக்க இணைய இணைப்பு தேவை.</p>
          )}
          {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
        </div>
      </div>
    </div>
  );
};
