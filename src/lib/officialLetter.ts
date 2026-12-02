/**
 * Tamil Nadu official letter (அலுவலகக் கடிதம்) model: parse → compose reply → DOCX.
 *
 * The layout follows the standard school / office reply format:
 *
 *   அனுப்புநர்                         பெறுநர்
 *   திருமதி. செல்வி                    முதன்மைக் கல்வி அலுவலர்
 *   தலைமை ஆசிரியர்,                    முதன்மைக் கல்வி அலுவலகம்,
 *   அரசு மேல்நிலைப்பள்ளி, பனையூர்.      ஈரோடு.
 *        ┌ ந.க.எண்: 130/2026          நாள்: 19-11-2026 ┐
 *   ஐயா,
 *          பொருள்:  …  – சார்பு.
 *          பார்வை:  … கடித ந.க.எண். … நாள் …
 *                          **********
 *       <body paragraph(s)>
 *   இணைப்பு: …                          தலைமை ஆசிரியர்
 *                                        அரசு மேல்நிலைப்பள்ளி …
 *
 * For a reply, the uploaded letter's பெறுநர் becomes our அனுப்புநர் and its
 * அனுப்புநர் becomes our பெறுநர்.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  WidthType
} from 'docx';

export interface OfficialLetter {
  fromLines: string[];
  toLines: string[];
  refNo: string;
  date: string;
  salutation: string;
  subject: string;
  references: string[];
  body: string[];
  enclosure: string;
  signatureLines: string[];
  copyTo: string[];
  /**
   * Proceedings (செயல்முறைகள்) layout: no அனுப்புநர் block — the office is printed beside
   * ந.க.எண் / நாள் at the top, the officer signs at the end, and பெறுநர் lists the recipients
   * after the signature. fromLines is then derived from the signature + office.
   */
  proceedings?: boolean;
  officeLines?: string[];
}

export const emptyLetter = (): OfficialLetter => ({
  fromLines: [],
  toLines: [],
  refNo: '',
  date: '',
  salutation: '',
  subject: '',
  references: [],
  body: [],
  enclosure: '',
  signatureLines: [],
  copyTo: []
});

/* ------------------------------------------------------------------ */
/* Patterns                                                            */
/* ------------------------------------------------------------------ */

