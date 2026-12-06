/**
 * Department model reply letter ("மாதிரி பதில் கடிதம்") — device-only.
 *
 * PRIVACY CONTRACT (user requirement): an official model letter must never be
 * saved on a server and must not remain visible once the reply is created.
 *  - Parsing is local only: .docx via JSZip, digital PDF via pdf.js, .txt.
 *    Scanned PDFs / images are rejected (reading them would need cloud OCR).
 *  - Filling is pure string work; nothing here touches fetch, Gemini,
 *    localStorage, IndexedDB or the Android bridge.
 *  - The caller keeps the parsed text only in component state and drops it
 *    as soon as the draft is created (see ReplyLetterWorkspace).
 */
import JSZip from 'jszip';
import { convertLegacyToUnicode, detectEncoding } from './legacyConverters';
import type { ExtractedLetterBrief, ReturnLetterOptions } from './replyLetterGenerator';
import type { LetterPage } from './layoutModel';

export interface ModelLetter {
  fileName: string;
  text: string;
  /** Page geometry of a digital-PDF model: used as an exact-format template. */
  pages?: LetterPage[];
}

export class ModelLetterError extends Error {}

const MAX_BYTES = 15 * 1024 * 1024;

/** Paragraph text from word/document.xml (tabs/breaks kept, fields/drawings ignored). */
export function docxXmlToText(xml: string): string {
  const decode = (s: string) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&amp;/g, '&');
  const body = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, ''); // tracked deletions are not text
  const paras = body.match(/<w:p[\s>][\s\S]*?<\/w:p>|<w:p\/>/g) ?? [];
  return paras
    .map((p) => {
      let out = '';
      const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(p))) {
        if (m[1] !== undefined) out += decode(m[1]);
        else out += m[0] === '<w:tab/>' ? '\t' : '\n';
      }
      return out.replace(/\s+$/, '');
    })
    .join('\n');
}

