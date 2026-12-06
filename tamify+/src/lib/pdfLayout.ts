/**
 * Page geometry for "exact layout" exports of digital PDFs.
 *
 * For every page: text lines with position / size / indent (split into
 * segments at wide gaps, e.g. "ந.க.எண் …        நாள் …"), and ruled tables
 * rebuilt from the lines the PDF actually draws: real column / row
 * boundaries, merged cells, and multi-line cell text kept in one cell.
 * Coordinates are PDF points, origin top-left of the page.
 */

export interface LayoutSeg {
  x0: number;
  x1: number;
  text: string;
  bold?: boolean;
}

export interface LayoutLine {
  kind: 'line';
  top: number;
  bottom: number;
  x0: number;
  x1: number;
  size: number;
  bold: boolean;
  segs: LayoutSeg[];
}

export interface LayoutCell {
  r: number;
  c: number;
  rs: number;
  cs: number;
  text: string;
  bold?: boolean;
  size?: number;
  align?: 'left' | 'center' | 'right';
  /** Left padding (pt) of left-aligned text that sits well inside its cell. */
  pad?: number;
}

export interface LayoutTable {
  kind: 'table';
  top: number;
  bottom: number;
  x0: number;
  x1: number;
  colX: number[]; // column boundaries, length = cols + 1
  rowY: number[]; // row boundaries, length = rows + 1
  cells: LayoutCell[];
}

export type LayoutItem = LayoutLine | LayoutTable;

export interface LayoutPage {
  width: number;
  height: number;
  items: LayoutItem[];
}

export interface PdfLayout {
  pages: LayoutPage[];
  /** fullUnicodeText at extraction; exporters use the layout only while the text is unedited. */
  textSignature?: string;
  /** Font names used in the PDF (subset prefixes removed). */
  fonts?: string[];
}

/** A positioned text run in page space (top-left origin). */
export interface PageRun {
  x: number;
  w: number;
  top: number;
  bottom: number;
  size: number;
  bold: boolean;
  /** Index into the caller's run list, so it can decode legacy fonts. */
  ref: number;
}

export interface RuleSeg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---------------------------------------------------------------------------
// Ruling lines from the operator list
// ---------------------------------------------------------------------------

type Mat = [number, number, number, number, number, number];
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/**
 * Horizontal / vertical rules drawn on the page (stroked lines, rectangle
 * edges, and thin filled rectangles that Excel / Word print as borders).
 */
export async function extractRuleSegments(
  page: any,
  OPS: any,
  viewportTransform: number[],
  opList?: any
): Promise<{ h: RuleSeg[]; v: RuleSeg[] }> {
  const list = opList ?? (await page.getOperatorList());
  const vp = viewportTransform as Mat;
  const stack: Mat[] = [];
  let ctm: Mat = [1, 0, 0, 1, 0, 0];
  const h: RuleSeg[] = [];
  const v: RuleSeg[] = [];
  const STROKES = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const FILLS = new Set([OPS.fill, OPS.eoFill]);

  const addSeg = (ax: number, ay: number, bx: number, by: number) => {
    const dx = Math.abs(bx - ax);
    const dy = Math.abs(by - ay);
    if (dy < 0.8 && dx > 2) h.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: (ay + by) / 2, y1: (ay + by) / 2 });
    else if (dx < 0.8 && dy > 2) v.push({ x0: (ax + bx) / 2, x1: (ax + bx) / 2, y0: Math.min(ay, by), y1: Math.max(ay, by) });
  };

  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    const args = list.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mul(args as Mat, ctm);
    else if (fn === OPS.constructPath) {
      const paint = args?.[0];
      const data: ArrayLike<number> | undefined = args?.[1]?.[0];
      if (!data || (!STROKES.has(paint) && !FILLS.has(paint))) continue;
      const m = mul(ctm, vp);
      // Walk DrawOPS: 0 moveTo, 1 lineTo, 2 curveTo, 3 quadraticCurveTo, 4 closePath
      const pts: Array<[number, number]> = [];
      const subpaths: Array<Array<[number, number]>> = [];
      let start: [number, number] | null = null;
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        if (op === 0) {
          if (pts.length) subpaths.push(pts.splice(0));
          start = apply(m, data[k], data[k + 1]);
          pts.push(start);
          k += 2;
        } else if (op === 1) {
          pts.push(apply(m, data[k], data[k + 1]));
          k += 2;
        } else if (op === 2) {
          pts.push(apply(m, data[k + 4], data[k + 5]));
          k += 6;
        } else if (op === 3) {
          pts.push(apply(m, data[k + 2], data[k + 3]));
          k += 4;
        } else if (op === 4) {
          if (start) pts.push(start);
        } else break;
      }
      if (pts.length) subpaths.push(pts);
      for (const sp of subpaths) {
        if (sp.length < 2) continue;
        const xs = sp.map((p) => p[0]);
        const ys = sp.map((p) => p[1]);
        const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
        if (FILLS.has(paint)) {
          // A thin filled rectangle is a border line.
          if (by1 - by0 <= 2.5 && bx1 - bx0 > 2) addSeg(bx0, (by0 + by1) / 2, bx1, (by0 + by1) / 2);
          else if (bx1 - bx0 <= 2.5 && by1 - by0 > 2) addSeg((bx0 + bx1) / 2, by0, (bx0 + bx1) / 2, by1);
          continue;
        }
        for (let k = 1; k < sp.length; k++) addSeg(sp[k - 1][0], sp[k - 1][1], sp[k][0], sp[k][1]);
      }
    }
  }
  return { h, v };
}

