// Pure, DOM-free helpers for the PDF Organizer (unit-testable in Node).
export interface PageRange {
  from: number;
  to: number;
}

export type ParseResult =
  | { ok: true; ranges: PageRange[] }
  | { ok: false; error: string };

/** Parses expressions like "1-3, 5 ; 7–9" into validated 1-based inclusive ranges. */
export function parseRanges(input: string, total: number): ParseResult {
  const parts = input
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) {
    return { ok: false, error: 'Enter at least one page or range, e.g. 1-3, 5' };
  }
  const ranges: PageRange[] = [];
  for (const p of parts) {
    const m = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(p);
    if (!m) return { ok: false, error: `“${p}” is not a page or range` };
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to > total) {
      return { ok: false, error: `“${p}” is outside 1–${total}` };
    }
    if (from > to) {
      return { ok: false, error: `“${p}” runs backwards` };
    }
    ranges.push({ from, to });
  }
  return { ok: true, ranges };
}

export const rangePages = (r: PageRange) =>
  Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i);

export const sortedSel = (sel: Iterable<number>) => [...new Set(sel)].sort((a, b) => a - b);

export const identity = (total: number) => Array.from({ length: total }, (_, i) => i + 1);

export const extractOrder = (sel: Iterable<number>) => sortedSel(sel);

/** Duplicates each selected page in place; returns new order and 1-based positions of copies. */
export function duplicateOrder(total: number, sel: Set<number>) {
  const order: number[] = [];
  const copies: number[] = [];
  for (let p = 1; p <= total; p++) {
    order.push(p);
    if (sel.has(p)) {
      order.push(p);
      copies.push(order.length);
    }
  }
  return { order, copies };
}

/** Moves selected pages one step left (-1) or right (+1). */
export function moveOrder(total: number, sel: Set<number>, dir: -1 | 1) {
  const order = identity(total);
  const isSel = (i: number) => sel.has(order[i]);
  if (dir === -1) {
    for (let i = 1; i < total; i++) {
      if (isSel(i) && !isSel(i - 1)) [order[i - 1], order[i]] = [order[i], order[i - 1]];
    }
  } else {
    for (let i = total - 2; i >= 0; i--) {
      if (isSel(i) && !isSel(i + 1)) [order[i + 1], order[i]] = [order[i], order[i + 1]];
    }
  }
  const selection = order.map((p, i) => (sel.has(p) ? i + 1 : 0)).filter(Boolean);
  return { order, selection, changed: order.some((p, i) => p !== i + 1) };
}

/** Drag-and-drop placement: moves selected pages before `beforePage` (1..total+1). */
export function dropOrder(total: number, sel: Set<number>, beforePage: number) {
  const s = sortedSel(sel);
  const rest = identity(total).filter((p) => !sel.has(p));
  const head = rest.filter((p) => p < beforePage);
  const tail = rest.filter((p) => p >= beforePage);
  const order = [...head, ...s, ...tail];
  const selection = s.map((_, i) => head.length + i + 1);
  return { order, selection, changed: order.some((p, i) => p !== i + 1) };
}

export const canDelete = (sel: Set<number>, total: number) => sel.size > 0 && sel.size < total;

/** Bounded undo/redo stack returning evicted snapshots for cleanup. */
export class History<T> {
  private items: T[];
  private idx = 0;

  constructor(initial: T, private max = 20) {
    this.items = [initial];
  }

  get current(): T {
    return this.items[this.idx];
  }

  get all(): readonly T[] {
    return this.items;
  }

  get canUndo() {
    return this.idx > 0;
  }

  get canRedo() {
    return this.idx < this.items.length - 1;
  }

  push(item: T): T[] {
    const dropped = this.items.splice(this.idx + 1);
    this.items.push(item);
    this.idx = this.items.length - 1;
    while (this.items.length > this.max) {
      dropped.push(this.items.shift()!);
      this.idx--;
    }
    return dropped;
  }

  undo(): T {
    if (this.canUndo) this.idx--;
    return this.current;
  }

  redo(): T {
    if (this.canRedo) this.idx++;
    return this.current;
  }
}