const FROM_LABEL = /^(?:அனுப்புநர்|அனுப்புனர்|From)\s*[:：-]?\s*/i;
const TO_LABEL = /^(?:பெறுநர்|பெறுனர்|To)\s*[:：-]?\s*/i;
const REF_NO = /(?:ந\.?\s*க\.?\s*எண்|அரசாணை\s*(?:\([^)]*\)\s*)?எண்|ஆணை\s*எண்|G\.?\s*O\.?\s*(?:\([^)]*\)\s*)?No|அ\.?\s*ஆ\.?\s*எண்|ஓ\.?\s*மு\.?\s*எண்|கடித\s*எண்|Rc\.?\s*No|Ref\.?\s*No|Letter\s*No)\.?\s*[:：.]?\s*/i;
const DATE_LABEL = /(?:நாள்|தேதி|Date[d]?)\s*[:：.]?\s*/i;
// Note: \b does not work after Tamil letters, so boundaries are spelled out.
const SALUTATION = /^(?:ஐயா|அம்மா|மதிப்பிற்குரிய|மதிப்புமிகு|அன்புடையீர்|Sir|Madam|Respected|Dear)(?=[\s,./:!]|$)[^]{0,40}$/i;
const SUBJECT = /^(?:பொருள்|Sub(?:ject)?)\s*[:：.-]\s*/i;
const REFERENCE = /^(?:பார்வை|பார்வைகள்|Ref(?:erence)?s?)\s*[:：.-]\s*/i;
const SEPARATOR = /^[\s*\-_.=~]{5,}$/;
const ENCLOSURE = /^(?:இணைப்பு(?:கள்)?|Encl(?:osures?)?\.?)\s*[:：.-]?\s*/i;
// "நகல்:" / "நகல்" alone — not a sentence that starts with நகல் ("நகல் தகவலுக்காகவும்…").
const COPY_TO = /^(?:நகல்|Copy\s*to)\s*(?:[:：.\-]+\s*|$)/i;
const TO_ALONE = /^(?:பெறுநர்|பெறுனர்|To)\s*[:：.\-]?\s*$/i;
const DATE_VALUE = /^(\.?\s*\d{0,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*(?:19|20)\d{2}\.?)\s+(\S.*)$/;
/** "(ஓம்)/- அ.இஸ்மாயில்" — the "signed" marker before the officer's name on a fair copy. */
const SIGNED = /^\(?\s*(?:ஒ|ஓ)ம்\s*\)?\s*\/?-?/;
const DESIGNATION =
  /(?:அலுவலர்|ஆசிரியர்|இயக்குநர்|இயக்குனர்|ஆணையர்|செயலர்|செயலாளர்|தலைவர்|ஆட்சியர்|முதல்வர்|ஆய்வாளர்|Officer|Director|Secretary|Commissioner|Collector|Principal|Head\s*(?:master|mistress))/i;
const CLOSING = /^(?:தங்கள்\s+(?:உண்மையுள்ள|பணிவுள்ள|நம்பிக்கையுள்ள)|இப்படிக்கு|Yours\s+(?:faithfully|sincerely))/i;
const SUBJECT_END = /(?:சார்பு|சார்ந்து|தொடர்பாக|சம்பந்தமாக|தொடர்பு|reg(?:arding)?|Reg)\s*[.।]?\s*$/i;
const PERSON_NAME = /^(?:திருமதி|திரு|செல்வி|செல்வன்|முனைவர்|டாக்டர்|Dr|Mr|Mrs|Ms|Miss|Thiru|Tmt|Selvi)(?:\.|\s)/i;

const clean = (s: string) => s.replace(/[​-‍﻿]/g, '').replace(/ /g, ' ').replace(/[ \t]{2,}/g, ' ').trim();

/** Splits a physical line into column cells ("a | b", tab or wide-space separated). */
function cells(line: string): string[] {
  if (line.includes('|')) return line.split('|').map(clean);
  if (/\t| {4,}/.test(line.trim())) return line.trim().split(/\t+| {4,}/).map(clean);
  return [clean(line)];
}

const nonEmpty = (xs: string[]) => xs.filter((x) => x.length > 0);

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Parses an official letter from text lines. Works for:
 *  - side-by-side address columns ("அனுப்புநர் | பெறுநர்" from PDF extraction, or tab/space gaps)
 *  - stacked blocks (அனுப்புநர் … then பெறுநர் …), as in Tamify's own editable draft text.
 * Only the first letter is parsed when a file contains several.
 */
export function parseOfficialLetter(input: string | string[]): OfficialLetter {
  const rawLines = (Array.isArray(input) ? input : input.split(/\r?\n/)).map((l) => l.replace(/\s+$/, ''));
  const L = emptyLetter();

  type Phase = 'header' | 'from' | 'to' | 'meta' | 'subject' | 'reference' | 'body' | 'closing' | 'recipients' | 'copy';
  let phase: Phase = 'header';
  let twoColumn = false;
  let bodyStarted = false;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) L.body.push(clean(para.join(' ')));
    para = [];
  };
  // Proceedings layout: office printed beside ந.க.எண் / நாள்; recipients listed after the signature.
  const office: string[] = [];
  let lastWasRefDate = false;
  let inEnclosure = false;
  const enclItems: string[] = [];
  let recipients: string[] | null = null;

  const isDateLine = (c: string) => /^\s*(?:நாள்|தேதி|Date)\s*[:：.]/i.test(c);
  const takeRefDate = (fullText: string, parts: string[] = [fullText]): boolean => {
    let text = fullText;
    // "ந.க.எண்… | முதன்மைக் கல்வி அலுவலகம்," — the other cells are the issuing office.
    if (parts.length > 1) {
      const isMeta = (c: string) => REF_NO.test(c) || isDateLine(c);
      if (parts.some(isMeta)) {
        const others = nonEmpty(parts.filter((c) => !isMeta(c)));
        if (others.length && !L.subject && !bodyStarted) office.push(...others);
        text = nonEmpty(parts.filter(isMeta)).join(' ');
      }
    }
    let hit = false;
    const refM = text.match(REF_NO);
    if (refM) {
      const after = text.slice((refM.index ?? 0) + refM[0].length);
      const dateIdx = after.search(DATE_LABEL);
      let ref = clean(dateIdx >= 0 ? after.slice(0, dateIdx) : after).replace(/[,;]$/, '');
      // "10281/ஆ4 /2026 மாவட்டக் கல்வி அலுவலகம்" (no column gap): the office follows the year.
      const tail = ref.match(/^(.*?\/\s*(?:19|20)\d{2})\s+(\S.*)$/);
      if (tail && /[஀-௿]{3}/.test(tail[2]) && !L.subject && !bodyStarted) {
        ref = tail[1];
        office.push(clean(tail[2]));
      }
      L.refNo = ref;
      hit = true;
    }
    const dateM = text.match(new RegExp(`(?:^|[\\s|,;])${DATE_LABEL.source}(.+)$`, 'i'));
    if (dateM && (refM || /^\s*(?:நாள்|தேதி|Date)/i.test(text))) {
      let date = clean(dateM[1]).replace(/[|]/g, '').trim();
      const tail = date.match(DATE_VALUE);
      if (tail && /[஀-௿(]/.test(tail[2]) && !L.subject && !bodyStarted) {
        date = tail[1];
        office.push(clean(tail[2]));
      }
      L.date = date;
      hit = true;
    }
    return hit;
  };

  /** Signature cells beside enclosure items: designations and the signed name, not scribbles. */
  const signatureCell = (c: string) => DESIGNATION.test(c) || SIGNED.test(c) || PERSON_NAME.test(c);
  const pushSignature = (c: string) => L.signatureLines.push(...c.split(/(?<=,)\s+/).map(clean).filter(Boolean));

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const parts = cells(raw);
    const text = clean(parts.join(' '));
    const blank = text.length === 0;

    // A second letter in the same file: stop.
    if (bodyStarted && FROM_LABEL.test(text) && (phase === 'closing' || phase === 'copy' || phase === 'body')) break;

    if (phase === 'header' || phase === 'from' || phase === 'to') {
      if (blank) {
        if (phase === 'to' && !twoColumn && L.toLines.length) phase = 'meta';
        continue;
      }
      const fromIdx = parts.findIndex((c) => FROM_LABEL.test(c) && c.replace(FROM_LABEL, '').length < 40);
      const toIdx = parts.findIndex((c) => TO_LABEL.test(c) && c.replace(TO_LABEL, '').length < 60);
      if (fromIdx >= 0 && toIdx > fromIdx) {
        twoColumn = true;
        phase = 'from';
        const f = parts[fromIdx].replace(FROM_LABEL, '');
        const t = parts[toIdx].replace(TO_LABEL, '');
        if (f) L.fromLines.push(f);
        if (t) L.toLines.push(t);
        continue;
      }
      if (parts.length === 1 && FROM_LABEL.test(text) && (text.replace(FROM_LABEL, '').length < 40)) {
        phase = 'from';
        const rest = text.replace(FROM_LABEL, '');
        if (rest) L.fromLines.push(rest);
        continue;
      }
      if (parts.length === 1 && TO_LABEL.test(text) && (text.replace(TO_LABEL, '').length < 60)) {
        phase = 'to';
        twoColumn = false;
        const rest = text.replace(TO_LABEL, '');
        if (rest) L.toLines.push(rest);
        continue;
      }
      if (REF_NO.test(text) || /^(?:நாள்|தேதி|Date)\s*[:：.]/i.test(text) || SALUTATION.test(text) || SUBJECT.test(text)) {
        phase = 'meta';
        // fall through to meta handling below
      } else if (phase === 'from' && twoColumn) {
        if (parts.length > 1) {
          if (parts[0]) L.fromLines.push(parts[0]);
          const right = nonEmpty(parts.slice(1)).join(' ');
          if (right) L.toLines.push(right);
        } else {
          L.fromLines.push(text);
        }
        continue;
      } else if (phase === 'from') {
        L.fromLines.push(text);
        continue;
      } else if (phase === 'to') {
        L.toLines.push(text);
        continue;
      } else {
        continue; // letterhead noise before the address blocks
      }
    }

    if (phase === 'meta' || phase === 'subject' || phase === 'reference') {
      if (blank) {
        if (phase === 'subject' || phase === 'reference') phase = 'meta';
        continue;
      }
      if (SEPARATOR.test(text)) {
        phase = 'body';
        bodyStarted = true;
        continue;
      }
      // பார்வை / பொருள் lines often quote another letter's ந.க.எண் — check them first.
      if (!SUBJECT.test(text) && !REFERENCE.test(text) && phase !== 'reference' && (REF_NO.test(text) || parts.some(isDateLine))) {
        if (takeRefDate(text, parts)) {
          lastWasRefDate = true;
          continue;
        }
      }
      const afterRefDate = lastWasRefDate;
      lastWasRefDate = false;
      // Proceedings header: short place line under the office ("கடலூர்.").
      if (afterRefDate && office.length && !L.subject && !L.references.length && !L.salutation && parts.length === 1 && text.length <= 30 && !SALUTATION.test(text)) {
        office.push(text);
        lastWasRefDate = true;
        continue;
      }
      if (SALUTATION.test(text) && !L.salutation) {
        L.salutation = text;
        continue;
      }
      if (SUBJECT.test(text)) {
        L.subject = text.replace(SUBJECT, '');
        phase = SUBJECT_END.test(L.subject) ? 'meta' : 'subject';
        continue;
      }
      if (REFERENCE.test(text)) {
        const r = text.replace(REFERENCE, '');
        if (r) L.references.push(r);
        phase = 'reference';
        continue;
      }
      if (phase === 'subject') {
        L.subject = clean(`${L.subject} ${text}`);
        if (SUBJECT_END.test(L.subject)) phase = 'meta';
        continue;
      }
      if (phase === 'reference') {
        if (/^\d+[.)]\s*/.test(text)) {
          L.references.push(text);
          continue;
        }
        const last = L.references.length - 1;
        if (last >= 0 && text.length < 70 && !/[.।]$/.test(L.references[last].replace(/\d{4}$/, ''))) {
          L.references[last] = clean(`${L.references[last]} ${text}`);
          continue;
        }
      }
      // Anything else after the meta block begins the body.
      phase = 'body';
      bodyStarted = true;
    }

    if (phase === 'body') {
      bodyStarted = true;
      if (blank) {
        flushPara();
        continue;
      }
      if (SEPARATOR.test(text)) continue;
      if (TO_ALONE.test(text) && (L.body.length || para.length)) {
        flushPara();
        recipients = L.toLines.length ? L.copyTo : L.toLines;
        phase = 'recipients';
        continue;
      }
      if (ENCLOSURE.test(parts[0] || text)) {
        flushPara();
        const label = clean((parts[0] || text).replace(ENCLOSURE, ''));
        const after = nonEmpty(parts.slice(1));
        // "இணைப்பு:" on its own line, followed by numbered items (signature may sit beside them).
        if ((!label && (!after.length || after.every(signatureCell))) || /^\d+[.)]/.test(label)) {
          inEnclosure = true;
          if (label) enclItems.push(label);
          after.filter(signatureCell).forEach(pushSignature);
          phase = 'closing';
          continue;
        }
        let rest = parts.slice(1);
        L.enclosure = label;
        if (!L.enclosure && rest.length) {
          L.enclosure = rest[0];
          rest = rest.slice(1);
        }
        const sig = nonEmpty(rest);
        if (sig.length) L.signatureLines.push(...sig);
        phase = 'closing';
        continue;
      }
      if (CLOSING.test(text)) {
        flushPara();
        phase = 'closing';
        continue;
      }
      if (COPY_TO.test(text)) {
        flushPara();
        phase = 'copy';
        const c = text.replace(COPY_TO, '');
        if (c) L.copyTo.push(c);
        continue;
      }
      if (/^\d+[.)]\s/.test(text)) flushPara();
      // Short lines after a finished sentence (or after another short line) are separate
      // lines — typically the signature block — not a wrapped paragraph.
      const prev = para[para.length - 1];
      if (prev && text.length <= 40 && (/[.।]\s*$/.test(prev) || prev.length <= 40)) flushPara();
      para.push(text);
      continue;
    }

    if (phase === 'closing') {
      if (blank) {
        if (inEnclosure && enclItems.length) inEnclosure = false;
        continue;
      }
      if (TO_ALONE.test(text)) {
        recipients = L.toLines.length ? L.copyTo : L.toLines;
        phase = 'recipients';
        continue;
      }
      if (inEnclosure) {
        const left = parts[0] || text;
        const right = nonEmpty(parts.slice(1));
        if (/^\d+[.)]/.test(left)) {
          enclItems.push(left);
          right.filter(signatureCell).forEach(pushSignature);
          continue;
        }
        // Wrapped item ("ந.க.எண். 14966 / அ5 /2025 நாள். 21.11.2026 | (ஓம்)/- அ.இஸ்மாயில்").
        if (enclItems.length && left && (REF_NO.test(left) || isDateLine(left) || (parts.length > 1 && !signatureCell(left)))) {
          enclItems[enclItems.length - 1] = clean(`${enclItems[enclItems.length - 1]} ${left}`);
          right.filter(signatureCell).forEach(pushSignature);
          continue;
        }
        inEnclosure = false;
      }
      if (COPY_TO.test(text)) {
        phase = 'copy';
        const c = text.replace(COPY_TO, '');
        if (c) L.copyTo.push(c);
        continue;
      }
      if (CLOSING.test(text)) continue;
      if (parts.length > 1 && !parts[0] && L.enclosure) {
        L.signatureLines.push(...nonEmpty(parts));
      } else if (parts.length > 1) {
        L.signatureLines.push(...nonEmpty(parts));
      } else {
        L.signatureLines.push(text);
      }
      continue;
    }

    if (phase === 'recipients') {
      if (blank) continue;
      if (COPY_TO.test(text)) {
        phase = 'copy';
        const c = text.replace(COPY_TO, '');
        if (c) L.copyTo.push(c);
        continue;
      }
      recipients!.push(text);
      continue;
    }

    if (phase === 'copy') {
      if (!blank) L.copyTo.push(text.replace(/^\d+[.)]\s*/, (m) => m));
    }
  }
  flushPara();
  if (enclItems.length) L.enclosure = enclItems.map(clean).join('; ');

  // No enclosure / closing marker: trailing short lines of the body are the signature block.
  if (!L.signatureLines.length && L.body.length > 1) {
    const sig: string[] = [];
    while (L.body.length > 1) {
      const last = L.body[L.body.length - 1];
      if (last.length > 50) break;
      sig.unshift(L.body.pop()!);
    }
    L.signatureLines = sig;
  }

  L.fromLines = L.fromLines.map(clean).filter(Boolean);
  L.toLines = L.toLines.map(clean).filter(Boolean);
  L.signatureLines = L.signatureLines.map(clean).filter((s) => s && s !== ',' && s !== '.');

  // Proceedings: the sender is the signing officer at the office printed in the header.
  if (!L.fromLines.length && (office.length || (recipients === L.toLines && L.toLines.length && L.signatureLines.length))) {
    L.proceedings = true;
    L.officeLines = office.map(clean).filter(Boolean);
    L.fromLines = senderAddressFrom(L.signatureLines, L.officeLines);
  }
  return L;
}