// ---------------------------------------------------------------------------
// Tables from rules
// ---------------------------------------------------------------------------

function cluster(values: number[], tol: number): number[] {
  const s = [...values].sort((a, b) => a - b);
  const out: number[][] = [];
  for (const v of s) {
    const last = out[out.length - 1];
    if (last && v - last[last.length - 1] <= tol) last.push(v);
    else out.push([v]);
  }
  return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

/** Joins collinear touching pieces (Excel prints one border per cell). */
function mergeCollinear(segs: RuleSeg[], horizontal: boolean): RuleSeg[] {
  const key = (s: RuleSeg) => (horizontal ? s.y0 : s.x0);
  const lo = (s: RuleSeg) => (horizontal ? s.x0 : s.y0);
  const hi = (s: RuleSeg) => (horizontal ? s.x1 : s.y1);
  const sorted = [...segs].sort((a, b) => key(a) - key(b) || lo(a) - lo(b));
  const out: RuleSeg[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(key(last) - key(s)) <= 1.2 && lo(s) <= hi(last) + 2.5) {
      if (horizontal) last.x1 = Math.max(last.x1, s.x1);
      else last.y1 = Math.max(last.y1, s.y1);
    } else out.push({ ...s });
  }
  return out;
}

interface Grid {
  colX: number[];
  rowY: number[];
  h: RuleSeg[];
  v: RuleSeg[];
}

/** Connected groups of crossing rules with at least 2×2 lines → table grids. */
export function findGrids(rules: { h: RuleSeg[]; v: RuleSeg[] }): Grid[] {
  const h = mergeCollinear(rules.h, true).filter((s) => s.x1 - s.x0 > 6);
  const v = mergeCollinear(rules.v, false).filter((s) => s.y1 - s.y0 > 4);
  const n = h.length + v.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const tol = 2.5;
  for (let i = 0; i < h.length; i++) {
    for (let j = 0; j < v.length; j++) {
      const a = h[i], b = v[j];
      if (b.x0 >= a.x0 - tol && b.x0 <= a.x1 + tol && a.y0 >= b.y0 - tol && a.y0 <= b.y1 + tol) {
        parent[find(i)] = find(h.length + j);
      }
    }
  }
  const groups = new Map<number, { h: RuleSeg[]; v: RuleSeg[] }>();
  h.forEach((s, i) => {
    const g = groups.get(find(i)) ?? { h: [], v: [] };
    g.h.push(s);
    groups.set(find(i), g);
  });
  v.forEach((s, j) => {
    const g = groups.get(find(h.length + j)) ?? { h: [], v: [] };
    g.v.push(s);
    groups.set(find(h.length + j), g);
  });
  const grids: Grid[] = [];
  for (const g of groups.values()) {
    const colX = cluster(g.v.map((s) => s.x0), 2);
    const rowY = cluster(g.h.map((s) => s.y0), 2);
    if (colX.length < 2 || rowY.length < 2) continue;
    // A single box (2×2) around a block of text is a frame, not a table: keep it as a 1-cell table
    // only when it holds more than one row of content (decided by the caller via text).
    grids.push({ colX, rowY, h: g.h, v: g.v });
  }
  return grids;
}

