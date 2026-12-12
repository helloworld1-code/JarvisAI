import { useColorScheme } from 'react-native';
import { useSyncExternalStore } from 'react';

import { useThemePreference } from '@/context/appearance-preferences';

/**
 * Jarvis's look, from the Pip Login design: warm, quiet greys with one ink, Inter type, pill controls, and a matching
 * dark version (Pip stays white in both).
 */
// Colour grading: a warm canvas, a recessed sidebar a step darker, and raised cards and message box a
// step lighter. Light is softened (no glaring whites) and dark is a warm charcoal rather than near-black. Muted and
// faint text pass 4.5:1 (WCAG AA) on every surface of their theme: page, sidebar, card and field.
export const PALETTE = {
  light: {
    page: '#E9E5DD',
    glow: 'radial-gradient(ellipse at 50% 35%, #EEEAE3 0%, #E9E5DD 60%, #E3DED5 100%)',
    sidebar: '#E0DBD1',
    card: '#F4F1EB',
    rim: 'rgba(48,40,28,0.10)',
    ink: '#1E1C19',
    muted: '#544F47',
    faint: '#605A52',
    placeholder: '#605A52',
    field: '#DAD4C8',
    fieldRim: 'rgba(48,40,28,0.12)',
    fieldFocus: '#F8F6F2',
    error: '#AA2A2F',
    errorRim: '#C9383D',
    errorFill: 'rgba(201,56,61,0.10)',
    // solid red-tinted card, for the Delete account button (errorFill mixed into card)
    dangerFill: '#F0DFDA',
    button: '#1E1C19',
    buttonPressed: '#34312C',
    buttonText: '#FFFFFF',
    success: '#1E6B4A',
    green: '#3FBF86',
    // needs you: a change waiting for Allow (text on card is 5:1)
    warning: '#8A5A00',
    warningFill: 'rgba(214,150,20,0.14)',
    successFill: 'rgba(30,107,74,0.10)',
    scrim: 'rgba(30,28,25,0.32)',
    shadow: '#3A3426',
  },
  dark: {
    page: '#262522',
    glow: 'radial-gradient(ellipse at 50% 35%, #2B2A27 0%, #262522 60%, #22211F 100%)',
    sidebar: '#1F1E1C',
    card: '#302F2C',
    rim: 'rgba(255,255,255,0.09)',
    ink: '#EDEAE3',
    muted: '#B6B3AB',
    faint: '#A8A39A',
    placeholder: '#A8A39A',
    field: '#3A3935',
    fieldRim: 'rgba(255,255,255,0.10)',
    fieldFocus: '#2A2926',
    error: '#FF8A85',
    errorRim: '#CC3A40',
    errorFill: 'rgba(204,58,64,0.16)',
    dangerFill: '#49312F',
    button: '#EDEAE3',
    buttonPressed: '#D6D3CB',
    buttonText: '#1F1E1C',
    success: '#7ADBB0',
    green: '#8FF0C2',
    warning: '#F2C46B',
    warningFill: 'rgba(242,196,107,0.14)',
    successFill: 'rgba(143,240,194,0.10)',
    scrim: 'rgba(0,0,0,0.55)',
    shadow: '#000000',
  },
};
export type PipPalette = typeof PALETTE.light;

/**
 * Inter, every weight loaded in the root layout and named by its own family (none is synthesised, so never set
 * fontWeight: pick the family). All of the app's text is Inter, on the web, Android and the desktop app, file paths and
 * numbers included; Geist Mono (`code`) is only for the inside of code blocks and diffs, where columns must line up.
 */
export const FONT = {
  regular: 'Inter_400Regular',
  italic: 'Inter_400Regular_Italic',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  code: 'GeistMono_400Regular',
};

const subscribeHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

/**
 * Web: false in the page the server sends and while the app takes that page over, true from then on. Phones: always
 * true. Until then the app can't know your Light / Dark choice, so anything that depends on it waits for this.
 */
export function useHydrated() {
  return useSyncExternalStore(subscribeHydration, getHydratedSnapshot, getServerHydratedSnapshot);
}

/**
 * The colour scheme to draw with: your Light / Dark choice from Settings, or the device's when it is set to System.
 * (On the web there is no system-wide override, so the choice has to be applied here.)
 */
export function useStableColorScheme() {
  const scheme = useColorScheme();
  const preference = useThemePreference();
  const hydrated = useHydrated();
  if (!hydrated) return 'light';
  return preference === 'system' ? scheme : preference;
}

export function usePipColors(): PipPalette {
  return PALETTE[useStableColorScheme() === 'dark' ? 'dark' : 'light'];
}