/**
 * Postal address of a proceedings' issuer: the designation from the signature block, then the
 * office lines from the header. "(இடைநிலை)" qualifiers join the line before them.
 */
export function senderAddressFrom(signature: string[], office: string[]): string[] {
  const sig = signature.map(clean).filter((l) => l && !PERSON_NAME.test(l) && !SIGNED.test(l));
  const officeL = office
    .map(clean)
    .filter(Boolean)
    .reduce<string[]>((acc, l) => {
      if (/^\(/.test(l) && acc.length) acc[acc.length - 1] = `${acc[acc.length - 1].replace(/[,.]+$/, '')} ${l}`;
      else acc.push(l);
      return acc;
    }, []);
  if (!officeL.length) return sig;
  const designation = sig.find((l) => DESIGNATION.test(l));
  const lines = designation ? [designation, ...officeL] : officeL;
  return lines.map((l, i) => {
    const base = l.replace(/[,.]+$/, '');
    return i === lines.length - 1 ? `${base}.` : `${base},`;
  });
}

/**
 * Our அனுப்புநர் when replying. A normal letter's பெறுநர் is us. A proceedings addressed to
 * several numbered offices does not say which one we are (the user's saved address is used);
 * one addressed to a class ("தலைமையாசிரியர்கள், … பள்ளிகள்") gives our post in the singular.
 */
export function replyFromLinesOf(incoming: OfficialLetter): string[] {
  const to = incoming.toLines;
  if (!incoming.proceedings) return to;
  if (to.filter((l) => /^\d+[.)]/.test(l)).length >= 2) return [];
  return to.map((l) => l.replace(/ர்கள்(?=[\s,.]|$)/g, 'ர்').replace(/([ிை])கள்(?=[\s,.]|$)/g, '$1'));
}

