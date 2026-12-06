/**
 * Document order shared by the Word and Excel exporters, so both reproduce what
 * the preview shows: text lines with their roles, and tables placed inline where
 * the TABLE_ROW / pipe lines occur (falling back to any structured tables left).
 * Extracted unchanged from the original docxGenerator walk.
 */
import type { LineToken, OCRProcessResult, TableBlock } from '../types';

export type LineRole = 'title' | 'header' | 'signature' | 'label' | 'body';

export type DocBlock =
  | { kind: 'line'; line: LineToken; role: LineRole; underline: boolean; index: number }
  | { kind: 'table'; table: TableBlock };

const SKIP_LINE = (t: string) => /^Page\s+\d+\s+Table\s+\d+$/i.test(t) || /^\*{4,}$/.test(t);
const isTableLine = (l: LineToken) => l.type === 'TABLE_ROW' || l.tamilText.trim().includes('|');

/** Official-letter conventions: subject/reference lines are bold labels, the closing block sits right. */
const LABEL_PREFIX = /^\**\s*(பொருள்|பார்வை|Sub(?:ject)?|Ref(?:erence)?)\s*[:：]/i;
const ADDRESS_HEAD = /^(அனுப்புநர்|பெறுநர்|From|To)\s*[:：]?$/i;
const CLOSING = /^(தங்கள்\s+(உண்மையுள்ள|பணிவுள்ள)|இப்படிக்கு|Yours\s+(faithfully|sincerely|truly))|கையொப்பம்\s*\)?$/i;

export function lineRole(line: LineToken, index: number): LineRole {
  const t = line.tamilText.trim();
  if (LABEL_PREFIX.test(t) || ADDRESS_HEAD.test(t)) return 'label';
  if (CLOSING.test(t)) return 'signature';
  const centered =
    line.type === 'HEADER' || t === '(அல்லது)' || t === 'அல்லது' || t.startsWith('உறுதிமொழி படிவம்');
  if (centered) return index === 0 ? 'title' : 'header';
  if (line.type === 'SIGNATURE') return 'signature';
  if (line.type === 'REFERENCE' || line.type === 'SUBJECT') return 'label';
  return 'body';
}

export function buildDocumentBlocks(result: OCRProcessResult): DocBlock[] {
  const blocks: DocBlock[] = [];
  const lines = result.lines;
  let nextTableIndex = 0;
  let hadInlineTables = false;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const textTrim = line.tamilText.trim();
    if (SKIP_LINE(textTrim)) {
      i++;
      continue;
    }

    if (isTableLine(line)) {
      hadInlineTables = true;
      // Collect contiguous pipe/table lines, splitting on repeated header rows.
      const subBlocks: string[][] = [[]];
      while (i < lines.length && isTableLine(lines[i])) {
        const rowStr = lines[i].tamilText.trim();
        const cur = subBlocks[subBlocks.length - 1];
        const restartedHeader =
          cur.length >= 2 &&
          /(?:வ\.?\s*எண்|வரிசை\s*எண்|sl\.?\s*no|s\.?\s*no)/i.test(rowStr.split('|')[0] || rowStr);
        if (restartedHeader) subBlocks.push([rowStr]);
        else cur.push(rowStr);
        i++;
      }

      for (const rawBlock of subBlocks) {
        if (result.tables && nextTableIndex < result.tables.length) {
          const tbl = result.tables[nextTableIndex++];
          const prevLineText =
            i > 0
              ? lines[subBlocks.length === 1 ? Math.max(0, i - rawBlock.length - 1) : i]?.tamilText?.trim()
              : '';
          const suppressCaption = Boolean(tbl.caption && prevLineText && prevLineText.includes(tbl.caption.trim()));
          blocks.push({ kind: 'table', table: suppressCaption ? { ...tbl, caption: undefined } : tbl });
        } else {
          const parsedRows = rawBlock
            .map((row) =>
              row
                .split('|')
                .map((c) => c.trim())
                .filter((c) => c !== '' && !/^-+$/.test(c))
            )
            .filter((r) => r.length >= 2);
          if (parsedRows.length > 0) {
            blocks.push({
              kind: 'table',
              table: { id: `inline-tbl-${nextTableIndex++}`, headers: parsedRows[0], rows: parsedRows.slice(1) },
            });
          }
        }
      }
      continue;
    }

    blocks.push({
      kind: 'line',
      line,
      role: lineRole(line, i),
      underline:
        textTrim.includes('தேர்வு செய்யப்பட்டிருக்க வேண்டும்') || textTrim.includes('கீழ்க்காணும்'),
      index: i,
    });
    i++;
  }

  if (result.tables && !hadInlineTables) {
    for (let t = nextTableIndex; t < result.tables.length; t++) {
      blocks.push({ kind: 'table', table: result.tables[t] });
    }
  }
  return blocks;
}

/** Relative column weights from content length, so narrow columns (வ.எண்) stay narrow. */
export function columnWeights(table: TableBlock, colCount: number): number[] {
  const rows = [table.headers ?? [], ...table.rows];
  const w = Array.from({ length: colCount }, (_, c) => {
    let longest = 0;
    for (const r of rows) {
      const cell = String(r[c] ?? '');
      // Longest word bounds the minimum; overall length bounds the preference.
      const words = Math.max(0, ...cell.split(/\s+/).map((x) => x.length));
      longest = Math.max(longest, Math.min(cell.length, 40), words);
    }
    return Math.max(4, longest);
  });
  const total = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / total);
}
