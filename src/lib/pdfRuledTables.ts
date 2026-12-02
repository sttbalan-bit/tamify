/**
 * Ruled (bordered) table detection from a rendered page bitmap.
 *
 * Government forms and seniority lists are drawn with cell borders. Guessing columns from text
 * alignment fails on them (wrapped cells like "இளநிலை / உதவியாளர்", "2007 - / 2013" split into
 * extra rows, adjacent cells merge). The borders are exact, so we find them in the pixels:
 * long thin dark runs, kept only when they connect to perpendicular lines at both ends
 * (this drops underlines and glyph strokes), grouped into connected grids.
 *
 * Pure functions on an RGBA buffer, so they run anywhere and are unit-testable.
 */

export interface PixelImage {
  data: Uint8ClampedArray | Uint8Array; // RGBA
  width: number;
  height: number;
}

interface HLine { y: number; x1: number; x2: number; t: number }
interface VLine { x: number; y1: number; y2: number; t: number }

export interface RuledGrid {
  /** Column boundaries (pixel x), left to right. */
  xs: number[];
  /** Row boundaries (pixel y), top to bottom. */
  ys: number[];
  /** sep[r][j]: a vertical border exists at xs[j] for row band r. */
  sep: boolean[][];
  bbox: { x1: number; y1: number; x2: number; y2: number };
}

const TOL = 4;

function darkMask(img: PixelImage, threshold = 220): Uint8Array {
  const { data, width, height } = img;
  const m = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    const a = data[p + 3];
    if (a < 40) continue;
    const lum = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    if (lum < threshold) m[i] = 1;
  }
  return m;
}

function cluster(values: number[], tol = TOL): number[] {
  const v = [...values].sort((a, b) => a - b);
  const out: number[][] = [];
  for (const x of v) {
    const last = out[out.length - 1];
    if (last && x - last[last.length - 1] <= tol) last.push(x);
    else out.push([x]);
  }
  return out.map((g) => g.reduce((s, x) => s + x, 0) / g.length);
}

function scanH(mask: Uint8Array, w: number, h: number, minLen: number): HLine[] {
  const segs: Array<{ y: number; x1: number; x2: number }> = [];
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let x = 0;
    while (x < w) {
      if (!mask[row + x]) { x++; continue; }
      const start = x;
      let end = x;
      let gap = 0;
      x++;
      while (x < w && gap <= 1) {
        if (mask[row + x]) { end = x; gap = 0; } else gap++;
        x++;
      }
      if (end - start + 1 >= minLen) segs.push({ y, x1: start, x2: end });
    }
  }
  // Merge the pixel rows of one (1–3 px thick) line.
  const lines: Array<{ y1: number; y2: number; x1: number; x2: number }> = [];
  let active: typeof lines = [];
  let curY = -1;
  for (const s of segs) {
    if (s.y !== curY) {
      curY = s.y;
      active = active.filter((l) => l.y2 >= s.y - 1);
    }
    const hit = active.find(
      (l) => s.y - l.y2 <= 1 && Math.min(l.x2, s.x2) - Math.max(l.x1, s.x1) >= 0.5 * Math.min(l.x2 - l.x1, s.x2 - s.x1)
    );
    if (hit) {
      hit.y2 = s.y;
      hit.x1 = Math.min(hit.x1, s.x1);
      hit.x2 = Math.max(hit.x2, s.x2);
    } else {
      const l = { y1: s.y, y2: s.y, x1: s.x1, x2: s.x2 };
      lines.push(l);
      active.push(l);
    }
  }
  return lines
    .filter((l) => l.y2 - l.y1 <= 5) // thin rules only (not filled blocks / photos)
    .map((l) => ({ y: (l.y1 + l.y2) / 2, x1: l.x1, x2: l.x2, t: l.y2 - l.y1 + 1 }));
}

function scanV(mask: Uint8Array, w: number, h: number, minLen: number): VLine[] {
  const segs: Array<{ x: number; y1: number; y2: number }> = [];
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (!mask[y * w + x]) { y++; continue; }
      const start = y;
      let end = y;
      let gap = 0;
      y++;
      while (y < h && gap <= 1) {
        if (mask[y * w + x]) { end = y; gap = 0; } else gap++;
        y++;
      }
      if (end - start + 1 >= minLen) segs.push({ x, y1: start, y2: end });
    }
  }
  const lines: Array<{ x1: number; x2: number; y1: number; y2: number }> = [];
  let active: typeof lines = [];
  let curX = -1;
  for (const s of segs) {
    if (s.x !== curX) {
      curX = s.x;
      active = active.filter((l) => l.x2 >= s.x - 1);
    }
    const hit = active.find(
      (l) => s.x - l.x2 <= 1 && Math.min(l.y2, s.y2) - Math.max(l.y1, s.y1) >= 0.5 * Math.min(l.y2 - l.y1, s.y2 - s.y1)
    );
    if (hit) {
      hit.x2 = s.x;
      hit.y1 = Math.min(hit.y1, s.y1);
      hit.y2 = Math.max(hit.y2, s.y2);
    } else {
      const l = { x1: s.x, x2: s.x, y1: s.y1, y2: s.y2 };
      lines.push(l);
      active.push(l);
    }
  }
  return lines
    .filter((l) => l.x2 - l.x1 <= 5)
    .map((l) => ({ x: (l.x1 + l.x2) / 2, y1: l.y1, y2: l.y2, t: l.x2 - l.x1 + 1 }));
}

