/**
 * Grammar suggestions on a converted document (PDF→Word, scans): check each
 * line, and apply accepted fixes to the lines, the full text and, where it can
 * be done safely, the PDF layout, so the exact-layout Word/Excel export stays on.
 */
import type { LineToken, OCRProcessResult, WordToken } from '../types';
import { applyGrammarIssue, checkTamilText, type GrammarIssue } from './tamilGrammar';
import { patchLayoutText } from './layoutText';
import { transliterateTamilToISO } from './tamilMorphology';

export interface LineIssue extends GrammarIssue {
  where: string; // line id
  source: string; // the line's text
}

const MAX_LINES = 5000;

export function checkResultLines(result: OCRProcessResult | null): LineIssue[] {
  if (!result) return [];
  return result.lines
    .slice(0, MAX_LINES)
    .flatMap((l) => checkTamilText(l.tamilText).map((i) => ({ ...i, where: l.id, source: l.tamilText })));
}

const occurrences = (s: string, needle: string) => (needle ? s.split(needle).length - 1 : 0);

/** The issue plus its whole word on the left and the next word on the right (a more unique match). */
function contextSpan(text: string, start: number, end: number): [number, number] {
  let s = start;
  while (s > 0 && !/\s/.test(text[s - 1])) s--;
  let e = end;
  while (e < text.length && /\s/.test(text[e])) e++;
  while (e < text.length && !/\s/.test(text[e])) e++;
  return [s, e];
}

function withText(line: LineToken, text: string): LineToken {
  const words: WordToken[] = text
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => ({
      id: `w-gram-${i}`,
      text: w,
      confidence: 1.0,
      isoTransliteration: transliterateTamilToISO(w),
      phonetic: transliterateTamilToISO(w),
      isCorrected: true,
    }));
  return { ...line, tamilText: text, words };
}

/** Apply accepted issues. Returns the new result and whether the exact PDF layout was kept. */
export function applyResultIssues(
  result: OCRProcessResult,
  issues: LineIssue[]
): { result: OCRProcessResult; layoutKept: boolean } {
  let lines = result.lines;
  let layout = result.pdfLayout;
  let layoutKept = !!layout;
  // Right to left within a line keeps the earlier offsets valid.
  const ordered = [...issues].sort((a, b) => (a.where === b.where ? b.start - a.start : 0));
  for (const issue of ordered) {
    const idx = lines.findIndex((l) => l.id === issue.where);
    if (idx < 0) continue;
    const before = lines[idx].tamilText;
    const after = applyGrammarIssue(before, issue);
    if (after === before) continue;

    if (layout) {
      const joined = lines.map((l) => l.tamilText).join('\n');
      const lineStart = lines.slice(0, idx).reduce((n, l) => n + l.tamilText.length + 1, 0);
      const [cs, ce] = contextSpan(before, issue.start, issue.end);
      const from = before.slice(cs, ce);
      const to = before.slice(cs, issue.start) + issue.suggestion + before.slice(issue.end, ce);
      const occ = occurrences(joined.slice(0, lineStart + cs), from);
      const nextLines = lines.map((l, k) => (k === idx ? { ...l, tamilText: after } : l));
      const newJoined = nextLines.map((l) => l.tamilText).join('\n');
      layout = patchLayoutText(layout, from, to, occ, occurrences(joined, from), newJoined) ?? undefined;
      if (!layout) layoutKept = false;
    }
    lines = lines.map((l, k) => (k === idx ? withText(l, after) : l));
  }
  const fullUnicodeText = lines.map((l) => l.tamilText).join('\n');
  if (layout) layout = { ...layout, textSignature: fullUnicodeText };
  return { result: { ...result, lines, fullUnicodeText, pdfLayout: layout ?? result.pdfLayout }, layoutKept };
}
