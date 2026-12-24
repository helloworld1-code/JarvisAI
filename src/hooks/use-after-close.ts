import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** Longer than any sheet takes to close: reached only if iOS never says that it has */
const LONGEST_CLOSE = 1000;

/**
 * For a menu or sheet whose rows open something else: the camera, a file picker, another sheet. An iPhone shows one
 * of these at a time, and one that opens while another is still closing never appears, which can leave the app stuck.
 * So on iOS `run` closes the sheet and waits until it has gone: give `onDismissed` to the sheet, and keep the sheet
 * mounted while it closes. Everywhere else the sheet closes and the action runs at once.
 */
export function useAfterClose(close: () => void) {
  const waiting = useRef<{ action: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  // the screen was left: there is nothing to open it over
  useEffect(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current.timer);
      waiting.current = null;
    },
    [],
  );

  const onDismissed = () => {
    const next = waiting.current;
    waiting.current = null;
    if (!next) return;
    clearTimeout(next.timer);
    next.action();
  };

  const run = (action: () => void) => {
    if (Platform.OS !== 'ios') {
      close();
      action();
      return;
    }
    if (waiting.current) return; // a second tap on a sheet that is already closing
    waiting.current = { action, timer: setTimeout(onDismissed, LONGEST_CLOSE) };
    close();
  };

  return { run, onDismissed };
}