/* ------------------------------------------------------------------ */
/* Reply composition                                                   */
/* ------------------------------------------------------------------ */

export type LetterStance = 'SUBMIT_DETAILS' | 'ACKNOWLEDGE_REVIEW' | 'APPROVE' | 'REQUEST_CLARIFICATION' | 'DECLINE';

export interface ReplyComposeOptions {
  stance: LetterStance;
  english?: boolean;
  fromAddress?: string;
  toAddress?: string;
  refNo?: string;
  date?: string;
  enclosure?: string;
  extraParagraph?: string;
  /** Use these body paragraphs (e.g. from Gemini) instead of the template. */
  bodyOverride?: string[];
  subjectOverride?: string;
}

export const todayDMY = (d = new Date()) =>
  `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;

/** "முதன்மைக் கல்வி அலுவலர்" → "முதன்மைக் கல்வி அலுவலரின்" (genitive for the பார்வை line). */
export function tamilGenitive(post: string): string {
  const p = post.replace(/[,.\s]+$/, '');
  if (!p) return p;
  if (/[a-z]$/i.test(p)) return `${p}'s`;
  if (/ர்$/.test(p)) return p.replace(/ர்$/, 'ரின்');
  if (/ம்$/.test(p)) return p.replace(/ம்$/, 'த்தின்');
  if (/ன்$/.test(p)) return p.replace(/ன்$/, 'னின்');
  if (/ள்$/.test(p)) return p.replace(/ள்$/, 'ளின்');
  return `${p}-இன்`;
}

