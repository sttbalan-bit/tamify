import { assessTamilTextIntegrity } from './tamilTextIntegrity';
import type { EncodingType, TableBlock } from '../types';
import {
  convertLegacyToUnicode,
  fixVisualKombuOrder,
  looksLikeVisualKombuOrder,
  repairMixedLegacyArtifacts
} from './legacyConverters';
import { detectRuledGrids, locateCell, rowSpans, type PixelImage, type RuledGrid } from './pdfRuledTables';

export interface PdfRenderedPageImage {
  pageNumber: number;
  base64: string;
  mimeType: 'image/jpeg';
}

export interface PdfExtractionResult {
  pageCount: number;
  extractedText: string;
  tables: TableBlock[];
  isScannedImagePdf: boolean;
  /** The PDF has a text layer, but its Tamil is garbled by a broken font mapping (needs OCR). */
  textLayerBroken?: boolean;
  textLayerIssue?: string;
  renderedPageImages: PdfRenderedPageImage[];
  pageTexts: string[];
}

interface PositionedGlyphRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontEncoding?: EncodingType;
  precededBySpace?: boolean;
  hasLeadingSpace?: boolean;
  hasTrailingSpace?: boolean;
}

interface ClusteredRow {
  y: number;
  avgHeight: number;
  cells: Array<{ text: string; xStart: number; xEnd: number }>;
  plainText: string;
  continuationOfColIdx?: number;
}

/** Set per page while extracting: the page's fonts store ெ/ே/ை before their consonant. */
let visualKombuOrder = false;
/** Set per page: the page's font mixes real Tamil Unicode with C1/Latin-1 ligature slots. */
let hybridLegacyFont = false;

let pdfjsModulePromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

export async function getPdfJs() {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((mod) => {
      if (typeof window !== 'undefined' && mod.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
      }
      return mod;
    });
  }
  return pdfjsModulePromise;
}

export function decodeBase64ToUint8Array(base64OrDataUrl: string): Uint8Array {
  const cleanBase64 = base64OrDataUrl.includes(',')
    ? base64OrDataUrl.split(',')[1]
    : base64OrDataUrl;
  const trimmed = cleanBase64.replace(/\s+/g, '');

  if (typeof atob === 'function') {
    const binary = atob(trimmed);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(trimmed, 'base64'));
  }

  throw new Error('Base64 decoder unavailable in this runtime.');
}

function classifyPdfFontEncoding(fontFamily?: string): EncodingType | undefined {
  if (!fontFamily) return undefined;
  const f = fontFamily.toLowerCase();
  if (/bamini/.test(f)) return 'BAMINI';
  if (/vanavil|avvaiyar|kamban|senthamil|stmzh/.test(f)) return 'SOFTVIEW';
  if (/tscii/.test(f)) return 'TSCII';
  if (/(?:^|[-_\s+])tam(?:$|[-_\s])/.test(f)) return 'TAM';
  if (/(?:^|[-_\s+])tab(?:$|[-_\s])/.test(f)) return 'TAB';
  if (/shree|lipi/.test(f)) return 'SHREELIPI';
  if (/latha|nirmala|noto|tau[-_\s]|marutham|vijaya|tunga|arial|times|calibri|helvetica|courier/.test(f)) {
    return 'UNICODE';
  }
  return undefined;
}

function decodeCellRuns(runs: PositionedGlyphRun[], rowHeight: number): string {
  if (runs.length === 0) return '';

  const wordGapThreshold = Math.max(0.75, rowHeight * 0.12);
  const segments: Array<{ enc?: EncodingType; text: string }> = [];
  let prevEnd = runs[0].x;
  let prevHadTrailingSpace = false;

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const enc = run.fontEncoding;
    const raw = run.text.trim();
    if (!raw) continue;

    let sep = '';
    if (i > 0) {
      const gap = run.x - prevEnd;
      const startsWithCombining = /^[\u0BBE-\u0BCD\u0BD7,.:;)\]}]/.test(raw);
      const prevEndedWithOpener =
        segments.length > 0 && /[(/[{\-\u0BC6\u0BC7\u0BC8]$/.test(segments[segments.length - 1].text);

      if (
        !startsWithCombining &&
        !prevEndedWithOpener &&
        (run.precededBySpace ||
          run.hasLeadingSpace ||
          prevHadTrailingSpace ||
          gap >= wordGapThreshold)
      ) {
        sep = ' ';
      }
    }

    const lastSeg = segments[segments.length - 1];
    if (lastSeg && lastSeg.enc === enc && !sep) {
      lastSeg.text += raw;
    } else if (lastSeg && lastSeg.enc === enc && enc && enc !== 'UNICODE') {
      lastSeg.text += sep + raw;
    } else {
      if (sep && lastSeg) {
        lastSeg.text += sep;
      }
      segments.push({ enc, text: raw });
    }

    prevEnd = Math.max(prevEnd, run.x + run.width);
    prevHadTrailingSpace = Boolean(run.hasTrailingSpace);
  }

  const combined = segments
    .map((seg) => {
      if (seg.enc && seg.enc !== 'UNICODE') {
        return convertLegacyToUnicode(seg.text, seg.enc);
      }
      return visualKombuOrder ? fixVisualKombuOrder(seg.text) : seg.text;
    })
    .join('');

  return repairMixedLegacyArtifacts(combined, { assumeHybrid: hybridLegacyFont }).replace(/\s+/g, ' ').trim();
}

