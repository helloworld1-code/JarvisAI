import { useEffect } from 'react';
import { Platform } from 'react-native';

import { skiaReady } from '@/lib/skia-ready';

/**
 * Web only: once the chat screen has drawn and the browser is idle, starts downloading what would otherwise only load
 * the first time you need it: Pip's drawing engine (about 8 MB) and his drawing, and the Settings screen. Without this,
 * Pip shows up seconds late and Settings opens on an empty screen while its code downloads.
 */
export function useWarmUp() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let done = false;
    const start = () => {
      if (done) return;
      done = true;
      void skiaReady()
        .then(() => import('@/components/pip/pip-figure'))
        .catch(() => {});
      // the same file expo-router loads when Settings opens, so opening it later needs no download
      void import('@/app/settings').catch(() => {});
    };
    const idle = (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(start, { timeout: 2000 });
    const timer = setTimeout(start, 2000);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, []);
}