/** The officer's post: first address line that is not a personal name. */
export function postOf(lines: string[]): string {
  const line = lines.find((l) => !PERSON_NAME.test(l)) || lines[0] || '';
  // "மாவட்ட ஆட்சியர், சென்னை." → "மாவட்ட ஆட்சியர்"
  return line.split(/\s*,\s*/)[0].replace(/[,.\s]+$/, '');
}

/** Signature block = our From block without the personal-name line. */
export function signatureFrom(fromLines: string[]): string[] {
  const s = fromLines.filter((l) => !PERSON_NAME.test(l));
  return s.length ? s : fromLines;
}

/** Turns the incoming subject into the reply subject: "… விவரம் கோருதல் – சார்பு" → "… விவரம் அனுப்புதல் – சார்பு." */
export function replySubject(subject: string, english = false): string {
  let s = clean(subject).replace(/[.।]\s*$/, '');
  if (!s) return english ? 'Reply to your letter – Reg.' : 'தங்களின் கடிதத்திற்குப் பதில் அனுப்புதல் – சார்பு.';
  if (english) {
    if (!/reg\.?$/i.test(s)) s += ' – Reg';
    return `${s}.`;
  }
  s = s.replace(/\s*[-–—]\s*(?:சார்பு|சார்ந்து|தொடர்பாக|சம்பந்தமாக)$/, '');
  s = s.replace(
    /(?:அனுப்பக்\s*கோருதல்|அனுப்பி\s*வைக்கக்\s*கோருதல்|சமர்ப்பிக்கக்\s*கோருதல்|கோருதல்|கோரப்படுதல்|கேட்டல்|கேட்டுக்கொள்ளுதல்)$/,
    'அனுப்புதல்'
  );
  return `${s} – சார்பு.`;
}

/** Core topic of a subject, for use inside the body sentence. */
export function subjectCore(subject: string): string {
  const VERB = String.raw`(?:அனுப்புதல்|அனுப்பக்\s*கோருதல்|கோருதல்|கோரப்பட்டமை|கோரப்படுதல்|சமர்ப்பித்தல்|தெரிவித்தல்|வழங்குதல்)`;
  // Procedure-only segments ("விவரம் தெரிவித்தல்", "தொடர்பாக") say nothing about the topic.
  const procedureOnly = new RegExp(String.raw`^(?:(?:விவரம்|விவரங்கள்|அறிக்கை)\s*)?(?:${VERB}|சார்பு|சார்ந்து|தொடர்பாக|சம்பந்தமாக|reg\.?)$`, 'i');
  const segs = clean(subject)
    .replace(/[.।]\s*$/, '')
    .split(/\s+[-–—]\s*|\s*[-–—]\s+/)
    .map((x) => x.trim().replace(/[.।]$/, ''))
    .filter((x) => x && !procedureOnly.test(x));
  let core = segs[segs.length - 1] || clean(subject);
  core = core.replace(new RegExp(String.raw`\s*(?:விவரம்\s*)?${VERB}$`), (m) => (/விவரம்/.test(m) ? ' விவரம்' : ''));
  return core.trim();
}

