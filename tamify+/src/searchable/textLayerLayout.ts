/**
 * Phase 3 — place OCR lines on a page.
 *
 * OCR gives text per line but no coordinates. Lines are aligned in reading
 * order to the ink bands detected on the page image by dynamic programming on
 * expected width (characters × estimated character width): bands can be
 * skipped (stamps, page numbers), a line can span two bands (wrapped), and two
 * lines can share one band (split vertically or side by side). Inside a band,
 * each word is placed over its own ink segment so highlights fit words.
 * Search/copy text is always exact; positions remain estimates.
 */
import type { LineBand, Segment } from './lineBands';

/** Coordinates in "display space": PDF points, origin bottom-left, page as shown (rotation applied). */
export interface Placement {
  text: string;
  x: number;
  baseline: number;
  width: number;
  fontSize: number;
}

export interface LayoutInput {
  lines: string[];
  bands: LineBand[];
  imageWidth: number;
  imageHeight: number;
  /** Displayed page size in points (rotation already applied). */
  pageWidth: number;
  pageHeight: number;
}

export function reconcileBands(bands: LineBand[], count: number): LineBand[] {
  const b = bands.map((x) => ({ ...x }));
  if (!b.length || count <= 0) return [];
  while (b.length > count) {
    let k = 0;
    for (let i = 1; i < b.length - 1; i++) {
      if (b[i + 1].top - b[i].bottom < b[k + 1].top - b[k].bottom) k = i;
    }
    const [p, q] = [b[k], b[k + 1]];
    b.splice(k, 2, {
      top: p.top,
      bottom: q.bottom,
      left: Math.min(p.left, q.left),
      right: Math.max(p.right, q.right),
    });
  }
  while (b.length < count) {
    let k = 0;
    for (let i = 1; i < b.length; i++) if (b[i].bottom - b[i].top > b[k].bottom - b[k].top) k = i;
    const t = b[k];
    const mid = t.top + (t.bottom - t.top) / 2;
    b.splice(k, 1, { ...t, bottom: mid }, { ...t, top: mid });
  }
  return b;
}

/** Evenly spaced bands inside 7% margins, used when no ink was detected. */
export function fallbackBands(count: number, w: number, h: number): LineBand[] {
  const m = 0.07;
  const usable = h * (1 - 2 * m);
  const step = usable / Math.max(count, 1);
  return Array.from({ length: count }, (_, i) => ({
    top: h * m + i * step,
    bottom: h * m + i * step + step * 0.8,
    left: w * m,
    right: w * (1 - m),
  }));
}

type Assignment = { lines: number[]; band: LineBand };

const unionBand = (a: LineBand, b: LineBand): LineBand => ({
  top: Math.min(a.top, b.top),
  bottom: Math.max(a.bottom, b.bottom),
  left: Math.min(a.left, b.left),
  right: Math.max(a.right, b.right),
  words: [...(a.words ?? [{ left: a.left, right: a.right }]), ...(b.words ?? [{ left: b.left, right: b.right }])].sort(
    (x, y) => x.left - y.left
  ),
});

const charLen = (s: string) => [...s].length;

/**
 * Monotone alignment of lines to bands minimising |log(expected width / band width)|.
 * Moves: skip a band, 1 line→1 band, 1 line→2 bands, 2 lines→1 band.
 */
export function alignLinesToBands(lines: string[], bands: LineBand[]): Assignment[] {
  const L = lines.length;
  const B = bands.length;
  if (!L || !B) return [];
  const lens = lines.map(charLen);
  const totalW = bands.reduce((a, b) => a + (b.right - b.left), 0);
  const charW = totalW / Math.max(1, lens.reduce((a, b) => a + b, 0));
  const cost = (chars: number, band: LineBand) =>
    Math.abs(Math.log(Math.max(1, chars * charW) / Math.max(1, band.right - band.left)));
  const SKIP = 1.2;
  const COMBINE = 0.35;

  const INF = Number.POSITIVE_INFINITY;
  const dp = Array.from({ length: L + 1 }, () => new Float64Array(B + 1).fill(INF));
  const from: Array<Array<[number, number] | null>> = Array.from({ length: L + 1 }, () => Array(B + 1).fill(null));
  dp[0][0] = 0;
  const relax = (i: number, j: number, pi: number, pj: number, c: number) => {
    if (dp[pi][pj] + c < dp[i][j]) {
      dp[i][j] = dp[pi][pj] + c;
      from[i][j] = [pi, pj];
    }
  };
  for (let i = 0; i <= L; i++) {
    for (let j = 0; j <= B; j++) {
      if (i === 0 && j === 0) continue;
      if (j >= 1) relax(i, j, i, j - 1, SKIP);
      if (i >= 1 && j >= 1) relax(i, j, i - 1, j - 1, cost(lens[i - 1], bands[j - 1]));
      if (i >= 1 && j >= 2) relax(i, j, i - 1, j - 2, cost(lens[i - 1], unionBand(bands[j - 2], bands[j - 1])) + COMBINE);
      if (i >= 2 && j >= 1) relax(i, j, i - 2, j - 1, cost(lens[i - 2] + lens[i - 1], bands[j - 1]) + COMBINE);
    }
  }
  if (!Number.isFinite(dp[L][B])) return [];

  const out: Assignment[] = [];
  for (let i = L, j = B; i > 0 || j > 0; ) {
    const [pi, pj] = from[i][j]!;
    if (pi < i) {
      const lineIdx = Array.from({ length: i - pi }, (_, k) => pi + k);
      const band = j - pj === 2 ? unionBand(bands[pj], bands[pj + 1]) : bands[pj];
      out.push({ lines: lineIdx, band });
    }
    i = pi;
    j = pj;
  }
  return out.reverse();
}

