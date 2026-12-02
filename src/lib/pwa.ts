import { useEffect, useState, useSyncExternalStore } from 'react';
import { isAndroidApp } from './androidBridge';

/** Register the offline service worker (web builds only; the APK serves assets locally). */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (isAndroidApp() || import.meta.env.DEV) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed:', err));
  });
}

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    installListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((l) => l());
  });
}

/** Returns an install function when the browser offers "Add to Home screen", else null. */
export function useInstallPrompt(): (() => Promise<void>) | null {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    installListeners.add(l);
    return () => {
      installListeners.delete(l);
    };
  }, []);
  if (!deferredPrompt) return null;
  return async () => {
    const p = deferredPrompt;
    if (!p) return;
    await p.prompt();
    await p.userChoice.catch(() => undefined);
    deferredPrompt = null;
    installListeners.forEach((l) => l());
  };
}

export const SHARE_MESSAGE =
  'Tamify — பழைய தமிழ் PDF, BAMINI/TSCII எழுத்துருக்கள், ஸ்கேன்களை Unicode Word/Excel ஆக இலவசமாக மாற்றுங்கள். இணையம் இல்லாமலும் இயங்கும்.';

/** Share the app link via the native share sheet, falling back to WhatsApp. */
export async function shareApp(): Promise<void> {
  const url = window.location.origin + window.location.pathname;
  if (window.TamifyAndroid?.shareText) {
    window.TamifyAndroid.shareText(`${SHARE_MESSAGE}\n${url}`, 'Tamify');
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Tamify', text: SHARE_MESSAGE, url });
      return;
    } catch {
      /* user cancelled */
      return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${SHARE_MESSAGE}\n${url}`)}`, '_blank', 'noopener');
}