/** A circular without பொருள் usually names its programme in quotes: “மகிழ்வுடன் முன்னேறு”. */
function quotedTopic(body: string[]): string {
  const m = body.join(' ').match(/[“"]([^”"]{3,60})[”"]/);
  return m ? `“${clean(m[1])}”` : '';
}

export function composeReply(incoming: OfficialLetter, o: ReplyComposeOptions): OfficialLetter {
  const lines = (s?: string) => (s || '').split(/\r?\n/).map(clean).filter(Boolean);
  // Derived address blocks get the model's punctuation (comma per line, full stop at the end);
  // what the user typed is kept as typed.
  const punctuate = (ls: string[]) =>
    ls.map((l, i) => {
      const base = clean(l).replace(/[,.]+$/, '');
      return i === ls.length - 1 ? `${base}.` : `${base},`;
    });
  const fromLines = lines(o.fromAddress).length ? lines(o.fromAddress) : punctuate(replyFromLinesOf(incoming));
  const toLines = lines(o.toAddress).length ? lines(o.toAddress) : punctuate(incoming.fromLines);
  const senderPost = postOf(incoming.fromLines) || postOf(toLines);
  const quoted = incoming.subject ? '' : quotedTopic(incoming.body);
  const core = subjectCore(incoming.subject) || quoted || (o.english ? 'the matter cited' : 'பார்வையில் கண்ட பொருள்');

  // A proceedings is cited as செயல்முறைகள், with the orders it builds on (its பார்வை, and
  // proceedings forwarded as இணைப்பு) listed before it, oldest first.
  const proc = Boolean(incoming.proceedings);
  const references: string[] = [];
  if (proc) {
    const forwarded = (incoming.enclosure || '')
      .split(/;\s*/)
      .filter((e) => REF_NO.test(e))
      .map((e) => e.replace(/^\d+[.)]\s*/, ''));
    references.push(...incoming.references.map((r) => r.replace(/^\d+[.)]\s*/, '')), ...forwarded);
  }
  if (incoming.refNo || incoming.date) {
    references.push(
      o.english
        ? `${senderPost ? `${senderPost}'s` : 'Your'} ${proc ? 'proceedings' : 'letter'} Rc.No. ${incoming.refNo || '—'}${incoming.date ? ` dated ${incoming.date}` : ''}`
        : `${senderPost ? tamilGenitive(senderPost) + ' ' : 'தங்களின் '}${proc ? 'செயல்முறைகள்' : 'கடித'} ந.க.எண். ${incoming.refNo || '—'}${incoming.date ? ` நாள் ${incoming.date}` : ''}`
    );
  }

  // "பார்வையில் காணும் கடிதத்தின்படி" — or "பார்வை 2-ல் காணும் செயல்முறைகளின்படி" when several are cited.
  const seen = references.length > 1 ? `பார்வை ${references.length}-ல் காணும்` : 'பார்வையில் காணும்';
  const docNoun = proc ? 'செயல்முறைகள்' : 'கடிதம்';
  const perDoc = proc ? 'செயல்முறைகளின்படி' : 'கடிதத்தின்படி';
  const onDoc = proc ? 'செயல்முறைகளின்' : 'கடிதத்தின்';
  const enDoc = proc ? 'proceedings' : 'letter';
  const isDocNoun = /(?:விவரம்|விவரங்கள்|பட்டியல்|அறிக்கை|படிவம்|சான்று|சான்றிதழ்|கருத்துரு|அட்டவணை)$/.test(core);
  const ta: Record<LetterStance, string> = {
    SUBMIT_DETAILS: `${seen} ${perDoc}, ${core}${isDocNoun ? '' : ' தொடர்பான விவரங்கள்'} இத்துடன் இணைக்கப்பட்டு தங்களுக்குப் பணிந்து அனுப்பப்படுகிறது.`,
    ACKNOWLEDGE_REVIEW: `${seen} ${docNoun} பெறப்பட்டது. ${core} தொடர்பாக உரிய நடவடிக்கை மேற்கொள்ளப்பட்டு வருகிறது என்பதைப் பணிவுடன் தெரிவித்துக்கொள்கிறேன்.`,
    APPROVE: `${seen} ${docNoun} மற்றும் இணைப்புகள் பரிசீலிக்கப்பட்டு, ${core} தொடர்பான கோரிக்கைக்கு ஒப்புதல் அளிக்கப்படுகிறது. அதன்படி உரிய மேல் நடவடிக்கை மேற்கொள்ளுமாறு கேட்டுக்கொள்ளப்படுகிறது.`,
    REQUEST_CLARIFICATION: `${seen} ${onDoc} மீது மேல் நடவடிக்கை மேற்கொள்ள, ${core} தொடர்பான கூடுதல் விவரங்கள் மற்றும் சான்றுகளை விரைவில் அனுப்பி வைக்குமாறு பணிவுடன் கேட்டுக்கொள்ளப்படுகிறது.`,
    DECLINE: `${seen} ${docNoun} நடைமுறையில் உள்ள விதிகளின்படி ஆய்வு செய்யப்பட்டது. ${core} தொடர்பான கோரிக்கையைத் தற்போதைய விதிமுறைகளின்படி ஏற்க இயலாது என்பதைப் பணிவுடன் தெரிவித்துக்கொள்கிறேன்.`
  };
  const en: Record<LetterStance, string> = {
    SUBMIT_DETAILS: `As called for in the ${enDoc} cited, the details regarding ${core} are enclosed herewith and submitted for your kind perusal.`,
    ACKNOWLEDGE_REVIEW: `The ${enDoc} cited has been received. Necessary action regarding ${core} is being taken, and the outcome will be reported in due course.`,
    APPROVE: `The ${enDoc} cited and its enclosures have been examined, and the request regarding ${core} is approved. Further action may be taken accordingly.`,
    REQUEST_CLARIFICATION: `To proceed on the ${enDoc} cited, further details and supporting documents regarding ${core} are requested at the earliest.`,
    DECLINE: `The ${enDoc} cited has been examined under the rules in force. The request regarding ${core} cannot be acceded to at present.`
  };

  const body = o.bodyOverride?.length ? o.bodyOverride.map(clean).filter(Boolean) : [(o.english ? en : ta)[o.stance]];
  if (o.extraParagraph?.trim()) body.push(clean(o.extraParagraph));

  return {
    fromLines,
    toLines,
    refNo: (o.refNo || '').replace(REF_NO, '').trim(),
    date: o.date || todayDMY(),
    salutation: o.english ? 'Sir,' : 'ஐயா,',
    subject:
      o.subjectOverride?.trim() ||
      (quoted
        ? o.english
          ? `${quoted} – Details submitted – Reg.`
          : `${quoted} – விவரம் அனுப்புதல் – சார்பு.`
        : replySubject(incoming.subject, o.english)),
    references,
    body,
    enclosure: o.enclosure?.trim() || '',
    signatureLines: signatureFrom(fromLines),
    copyTo: []
  };
}