/** Legacy-font (BAMINI / TSCII …) model letters are converted line by line to Unicode. */
export function normaliseModelText(text: string): string {
  const src = text.replace(/\r\n?/g, '\n');
  // A document that already has Unicode Tamil is Unicode: its Latin lines are real English.
  const docDet = /[஀-௿]/.test(src) ? null : detectEncoding(src);
  const legacy = docDet && docDet.detectedEncoding !== 'UNICODE' && docDet.confidence >= 0.7 ? docDet.detectedEncoding : null;
  return src
    .split('\n')
    .map((line) => {
      if (!legacy || !line.trim()) return line;
      const det = detectEncoding(line);
      return det.detectedEncoding === legacy && det.confidence >= 0.6 ? convertLegacyToUnicode(line, legacy) : line;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Read a model letter file entirely on this device. */
export async function readModelLetterFile(file: File): Promise<ModelLetter> {
  if (file.size > MAX_BYTES) throw new ModelLetterError('மாதிரி கடிதம் மிகப் பெரியது (15 MB வரம்பு).');
  const name = file.name.toLowerCase();
  let raw = '';
  let pages: LetterPage[] | undefined;
  if (name.endsWith('.txt') || file.type === 'text/plain') {
    raw = await file.text();
  } else if (name.endsWith('.docx')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const xml = await zip.file('word/document.xml')?.async('string');
    if (!xml) throw new ModelLetterError('இது சரியான Word (.docx) கோப்பு அல்ல.');
    raw = docxXmlToText(xml);
  } else if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const { extractPdfFromBytes } = await import('./pdfExtractor');
    const res = await extractPdfFromBytes(new Uint8Array(await file.arrayBuffer()), { renderScannedPages: false });
    if (res.isScannedImagePdf || res.extractedText.trim().length < 20) {
      throw new ModelLetterError(
        'இது ஸ்கேன் செய்யப்பட்ட PDF. ரகசியம் காக்க மாதிரி கடிதத்தை இணையத்திற்கு அனுப்பமாட்டோம் — Word (.docx), உரை (.txt) அல்லது Digital PDF ஆகப் பதிவேற்றவும்.'
      );
    }
    raw = res.extractedText;
    if (res.layout) {
      const [{ normaliseLayoutText }, { toLetterPages }] = await Promise.all([import('./layoutText'), import('./layoutModel')]);
      pages = toLetterPages(normaliseLayoutText(res.layout));
    }
  } else if (name.endsWith('.doc')) {
    throw new ModelLetterError('பழைய .doc வடிவம் ஆதரிக்கப்படவில்லை — Word-இல் .docx ஆகச் சேமித்துப் பதிவேற்றவும்.');
  } else {
    throw new ModelLetterError('மாதிரி கடிதம்: Word (.docx), Digital PDF அல்லது .txt மட்டும் (படங்கள் இணைய OCR தேவைப்படும் என்பதால் ஏற்கப்படாது).');
  }
  const text = normaliseModelText(raw);
  if (text.replace(/\s/g, '').length < 20) throw new ModelLetterError('மாதிரி கடிதத்தில் உரை எதுவும் கிடைக்கவில்லை.');
  return { fileName: file.name, text, pages };
}

export interface ModelFillResult {
  bodyText: string;
  /** Human-readable list of what was filled, e.g. "பொருள்", "{{ref}}". */
  filled: string[];
  /** Blanks (____ / ....) still left for the officer to complete. */
  blanksLeft: number;
}

const today = () => new Date().toLocaleDateString('en-IN');

/**
 * Fill the department's model letter with the incoming letter's details,
 * keeping the department's own wording and layout.
 *  1. {{placeholders}} / [[placeholders]] (Tamil or English keys).
 *  2. Label lines: பொருள் / Sub, பார்வை / Ref, ந.க.எண் / Rc.No, நாள் / Date.
 *  3. The பெறுநர் / To block → the incoming letter's sender.
 */
export function fillModelLetter(
  model: string,
  brief: ExtractedLetterBrief,
  options: Pick<ReturnLetterOptions, 'replyRefNumber' | 'replyFromDesignation' | 'replyFromName'>
): ModelFillResult {
  const filled = new Set<string>();
  const refCite = `தங்களின் கடிதம் ${brief.referenceNumber}${brief.letterDate ? `, நாள்: ${brief.letterDate}` : ''}`;
  const from = [options.replyFromName, options.replyFromDesignation].filter(Boolean).join(', ');
  const values: Array<[RegExp, string]> = [
    [/^(subject|sub|பொருள்)$/i, brief.subject],
    [/^(ref|reference|பார்வை)$/i, refCite],
    [/^(ref_?no|letter_?no|கடித_?எண்|their_?ref)$/i, brief.referenceNumber],
    [/^(letter_?date|their_?date|கடித_?நாள்)$/i, brief.letterDate],
    [/^(to|recipient|பெறுநர்|sender|applicant|மனுதாரர்)$/i, brief.originalSender],
    [/^(reply_?ref|rc_?no|our_?ref|ந\.?க\.?_?எண்)$/i, options.replyRefNumber || ''],
    [/^(date|today|நாள்|தேதி)$/i, today()],
    [/^(from|designation|officer|பதவி|அனுப்புநர்)$/i, from],
    [/^(summary|request|கோரிக்கை)$/i, brief.coreRequestSummary],
  ];

  let text = model.replace(/\{\{\s*([^{}]+?)\s*\}\}|\[\[\s*([^[\]]+?)\s*\]\]/g, (whole, a, b) => {
    const key = String(a ?? b).replace(/\s+/g, '_');
    const hit = values.find(([re]) => re.test(key));
    if (!hit || !hit[1]) return whole;
    filled.add(`{{${key}}}`);
    return hit[1];
  });

  const lines = text.split('\n');
  const label = (re: RegExp, val: string, tag: string) => (line: string) => {
    const m = line.match(re);
    if (!m || !val) return null;
    filled.add(tag);
    return `${m[1]}${val}`;
  };
  const rules = [
    label(/^(\s*(?:பொருள்|Sub(?:ject)?)\s*[:：]\s*).*$/i, brief.subject, 'பொருள்'),
    label(/^(\s*(?:பார்வை|Ref(?:erence)?)\s*[:：]\s*).*$/i, refCite, 'பார்வை'),
  ];

  let inRecipient = false;
  let recipientDone = false;
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    // பெறுநர் / To block: replace the lines up to the next blank line.
    if (!recipientDone && /^(பெறுநர்|To)\s*[:：]?\s*$/i.test(t) && brief.originalSender) {
      out.push(line, ...brief.originalSender.split(/\n|,\s*/).map((x) => x.trim()).filter(Boolean));
      inRecipient = true;
      recipientDone = true;
      filled.add('பெறுநர்');
      continue;
    }
    if (inRecipient) {
      if (!t) {
        inRecipient = false;
        out.push(line);
      }
      continue;
    }
    let replaced: string | null = null;
    for (const r of rules) if ((replaced = r(line)) !== null) break;
    if (replaced === null) {
      // ந.க.எண் / Rc.No …  [நாள் …] on one line, or a standalone நாள்/Date line.
      const rc = line.match(/^(\s*(?:ந\.?\s*க\.?\s*எண்|Rc\.?\s*No|Ref\.?\s*No|Letter\s*No)\.?\s*[:：.]?\s*)([^\t]*?)(\s{2,}|\t+)?((?:நாள்|தேதி|Date(?:d)?)\s*[:：.]?\s*).*$/i);
      if (rc && options.replyRefNumber) {
        replaced = `${rc[1]}${options.replyRefNumber.replace(/^(ந\.?\s*க\.?\s*எண்\.?|Rc\.?\s*No\.?)\s*/i, '')}${rc[4] ? `${rc[3] || '    '}${rc[4]}${today()}` : ''}`;
        filled.add('ந.க.எண்');
      } else {
        const rcOnly = line.match(/^(\s*(?:ந\.?\s*க\.?\s*எண்|Rc\.?\s*No)\.?\s*[:：.]?\s*).*$/i);
        if (rcOnly && options.replyRefNumber) {
          replaced = `${rcOnly[1]}${options.replyRefNumber.replace(/^(ந\.?\s*க\.?\s*எண்\.?|Rc\.?\s*No\.?)\s*/i, '')}`;
          filled.add('ந.க.எண்');
        }
        const dateOnly = line.match(/^(\s*(?:நாள்|தேதி|Date)\s*[:：.]\s*).*$/i);
        if (dateOnly) {
          replaced = `${dateOnly[1]}${today()}`;
          filled.add('நாள்');
        }
      }
    }
    out.push(replaced ?? line);
  }
  text = out.join('\n');

  return {
    bodyText: text,
    filled: [...filled],
    blanksLeft: (text.match(/_{4,}|\.{5,}|…{2,}/g) ?? []).length,
  };
}
