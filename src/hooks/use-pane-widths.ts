import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The widths you can drag the wide window's columns to (web, with a mouse or trackpad) */
export const SIDEBAR_RANGE = { min: 220, max: 360, initial: 272 };
export const PANEL_RANGE = { min: 280, max: 480, initial: 340 };

type Range = { min: number; max: number; initial: number };
type Widths = { sidebar: number; panel: number };

// one choice per device (this browser or app), not per account: it depends on the screen, not on who signs in
const KEY = 'jarvis.paneWidths.v1';

const clamp = (value: number, range: Range) => (Number.isFinite(value) ? Math.round(Math.min(range.max, Math.max(range.min, value))) : range.initial);

/**
 * The sidebar's and the right panel's widths, remembered on this device. Starts at the defaults (272 and 340) until
 * the saved widths are read; a drag saves a moment after it stops.
 */
export function usePaneWidths() {
  const [widths, setWidths] = useState<Widths>({ sidebar: SIDEBAR_RANGE.initial, panel: PANEL_RANGE.initial });
  const loaded = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!active || loaded.current) return;
        loaded.current = true;
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<Widths>;
        setWidths({ sidebar: clamp(Number(saved.sidebar), SIDEBAR_RANGE), panel: clamp(Number(saved.panel), PANEL_RANGE) });
      })
      .catch(() => {
        loaded.current = true;
      });
    return () => {
      active = false;
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  const update = useCallback((part: keyof Widths, value: number) => {
    // a drag before the saved widths arrive wins over them
    loaded.current = true;
    setWidths((current) => {
      const next = { ...current, [part]: clamp(value, part === 'sidebar' ? SIDEBAR_RANGE : PANEL_RANGE) };
      if (next[part] === current[part]) return current;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined), 250);
      return next;
    });
  }, []);

  const setSidebar = useCallback((value: number) => update('sidebar', value), [update]);
  const setPanel = useCallback((value: number) => update('panel', value), [update]);

  return { sidebar: widths.sidebar, panel: widths.panel, setSidebar, setPanel };
}