/* ------------------------------------------------------------------ */
/* Editable text form (round-trips through parseOfficialLetter)        */
/* ------------------------------------------------------------------ */

export function formatOfficialLetter(L: OfficialLetter, english = false): string {
  const lab = english
    ? { from: 'From', to: 'To', ref: 'Rc.No.', date: 'Date', sub: 'Sub', refs: 'Ref', encl: 'Encl', copy: 'Copy to' }
    : { from: 'அனுப்புநர்', to: 'பெறுநர்', ref: 'ந.க.எண்', date: 'நாள்', sub: 'பொருள்', refs: 'பார்வை', encl: 'இணைப்பு', copy: 'நகல்' };
  const out: string[] = [];
  out.push(lab.from, ...L.fromLines, '', lab.to, ...L.toLines, '');
  out.push(`${lab.ref}: ${L.refNo}        ${lab.date}: ${L.date}`, '');
  if (L.salutation) out.push(L.salutation, '');
  if (L.subject) out.push(`${lab.sub}: ${L.subject}`);
  if (L.references.length === 1) out.push(`${lab.refs}: ${L.references[0]}`);
  else if (L.references.length > 1) {
    out.push(`${lab.refs}: 1. ${L.references[0].replace(/^\d+[.)]\s*/, '')}`);
    L.references.slice(1).forEach((r, i) => out.push(`${i + 2}. ${r.replace(/^\d+[.)]\s*/, '')}`));
  }
  out.push('', '**********', '');
  L.body.forEach((p) => out.push(p, ''));
  if (L.enclosure) out.push(`${lab.encl}: ${L.enclosure}`, '');
  out.push(...L.signatureLines);
  if (L.copyTo.length) out.push('', `${lab.copy}:`, ...L.copyTo);
  return out.join('\n');
}

/* ------------------------------------------------------------------ */
/* DOCX in the model layout                                            */
/* ------------------------------------------------------------------ */

// A4 with the model letter's margins (twips).
const PAGE_W = 11906;
const MARGIN_L = 851;
const MARGIN_R = 707;
const TEXT_W = PAGE_W - MARGIN_L - MARGIN_R; // 10348
const ADDRESS_SPLIT = 6300; // left column width; பெறுநர் starts here
const SIGNATURE_SPLIT = 6600;
const INDENT = 142;

const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

