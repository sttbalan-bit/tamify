/**
 * Native Android WebView Bridge & Standalone Storage Helpers for Tamify APK.
 * Safely degrades to standard Web APIs when running inside a regular browser.
 */

export interface LastSavedFileInfo {
  fileName: string;
  displayLocation: string;
  mimeType: string;
  savedAt: number;
  isAndroidNative: boolean;
}

export interface TamifyNativeBridge {
  saveFileBase64(base64Data: string, fileName: string, mimeType: string): string;
  shareText(text: string, title: string): void;
  copyToClipboard(text: string): void;
  getGeminiApiKey(): string;
  setGeminiApiKey(key: string): void;
  getServerUrl(): string;
  setServerUrl(url: string): void;
  openLastSavedFile(): void;
  shareLastSavedFile(): void;
  openDownloadsFolder?(): void;
  getLastSavedInfo?(): string;
  getAppVersion(): string;
}

declare global {
  interface Window {
    TamifyAndroid?: TamifyNativeBridge;
    onAndroidSharedFile?: (payload: {
      name: string;
      mimeType: string;
      base64Data?: string;
      rawText?: string;
    }) => void;
    onAndroidFileSaved?: (info: {
      fileName: string;
      displayLocation: string;
      mimeType: string;
      savedAt?: number;
    }) => void;
  }
}

const LS_GEMINI_KEY = 'tamify_gemini_api_key';
const LS_SERVER_URL = 'tamify_custom_server_url';

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.TamifyAndroid);
}

export function getStoredGeminiKey(): string {
  try {
    if (typeof window !== 'undefined') {
      const nativeKey = window.TamifyAndroid?.getGeminiApiKey?.();
      if (nativeKey && nativeKey.trim()) return nativeKey.trim();
      return (window.localStorage?.getItem(LS_GEMINI_KEY) || '').trim();
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function saveGeminiKey(key: string): void {
  const cleaned = key.trim();
  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(LS_GEMINI_KEY, cleaned);
      window.TamifyAndroid?.setGeminiApiKey?.(cleaned);
    }
  } catch {
    // ignore
  }
}

export function getStoredServerUrl(): string {
  try {
    if (typeof window !== 'undefined') {
      const nativeUrl = window.TamifyAndroid?.getServerUrl?.();
      if (nativeUrl && nativeUrl.trim()) return nativeUrl.trim().replace(/\/+$/, '');
      return (window.localStorage?.getItem(LS_SERVER_URL) || '').trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return '';
}

export function saveServerUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(LS_SERVER_URL, cleaned);
      window.TamifyAndroid?.setServerUrl?.(cleaned);
    }
  } catch {
    // ignore
  }
}

export function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, '_').replace(/_+/g, '_').trim() || `tamify_output_${Date.now()}`;
}

/**
 * Builds a clean cross-platform filename without mid-syllable Tamil slicing
 * or repeated underscores.
 */
export function buildExportFilename(
  baseTitle: string,
  suffixWithExt: string,
  maxBaseLength = 42
): string {
  const cleaned = (baseTitle || '')
    .replace(/[/\\?%*:|"<>()\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  const codepoints = Array.from(cleaned);
  let base = codepoints.slice(0, maxBaseLength).join('');
  if (codepoints.length > maxBaseLength) {
    // Strip trailing orphaned Tamil vowel signs or pulli after truncation
    base = base.replace(/[\u0BBE-\u0BCD\u0BD7]+$/g, '');
  }
  base = base.replace(/^_+|_+$/g, '') || 'Tamil_Document';
  return `${base}${suffixWithExt}`;
}

let currentLastSavedFile: LastSavedFileInfo | null = null;
const lastSavedListeners = new Set<() => void>();

function notifyLastSavedListeners(): void {
  lastSavedListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  });
}

function publishLastSavedFile(info: LastSavedFileInfo | null): void {
  currentLastSavedFile = info;
  notifyLastSavedListeners();
}

if (typeof window !== 'undefined') {
  window.onAndroidFileSaved = (payload) => {
    if (!payload?.fileName) return;
    publishLastSavedFile({
      fileName: payload.fileName,
      displayLocation: payload.displayLocation || `Downloads/Tamify/${payload.fileName}`,
      mimeType: payload.mimeType || inferMimeType(payload.fileName),
      savedAt: payload.savedAt || Date.now(),
      isAndroidNative: true
    });
  };
}

