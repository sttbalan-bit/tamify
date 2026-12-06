/**
 * A department model letter (digital PDF) used as an exact-format template.
 *
 * The model's own page geometry is kept: page size, margins, the two-column
 * அனுப்புநர் / பெறுநர் block, the ந.க.எண் … நாள் line, the hanging பொருள் /
 * பார்வை blocks, the signature, இணைப்பு and நகல். Only these change:
 *  - பொருள், பார்வை, ந.க.எண், நாள் values;
 *  - the பெறுநர் address → the incoming letter's sender;
 *  - the body paragraphs → the reply content, in the model's own paragraph format.
 *
 * Device-only and pure (no network, no storage): see modelLetter.ts.
 */
import type { LetterBlock, LetterPage, LetterPara } from './layoutModel';

export interface ModelTemplate {
  /** Filled pages with the body removed. */
  pages: LetterPage[];
  /** Where the reply goes. */
  at: { page: number; index: number };
  /** Format of the model's first body paragraph. */
  style: Pick<LetterPara, 'size' | 'pitch' | 'contX' | 'x1' | 'top'> & { firstX: number };
  /** Gap between body paragraphs. */
  gap: number;
  /** Bottom of the removed body (the layout resumes there). */
  resumeAt: number;
  filled: string[];
}

export interface TemplateValues {
  subject: string;
  refCite: string;
  replyRef: string;
  date: string;
  /** Address lines of the reply's recipient (the incoming letter's sender). */
  recipient: string[];
}

const L = String.raw;
const after = L`(?=\s|[:：.]|$)`;
const SUBJ = new RegExp(L`^\s*(?:பொருள்|Sub(?:ject)?)${after}`, 'i');
const REF = new RegExp(L`^\s*(?:பார்வை|Ref(?:erence)?)${after}`, 'i');
const RC = /^\s*(?:ந\.?\s*க\.?\s*எண்|Rc\.?\s*No|Ref\.?\s*No|Letter\s*No)/i;
const DATE = new RegExp(L`^\s*(?:நாள்|தேதி|Date(?:d)?)${after}`, 'i');
const TO_LABEL = /^\s*(?:பெறுநர்|To)\s*[:：]?\s*$/i;
const CLOSE = new RegExp(
  L`^\s*(?:இணைப்பு|நகல்|\(?\s*ஒ[ப்ம்]|ஓம்|தங்கள்\s+உண்மையுள்ள|Yours|Encl|Copy\s+to)`,
  'i'
);
const SALUTATION = /^\s*(?:ஐயா|அம்மையீர்|அம்மா|மதிப்பிற்குரிய|Sir|Madam|Respected)/i;
const SEPARATOR = /^\s*[*\-_.~=•]{3,}\s*$/;
const NUMBERED = /^\s*\d{1,2}\s*[.,)]+\s*\.?\s*/;

const paraText = (p: LetterPara) => p.segs.map((s) => s.text).join(' ');

/** Replaces the value after a label ("பொருள் : old" → "பொருள் : new"), keeping the label's punctuation. */
function replaceAfterLabel(text: string, label: RegExp, value: string): string {
  const m = text.match(new RegExp(label.source + L`\s*[:：.]?\s*`, 'i'));
  return m ? m[0] + value : value;
}

/** Sets a labelled paragraph's value: separate label segments stay, the value goes into the last one. */
function setLabelled(p: LetterPara, label: RegExp, value: string): void {
  const segs = p.segs;
  const last = segs[segs.length - 1];
  const valueOnlyLast = segs.length > 1 && !label.test(last.text) && !/^[:：.\s]*$/.test(last.text);
  if (valueOnlyLast) last.text = value;
  else last.text = replaceAfterLabel(last.text, label, value);
  p.srcLines = undefined;
  p.srcX1 = undefined;
  p.flow = true;
}

function setSeg(text: string, label: RegExp, value: string): string {
  return replaceAfterLabel(text, label, value);
}

/** "ந.க.எண்.  8919/ஆ3/2026   நாள். 05.11.2026" style segments. */
function fillRcDate(p: LetterPara, v: TemplateValues, filled: Set<string>): void {
  for (const s of p.segs) {
    if (RC.test(s.text)) {
      const both = s.text.match(/^(.*?)(\s+)((?:நாள்|தேதி|Date)\s*[:：.]?\s*).*$/i);
      const rc = (both ? both[1] : s.text).match(new RegExp(RC.source + L`\.?\s*[:：.]?\s*`, 'i'));
      const head = rc ? rc[0] : '';
      s.text = head + (v.replyRef || '…………') + (both ? `${both[2]}${both[3]}${v.date}` : '');
      filled.add('ந.க.எண்');
      if (both) filled.add('நாள்');
    } else if (DATE.test(s.text)) {
      s.text = setSeg(s.text, DATE, v.date);
      filled.add('நாள்');
    }
  }
}

