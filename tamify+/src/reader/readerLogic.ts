/**
 * Pure PDF Reader layout, paging, zoom, and search helpers (no DOM dependencies).
 */
export type ViewMode = 'single' | 'continuous' | 'double';

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 0.25;

export const clampZoom = (z: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

export const clampPage = (p: number, total: number) =>
  Math.min(Math.max(1, Math.floor(p) || 1), Math.max(1, total));

/** Double-page spreads: page 1 alone (cover), then [2,3], [4,5] ... */
export function spreadFor(page: number, total: number): number[] {
  if (page <= 1) return [1];
  const left = page % 2 === 0 ? page : page - 1;
  return left + 1 <= total ? [left, left + 1] : [left];
}

/** Next/prev page target for the current view mode. */
export function step(page: number, total: number, mode: ViewMode, dir: 1 | -1): number {
  if (mode !== 'double') return clampPage(page + dir, total);
  const s = spreadFor(page, total);
  return clampPage(dir === 1 ? s[s.length - 1] + 1 : s[0] - 1, total);
}

/** Pixel width to request from native: CSS width * devicePixelRatio, bucketed to 128px steps. */
export function requestWidth(cssWidth: number, dpr: number): number {
  const raw = cssWidth * dpr;
  return Math.min(4096, Math.ceil(raw / 128) * 128);
}

/** Placeholder height computed from PDF point dimensions so scroll height stays stable before load. */
export const pageHeight = (size: [number, number] | undefined, cssWidth: number) => {
  if (!size || size[0] <= 0) return Math.round(cssWidth * 1.414);
  return Math.round((cssWidth * size[1]) / size[0]);
};

export interface SearchHit {
  page: number;
  snippet: string;
}

export function findInText(text: string, query: string, page: number, max = 5): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hay = text.toLowerCase();
  const hits: SearchHit[] = [];
  for (let i = hay.indexOf(q); i >= 0 && hits.length < max; i = hay.indexOf(q, i + q.length)) {
    hits.push({
      page,
      snippet: text.slice(Math.max(0, i - 30), i + q.length + 30).replace(/\s+/g, ' '),
    });
  }
  return hits;
}
