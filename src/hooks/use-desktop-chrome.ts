import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * What the JarvisAI desktop app's window got from the system (app 11.1 and later, desktop/src-tauri/src/lib.rs), read
 * from `window.__JARVIS_DESKTOP_CHROME__`. In a browser, on phones and in older app versions it is missing, and nothing
 * on the site changes.
 * - material: the window's own material behind the page: "vibrancy" on macOS (Liquid Glass on macOS 26), "mica" on
 *   Windows 11, "none" when the window is opaque (Windows 10)
 * - titleBar: "overlay" on macOS, where the page runs under the window buttons and draws the title bar itself
 */
export type DesktopChrome = {
  material: 'vibrancy' | 'mica' | 'none';
  titleBar: 'overlay' | 'native';
  platform: 'macos' | 'windows' | 'other';
};

/** Room for the macOS window buttons, from the window's left edge */
export const TRAFFIC_LIGHTS_INSET = 78;
/** The height of the page's own title bar under the macOS window buttons (the app centres the buttons in it) */
export const OVERLAY_TITLE_BAR = 48;
/** The narrowest open sidebar that fits the window buttons beside its header row */
export const OVERLAY_SIDEBAR_MIN = 264;

export function readDesktopChrome(): DesktopChrome | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const raw = (window as { __JARVIS_DESKTOP_CHROME__?: unknown }).__JARVIS_DESKTOP_CHROME__;
  if (!raw || typeof raw !== 'object') return null;
  const { material, titleBar, platform } = raw as Record<string, unknown>;
  return {
    material: material === 'vibrancy' || material === 'mica' ? material : 'none',
    titleBar: titleBar === 'overlay' ? 'overlay' : 'native',
    platform: platform === 'macos' || platform === 'windows' ? platform : 'other',
  };
}

// Reduce transparency or Increase contrast: everything stays solid
const SOLID_QUERIES = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)'];
let solidLists: MediaQueryList[] | null = null;
function solidMedia() {
  if (solidLists) return solidLists;
  solidLists = typeof window.matchMedia === 'function' ? SOLID_QUERIES.map((query) => window.matchMedia(query)) : [];
  return solidLists;
}

const SEE_THROUGH = 1;
const OVERLAY = 2;

function snapshot() {
  const chrome = readDesktopChrome();
  if (!chrome) return 0;
  const solid = solidMedia().some((list) => list.matches);
  return (chrome.material !== 'none' && !solid ? SEE_THROUGH : 0) | (chrome.titleBar === 'overlay' && chrome.platform === 'macos' ? OVERLAY : 0);
}

function subscribe(onChange: () => void) {
  if (!readDesktopChrome()) return () => undefined;
  const lists = solidMedia();
  lists.forEach((list) => list.addEventListener('change', onChange));
  return () => lists.forEach((list) => list.removeEventListener('change', onChange));
}

/**
 * seeThrough: the window's material may show through the page's sidebar (the content stays solid).
 * overlay: the page sits under the macOS window buttons, so it leaves room for them and marks its empty title bar as
 * the place to drag the window from.
 * Both are false while the page is drawn on the server and until it has loaded.
 */
export function useDesktopChrome() {
  const bits = useSyncExternalStore(subscribe, snapshot, () => 0);
  return { seeThrough: (bits & SEE_THROUGH) !== 0, overlay: (bits & OVERLAY) !== 0 };
}

/** Makes the page itself see-through (the window's material shows wherever a screen has no colour of its own) */
export function useSeeThroughPage(on: boolean) {
  useEffect(() => {
    if (!on || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent = 'html, body, #root { background-color: transparent !important; }';
    document.head.appendChild(style);
    return () => style.remove();
  }, [on]);
}

/**
 * Props that make a view a place to drag the window from (react-native-web writes dataSet as data-* attributes). "deep":
 * anywhere inside it except buttons, links and fields, which Tauri skips. Nothing outside the desktop app's macOS window.
 */
export function dragRegion(on: boolean): { dataSet?: Record<string, string> } {
  return on ? { dataSet: { tauriDragRegion: 'deep' } } : {};
}