function isPara(b: LetterBlock | undefined): b is LetterPara {
  return !!b && b.kind === 'para';
}

/** The பெறுநர் address: a column under a "பெறுநர்" segment, or the lines under a lone பெறுநர் paragraph. */
function fillRecipient(page: LetterPage, v: TemplateValues, filled: Set<string>): boolean {
  if (!v.recipient.length) return false;
  for (let i = 0; i < page.blocks.length; i++) {
    const b = page.blocks[i];
    if (!isPara(b)) continue;
    const labelSeg = b.segs.findIndex((s) => TO_LABEL.test(s.text));
    if (labelSeg < 0) continue;
    const lines = [...v.recipient];

    if (b.segs.length > 1 || labelSeg > 0) {
      // Two columns (அனுப்புநர் | பெறுநர்): fill the column under the label row by row.
      const colX = b.segs[labelSeg].x;
      let prevTop = b.top;
      let j = i + 1;
      for (; j < page.blocks.length && lines.length; j++) {
        const row = page.blocks[j];
        if (!isPara(row) || row.top - prevTop > row.size * 2.4) break;
        prevTop = row.top;
        const k = row.segs.findIndex((s) => s.x >= colX - 30);
        const text = lines.shift()!;
        if (k >= 0) {
          row.segs[k] = { ...row.segs[k], text };
          row.segs.splice(k + 1);
        } else row.segs.push({ x: colX, text });
        row.srcLines = undefined;
        row.srcX1 = undefined;
        row.lines = 1;
      }
      // Rows the new address no longer needs lose their right-hand text.
      for (; j < page.blocks.length; j++) {
        const row = page.blocks[j];
        if (!isPara(row) || row.top - prevTop > row.size * 2.4) break;
        prevTop = row.top;
        const k = row.segs.findIndex((s) => s.x >= colX - 30);
        if (k > 0) row.segs.splice(k);
        else if (k === 0) row.segs[0] = { ...row.segs[0], text: '' };
      }
      if (lines.length) {
        // More lines than rows: the rest go on the last filled row.
        const last = page.blocks[j - 1];
        if (isPara(last)) last.segs[last.segs.length - 1].text += `, ${lines.join(', ')}`;
      }
    } else {
      // A lone "பெறுநர்" paragraph: the address lines are the paragraphs right under it.
      const rows: LetterPara[] = [];
      let prevTop = b.top;
      for (let j = i + 1; j < page.blocks.length; j++) {
        const row = page.blocks[j];
        if (!isPara(row) || row.top - prevTop > row.size * 2.6 || CLOSE.test(paraText(row))) break;
        rows.push(row);
        prevTop = row.top;
      }
      if (!rows.length) continue;
      const proto = rows[0];
      const pitch = rows.length > 1 ? (rows[rows.length - 1].top - rows[0].top) / (rows.length - 1) : proto.size * 1.7;
      const made: LetterPara[] = lines.map((text, k) => ({
        ...proto,
        segs: [{ x: proto.segs[0].x, text }],
        top: proto.top + pitch * k,
        lines: 1,
        srcLines: undefined,
        srcX1: undefined,
        flow: false,
        align: 'left',
      }));
      page.blocks.splice(i + 1, rows.length, ...made);
    }
    filled.add('பெறுநர்');
    return true;
  }
  return false;
}

/**
 * Build the template: fill the header fields and take the body paragraphs out.
 * Returns null when the model has no recognisable body (the text path is used then).
 */