function covers(segs: RuleSeg[], horizontal: boolean, at: number, from: number, to: number): boolean {
  const need = (to - from) * 0.55;
  let got = 0;
  for (const s of segs) {
    if (horizontal ? Math.abs(s.y0 - at) > 2 : Math.abs(s.x0 - at) > 2) continue;
    const lo = Math.max(from, horizontal ? s.x0 : s.y0);
    const hi = Math.min(to, horizontal ? s.x1 : s.y1);
    if (hi > lo) got += hi - lo;
  }
  return got >= need;
}

/** Cell spans from missing internal rules. */
export function gridCells(grid: Grid): Array<{ r: number; c: number; rs: number; cs: number }> {
  const R = grid.rowY.length - 1, C = grid.colX.length - 1;
  const id = (r: number, c: number) => r * C + c;
  const parent = Array.from({ length: R * C }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (c + 1 < C && !covers(grid.v, false, grid.colX[c + 1], grid.rowY[r], grid.rowY[r + 1])) parent[find(id(r, c + 1))] = find(id(r, c));
      if (r + 1 < R && !covers(grid.h, true, grid.rowY[r + 1], grid.colX[c], grid.colX[c + 1])) parent[find(id(r + 1, c))] = find(id(r, c));
    }
  }
  const boxes = new Map<number, { r0: number; r1: number; c0: number; c1: number }>();
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const k = find(id(r, c));
      const b = boxes.get(k);
      if (!b) boxes.set(k, { r0: r, r1: r, c0: c, c1: c });
      else {
        b.r0 = Math.min(b.r0, r);
        b.r1 = Math.max(b.r1, r);
        b.c0 = Math.min(b.c0, c);
        b.c1 = Math.max(b.c1, c);
      }
    }
  }
  return [...boxes.values()]
    .map((b) => ({ r: b.r0, c: b.c0, rs: b.r1 - b.r0 + 1, cs: b.c1 - b.c0 + 1 }))
    .sort((a, b) => a.r - b.r || a.c - b.c);
}

// ---------------------------------------------------------------------------
// Page assembly
// ---------------------------------------------------------------------------

function groupIntoLines(runs: PageRun[]): PageRun[][] {
  const sorted = [...runs].sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2 || a.x - b.x);
  const lines: PageRun[][] = [];
  for (const r of sorted) {
    const mid = (r.top + r.bottom) / 2;
    const last = lines[lines.length - 1];
    if (last) {
      const lm = last.reduce((a, x) => a + (x.top + x.bottom) / 2, 0) / last.length;
      if (Math.abs(mid - lm) <= Math.max(2, r.size * 0.35)) {
        last.push(r);
        continue;
      }
    }
    lines.push([r]);
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}

/** Letter labels and list numbers that are followed by a tab in official letters. */
const TAB_LABEL = /^(?:பொருள்|பார்வை|அனுப்புநர்|பெறுநர்|நகல்|Sub(?:ject)?|Ref(?:erence)?|From|To|Copy)\s*[:：.]?$|^\d{1,2}\s*[.,)]+\s*\.?$/i;

/**
 * Splits a line where the gap is wider than a few spaces (tab-separated blocks),
 * or, after a label such as பார்வை or a list number "1.", where it is wider than a space.
 */