/** Split a band shared by two lines: stacked if it is tall, else side by side. */
function splitShared(lines: string[], band: LineBand, typicalH: number): LineBand[] {
  if (lines.length === 1) return [band];
  const h = band.bottom - band.top;
  if (h > typicalH * 1.6) {
    const mid = band.top + h / 2;
    return [
      { ...band, bottom: mid, words: undefined },
      { ...band, top: mid, words: undefined },
    ];
  }
  const a = charLen(lines[0]);
  const frac = a / (a + charLen(lines[1]));
  const cut = inkPosition(band, frac);
  return [
    { ...band, right: cut, words: band.words?.filter((w) => w.right <= cut) },
    { ...band, left: cut, words: band.words?.filter((w) => w.left >= cut) },
  ];
}

/** x of the point a fraction `f` of the way through the band's ink (gaps skipped). */
function inkPosition(band: LineBand, f: number): number {
  const segs: Segment[] = band.words?.length ? band.words : [{ left: band.left, right: band.right }];
  const total = segs.reduce((a, s) => a + (s.right - s.left), 0);
  let target = Math.min(1, Math.max(0, f)) * total;
  for (const s of segs) {
    const w = s.right - s.left;
    if (target <= w) return s.left + target;
    target -= w;
  }
  return segs[segs.length - 1].right;
}

/** Words of a line mapped onto the band's ink; each word's box runs to the next word's start. */
export function placeWords(text: string, band: LineBand): Array<{ text: string; left: number; right: number }> {
  const words = text.split(' ').filter(Boolean);
  const total = words.reduce((a, w) => a + charLen(w), 0);
  if (words.length <= 1 || !band.words || band.words.length < 2 || total === 0) {
    return [{ text, left: band.left, right: band.right }];
  }
  // Snap exactly when the ink shows one segment per word; otherwise map by character share.
  if (band.words.length === words.length) {
    return words.map((w, k) => ({
      text: k < words.length - 1 ? w + ' ' : w,
      left: band.words![k].left,
      right: k < words.length - 1 ? band.words![k + 1].left : band.words![k].right,
    }));
  }
  let acc = 0;
  const starts = words.map((w) => {
    const x = inkPosition(band, acc / total);
    acc += charLen(w);
    return x;
  });
  return words.map((w, k) => ({
    text: k < words.length - 1 ? w + ' ' : w,
    left: starts[k],
    right: k < words.length - 1 ? starts[k + 1] : band.right,
  }));
}

export function layoutPage(input: LayoutInput): Placement[] {
  const lines = input.lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!lines.length || input.imageWidth <= 0 || input.imageHeight <= 0) return [];
  const sx = input.pageWidth / input.imageWidth;
  const sy = input.pageHeight / input.imageHeight;

  let pairs: Array<{ text: string; band: LineBand }>;
  const aligned = input.bands.length ? alignLinesToBands(lines, input.bands) : [];
  if (aligned.length) {
    const hs = input.bands.map((b) => b.bottom - b.top).sort((a, b) => a - b);
    const typicalH = hs[Math.floor(hs.length / 2)];
    pairs = aligned.flatMap((a) => {
      const texts = a.lines.map((i) => lines[i]);
      const parts = splitShared(texts, a.band, typicalH);
      return texts.map((text, k) => ({ text, band: parts[k] }));
    });
  } else {
    // No ink, or too few bands for the alignment moves: 1:1 after merge/split.
    const fb = input.bands.length
      ? reconcileBands(input.bands, lines.length)
      : fallbackBands(lines.length, input.imageWidth, input.imageHeight);
    pairs = lines.map((text, i) => ({ text, band: fb[i] }));
  }

  const out: Placement[] = [];
  for (const { text, band } of pairs) {
    const h = (band.bottom - band.top) * sy;
    const fontSize = Math.min(72, Math.max(4, h * 0.75));
    const baseline = input.pageHeight - band.bottom * sy + h * 0.2;
    for (const w of placeWords(text, band)) {
      out.push({ text: w.text, x: w.left * sx, baseline, width: Math.max(1, (w.right - w.left) * sx), fontSize });
    }
  }
  return out;
}

/**
 * Matrix (a b c d e f) mapping display space to PDF user space for a page with
 * the given /Rotate and crop box. Display space is the page as viewed.
 */
export function displayToUserMatrix(
  rotation: number,
  box: { x: number; y: number; width: number; height: number }
): [number, number, number, number, number, number] {
  const r = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  const { x, y, width: w, height: h } = box;
  switch (r) {
    case 90:
      return [0, 1, -1, 0, x + w, y];
    case 180:
      return [-1, 0, 0, -1, x + w, y + h];
    case 270:
      return [0, -1, 1, 0, x, y + h];
    default:
      return [1, 0, 0, 1, x, y];
  }
}

export const displaySize = (rotation: number, w: number, h: number) =>
  (((Math.round(rotation / 90) % 2) + 2) % 2 === 1 ? { width: h, height: w } : { width: w, height: h });