const hCovers = (hl: HLine, x: number) => hl.x1 - TOL <= x && x <= hl.x2 + TOL;
const vCovers = (vl: VLine, y: number) => vl.y1 - TOL <= y && y <= vl.y2 + TOL;
const crosses = (hl: HLine, vl: VLine) => hCovers(hl, vl.x) && vCovers(vl, hl.y);

/** Detects bordered tables (≥2 columns × ≥2 rows) on a rendered page. */
export function detectRuledGrids(img: PixelImage, opts: { minHLen?: number; minVLen?: number } = {}): RuledGrid[] {
  const { width: w, height: h } = img;
  if (w < 50 || h < 50) return [];
  const mask = darkMask(img);
  let H = scanH(mask, w, h, opts.minHLen ?? Math.max(36, Math.round(w * 0.035)));
  let V = scanV(mask, w, h, opts.minVLen ?? Math.max(12, Math.round(h * 0.009)));

  // Keep only lines that end on perpendicular lines (cell borders), dropping underlines and glyph strokes.
  const vEndsOk = (vl: VLine, hs: HLine[]) =>
    hs.some((hl) => Math.abs(hl.y - vl.y1) <= TOL && hCovers(hl, vl.x)) &&
    hs.some((hl) => Math.abs(hl.y - vl.y2) <= TOL && hCovers(hl, vl.x));
  const hEndsOk = (hl: HLine, vs: VLine[]) =>
    vs.some((vl) => Math.abs(vl.x - hl.x1) <= TOL && vCovers(vl, hl.y)) &&
    vs.some((vl) => Math.abs(vl.x - hl.x2) <= TOL && vCovers(vl, hl.y));
  for (let pass = 0; pass < 2; pass++) {
    V = V.filter((vl) => vEndsOk(vl, H));
    H = H.filter((hl) => hEndsOk(hl, V));
  }
  V = V.filter((vl) => vEndsOk(vl, H));
  if (H.length < 3 || V.length < 2) return [];

  // Connected components of the line network = separate tables.
  const n = H.length + V.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  H.forEach((hl, i) =>
    V.forEach((vl, j) => {
      if (crosses(hl, vl)) parent[find(i)] = find(H.length + j);
    })
  );
  const groups = new Map<number, { hs: HLine[]; vs: VLine[] }>();
  H.forEach((hl, i) => {
    const g = groups.get(find(i)) || { hs: [], vs: [] };
    g.hs.push(hl);
    groups.set(find(i), g);
  });
  V.forEach((vl, j) => {
    const g = groups.get(find(H.length + j)) || { hs: [], vs: [] };
    g.vs.push(vl);
    groups.set(find(H.length + j), g);
  });

  const grids: RuledGrid[] = [];
  for (const { hs, vs } of groups.values()) {
    const xs = cluster(vs.map((v) => v.x));
    const ys = cluster(hs.map((l) => l.y));
    if (xs.length < 3 || ys.length < 3) continue; // a single boxed line is not a table
    const sep = ys.slice(0, -1).map((top, r) => {
      const bottom = ys[r + 1];
      const band = bottom - top;
      return xs.map((x) =>
        vs.some((v) => Math.abs(v.x - x) <= TOL && Math.min(v.y2, bottom) - Math.max(v.y1, top) >= 0.6 * band)
      );
    });
    grids.push({
      xs,
      ys,
      sep,
      bbox: { x1: xs[0], y1: ys[0], x2: xs[xs.length - 1], y2: ys[ys.length - 1] }
    });
  }
  return grids.sort((a, b) => a.bbox.y1 - b.bbox.y1);
}

/** Column spans of row band r: [start, end) column indices, merged where a border is missing. */
export function rowSpans(grid: RuledGrid, r: number): Array<[number, number]> {
  const cols = grid.xs.length - 1;
  const spans: Array<[number, number]> = [];
  let start = 0;
  for (let c = 1; c <= cols; c++) {
    if (c === cols || grid.sep[r][c]) {
      spans.push([start, c]);
      start = c;
    }
  }
  return spans;
}

/** Locates a point in the grid: [row, spanStartColumn] or null when outside. */
export function locateCell(grid: RuledGrid, x: number, y: number): [number, number] | null {
  const { xs, ys } = grid;
  if (x < xs[0] - 1 || x > xs[xs.length - 1] + 1 || y < ys[0] - 1 || y > ys[ys.length - 1] + 1) return null;
  let r = ys.findIndex((yy, i) => i < ys.length - 1 && y >= yy - 1 && y < ys[i + 1]);
  if (r < 0) r = ys.length - 2;
  let c = xs.findIndex((xx, i) => i < xs.length - 1 && x >= xx - 1 && x < xs[i + 1]);
  if (c < 0) c = xs.length - 2;
  const span = rowSpans(grid, r).find(([s, e]) => c >= s && c < e);
  return [r, span ? span[0] : c];
}