function clusterItemsIntoRows(items: PositionedGlyphRun[]): ClusteredRow[] {
  if (items.length === 0) return [];

  const heights = items.map((it) => it.height).filter((h) => h > 0).sort((a, b) => a - b);
  const medianHeight = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 11;
  const baseYTolerance = Math.max(2.2, Math.min(medianHeight * 0.42, 5.2));

  // Strict Spatial Reading Order: Top-to-Bottom (PDF Y descending), then Left-to-Right (X ascending)
  const sorted = [...items].sort((a, b) => {
    const tol = Math.max(2.0, Math.min(a.height, b.height, medianHeight) * 0.42);
    if (Math.abs(a.y - b.y) > tol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const rawRowGroups: PositionedGlyphRun[][] = [];
  for (const item of sorted) {
    const lastGroup = rawRowGroups[rawRowGroups.length - 1];
    if (!lastGroup) {
      rawRowGroups.push([item]);
      continue;
    }
    const groupAvgY = lastGroup.reduce((s, r) => s + r.y, 0) / lastGroup.length;
    const localTol = Math.min(baseYTolerance, Math.max(2.2, item.height * 0.44));
    if (Math.abs(groupAvgY - item.y) > localTol) {
      rawRowGroups.push([item]);
    } else {
      lastGroup.push(item);
    }
  }

  const rows: ClusteredRow[] = [];
  for (const group of rawRowGroups) {
    group.sort((a, b) => a.x - b.x);
    const rowHeight = group.reduce((acc, g) => acc + g.height, 0) / group.length || medianHeight;
    const avgCharWidth = Math.max(4.0, rowHeight * 0.46);
    // Use wider column-scale gap threshold (vs word spacing) so justified prose gaps don't shatter paragraphs
    const columnGapThreshold = Math.max(18, avgCharWidth * 3.2);

    const cells: Array<{ text: string; xStart: number; xEnd: number }> = [];
    let currentCellRuns: PositionedGlyphRun[] = [];
    let currentCellStart = group[0].x;
    let currentCellEnd = group[0].x + group[0].width;

    for (let i = 0; i < group.length; i++) {
      const run = group[i];
      if (i === 0) {
        currentCellRuns = [run];
        currentCellStart = run.x;
        currentCellEnd = run.x + run.width;
        continue;
      }

      const gap = run.x - currentCellEnd;
      if (gap >= columnGapThreshold) {
        const cellText = decodeCellRuns(currentCellRuns, rowHeight);
        if (cellText) {
          cells.push({
            text: cellText,
            xStart: currentCellStart,
            xEnd: currentCellEnd,
          });
        }
        currentCellRuns = [run];
        currentCellStart = run.x;
        currentCellEnd = run.x + run.width;
      } else {
        currentCellRuns.push(run);
        currentCellEnd = Math.max(currentCellEnd, run.x + run.width);
      }
    }

    const tailText = decodeCellRuns(currentCellRuns, rowHeight);
    if (tailText) {
      cells.push({
        text: tailText,
        xStart: currentCellStart,
        xEnd: currentCellEnd,
      });
    }

    if (cells.length > 0) {
      rows.push({
        y: group[0].y,
        avgHeight: rowHeight,
        cells,
        plainText: cells.map((c) => c.text).join(' '),
      });
    }
  }

  return rows;
}

function findBestColumnIndex(anchors: number[], xStart: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < anchors.length; i++) {
    const dist = Math.abs(anchors[i] - xStart);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function isRepeatedTableHeader(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase();
  return (
    /(?:வ\.?\s*எண்|வரிசை\s*எண்|sl\.?\s*no|s\.?\s*no)/.test(joined) &&
    cells.length >= 2
  );
}

function pruneEmptyColumns(matrix: string[][]): string[][] {
  if (matrix.length === 0) return matrix;
  const colCount = Math.max(...matrix.map((r) => r.length));
  const keepIndices: number[] = [];
  for (let c = 0; c < colCount; c++) {
    if (matrix.some((row) => (row[c] || '').trim().length > 0)) {
      keepIndices.push(c);
    }
  }
  if (keepIndices.length === 0) return matrix;
  return matrix.map((row) => keepIndices.map((c) => (row[c] || '').trim()));
}

function alignRowsToColumns(blockRows: ClusteredRow[]): {
  headers: string[];
  rows: string[][];
  matrix: string[][];
  columnAnchors: number[];
} {
  const columnAnchors: number[] = [];
  const anchorTolerance = 24;

  for (const row of blockRows) {
    if (row.cells.length < 2) continue;
    for (const cell of row.cells) {
      const existing = columnAnchors.findIndex(
        (anchor) => Math.abs(anchor - cell.xStart) <= anchorTolerance
      );
      if (existing === -1) {
        columnAnchors.push(cell.xStart);
      } else {
        columnAnchors[existing] = (columnAnchors[existing] + cell.xStart) / 2;
      }
    }
  }

  columnAnchors.sort((a, b) => a - b);
  const colCount = Math.max(2, columnAnchors.length);
  const rawMatrix: string[][] = [];

  for (const row of blockRows) {
    if (row.cells.length === 1 && rawMatrix.length > 0) {
      const single = row.cells[0];
      const colIdx =
        row.continuationOfColIdx !== undefined
          ? row.continuationOfColIdx
          : findBestColumnIndex(columnAnchors, single.xStart);
      const prevRow = rawMatrix[rawMatrix.length - 1];
      prevRow[colIdx] = prevRow[colIdx] ? `${prevRow[colIdx]} ${single.text}` : single.text;
      continue;
    }

    const lineCells = new Array<string>(colCount).fill('');
    for (const cell of row.cells) {
      const bestIdx = findBestColumnIndex(columnAnchors, cell.xStart);
      lineCells[bestIdx] = lineCells[bestIdx] ? `${lineCells[bestIdx]} ${cell.text}` : cell.text;
    }
    rawMatrix.push(lineCells);
  }

  const pruned = pruneEmptyColumns(rawMatrix);
  const [headerRow, ...dataRows] = pruned;
  return {
    headers: headerRow || [],
    rows: dataRows,
    matrix: pruned,
    columnAnchors,
  };
}

function isParallelTwoColumnList(matrix: string[][]): boolean {
  if (matrix.length < 3) return false;
  const colCount = matrix[0]?.length || 0;
  if (colCount !== 2 && colCount !== 3) return false;

  const rightColIdx = colCount - 1;
  let leftListHits = 0;
  let rightListHits = 0;

  for (const row of matrix) {
    const leftText =
      colCount === 3
        ? [row[0], row[1]].filter(Boolean).join(' ').trim()
        : (row[0] || '').trim();
    const rightText = (row[rightColIdx] || '').trim();

    if (/^(?:\d{1,2}\.|.*பள்ளிகள்)/.test(leftText)) leftListHits++;
    if (/^(?:\d{1,2}\.|.*பள்ளிகள்|\(ஒம்\))/.test(rightText)) rightListHits++;
  }

  return leftListHits >= 2 && rightListHits >= 2;
}

function isGenuineTabularBlock(matrix: string[][]): boolean {
  if (matrix.length < 2) return false;
  const colCount = matrix[0]?.length || 0;
  if (colCount < 2) return false;

  const totalCells = matrix.length * colCount;
  let nonEmptyCount = 0;
  const colOccupancy = new Array<number>(colCount).fill(0);

  for (const row of matrix) {
    for (let c = 0; c < colCount; c++) {
      if ((row[c] || '').trim().length > 0) {
        nonEmptyCount++;
        colOccupancy[c]++;
      }
    }
  }

  const denseCols = colOccupancy.filter((cnt) => cnt >= Math.ceil(matrix.length * 0.45)).length;
  const multiRowAlignedCols = colOccupancy.filter(
    (cnt) => cnt >= Math.max(2, Math.ceil(matrix.length * 0.45))
  ).length;
  const fillDensity = nonEmptyCount / totalCells;

  // Check if rows look like flowing Tamil/English prose sentences rather than structured fields
  const joinedAll = matrix.map((r) => r.join(' ')).join(' ');
  const looksLikeContinuousProse =
    colCount >= 3 &&
    fillDensity < 0.58 &&
    /(?:தொடர்பாக\.|அனுப்ப\s+இயலாத|கேட்டுக்|கொள்ளப்படுகிறார்கள்|தெரிவிக்கப்படுகிறது)/.test(joinedAll);

  if (looksLikeContinuousProse) return false;

  // Reject 2-3 line justified prose paragraphs whose floating words happen to create 4+ sparse X-slots
  if (colCount >= 4 && multiRowAlignedCols < 2) {
    return false;
  }

  const hasStructuredTableSignals =
    /(?:S\.?\s*No|Sl\.?\s*No|Staff|School|District|UDISE|Officer|Birth|Gender|Selection|Rank|வ\.எண்|பெயர்|பள்ளி|மாவட்டம்|தொகை)/i.test(
      matrix[0].join(' ')
    ) ||
    matrix.slice(1).some(
      (r) =>
        /^\d{1,6}\.?$/.test((r[0] || '').trim()) ||
        /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(
          r.join(' ')
        )
    );

  if (colCount >= 6) {
    if (hasStructuredTableSignals) {
      return denseCols >= 2 && multiRowAlignedCols >= 2 && fillDensity >= 0.35;
    }
    return multiRowAlignedCols >= Math.ceil(colCount * 0.55) && fillDensity >= 0.52;
  }

  // Allow official 2-column letterhead blocks cleanly without empty middle pipes,
  // or keep genuine tables when >= 2 columns are consistently populated
  return denseCols >= 2 && fillDensity >= 0.48;
}

function expandInlineNumberedItems(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const numberedMatches = cleaned.match(/\b\d{1,2}\.\s*[\u0B80-\u0BFF]/g);
  if (numberedMatches && numberedMatches.length >= 2) {
    return cleaned
      .split(/\s+(?=\d{1,2}\.\s*[\u0B80-\u0BFF])/g)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [cleaned];
}

function emitOrderedColumnLinesAsTablesOrProse(
  columnLines: string[],
  pageNumber: number,
  tableOffset: number
): { lines: string[]; tables: TableBlock[] } {
  const expanded: string[] = [];
  for (const rawLine of columnLines) {
    expanded.push(...expandInlineNumberedItems(rawLine));
  }

  const lines: string[] = [];
  const tables: TableBlock[] = [];
  let currentHeading: string | undefined;
  let currentNumberedRows: string[][] = [];

  const flushNumberedRows = () => {
    if (currentNumberedRows.length >= 2) {
      const idx = tableOffset + tables.length + 1;
      const tbl: TableBlock = {
        id: `pdf-page${pageNumber}-table-${idx}`,
        caption: currentHeading,
        headers: ['வ.எண்', 'விவரம் / பள்ளி பெயர்'],
        rows: currentNumberedRows,
      };
      tables.push(tbl);
      if (currentHeading) lines.push(currentHeading);
      lines.push(tbl.headers.join(' | '));
      for (const r of tbl.rows) {
        lines.push(r.join(' | '));
      }
      lines.push('');
    } else {
      if (currentHeading) lines.push(currentHeading);
      for (const r of currentNumberedRows) {
        lines.push(`${r[0]} ${r[1]}`.trim());
      }
    }
    currentHeading = undefined;
    currentNumberedRows = [];
  };

  for (const line of expanded) {
    const numMatch = line.match(/^(\d{1,2}\.)\s*(.+)$/);
    const isSignatureOrFooter = /(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்|பெறுநர்|நகல்|இணைப்பு)/.test(line);

    if (numMatch && !isSignatureOrFooter) {
      currentNumberedRows.push([numMatch[1], numMatch[2].trim()]);
      continue;
    }

    if (currentNumberedRows.length > 0) {
      flushNumberedRows();
    }

    if (/பள்ளிகள்/.test(line) && !isSignatureOrFooter) {
      currentHeading = line;
    } else {
      if (currentHeading) {
        lines.push(currentHeading);
        currentHeading = undefined;
      }
      lines.push(line);
    }
  }

  if (currentNumberedRows.length > 0 || currentHeading) {
    flushNumberedRows();
  }

  return { lines, tables };
}

function buildPageLinesAndTables(
  clusteredRows: ClusteredRow[],
  pageNumber: number,
  tableOffset: number
): { pageLines: string[]; pageTables: TableBlock[] } {
  const pageLines: string[] = [];
  const pageTables: TableBlock[] = [];
  let idx = 0;

  while (idx < clusteredRows.length) {
    const row = clusteredRows[idx];

    if (row.cells.length >= 2) {
      const blockRows: ClusteredRow[] = [row];
      const approxColAnchors: number[] = row.cells.map((c) => c.xStart);
      let j = idx + 1;

      while (j < clusteredRows.length) {
        const nextRow = clusteredRows[j];
        const verticalGap = Math.abs(clusteredRows[j - 1].y - nextRow.y);
        if (verticalGap > Math.max(42, row.avgHeight * 3.8)) {
          break;
        }

        if (nextRow.cells.length >= 2) {
          const hasBlockDataRows = blockRows.some(
            (br) =>
              /^\d{1,6}\.?$/.test((br.cells[0]?.text || '').trim()) ||
              /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(
                br.plainText
              )
          );
          if (hasBlockDataRows && isRepeatedTableHeader(nextRow.cells.map((c) => c.text))) {
            break;
          }
          blockRows.push(nextRow);
          for (const c of nextRow.cells) {
            if (!approxColAnchors.some((a) => Math.abs(a - c.xStart) <= 24)) {
              approxColAnchors.push(c.xStart);
              approxColAnchors.sort((a, b) => a - b);
            }
          }
          j++;
          continue;
        }

        if (
          nextRow.cells.length === 1 &&
          approxColAnchors.length >= 2 &&
          nextRow.cells[0].xStart >= approxColAnchors[1] - 20 &&
          verticalGap <= row.avgHeight * 2.5
        ) {
          const contColIdx = findBestColumnIndex(approxColAnchors, nextRow.cells[0].xStart);
          blockRows.push({ ...nextRow, continuationOfColIdx: contColIdx });
          j++;
          continue;
        }

        break;
      }

      if (blockRows.length >= 2) {
        const aligned = alignRowsToColumns(blockRows);

        // 1. De-interleave side-by-side 2-column numbered annexure lists into clean reading order
        if (isParallelTwoColumnList(aligned.matrix)) {
          const colCount = aligned.matrix[0]?.length || 2;
          const leftLines: string[] = [];
          const rightLines: string[] = [];
          const signatureTail: string[] = [];

          for (const r of aligned.matrix) {
            const leftVal =
              colCount === 3
                ? [r[0], r[1]].filter(Boolean).join(' ').trim()
                : (r[0] || '').trim();
            const rightVal = (r[colCount - 1] || '').trim();
            if (leftVal) leftLines.push(leftVal);
            if (rightVal) {
              if (/(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்)/.test(rightVal)) {
                signatureTail.push(rightVal);
              } else {
                rightLines.push(rightVal);
              }
            }
          }

          const leftBuilt = emitOrderedColumnLinesAsTablesOrProse(
            leftLines,
            pageNumber,
            tableOffset + pageTables.length
          );
          pageLines.push(...leftBuilt.lines);
          pageTables.push(...leftBuilt.tables);

          const rightBuilt = emitOrderedColumnLinesAsTablesOrProse(
            rightLines,
            pageNumber,
            tableOffset + pageTables.length
          );
          pageLines.push(...rightBuilt.lines);
          pageTables.push(...rightBuilt.tables);

          for (const sig of signatureTail) {
            pageLines.push(sig);
          }

          idx = j;
          continue;
        }

        // 2. Genuine relational / header table validation (reject justified-prose false tables)
        if (isGenuineTabularBlock(aligned.matrix)) {
          const tableIndex = tableOffset + pageTables.length + 1;
          pageTables.push({
            id: `pdf-page${pageNumber}-table-${tableIndex}`,
            headers: aligned.headers,
            rows: aligned.rows,
          });

          pageLines.push(aligned.headers.join(' | '));
          for (const r of aligned.rows) {
            pageLines.push(r.join(' | '));
          }
          pageLines.push('');
          idx = j;
          continue;
        }
      }
    }

    // Justified prose line or detached 2-column line: preserve clean spatial order without empty pipes.
    // Separate inline right-aligned signature fragments from trailing body prose if on the same line.
    if (
      row.cells.length >= 2 &&
      row.cells.some((c) => /(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்)/.test(c.text)) &&
      row.cells.some((c) => !/(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்|இணைப்பு)/.test(c.text))
    ) {
      const leftText = row.cells
        .filter((c) => !/(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்)/.test(c.text))
        .map((c) => c.text)
        .join(' ')
        .trim();
      const rightSig = row.cells
        .filter((c) => /(?:\(ஒம்\)|மாவட்டக்\s*கல்வி\s*அலுவலர்)/.test(c.text))
        .map((c) => c.text)
        .join(' ')
        .trim();
      if (leftText) pageLines.push(leftText);
      if (rightSig) pageLines.push(rightSig);
    } else {
      pageLines.push(row.plainText);
    }
    idx++;
  }

  return { pageLines, pageTables };
}

async function renderPdfPagesToImages(
  pdfDoc: any,
  maxPages: number
): Promise<PdfRenderedPageImage[]> {
  if (typeof document === 'undefined') {
    return [];
  }

  const images: PdfRenderedPageImage[] = [];
  const pagesToRender = Math.min(pdfDoc.numPages, maxPages);

  for (let p = 1; p <= pagesToRender; p++) {
    const page = await pdfDoc.getPage(p);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = baseViewport.width > 0 ? Math.min(1.85, 1120 / baseViewport.width) : 1.4;
    const viewport = page.getViewport({ scale: Math.max(1.15, targetScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

    images.push({
      pageNumber: p,
      base64,
      mimeType: 'image/jpeg',
    });

    canvas.width = 0;
    canvas.height = 0;
  }

  return images;
}

interface GridVisualLine {
  y: number;
  avgHeight: number;
  runs: PositionedGlyphRun[];
  plainText: string;
}

interface ColumnBand {
  start: number;
  end: number;
}

interface MasterGridState {
  headers: string[];
  colBands: ColumnBand[];
  isBottomAligned: boolean;
  tableRef: TableBlock;
}

function decodeRunGroupText(groupRuns: PositionedGlyphRun[]): string {
  if (groupRuns.length === 0) return '';
  const sorted = [...groupRuns].sort((a, b) => a.x - b.x);
  const parts: string[] = [];
  let buf = '';
  let bufEncoding: EncodingType | undefined = sorted[0].fontEncoding;

  const flushBuf = () => {
    if (!buf) return;
    if (bufEncoding && bufEncoding !== 'UNICODE' && bufEncoding !== 'AUTO_DETECT') {
      parts.push(convertLegacyToUnicode(buf, bufEncoding));
    } else {
      parts.push(visualKombuOrder ? fixVisualKombuOrder(buf) : buf);
    }
    buf = '';
  };

  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      const gap = r.x - (prev.x + prev.width);
      const refH = Math.min(prev.height || 10, r.height || 10);
      const needsSpace =
        Boolean(prev.hasTrailingSpace || r.precededBySpace || r.hasLeadingSpace) ||
        gap > Math.max(1.2, refH * 0.14);
      if (needsSpace) {
        buf += ' ';
      }
    }
    if (r.fontEncoding !== bufEncoding) {
      flushBuf();
      bufEncoding = r.fontEncoding;
    }
    buf += r.text;
  }
  flushBuf();

  return repairMixedLegacyArtifacts(parts.join(''), { assumeHybrid: hybridLegacyFont }).replace(/\s+/g, ' ').trim();
}

function groupRunsIntoVisualLines(runs: PositionedGlyphRun[]): GridVisualLine[] {
  if (runs.length === 0) return [];
  const sorted = [...runs].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 0.5) return b.y - a.y;
    return a.x - b.x;
  });

  const groups: PositionedGlyphRun[][] = [];
  const anchorYs: number[] = [];

  for (const r of sorted) {
    const tol = Math.max(1.8, Math.min(3.2, (r.height || 10) * 0.28));
    if (groups.length === 0 || Math.abs(anchorYs[anchorYs.length - 1] - r.y) > tol) {
      groups.push([r]);
      anchorYs.push(r.y);
    } else {
      groups[groups.length - 1].push(r);
    }
  }

  return groups.map((g, idx) => {
    const ordered = [...g].sort((a, b) => a.x - b.x);
    const avgHeight =
      ordered.reduce((acc, r) => acc + (r.height || 10), 0) / Math.max(1, ordered.length);
    return {
      y: anchorYs[idx],
      avgHeight,
      runs: ordered,
      plainText: decodeRunGroupText(ordered),
    };
  });
}

function isSignatureOrPageFooterLine(lineText: string): boolean {
  const t = lineText.trim();
  if (!t) return true;
  if (/^Page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(t)) return true;
  if (/(?:\(ஒம்\)|இணை\s+இயக்குநர்|மாவட்டக்\s+கல்வி\s+அலுவலர்|\(பணியாளர்\s+(?:தொகுதி|தாகுதி)\))/.test(t)) {
    return true;
  }
  return false;
}

function looksLikeHeaderBandLine(lineText: string): boolean {
  const t = lineText.trim();
  if (!t) return false;
  if (/^\s*(?:LIST\s+OF|STATEMENT|ANNEXURE)\b/i.test(t)) return false;
  if (
    /^\d{1,6}\.?$/.test(t) ||
    /^\d{1,6}\s+[A-Za-z]/.test(t) ||
    /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(t) ||
    /\b\d{6,12}\b/.test(t) ||
    /\b(?:Compassionate|Grounds|Employment|Seniority|Male|Female|GHS|GHSS|GGHSS|GBHSS|BEO|DEO|CEO|DIET|SCERT|GOVT|GOVERNMENT)\b/i.test(
      t
    )
  ) {
    return false;
  }
  return /(?:S\.?\s*No|Sl\.?\s*No|Staff|School|District|UDISE|ID|Birth|Gender|Mode|Appointment|Appointe|TNPSC|Selection|Year|Rank|Number|Service|Date|Junior|Assistant|Officer|Name|Code|வ\.எண்|பெயர்|பள்ளி|மாவட்டம்|^\s*(?:Mode|Date)\s+of\b)/i.test(
    t
  );
}

function countGridRunsCrossingBands(line: GridVisualLine, bands: ColumnBand[]): number {
  if (bands.length < 2) return 0;
  let crossings = 0;
  for (const r of line.runs) {
    if (r.width <= 4) continue;
    for (let b = 0; b < bands.length - 1; b++) {
      const divider = bands[b].end;
      if (r.x < divider - 2.5 && r.x + r.width > divider + 2.5) {
        crossings++;
        break;
      }
    }
  }
  return crossings;
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function detectColumnBandsFromLines(
  bodyLines: GridVisualLine[],
  avgHeight: number
): ColumnBand[] | null {
  if (bodyLines.length < 4) return null;
  const linesWithMultipleSpans = bodyLines.filter((l) => l.runs.length >= 4).length;
  if (linesWithMultipleSpans < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  for (const line of bodyLines) {
    for (const r of line.runs) {
      if (r.x < minX) minX = r.x;
      if (r.x + r.width > maxX) maxX = r.x + r.width;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX - minX < 80) return null;

  const step = 0.5;
  const bucketCount = Math.ceil((maxX - minX) / step) + 2;
  const crossing = new Uint16Array(bucketCount);

  for (const line of bodyLines) {
    for (const r of line.runs) {
      const leftEdge = r.x + 0.35;
      const rightEdge = r.x + Math.max(0.5, r.width) - 0.35;
      if (rightEdge <= leftEdge) continue;
      const bStart = Math.max(0, Math.floor((leftEdge - minX) / step));
      const bEnd = Math.min(bucketCount - 1, Math.ceil((rightEdge - minX) / step));
      for (let b = bStart; b <= bEnd; b++) {
        crossing[b]++;
      }
    }
  }

  const dividers: number[] = [];
  let inZero = false;
  let zeroStart = 0;

  for (let b = 0; b < bucketCount; b++) {
    if (crossing[b] === 0) {
      if (!inZero) {
        inZero = true;
        zeroStart = b;
      }
    } else if (inZero) {
      inZero = false;
      const gStartX = minX + zeroStart * step;
      const gEndX = minX + b * step;
      if (gStartX > minX + 4 && gEndX < maxX - 4) {
        const gMid = (gStartX + gEndX) / 2;
        const pairGaps: number[] = [];
        for (const line of bodyLines) {
          let leftMax = -Infinity;
          let rightMin = Infinity;
          for (const r of line.runs) {
            const center = r.x + r.width / 2;
            if (center <= gMid) {
              leftMax = Math.max(leftMax, r.x + r.width);
            } else {
              rightMin = Math.min(rightMin, r.x);
            }
          }
          if (leftMax > -Infinity && rightMin < Infinity) {
            pairGaps.push(rightMin - leftMax);
          }
        }
        const gutterWidth = gEndX - gStartX;
        const medGap = medianNumber(pairGaps);
        const minAcceptWidth = Math.max(4.0, avgHeight * 0.5);
        const minMedGap = Math.max(6.0, avgHeight * 0.78);
        if (gutterWidth >= minAcceptWidth || (pairGaps.length >= 2 && medGap >= minMedGap)) {
          if (dividers.length === 0 || gMid - dividers[dividers.length - 1] >= 8) {
            dividers.push(gMid);
          }
        }
      }
    }
  }

  if (dividers.length < 3) return null;

  const rawBands: ColumnBand[] = [];
  let prevStart = -Infinity;
  for (const d of dividers) {
    rawBands.push({ start: prevStart, end: d });
    prevStart = d;
  }
  rawBands.push({ start: prevStart, end: Infinity });

  // Verify band occupancy across multiple rows to avoid splitting sparse prose lines
  const colRowCounts = new Array<number>(rawBands.length).fill(0);
  for (const line of bodyLines) {
    const hitCols = new Set<number>();
    for (const r of line.runs) {
      const center = r.x + r.width / 2;
      const cIdx = rawBands.findIndex((b) => center >= b.start && center < b.end);
      if (cIdx !== -1) hitCols.add(cIdx);
    }
    for (const cIdx of hitCols) colRowCounts[cIdx]++;
  }

  const nonEmptyBands = rawBands.filter((_, idx) => colRowCounts[idx] > 0);
  if (nonEmptyBands.length < 4) return null;

  // Re-join boundary dividers for pruned empty columns cleanly
  const bands: ColumnBand[] = nonEmptyBands.map((b, idx) => ({
    start: idx === 0 ? -Infinity : nonEmptyBands[idx - 1].end,
    end: idx === nonEmptyBands.length - 1 ? Infinity : b.end,
  }));

  const multiRowPopulated = bands.filter((_, idx) => {
    let rows = 0;
    for (const line of bodyLines) {
      if (
        line.runs.some((r) => {
          const c = r.x + r.width / 2;
          return c >= bands[idx].start && c < bands[idx].end;
        })
      ) {
        rows++;
      }
    }
    return rows >= Math.max(2, Math.ceil(bodyLines.length * 0.4));
  }).length;

  if (multiRowPopulated < Math.max(3, Math.ceil(bands.length * 0.45))) {
    return null;
  }

  return bands;
}

function projectVisualLineToColumns(line: GridVisualLine, colBands: ColumnBand[]): string[] {
  const perColRuns: PositionedGlyphRun[][] = Array.from({ length: colBands.length }, () => []);
  for (const r of line.runs) {
    const mid = r.x + r.width / 2;
    let colIdx = colBands.findIndex((b) => mid >= b.start && mid < b.end);
    if (colIdx === -1) colIdx = colBands.length - 1;
    perColRuns[colIdx].push(r);
  }
  return perColRuns.map((g) => decodeRunGroupText(g));
}

function joinWrappedCellFragments(fragments: string[], headerHint: string): string {
  const nonEmpty = fragments.map((f) => f.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return '';
  let out = nonEmpty[0];
  const isDistrictCol = /district|மாவட்டம்/i.test(headerHint || '');
  for (let i = 1; i < nonEmpty.length; i++) {
    const next = nonEmpty[i];
    const isUpperSplitTail =
      isDistrictCol && /^[A-Z]{4,}$/.test(out.split(/\s+/).pop() || '') && /^[A-Z]{1,3}$/.test(next);
    const isKnownDistrictWrap = /(?:TIRUVANNAMALA\s*I|RAMANATHAPUR\s*AM|TIRUCHIRAPPALL\s*I|MAYILADUTHUR\s*AI)$/i.test(
      `${out}${next}`
    );
    if (isUpperSplitTail || isKnownDistrictWrap) {
      out += next;
    } else {
      out += ` ${next}`;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function isLikelyGridAnchorRow(cells: string[]): boolean {
  const col0 = (cells[0] || '').trim();
  if (/^(?:S\.?\s*No|Sl\.?\s*No|No\.?|வ\.எண்)\.?$/i.test(col0)) return false;
  if (/^\d{1,6}\.?$/.test(col0)) return true;
  const joined = cells.join(' ');
  if (looksLikeHeaderBandLine(joined)) return false;
  const nonEmptyCount = cells.filter((c) => c.trim().length > 0).length;
  const hasDateOrId =
    /\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(joined) ||
    /\b\d{7,12}\b/.test(joined);
  return nonEmptyCount >= Math.max(3, Math.floor(cells.length * 0.45)) && (hasDateOrId || col0.length > 0);
}

function mergeProjectedDataRows(
  projectedRows: Array<{ cells: string[]; y: number }>,
  headers: string[],
  priorBottomAligned?: boolean
): { rows: string[][]; isBottomAligned: boolean } {
  if (projectedRows.length === 0) return { rows: [], isBottomAligned: Boolean(priorBottomAligned) };
  const colCount = headers.length;
  const anchorFlags = projectedRows.map((r) => isLikelyGridAnchorRow(r.cells));
  const firstAnchorIdx = anchorFlags.findIndex(Boolean);
  if (firstAnchorIdx === -1) {
    return {
      rows: projectedRows.map((r) => r.cells),
      isBottomAligned: Boolean(priorBottomAligned),
    };
  }

  let lastAnchorIdx = -1;
  for (let i = anchorFlags.length - 1; i >= 0; i--) {
    if (anchorFlags[i]) {
      lastAnchorIdx = i;
      break;
    }
  }

  // Detect bottom-aligned wrapped cells (sub-rows appear BEFORE their S.No/anchor row)
  const hasPreFirstAnchorSubRows = firstAnchorIdx > 0;
  const hasPostLastAnchorSubRows = lastAnchorIdx >= 0 && lastAnchorIdx < projectedRows.length - 1;
  const hasUpwardSemanticCues = projectedRows.some((r, idx) => {
    if (anchorFlags[idx] || idx + 1 >= projectedRows.length || !anchorFlags[idx + 1]) return false;
    const subText = r.cells.join(' ');
    const nextText = projectedRows[idx + 1].cells.join(' ');
    return (
      (/compassionate/i.test(subText) && /grounds/i.test(nextText)) ||
      (/employment/i.test(subText) && /seniority/i.test(nextText))
    );
  });

  const isBottomAligned =
    Boolean(priorBottomAligned) ||
    hasPreFirstAnchorSubRows ||
    (!hasPostLastAnchorSubRows && hasUpwardSemanticCues);

  const mergedRows: string[][] = [];

  if (isBottomAligned) {
    let pendingSubRows: string[][] = [];
    for (let i = 0; i < projectedRows.length; i++) {
      if (anchorFlags[i]) {
        const anchorCells = projectedRows[i].cells;
        const combined = Array.from({ length: colCount }, (_, c) =>
          joinWrappedCellFragments(
            [...pendingSubRows.map((sub) => sub[c] || ''), anchorCells[c] || ''],
            headers[c] || ''
          )
        );
        mergedRows.push(combined);
        pendingSubRows = [];
      } else {
        pendingSubRows.push(projectedRows[i].cells);
      }
    }
    if (pendingSubRows.length > 0 && mergedRows.length > 0) {
      const last = mergedRows[mergedRows.length - 1];
      for (let c = 0; c < colCount; c++) {
        last[c] = joinWrappedCellFragments(
          [last[c], ...pendingSubRows.map((sub) => sub[c] || '')],
          headers[c] || ''
        );
      }
    }
  } else {
    let pendingPre: string[][] = [];
    for (let i = 0; i < projectedRows.length; i++) {
      if (anchorFlags[i]) {
        const combined = Array.from({ length: colCount }, (_, c) =>
          joinWrappedCellFragments(
            [...pendingPre.map((sub) => sub[c] || ''), projectedRows[i].cells[c] || ''],
            headers[c] || ''
          )
        );
        mergedRows.push(combined);
        pendingPre = [];
      } else if (mergedRows.length > 0) {
        const prev = mergedRows[mergedRows.length - 1];
        for (let c = 0; c < colCount; c++) {
          if ((projectedRows[i].cells[c] || '').trim()) {
            prev[c] = joinWrappedCellFragments(
              [prev[c], projectedRows[i].cells[c]],
              headers[c] || ''
            );
          }
        }
      } else {
        pendingPre.push(projectedRows[i].cells);
      }
    }
  }

  return {
    rows: mergedRows.filter((row) => row.some((c) => c.trim().length > 0)),
    isBottomAligned,
  };
}

function tryExtractDenseGridPage(
  runs: PositionedGlyphRun[],
  pageNumber: number,
  tableOffset: number,
  masterGrid: MasterGridState | null
): {
  handled: boolean;
  pageLines: string[];
  newTable?: TableBlock;
  updatedMasterGrid: MasterGridState | null;
  continuesPreviousTable: boolean;
} {
  const visualLines = groupRunsIntoVisualLines(runs);
  if (visualLines.length < 2) {
    return {
      handled: false,
      pageLines: [],
      updatedMasterGrid: masterGrid,
      continuesPreviousTable: false,
    };
  }

  // Locate body span (excluding leading large/wide title and trailing signature/footer block)
  let bodyStart = visualLines.findIndex(
    (l) => l.runs.length >= 3 || isLikelyGridAnchorRow([l.plainText]) || looksLikeHeaderBandLine(l.plainText)
  );
  if (bodyStart === -1) bodyStart = 0;

  let bodyEnd = visualLines.length - 1;
  while (bodyEnd > bodyStart && isSignatureOrPageFooterLine(visualLines[bodyEnd].plainText)) {
    bodyEnd--;
  }

  const candidateBodyLines = visualLines.slice(bodyStart, bodyEnd + 1);
  const bodyHeights = candidateBodyLines.map((l) => l.avgHeight);
  const bodyMedianHeight = medianNumber(bodyHeights) || 10;

  // Decide whether this page continues an existing MasterGrid or starts a fresh dense >=4-col grid
  let activeBands: ColumnBand[] | null = null;
  let continuesMaster = false;

  if (masterGrid && candidateBodyLines.length >= 1) {
    const fittingCount = candidateBodyLines.filter(
      (l) => countGridRunsCrossingBands(l, masterGrid.colBands) === 0
    ).length;
    const hasTabularSignals = candidateBodyLines.some((l) => {
      const proj = projectVisualLineToColumns(l, masterGrid.colBands);
      return (
        isLikelyGridAnchorRow(proj) ||
        proj.filter(Boolean).length >= 2 ||
        looksLikeHeaderBandLine(l.plainText)
      );
    });
    if (hasTabularSignals && fittingCount / candidateBodyLines.length >= 0.7) {
      activeBands = masterGrid.colBands;
      continuesMaster = true;
    }
  }

  if (!activeBands) {
    // Strip top single-run wide title before discovering fresh column gutters
    let firstMultiIdx = candidateBodyLines.findIndex((l) => l.runs.length >= 4);
    if (firstMultiIdx === -1) firstMultiIdx = 0;
    const discoverySlice = candidateBodyLines.slice(firstMultiIdx);
    activeBands = detectColumnBandsFromLines(discoverySlice, bodyMedianHeight);
    if (!activeBands) {
      return {
        handled: false,
        pageLines: [],
        updatedMasterGrid: null,
        continuesPreviousTable: false,
      };
    }
  }

  // Refine top title vs multi-line column header boundaries using activeBands
  let tableStartIdx = bodyStart;
  while (tableStartIdx < bodyEnd) {
    const line = visualLines[tableStartIdx];
    const crossings = countGridRunsCrossingBands(line, activeBands);
    const isLargerTitle =
      line.avgHeight > bodyMedianHeight * 1.18 &&
      !/\b\d{1,2}[-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[-/]\d{2,4}\b/i.test(
        line.plainText
      );
    const isBannerTitle =
      isLargerTitle ||
      /^\s*(?:LIST\s+OF|STATEMENT|ANNEXURE)\b/i.test(line.plainText) ||
      (line.runs.length <= 2 && crossings >= 1);
    if (isBannerTitle && !isLikelyGridAnchorRow(projectVisualLineToColumns(line, activeBands))) {
      tableStartIdx++;
    } else {
      break;
    }
  }

  const leadingLines = visualLines
    .slice(0, tableStartIdx)
    .map((l) => l.plainText)
    .filter(Boolean);
  const trailingLines = visualLines
    .slice(bodyEnd + 1)
    .map((l) => l.plainText)
    .filter(Boolean);

  const tableVisualLines = visualLines.slice(tableStartIdx, bodyEnd + 1);
  if (tableVisualLines.length === 0) {
    return {
      handled: false,
      pageLines: [],
      updatedMasterGrid: masterGrid,
      continuesPreviousTable: false,
    };
  }

  // Identify multi-line header band at top of tableVisualLines (if present)
  let dataStartRelIdx = 0;
  const headerLines: GridVisualLine[] = [];

  for (let i = 0; i < Math.min(5, tableVisualLines.length); i++) {
    const line = tableVisualLines[i];
    const projected = projectVisualLineToColumns(line, activeBands);
    if (isLikelyGridAnchorRow(projected)) {
      break;
    }
    if (looksLikeHeaderBandLine(line.plainText)) {
      headerLines.push(line);
      dataStartRelIdx = i + 1;
      continue;
    }
    // Bridge intermediate sparse header sub-lines (e.g. "If TNPSC ," / "Date of" above "S.No ...", or "Junior Assistant | Number Service" immediately below "S.No ...")
    const nextLine = tableVisualLines[i + 1];
    if (
      nextLine &&
      i <= 2 &&
      looksLikeHeaderBandLine(nextLine.plainText) &&
      !/\b(?:Compassionate|Grounds|Employment|Seniority)\b/i.test(line.plainText)
    ) {
      headerLines.push(line);
      dataStartRelIdx = i + 1;
      continue;
    }
    break;
  }

  const mergedPageHeaders = Array.from({ length: activeBands.length }, (_, c) =>
    headerLines
      .map((hl) => projectVisualLineToColumns(hl, activeBands!)[c] || '')
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
  const hasDetectedHeader = mergedPageHeaders.some((h) => h.length > 0);

  let effectiveHeaders = continuesMaster && masterGrid ? masterGrid.headers : mergedPageHeaders;
  if (!hasDetectedHeader && !continuesMaster) {
    effectiveHeaders = Array.from({ length: activeBands.length }, (_, c) => `Column ${c + 1}`);
  } else if (
    continuesMaster &&
    masterGrid &&
    hasDetectedHeader &&
    mergedPageHeaders.filter(Boolean).length >= masterGrid.headers.filter(Boolean).length &&
    mergedPageHeaders.every(
      (h, idx) => !h || !masterGrid.headers[idx] || masterGrid.headers[idx].length <= h.length
    )
  ) {
    // Keep richer header variant if page repeats complete columns
    effectiveHeaders = mergedPageHeaders;
  }

  const dataVisualLines = tableVisualLines.slice(dataStartRelIdx);
  const projectedData = dataVisualLines.map((l) => ({
    cells: projectVisualLineToColumns(l, activeBands!),
    y: l.y,
  }));

  const { rows: dataRows, isBottomAligned } = mergeProjectedDataRows(
    projectedData,
    effectiveHeaders,
    continuesMaster ? masterGrid?.isBottomAligned : undefined
  );

  // Strip accidental repeated header rows inside dataRows
  const normKey = (arr: string[]) =>
    arr
      .map((s) => s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, ''))
      .join('|');
  const masterHeaderNorm = normKey(effectiveHeaders);
  const cleanedDataRows = dataRows.filter(
    (row) => row.some((c) => c.trim().length > 0) && normKey(row) !== masterHeaderNorm
  );

  const normCaption = (masterGrid?.tableRef.caption || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const filteredLeadingLines =
    continuesMaster && normCaption
      ? leadingLines.filter((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() !== normCaption)
      : leadingLines;

  const pageLines: string[] = [...filteredLeadingLines];

  if (continuesMaster && masterGrid) {
    masterGrid.tableRef.rows.push(...cleanedDataRows);
    for (const r of cleanedDataRows) {
      pageLines.push(r.join(' | '));
    }
    pageLines.push(...trailingLines);
    return {
      handled: true,
      pageLines,
      updatedMasterGrid: {
        ...masterGrid,
        headers: effectiveHeaders,
        isBottomAligned,
      },
      continuesPreviousTable: filteredLeadingLines.length === 0,
    };
  }

  const newTable: TableBlock = {
    id: `pdf-page${pageNumber}-table-${tableOffset + 1}`,
    caption: leadingLines.length > 0 ? leadingLines[leadingLines.length - 1] : undefined,
    headers: effectiveHeaders,
    rows: cleanedDataRows,
  };

  pageLines.push(effectiveHeaders.join(' | '));
  for (const r of cleanedDataRows) {
    pageLines.push(r.join(' | '));
  }
  if (trailingLines.length > 0) {
    pageLines.push('');
    pageLines.push(...trailingLines);
  }

  return {
    handled: true,
    pageLines,
    newTable,
    updatedMasterGrid: {
      headers: effectiveHeaders,
      colBands: activeBands,
      isBottomAligned,
      tableRef: newTable,
    },
    continuesPreviousTable: false,
  };
}


/* ------------------------------------------------------------------ */
/* Ruled (bordered) tables                                             */
/* ------------------------------------------------------------------ */

const RULED_RENDER_SCALE = 2;
const MAX_RULED_PAGES = 80;

type RuledSegment =
  | { kind: 'prose'; runs: PositionedGlyphRun[] }
  | { kind: 'table'; rows: string[][]; ncols: number };

/** Text of one cell: runs grouped into visual lines (top to bottom), decoded, joined. */
function decodeMultiLineCell(runs: PositionedGlyphRun[]): string {
  if (!runs.length) return '';
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PositionedGlyphRun[][] = [];
  for (const r of sorted) {
    const line = lines[lines.length - 1];
    const tol = Math.max(1.5, 0.5 * Math.max(r.height, line?.[0]?.height || 0));
    if (line && Math.abs(line[0].y - r.y) <= tol) line.push(r);
    else lines.push([r]);
  }
  return lines
    .map((l) => {
      const byX = l.sort((a, b) => a.x - b.x);
      const h = byX.reduce((s, r) => s + r.height, 0) / byX.length;
      return decodeCellRuns(byX, h);
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function renderPageBitmap(page: any): Promise<{ img: PixelImage; viewport: any } | null> {
  if (typeof document === 'undefined') return null;
  const viewport = page.getViewport({ scale: RULED_RENDER_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D | null;
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = 0;
  canvas.height = 0;
  return { img: { data: id.data, width: id.width, height: id.height }, viewport };
}

/**
 * Splits a page into prose and bordered-table segments (top to bottom) using the drawn cell
 * borders. Returns null when the page has no ruled table (or bitmaps are unavailable).
 */
async function tryRuledTablesPage(page: any, runs: PositionedGlyphRun[]): Promise<RuledSegment[] | null> {
  if (runs.length < 6) return null;
  let rendered: { img: PixelImage; viewport: any } | null = null;
  try {
    rendered = await renderPageBitmap(page);
  } catch {
    return null;
  }
  if (!rendered) return null;
  const grids: RuledGrid[] = detectRuledGrids(rendered.img);
  if (!grids.length) return null;

  const { viewport } = rendered;
  const located = runs.map((run) => {
    const [px, py] = viewport.convertToViewportPoint(run.x + Math.min(2, run.width / 2), run.y + run.height * 0.3);
    return { run, px, py };
  });

  const segments: Array<RuledSegment & { top: number }> = [];
  const buckets = grids.map(() => new Map<string, PositionedGlyphRun[]>());
  const prose: Array<{ run: PositionedGlyphRun; py: number }> = [];

  for (const it of located) {
    let placed = false;
    for (let g = 0; g < grids.length && !placed; g++) {
      const loc = locateCell(grids[g], it.px, it.py);
      if (!loc) continue;
      const key = `${loc[0]}:${loc[1]}`;
      const list = buckets[g].get(key) || [];
      list.push(it.run);
      buckets[g].set(key, list);
      placed = true;
    }
    if (!placed) prose.push({ run: it.run, py: it.py });
  }

  grids.forEach((grid, g) => {
    const ncols = grid.xs.length - 1;
    const rows: string[][] = [];
    for (let r = 0; r < grid.ys.length - 1; r++) {
      const row = new Array(ncols).fill('');
      for (const [start] of rowSpans(grid, r)) {
        row[start] = decodeMultiLineCell(buckets[g].get(`${r}:${start}`) || []);
      }
      if (row.some((c) => c)) rows.push(row);
    }
    if (rows.length) segments.push({ kind: 'table', rows, ncols, top: grid.bbox.y1 });
  });
  if (!segments.length) return null;

  // Prose between / around the tables keeps its vertical position.
  const bounds = [-Infinity, ...grids.map((gr) => gr.bbox.y1), Infinity];
  for (let i = 0; i < bounds.length - 1; i++) {
    const part = prose.filter((it) => it.py >= bounds[i] && it.py < bounds[i + 1]).map((it) => it.run);
    if (part.length) segments.push({ kind: 'prose', runs: part, top: i === 0 ? -1 : bounds[i] + 0.5 });
  }
  segments.sort((a, b) => a.top - b.top);
  return segments.map(({ top: _top, ...seg }) => seg as RuledSegment);
}

const headerKeyOf = (cells: string[]) => cells.filter(Boolean).join('|').replace(/\s+/g, '');

/** Caption rows (one merged cell), header row, then body. Data rows start with a serial number. */
function splitRuledRows(rows: string[][], ncols: number): { caption: string[]; header: string[] | null; body: string[][] } {
  const serial = (c: string) => /^\(?\d+\s*(?:\(?[a-zA-Z]\)?)?[.)]?$/.test(c.trim());
  const minHeaderCells = Math.max(2, Math.ceil(ncols * 0.5));
  let h = -1;
  for (let i = 0; i < rows.length; i++) {
    const filled = rows[i].filter(Boolean).length;
    if (serial(rows[i][0] || '')) break;
    if (filled >= minHeaderCells) {
      h = i;
      break;
    }
    if (filled > 1) break;
  }
  if (h < 0) return { caption: [], header: null, body: rows };
  return {
    caption: rows.slice(0, h).map((r) => r.filter(Boolean).join(' ')),
    header: rows[h],
    body: rows.slice(h + 1)
  };
}

const isPageNumberLine = (l: string) => /^[\s.\-–—]*\d{1,3}[\s.\-–—]*$/.test(l) || /^page\s*\d+/i.test(l.trim());

export async function extractPdfFromBytes(
  bytes: Uint8Array,
  options: { renderScannedPages?: boolean; maxScannedPages?: number } = {}
): Promise<PdfExtractionResult> {
  const pdfjs = await getPdfJs();
  const isNodeEnv = typeof window === 'undefined';

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    ...(isNodeEnv ? { disableWorker: true } : {}),
  } as any);

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const pageTexts: string[] = [];
  const pageContinuesTable: boolean[] = [];
  const allTables: TableBlock[] = [];
  let masterGrid: MasterGridState | null = null;
  let lastRuled: { table: TableBlock; headerKey: string; ncols: number } | null = null;
  let prevPageVisual = false;

  try {
    for (let p = 1; p <= pageCount; p++) {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      const stylesMap: Record<string, { fontFamily?: string }> = (textContent as any).styles || {};
      const resolvedFontEncodings: Record<string, EncodingType | undefined> = {};

      for (const [fontKey, styleObj] of Object.entries(stylesMap)) {
        let family = styleObj?.fontFamily || '';
        try {
          const commonObj = (page as any).commonObjs?.has?.(fontKey)
            ? (page as any).commonObjs.get(fontKey)
            : null;
          if (commonObj?.name) {
            family = `${family} ${commonObj.name}`;
          }
        } catch {
          // Ignore unavailable font descriptor objects
        }
        resolvedFontEncodings[fontKey] = classifyPdfFontEncoding(family);
      }

      const runs: PositionedGlyphRun[] = [];
      let pendingSpaceGap = false;

      for (const rawItem of textContent.items as any[]) {
        if (!rawItem || typeof rawItem.str !== 'string') continue;
        const rawStr = rawItem.str;

        if (!rawStr.trim()) {
          if (rawStr.length > 0) pendingSpaceGap = true;
          continue;
        }

        const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [1, 0, 0, 12, 0, 0];
        const height = Math.abs(rawItem.height || Math.hypot(transform[2] || 0, transform[3] || 11) || 11);
        const width = Math.max(0, Number(rawItem.width) || rawStr.trim().length * height * 0.45);
        const fontName = rawItem.fontName as string | undefined;

        runs.push({
          text: rawStr,
          x: Number(transform[4]) || 0,
          y: Number(transform[5]) || 0,
          width,
          height,
          fontEncoding: fontName ? resolvedFontEncodings[fontName] : undefined,
          precededBySpace: pendingSpaceGap,
          hasLeadingSpace: /^\s/.test(rawStr),
          hasTrailingSpace: /\s$/.test(rawStr),
        });
        pendingSpaceGap = false;
      }

      const pageVisual = looksLikeVisualKombuOrder(runs.map((r) => r.text));
      hybridLegacyFont =
        hybridLegacyFont ||
        runs.filter((r) => /[\u0B80-\u0BFF]/.test(r.text) && /[\u007F-\u00EE]/.test(r.text)).length >= 3;
      visualKombuOrder = pageVisual || prevPageVisual;
      prevPageVisual = visualKombuOrder;

      const ruledSegments = p <= MAX_RULED_PAGES ? await tryRuledTablesPage(page, runs) : null;
      if (ruledSegments) {
        visualKombuOrder = pageVisual || prevPageVisual;
        const pageLines: string[] = [];
        let pageStartsWithContinuation = false;
        let sawContent = false;
        for (const seg of ruledSegments) {
          if (seg.kind === 'prose') {
            const clustered = clusterItemsIntoRows(seg.runs);
            const built = buildPageLinesAndTables(clustered, p, allTables.length);
            const meaningful = built.pageLines.filter((l) => l.trim() && !isPageNumberLine(l));
            if (!meaningful.length) continue;
            allTables.push(...built.pageTables);
            pageLines.push(...built.pageLines);
            sawContent = true;
            lastRuled = null;
            continue;
          }
          const { caption, header, body } = splitRuledRows(seg.rows, seg.ncols);
          const headerKey = header ? headerKeyOf(header) : '';
          const continues =
            lastRuled !== null && lastRuled.ncols === seg.ncols && (!header || headerKey === lastRuled.headerKey) && !caption.length;
          const newRows = body.filter((r) => !lastRuled || headerKeyOf(r) !== lastRuled.headerKey).filter((r) => headerKeyOf(r) !== headerKey);
          if (continues && lastRuled) {
            lastRuled.table.rows.push(...newRows);
            if (!sawContent) pageStartsWithContinuation = true;
          } else {
            const table: TableBlock = {
              id: `pdf-ruled-p${p}-t${allTables.length + 1}`,
              headers: header || new Array(seg.ncols).fill('').map((_, i) => `Column_${i + 1}`),
              rows: header ? newRows : seg.rows,
              caption: caption.length ? caption.join(' ') : undefined
            };
            allTables.push(table);
            lastRuled = { table, headerKey: headerKey || headerKeyOf(table.headers), ncols: seg.ncols };
            if (caption.length) pageLines.push(...caption);
            if (header) pageLines.push(header.join(' | '));
          }
          pageLines.push(...(continues ? newRows : header ? newRows : seg.rows).map((r) => r.join(' | ')));
          sawContent = true;
        }
        masterGrid = null;
        pageTexts.push(pageLines.join('\n').trim());
        pageContinuesTable.push(pageStartsWithContinuation);
        continue;
      }
      lastRuled = null;

      const denseGridAttempt = tryExtractDenseGridPage(runs, p, allTables.length, masterGrid);
      if (denseGridAttempt.handled) {
        masterGrid = denseGridAttempt.updatedMasterGrid;
        if (denseGridAttempt.newTable) {
          allTables.push(denseGridAttempt.newTable);
        }
        pageTexts.push(denseGridAttempt.pageLines.join('\n').trim());
        pageContinuesTable.push(denseGridAttempt.continuesPreviousTable);
        continue;
      }

      masterGrid = null;
      const clustered = clusterItemsIntoRows(runs);
      const { pageLines, pageTables } = buildPageLinesAndTables(clustered, p, allTables.length);
      allTables.push(...pageTables);
      pageTexts.push(pageLines.join('\n').trim());
      pageContinuesTable.push(false);
    }

    let combinedText = '';
    for (let i = 0; i < pageTexts.length; i++) {
      const txt = pageTexts[i];
      if (!txt) continue;
      if (!combinedText) {
        combinedText = txt;
      } else {
        combinedText += (pageContinuesTable[i] ? '\n' : '\n\n') + txt;
      }
    }
    combinedText = combinedText.trim();
    const meaningfulChars = combinedText.replace(/[\s\n\r|_-]+/g, '').length;
    const isScannedImagePdf = meaningfulChars < Math.max(20, Math.min(pageCount, 3) * 12);
    const integrity = isScannedImagePdf ? null : assessTamilTextIntegrity(combinedText);
    const textLayerBroken = Boolean(integrity?.broken);

    let renderedPageImages: PdfRenderedPageImage[] = [];
    if ((isScannedImagePdf || textLayerBroken) && options.renderScannedPages !== false) {
      renderedPageImages = await renderPdfPagesToImages(pdfDoc, options.maxScannedPages ?? 8);
    }

    return {
      pageCount,
      extractedText: combinedText,
      tables: allTables,
      isScannedImagePdf,
      textLayerBroken,
      textLayerIssue: integrity?.reason,
      renderedPageImages,
      pageTexts,
    };
  } finally {
    visualKombuOrder = false;
    hybridLegacyFont = false;
    try {
      if (typeof (pdfDoc as any).destroy === 'function') {
        await (pdfDoc as any).destroy();
      } else if (typeof (pdfDoc as any).cleanup === 'function') {
        await (pdfDoc as any).cleanup();
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function extractPdfLocally(
  base64OrDataUrl: string,
  options: { renderScannedPages?: boolean; maxScannedPages?: number } = {}
): Promise<PdfExtractionResult> {
  const bytes = decodeBase64ToUint8Array(base64OrDataUrl);
  return extractPdfFromBytes(bytes, options);
}