export function getLastSavedFileInfo(): LastSavedFileInfo | null {
  if (currentLastSavedFile) return currentLastSavedFile;
  try {
    const raw = typeof window !== 'undefined' ? window.TamifyAndroid?.getLastSavedInfo?.() : '';
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.fileName) {
        currentLastSavedFile = {
          fileName: parsed.fileName,
          displayLocation: parsed.displayLocation || `Downloads/Tamify/${parsed.fileName}`,
          mimeType: parsed.mimeType || inferMimeType(parsed.fileName),
          savedAt: Date.now(),
          isAndroidNative: true
        };
        return currentLastSavedFile;
      }
    }
  } catch {
    // ignore malformed bridge JSON
  }
  return null;
}

export function subscribeLastSavedFile(listener: () => void): () => void {
  lastSavedListeners.add(listener);
  return () => {
    lastSavedListeners.delete(listener);
  };
}

export function clearLastSavedFile(): void {
  publishLastSavedFile(null);
}

export function openLastSavedFileSafely(): boolean {
  if (typeof window !== 'undefined' && window.TamifyAndroid?.openLastSavedFile) {
    window.TamifyAndroid.openLastSavedFile();
    return true;
  }
  return false;
}

export function shareLastSavedFileSafely(): boolean {
  if (typeof window !== 'undefined' && window.TamifyAndroid?.shareLastSavedFile) {
    window.TamifyAndroid.shareLastSavedFile();
    return true;
  }
  return false;
}

export function openDownloadsFolderSafely(): boolean {
  if (typeof window !== 'undefined' && window.TamifyAndroid?.openDownloadsFolder) {
    window.TamifyAndroid.openDownloadsFolder();
    return true;
  }
  return false;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const commaIdx = dataUrl.indexOf(',');
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Downloads a Blob cleanly both on standard Web browsers and inside the Android APK.
 * Inside Android, delegates to TamifyAndroid.saveFileBase64 so DOCX/XLSX/ZIP/PDF/TXT files
 * land directly in Downloads/Tamify/ and updates UI saved-file banners.
 */
/** Files saved during this session (web: kept in memory so they can be opened / saved again). */
export interface RecentDownload {
  fileName: string;
  savedAt: number;
  location: string;
  blob?: Blob;
}
const MAX_RECENT = 15;
const recentDownloads: RecentDownload[] = [];
const recentListeners = new Set<() => void>();

export function getRecentDownloads(): RecentDownload[] {
  return recentDownloads.slice();
}

export function subscribeRecentDownloads(fn: () => void): () => void {
  recentListeners.add(fn);
  return () => recentListeners.delete(fn);
}

function recordRecentDownload(item: RecentDownload) {
  recentDownloads.unshift(item);
  recentDownloads.splice(MAX_RECENT);
  recentListeners.forEach((fn) => fn());
}

export async function downloadBlobSafely(blob: Blob, filename: string): Promise<LastSavedFileInfo> {
  const safeName = sanitizeDownloadFilename(filename);
  const mime = blob.type || inferMimeType(safeName);

  if (typeof window !== 'undefined' && window.TamifyAndroid?.saveFileBase64) {
    const base64 = await blobToBase64(blob);
    const displayPath = window.TamifyAndroid.saveFileBase64(base64, safeName, mime);
    const info: LastSavedFileInfo = {
      fileName: safeName,
      displayLocation: displayPath || `Downloads/Tamify/${safeName}`,
      mimeType: mime,
      savedAt: Date.now(),
      isAndroidNative: true
    };
    publishLastSavedFile(info);
    recordRecentDownload({ fileName: safeName, savedAt: info.savedAt, location: info.displayLocation });
    return info;
  }

  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const webInfo: LastSavedFileInfo = {
    fileName: safeName,
    displayLocation: `Downloads/${safeName}`,
    mimeType: mime,
    savedAt: Date.now(),
    isAndroidNative: false
  };
  publishLastSavedFile(webInfo);
  recordRecentDownload({ fileName: safeName, savedAt: webInfo.savedAt, location: webInfo.displayLocation, blob });
  return webInfo;
}

export function inferMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.csv')) return 'text/csv;charset=utf-8';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain;charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export async function copyTextSafely(text: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  if (typeof window !== 'undefined' && window.TamifyAndroid?.copyToClipboard) {
    window.TamifyAndroid.copyToClipboard(text);
  }
}

export async function shareTextSafely(text: string, title = 'Tamify Tamil Unicode'): Promise<void> {
  if (typeof window !== 'undefined' && window.TamifyAndroid?.shareText) {
    window.TamifyAndroid.shareText(text, title);
    return;
  }
  if (navigator.share) {
    await navigator.share({ title, text });
    return;
  }
  await copyTextSafely(text);
}
