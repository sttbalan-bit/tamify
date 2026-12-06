import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileImage, FileSpreadsheet, FileText, FileType2, Loader2 } from 'lucide-react';
import type { LetterFormat } from '../lib/letterExport';

const OPTIONS: Array<{ id: LetterFormat; label: string; tamil: string; hint: string; icon: React.ElementType }> = [
  { id: 'docx', label: 'Word', tamil: 'வேர்டு', hint: 'Editable .docx · TAU-Marutham', icon: FileText },
  { id: 'pdf', label: 'PDF', tamil: 'பிடிஎஃப்', hint: 'Print-ready A4 · searchable Tamil text', icon: FileType2 },
  { id: 'jpeg', label: 'JPEG', tamil: 'படம்', hint: 'Image for WhatsApp / sharing', icon: FileImage },
  { id: 'xlsx', label: 'Excel', tamil: 'எக்செல்', hint: 'Letter laid out in a sheet', icon: FileSpreadsheet },
];

/** Primary "Save as" button with a format menu (Word / PDF / JPEG / Excel). */
export function SaveAsMenu({
  onSave,
  busy,
  className = '',
}: {
  onSave: (format: LetterFormat) => void | Promise<void>;
  busy: LetterFormat | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const busyLabel = busy ? OPTIONS.find((o) => o.id === busy)?.label : null;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        id="btn-reply-save-as"
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!!busy}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn btn-primary min-h-10 w-full sm:w-auto"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
        <span>{busy ? `${busyLabel} உருவாகிறது…` : 'சேமி'}</span>
        {!busy && <span className="font-normal opacity-80">Save as</span>}
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 left-0 sm:left-auto z-30 mt-2 sm:w-72 card shadow-[var(--shadow-pop)] p-1.5"
        >
          {OPTIONS.map(({ id, label, tamil, hint, icon: Icon }) => (
            <button
              key={id}
              id={`btn-reply-save-${id}`}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                onSave(id);
              }}
              className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 min-h-12 text-left hover:bg-ink/5 focus-visible:bg-ink/5 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Icon className="w-4.5 h-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">
                  {tamil} <span className="text-muted font-normal">· {label}</span>
                </span>
                <span className="block text-xs text-muted truncate">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