function splitSegments(line: PageRun[], decode?: (refs: number[]) => string): PageRun[][] {
  const out: PageRun[][] = [[line[0]]];
  for (let i = 1; i < line.length; i++) {
    const prev = line[i - 1];
    const gap = line[i].x - (prev.x + prev.w);
    const cur = out[out.length - 1];
    const afterLabel =
      !!decode && gap > Math.max(7, prev.size * 0.75) && out.length <= 2 && TAB_LABEL.test(decode(cur.map((r) => r.ref)).trim());
    if (gap > Math.max(18, prev.size * 2.2) || afterLabel) out.push([line[i]]);
    else cur.push(line[i]);
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

export function buildLayoutPage(
  width: number,
  height: number,
  runs: PageRun[],
  rules: { h: RuleSeg[]; v: RuleSeg[] },
  decode: (refs: number[]) => string
): LayoutPage {
  const items: LayoutItem[] = [];
  const used = new Set<number>();

  for (const grid of findGrids(rules)) {
    const x0 = grid.colX[0], x1 = grid.colX[grid.colX.length - 1];
    const y0 = grid.rowY[0], y1 = grid.rowY[grid.rowY.length - 1];
    const inside = runs.filter((r) => {
      const cx = r.x + r.w / 2, cy = (r.top + r.bottom) / 2;
      return !used.has(r.ref) && cx > x0 && cx < x1 && cy > y0 && cy < y1;
    });
    if (!inside.length) continue;
    const boxes = gridCells(grid);
    // A plain frame (one cell) around text — e.g. the "ந.க.எண் … நாள் …" box — stays text lines.
    if (boxes.length === 1) continue;
    const cells: LayoutCell[] = [];
    for (const b of boxes) {
      const cx0 = grid.colX[b.c], cx1 = grid.colX[b.c + b.cs];
      const cy0 = grid.rowY[b.r], cy1 = grid.rowY[b.r + b.rs];
      const mine = inside.filter((r) => {
        const cx = r.x + r.w / 2, cy = (r.top + r.bottom) / 2;
        return cx >= cx0 && cx < cx1 && cy >= cy0 && cy < cy1;
      });
      mine.forEach((r) => used.add(r.ref));
      const text = groupIntoLines(mine)
        .map((l) => decode(l.map((r) => r.ref)))
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      let align: LayoutCell['align'];
      let pad: number | undefined;
      if (mine.length) {
        const tx0 = Math.min(...mine.map((r) => r.x)), tx1 = Math.max(...mine.map((r) => r.x + r.w));
        const left = tx0 - cx0, right = cx1 - tx1;
        align = Math.abs(left - right) < Math.max(4, (cx1 - cx0) * 0.12) && left > 3 ? 'center' : right < left * 0.4 ? 'right' : 'left';
        if (align === 'left' && left > 12) pad = Math.round(left - 2);
      }
      cells.push({
        ...b,
        text,
        bold: mine.length > 0 && mine.every((r) => r.bold),
        size: mine.length ? median(mine.map((r) => r.size)) : undefined,
        align,
        pad,
      });
    }
    items.push({ kind: 'table', top: y0, bottom: y1, x0, x1, colX: grid.colX, rowY: grid.rowY, cells });
  }

  for (const line of groupIntoLines(runs.filter((r) => !used.has(r.ref)))) {
    const segs = splitSegments(line, decode).map((s) => ({
      x0: s[0].x,
      x1: Math.max(...s.map((r) => r.x + r.w)),
      text: decode(s.map((r) => r.ref)),
      bold: s.every((r) => r.bold),
    }));
    const kept = segs.filter((s) => s.text.trim());
    if (!kept.length) continue;
    items.push({
      kind: 'line',
      top: Math.min(...line.map((r) => r.top)),
      bottom: Math.max(...line.map((r) => r.bottom)),
      x0: kept[0].x0,
      x1: kept[kept.length - 1].x1,
      size: median(line.map((r) => r.size)),
      bold: kept.every((s) => s.bold),
      segs: kept,
    });
  }

  items.sort((a, b) => a.top - b.top || a.x0 - b.x0);
  return { width, height, items };
}
