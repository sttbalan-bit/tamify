import React, { useState } from 'react';
import { ArrowLeft, ArrowRightLeft, Keyboard, Microscope, Languages, Type, ChevronRight } from 'lucide-react';
import { OCRProcessResult } from '../types';
import { LegacyConverterToolbox } from './LegacyConverterToolbox';
import { KeezhadiTypewriterView } from './KeezhadiTypewriterView';
import { OpenTamilAnalyzer } from './OpenTamilAnalyzer';
import { MultilingualIndicStudio } from './MultilingualIndicStudio';
import { QuickTextTools } from './QuickTextTools';
import { OfflineReadinessCard } from './OfflineReadinessCard';

export type ToolId = 'converter' | 'text' | 'typing' | 'analyzer' | 'indic';

interface ToolDef {
  id: ToolId;
  title: string;
  subtitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}

const TOOLS: ToolDef[] = [
  {
    id: 'converter',
    title: 'பழைய எழுத்துரு மாற்றி',
    subtitle: 'BAMINI / TSCII / TAM → Unicode',
    description: 'பாமினி, TSCII, TAM/TAB, ஸ்ரீலிபி உரையை ஒட்டி உடனடியாக Unicode ஆக மாற்றுங்கள்.',
    icon: ArrowRightLeft,
    accent: 'text-accent bg-brand/15'
  },
  {
    id: 'text',
    title: 'உரை கருவிகள்',
    subtitle: 'Count • Clean • Numerals • Sort',
    description: 'எழுத்து/சொல் எண்ணிக்கை, இடைவெளி சுத்தம், PDF வரி இணைப்பு, தமிழ் எண்கள் மாற்றம்.',
    icon: Type,
    accent: 'text-success bg-ok/15'
  },
  {
    id: 'typing',
    title: 'தமிழ் தட்டச்சு',
    subtitle: 'Tamil99 • Phonetic • Brahmi',
    description: 'திரை விசைப்பலகை, ஒலிபெயர்ப்பு (amma → அம்மா) மற்றும் கீழடி தமிழி எழுத்து.',
    icon: Keyboard,
    accent: 'text-sky-300 bg-sky-400/15'
  },
  {
    id: 'analyzer',
    title: 'எழுத்துப்பிழை & இலக்கண ஆய்வு',
    subtitle: 'Spelling • Sandhi • Syllables',
    description: 'கொம்பு/புள்ளி பிழைகள், ஒலி ஒத்த எழுத்துக் குழப்பங்கள், சந்திப் பிழைகளைக் கண்டறியும்.',
    icon: Microscope,
    accent: 'text-fuchsia-300 bg-fuchsia-400/15'
  },
  {
    id: 'indic',
    title: 'எழுத்துப்பெயர்ப்பு',
    subtitle: 'Tamil → Hindi • Malayalam • Telugu…',
    description: 'தமிழ் உரையை பிற இந்திய எழுத்துகளுக்கும் ISO 15919 ரோமன் எழுத்துக்கும் மாற்றுங்கள்.',
    icon: Languages,
    accent: 'text-amber-200 bg-amber-300/15'
  }
];

interface ToolsHubProps {
  currentResult: OCRProcessResult | null;
  onApplyText: (text: string, title?: string) => void;
  initialTool?: ToolId | null;
  initialText?: string;
}

export const ToolsHub: React.FC<ToolsHubProps> = ({ currentResult, onApplyText, initialTool = null, initialText }) => {
  const [active, setActive] = useState<ToolId | null>(initialTool);
  const tool = TOOLS.find((t) => t.id === active);

  if (tool) {
    return (
      <div className="space-y-4 animate-fade-up">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setActive(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-fg hover:text-strong bg-overlay/[0.05] hover:bg-overlay/[0.1] ring-1 ring-overlay/10 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> கருவிகள்
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-strong truncate">{tool.title}</h2>
            <p className="text-xs text-muted">{tool.subtitle}</p>
          </div>
        </div>

        {active === 'converter' && <LegacyConverterToolbox />}
        {active === 'text' && (
          <div className="bg-ink-900 ring-1 ring-overlay/10 rounded-2xl p-4 sm:p-6">
            <QuickTextTools initialText={initialText || currentResult?.fullUnicodeText || ''} />
          </div>
        )}
        {active === 'typing' && (
          <KeezhadiTypewriterView onInsertTextIntoDocument={(t) => onApplyText(t, 'தட்டச்சு ஆவணம்')} />
        )}
        {active === 'analyzer' && (
          <OpenTamilAnalyzer currentResult={currentResult} onApplyRefinedText={(t) => onApplyText(t)} />
        )}
        {active === 'indic' && (
          <MultilingualIndicStudio currentResult={currentResult} onApplyTransliteratedText={(t) => onApplyText(t)} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-strong tracking-tight">
          தமிழ் <span className="text-gradient-brand">கருவிகள்</span>
        </h2>
        <p className="text-sm text-muted mt-1">
          அலுவலக வேலைக்குத் தேவையான அனைத்துக் கருவிகளும் — இலவசம், உங்கள் சாதனத்திலேயே இயங்கும்.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActive(t.id)}
            className="group text-left bg-ink-900 hover:bg-ink-850 ring-1 ring-overlay/10 hover:ring-brand/40 !rounded-2xl p-5 transition cursor-pointer"
          >
            <div className="flex items-start justify-between gap-3">
              <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t.accent}`}>
                <t.icon className="w-5 h-5" />
              </span>
              <ChevronRight className="w-5 h-5 text-subtle group-hover:text-accent group-hover:translate-x-0.5 transition" />
            </div>
            <h3 className="mt-4 text-[15px] font-bold text-strong font-tamil">{t.title}</h3>
            <p className="text-[11px] text-accent/80 font-semibold mt-0.5">{t.subtitle}</p>
            <p className="text-[13px] text-muted mt-2 leading-relaxed">{t.description}</p>
          </button>
        ))}
      </div>

      <OfflineReadinessCard />
    </div>
  );
};