export async function buildOfficialLetterDocx(
  L: OfficialLetter,
  opts: { font?: string; fontSizePt?: number; english?: boolean } = {}
): Promise<Blob> {
  const font = opts.font || 'TAU-Marutham';
  const size = Math.round((opts.fontSizePt || 11) * 2);
  const f = { ascii: font, hAnsi: font, cs: font, eastAsia: font };
  const run = (text: string, extra: Record<string, unknown> = {}) => new TextRun({ text, font: f, size, sizeComplexScript: size, ...extra } as any);
  const lab = opts.english
    ? { from: 'From', to: 'To', ref: 'Rc.No.', date: 'Date', sub: 'Sub', refs: 'Ref', encl: 'Encl', copy: 'Copy to' }
    : { from: 'அனுப்புநர்', to: 'பெறுநர்', ref: 'ந.க.எண்', date: 'நாள்', sub: 'பொருள்', refs: 'பார்வை', encl: 'இணைப்பு', copy: 'நகல்' };

  const p = (children: TextRun[] | string, o: Record<string, unknown> = {}) =>
    new Paragraph({
      children: typeof children === 'string' ? [run(children)] : children,
      spacing: { after: 120, line: 264 },
      indent: { left: INDENT },
      ...o
    } as any);
  const blank = () => p('', { spacing: { after: 0 } });
  const cell = (paras: Paragraph[], width: number) =>
    new TableCell({ children: paras.length ? paras : [blank()], width: { size: width, type: WidthType.DXA }, borders: NO_BORDERS as any, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  const twoCols = (left: Paragraph[], right: Paragraph[], split: number) =>
    new Table({
      width: { size: TEXT_W, type: WidthType.DXA },
      columnWidths: [split, TEXT_W - split],
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS as any,
      rows: [new TableRow({ children: [cell(left, split), cell(right, TEXT_W - split)] })]
    });

  const addr = (lines: string[]) => lines.map((l) => p(l, { spacing: { after: 100, line: 240 } }));

  const children: (Paragraph | Table)[] = [];

  // அனுப்புநர் | பெறுநர்
  children.push(
    twoCols(
      [p(lab.from, { spacing: { after: 120, line: 240 } }), ...addr(L.fromLines)],
      [p(lab.to, { spacing: { after: 120, line: 240 }, indent: { left: 0 } }), ...L.toLines.map((l) => p(l, { spacing: { after: 100, line: 240 }, indent: { left: 0 } }))],
      ADDRESS_SPLIT
    )
  );
  children.push(blank());

  // Boxed ந.க.எண் / நாள் line
  const box = { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 4 };
  children.push(
    new Paragraph({
      children: [run(`${lab.ref}: ${L.refNo}`), run('\t'), run(`${lab.date}: ${L.date}`)],
      indent: { left: 1276, right: 1020 },
      spacing: { before: 120, after: 120 },
      border: { top: box, bottom: box, left: box, right: box },
      tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W - 1020 - 120 }]
    } as any)
  );
  children.push(blank(), blank());

  if (L.salutation) children.push(p(L.salutation));

  const hanging = (label: string, text: string) =>
    new Paragraph({
      children: [run(`${label}:`), run('\t'), run(text)],
      indent: { left: 2694, hanging: 1276 },
      alignment: AlignmentType.BOTH,
      spacing: { after: 120, line: 264 },
      tabStops: [{ type: TabStopType.LEFT, position: 2694 }]
    } as any);

  if (L.subject) children.push(hanging(lab.sub, L.subject));
  if (L.references.length === 1) children.push(hanging(lab.refs, L.references[0]));
  else if (L.references.length > 1) {
    children.push(hanging(lab.refs, `1. ${L.references[0].replace(/^\d+[.)]\s*/, '')}`));
    L.references.slice(1).forEach((r, i) =>
      children.push(
        new Paragraph({
          children: [run(`${i + 2}. ${r.replace(/^\d+[.)]\s*/, '')}`)],
          indent: { left: 2694 },
          alignment: AlignmentType.BOTH,
          spacing: { after: 120, line: 264 }
        } as any)
      )
    );
  }

  children.push(new Paragraph({ children: [run('**********')], alignment: AlignmentType.CENTER, spacing: { before: 360, after: 360 } } as any));

  for (const para of L.body) {
    children.push(p(para, { indent: { left: INDENT, firstLine: 578 }, alignment: AlignmentType.BOTH, spacing: { after: 160, line: 276 } }));
  }
  children.push(blank(), blank());

  // இணைப்பு (left) | signature (right)
  const sig = (L.signatureLines.length ? L.signatureLines : ['']).map((l) => p(l, { spacing: { after: 0, line: 240 }, indent: { left: 0 } }));
  children.push(twoCols(L.enclosure ? [p(`${lab.encl}: ${L.enclosure}`, { spacing: { after: 0, line: 240 } })] : [], sig, SIGNATURE_SPLIT));

  if (L.copyTo.length) {
    children.push(blank(), p(`${lab.copy}:`, { spacing: { after: 60 } }), ...L.copyTo.map((c) => p(c, { spacing: { after: 40 } })));
  }

  const doc = new Document({
    creator: 'Tamify',
    styles: { default: { document: { run: { font: f, size } } } } as any,
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE_W, height: 16838 },
            margin: { top: 1440, right: MARGIN_R, bottom: 1440, left: MARGIN_L, header: 709, footer: 709 }
          }
        },
        children
      }
    ]
  });
  return Packer.toBlob(doc);
}
