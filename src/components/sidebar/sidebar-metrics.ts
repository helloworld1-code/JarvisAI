import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * The sidebar's sizes: 272 wide when open (304 on touch screens: tablets in landscape), a 56-point rail when
 * collapsed (wide windows), a drawer on phones and tablets in portrait
 */
export const SIDEBAR_WIDTH = 272;
export const TOUCH_SIDEBAR_WIDTH = 304;
export const RAIL_WIDTH = 56;
export const DRAWER_MAX_WIDTH = 320;

// true only on the web with a mouse or trackpad (CSS "hover: hover"); touch screens can't hover
const hoverQuery = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(hover: hover) and (pointer: fine)')
    : null;
const subscribeHover = (onChange: () => void) => {
  const query = hoverQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
};
const getCanHover = () => hoverQuery()?.matches ?? false;
const getServerCanHover = () => false;

/** Whether this device has a pointer that can hover (the ⋯ buttons and shortcut hints only show on hover) */
export function useCanHover() {
  return useSyncExternalStore(subscribeHover, getCanHover, getServerCanHover);
}

/** Sidebar rows: 36 points with a mouse, 48 on touch screens (phones, tablets, the Android app) */
export function useRowHeight() {
  return useCanHover() ? 36 : 48;
}

/** The open sidebar's width: wider on touch screens, where its rows are 48 tall */
export function useSidebarWidth() {
  return useCanHover() ? SIDEBAR_WIDTH : TOUCH_SIDEBAR_WIDTH;
}

const isApple = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined'
    ? /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
    : Platform.OS === 'ios';

/** A keyboard shortcut as this computer writes it: "⌘B" on a Mac, "Ctrl+B" elsewhere */
export function shortcutLabel(key: string) {
  return isApple() ? `⌘${key}` : `Ctrl+${key}`;
}