export function buildModelTemplate(pagesIn: LetterPage[], v: TemplateValues): ModelTemplate | null {
  const pages: LetterPage[] = structuredClone(pagesIn);
  const filled = new Set<string>();
  let bodyAt: { page: number; index: number } | null = null;
  let headerEnd = -1;

  // 1. Header fields on the first page (and the பெறுநர் block wherever it is).
  const first = pages[0];
  if (!first) return null;
  for (let i = 0; i < first.blocks.length; i++) {
    const b = first.blocks[i];
    if (!isPara(b)) continue;
    const t = paraText(b);
    if (SUBJ.test(b.segs[0].text)) {
      setLabelled(b, SUBJ, v.subject);
      filled.add('பொருள்');
      headerEnd = i;
    } else if (REF.test(b.segs[0].text)) {
      // "பார்வை | 1. | text": the model's own numbering goes with its references.
      if (b.segs.length > 2) b.segs = b.segs.filter((sg, k) => k === 0 || !/^\s*\d{1,2}\s*[.,)]+\s*\.?\s*$/.test(sg.text));
      setLabelled(b, REF, v.refCite);
      filled.add('பார்வை');
      headerEnd = i;
      // The model's own references under பார்வை are dropped: numbered items (2., 3., …) and the
      // wrapped lines that hang under the reference text or under an item.
      const refX = b.segs[b.segs.length - 1].x;
      const hangXs = [refX];
      let dropped: LetterPara | null = null;
      let prevTop = b.top + b.pitch * (b.lines - 1);
      for (;;) {
        const nx = first.blocks[i + 1];
        if (!isPara(nx) || nx.top - prevTop > nx.size * 2.6) break;
        const x0 = nx.segs[0].x;
        const numbered = NUMBERED.test(nx.segs[0].text) && x0 >= refX - 40;
        if (!numbered && !hangXs.some((x) => Math.abs(x - x0) <= 6)) break;
        if (numbered) hangXs.push(nx.contX);
        prevTop = nx.top + nx.pitch * (nx.lines - 1);
        first.blocks.splice(i + 1, 1);
        dropped = nx;
      }
      // Close the space the dropped references took: the next block keeps the model's own gap.
      const nxt = first.blocks[i + 1];
      if (dropped && isPara(nxt)) nxt.beforeGap = Math.max(0, nxt.top - prevTop - dropped.pitch);
      const last = b.segs[b.segs.length - 1];
      last.text = last.text.replace(NUMBERED, '');
    } else if (SEPARATOR.test(t) || SALUTATION.test(t)) {
      if (headerEnd >= 0 || SALUTATION.test(t)) headerEnd = i;
    } else if (headerEnd < 0) {
      fillRcDate(b, v, filled); // ந.க.எண் / நாள் come before பொருள்
    }
  }
  if (headerEnd < 0) return null;

  // 2. Body: from after the header to the closing (இணைப்பு / ஒம் / நகல் / signature / பெறுநர்).
  const pageMid = (p: LetterPage) => p.width / 2;
  let resumeAt = 0;
  const removed: LetterPara[] = [];
  outer: for (let pi = 0; pi < pages.length; pi++) {
    const page = pages[pi];
    let i = pi === 0 ? headerEnd + 1 : 0;
    while (i < page.blocks.length) {
      const b = page.blocks[i];
      const t = isPara(b) ? paraText(b) : '';
      const ends =
        !isPara(b) ||
        CLOSE.test(t) ||
        b.segs.some((s) => TO_LABEL.test(s.text)) ||
        (b.segs[0].x > pageMid(page) && removed.length > 0) ||
        SEPARATOR.test(t);
      if (ends) break outer;
      if (!bodyAt) bodyAt = { page: pi, index: i };
      removed.push(b);
      resumeAt = b.top + b.pitch * b.lines;
      page.blocks.splice(i, 1);
    }
    if (!removed.length) break;
  }
  if (!bodyAt || !removed.length) return null;

  // 3. பெறுநர் block (the reply goes back to the incoming letter's sender).
  for (const p of pages) if (fillRecipient(p, v, filled)) break;

  const proto = removed[0];
  const gap =
    removed.length > 1
      ? Math.max(0, removed[1].top - (removed[0].top + removed[0].pitch * removed[0].lines) + (removed[0].pitch - removed[0].size) / 2)
      : proto.size * 0.6;
  const pitch = removed.find((r) => r.lines > 1)?.pitch ?? proto.size * 1.65;
  return {
    pages,
    at: bodyAt,
    style: {
      size: proto.size,
      pitch,
      contX: proto.lines > 1 ? proto.contX : Math.min(proto.segs[0].x, ...removed.map((r) => r.contX)),
      x1: Math.max(...removed.map((r) => r.x1)),
      top: proto.top,
      firstX: proto.segs[0].x,
    },
    gap,
    resumeAt,
    filled: [...filled],
  };
}

/** The finished letter: the template with the reply paragraphs (blank-line separated) in the body. */
export function applyReplyToTemplate(t: ModelTemplate, replyText: string): LetterPage[] {
  const pages: LetterPage[] = structuredClone(t.pages);
  const paras = replyText
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
  const width = Math.max(40, t.style.x1 - t.style.contX);
  const made: LetterPara[] = paras.map((text, k) => ({
    kind: 'para',
    top: t.style.top,
    size: t.style.size,
    bold: false,
    segs: [{ x: t.style.firstX, text }],
    contX: t.style.contX,
    x1: t.style.x1,
    lines: Math.max(1, Math.ceil((text.length * t.style.size * 0.55) / width)),
    pitch: t.style.pitch,
    align: 'justify',
    flow: true,
    beforeGap: k === 0 ? undefined : t.gap,
    resumeAt: k === paras.length - 1 ? t.resumeAt : undefined,
  }));
  pages[t.at.page].blocks.splice(t.at.index, 0, ...made);
  return pages;
}
