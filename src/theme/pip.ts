import { useColorScheme } from 'react-native';
import { useSyncExternalStore } from 'react';

import { useThemePreference } from '@/context/appearance-preferences';

/**
 * Jarvis's look, from the Pip Login design: warm, quiet greys with one ink, Geist type, pill controls, and a matching
 * dark version (Pip stays white in both).
 */
// muted and faint text pass 4.5:1 (WCAG AA) on the page, card and field colours of their theme
export const PALETTE = {
  light: {
    page: '#E6E4DF',
    glow: 'radial-gradient(ellipse at 50% 35%, #EFEEE9 0%, #E3E1DB 60%, #DAD7D0 100%)',
    card: '#FBFAF8',
    rim: 'rgba(0,0,0,0.06)',
    ink: '#151515',
    muted: '#5A5752',
    faint: '#68645D',
    placeholder: '#68645D',
    field: '#F1EFEB',
    fieldRim: 'rgba(0,0,0,0.08)',
    fieldFocus: '#FFFFFF',
    error: '#D93F44',
    errorRim: '#E5484D',
    errorFill: '#FFF0EF',
    button: '#151515',
    buttonPressed: '#2B2B2B',
    buttonText: '#FFFFFF',
    success: '#2F8F64',
    green: '#3FBF86',
    scrim: 'rgba(21,21,21,0.32)',
    shadow: '#3A3426',
  },
  dark: {
    page: '#0E0E0F',
    glow: 'radial-gradient(ellipse at 50% 35%, #1C1C1F 0%, #121214 60%, #0B0B0C 100%)',
    card: '#17171A',
    rim: 'rgba(255,255,255,0.08)',
    ink: '#F3F2EF',
    muted: '#A2A09A',
    faint: '#8B8982',
    placeholder: '#8B8982',
    field: '#202024',
    fieldRim: 'rgba(255,255,255,0.08)',
    fieldFocus: '#0F0F11',
    error: '#FF8A85',
    errorRim: '#E5484D',
    errorFill: 'rgba(229,72,77,0.12)',
    button: '#F3F2EF',
    buttonPressed: '#D9D7D2',
    buttonText: '#151515',
    success: '#7ADBB0',
    green: '#8FF0C2',
    scrim: 'rgba(0,0,0,0.6)',
    shadow: '#000000',
  },
};
export type PipPalette = typeof PALETTE.light;

/** Geist (loaded in the root layout) */
export const FONT = { regular: 'Geist_400Regular', medium: 'Geist_500Medium', mono: 'GeistMono_500Medium' };

const subscribeHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

/**
 * The colour scheme to draw with: your Light / Dark choice from Settings, or the device's when it is set to System.
 * (On the web there is no system-wide override, so the choice has to be applied here.)
 */
export function useStableColorScheme() {
  const scheme = useColorScheme();
  const preference = useThemePreference();
  const hydrated = useSyncExternalStore(subscribeHydration, getHydratedSnapshot, getServerHydratedSnapshot);
  if (!hydrated) return 'light';
  return preference === 'system' ? scheme : preference;
}

export function usePipColors(): PipPalette {
  return PALETTE[useStableColorScheme() === 'dark' ? 'dark' : 'light'];
}
