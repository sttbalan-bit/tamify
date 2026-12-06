/**
 * Phase 3 — text-line band detection on a rendered page raster.
 *
 * Pure function over a grayscale buffer (0 = black, 255 = white) so it runs in
 * tests without a canvas. Uses a horizontal ink-projection profile: rows with
 * enough dark pixels form bands; tiny bands (Tamil marks above/below the body,
 * e.g. pulli / ி) are merged into their neighbour; full-width rules are ignored.
 */

export interface Segment {
  left: number;
  right: number;
}

export interface LineBand {
  /** Pixel rows/columns, inclusive top/left, exclusive bottom/right. */
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** Ink runs separated by word-sized gaps, left to right. */
  words?: Segment[];
}

export interface BandOptions {
  /** Pixel is "ink" when darker than this. */
  darkThreshold?: number;
  /** Rows whose ink fraction exceeds this are treated as rules/borders. */
  ruleFraction?: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function detectLineBands(
  gray: ArrayLike<number>,
  width: number,
  height: number,
  opts: BandOptions = {}
): LineBand[] {
  const dark = opts.darkThreshold ?? 140;
  const ruleFraction = opts.ruleFraction ?? 0.6;
  const minInk = Math.max(2, Math.round(width * 0.002));

  const rowInk = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    let n = 0;
    const o = y * width;
    for (let x = 0; x < width; x++) if (gray[o + x] < dark) n++;
    rowInk[y] = n;
  }
  const inked = (y: number) => rowInk[y] >= minInk && rowInk[y] <= width * ruleFraction;

  // 1. Raw runs of inked rows (bridging 1-px gaps from anti-aliasing).
  let raw: Array<{ top: number; bottom: number }> = [];
  for (let y = 0; y < height; ) {
    if (!inked(y)) {
      y++;
      continue;
    }
    const top = y;
    let gap = 0;
    while (y < height && (inked(y) || gap < 1)) {
      gap = inked(y) ? 0 : gap + 1;
      y++;
    }
    raw.push({ top, bottom: y - gap });
  }
  raw = raw.filter((b) => b.bottom - b.top >= 2);
  if (!raw.length) return [];

  // 2. Merge thin fragments (vowel signs, dots) into the closest neighbour.
  const typical = median(raw.map((b) => b.bottom - b.top));
  let merged = true;
  while (merged && raw.length > 1) {
    merged = false;
    for (let i = 0; i < raw.length; i++) {
      const b = raw[i];
      if (b.bottom - b.top >= typical * 0.4) continue;
      const up = i > 0 ? b.top - raw[i - 1].bottom : Infinity;
      const down = i < raw.length - 1 ? raw[i + 1].top - b.bottom : Infinity;
      const j = up <= down ? i - 1 : i + 1;
      if (Math.min(up, down) > typical * 0.6) continue;
      const t = raw[j];
      raw[Math.min(i, j)] = { top: Math.min(t.top, b.top), bottom: Math.max(t.bottom, b.bottom) };
      raw.splice(Math.max(i, j), 1);
      merged = true;
      break;
    }
  }

  // 3. Drop very tall blocks (photos, seals) and compute horizontal extent.
  const bands: LineBand[] = [];
  for (const b of raw) {
    const h = b.bottom - b.top;
    if (h > height * 0.2) continue;
    let left = width;
    let right = 0;
    for (let y = b.top; y < b.bottom; y++) {
      const o = y * width;
      for (let x = 0; x < left; x++) if (gray[o + x] < dark) { left = x; break; }
      for (let x = width - 1; x >= right; x--) if (gray[o + x] < dark) { right = x + 1; break; }
    }
    if (right > left) bands.push({ top: b.top, bottom: b.bottom, left, right, words: wordSegments(gray, width, b.top, b.bottom, left, right, dark) });
  }
  return bands;
}

/**
 * Horizontal ink runs inside a band, split at gaps wider than ~0.3 × line
 * height (Tamil inter-word spacing); letter gaps inside a word are narrower.
 */
export function wordSegments(
  gray: ArrayLike<number>,
  width: number,
  top: number,
  bottom: number,
  left: number,
  right: number,
  dark = 140
): Segment[] {
  const gapMin = Math.max(3, Math.round((bottom - top) * 0.3));
  const segs: Segment[] = [];
  let start = -1;
  let lastInk = -1;
  for (let x = left; x < right; x++) {
    let ink = false;
    for (let y = top; y < bottom && !ink; y++) ink = gray[y * width + x] < dark;
    if (!ink) continue;
    if (start < 0) start = x;
    else if (x - lastInk - 1 >= gapMin) {
      segs.push({ left: start, right: lastInk + 1 });
      start = x;
    }
    lastInk = x;
  }
  if (start >= 0) segs.push({ left: start, right: lastInk + 1 });
  return segs;
}
