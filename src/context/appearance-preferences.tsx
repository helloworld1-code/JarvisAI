import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, useColorScheme } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type AccentPreference = 'blue' | 'purple' | 'green' | 'orange';

export const ACCENT_CHOICES: { id: AccentPreference; label: string; swatch: string }[] = [
  { id: 'blue', label: 'Blue', swatch: '#4169E8' },
  { id: 'purple', label: 'Purple', swatch: '#7048E8' },
  { id: 'green', label: 'Green', swatch: '#16845B' },
  { id: 'orange', label: 'Orange', swatch: '#B4510E' },
];

const ACCENT_PALETTES = {
  blue: {
    light: { accent: '#4169E8', soft: '#EAF0FF', text: '#3155C5' },
    dark: { accent: '#91A4FF', soft: '#222B49', text: '#D5DDFF' },
  },
  purple: {
    light: { accent: '#7048E8', soft: '#EFEAFF', text: '#5935C7' },
    dark: { accent: '#B6A1FF', soft: '#30264E', text: '#DDD2FF' },
  },
  green: {
    light: { accent: '#16845B', soft: '#E4F5ED', text: '#0E6343' },
    dark: { accent: '#62D2A0', soft: '#1D3930', text: '#C0F1D9' },
  },
  orange: {
    light: { accent: '#B4510E', soft: '#FFF0E4', text: '#8A3B09' },
    dark: { accent: '#FFAD6B', soft: '#49301F', text: '#FFE1C2' },
  },
} as const;

type AppearancePreferences = {
  theme: ThemePreference;
  accent: AccentPreference;
};

type AccentTokens = { accent: string; soft: string; text: string };

type AppearanceContextValue = AppearancePreferences & {
  ready: boolean;
  accentTokens: AccentTokens;
  setTheme: (theme: ThemePreference) => Promise<boolean>;
  setAccent: (accent: AccentPreference) => Promise<boolean>;
};

const STORAGE_KEY = '@jarvis/appearance-preferences';
const DEFAULT_PREFERENCES: AppearancePreferences = { theme: 'system', accent: 'blue' };
const AppearancePreferencesContext = createContext<AppearanceContextValue | null>(null);

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function isAccentPreference(value: unknown): value is AccentPreference {
  return value === 'blue' || value === 'purple' || value === 'green' || value === 'orange';
}

function applyTheme(theme: ThemePreference) {
  // React Native Web has no setColorScheme; the web app follows the browser's theme.
  if (typeof Appearance.setColorScheme !== 'function') return;
  Appearance.setColorScheme(theme === 'system' ? 'auto' : theme);
}

export function AppearancePreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const preferencesRef = useRef(preferences);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const restore = async () => {
      let restored = DEFAULT_PREFERENCES;
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          if (parsed && typeof parsed === 'object') {
            const values = parsed as Record<string, unknown>;
            restored = {
              theme: isThemePreference(values.theme) ? values.theme : DEFAULT_PREFERENCES.theme,
              accent: isAccentPreference(values.accent) ? values.accent : DEFAULT_PREFERENCES.accent,
            };
          }
        }
      } catch {
        restored = DEFAULT_PREFERENCES;
      }

      if (!active) return;
      preferencesRef.current = restored;
      setPreferences(restored);
      applyTheme(restored.theme);
      setReady(true);
    };

    void restore();
    return () => {
      active = false;
    };
  }, []);

  const save = useCallback(async (next: AppearancePreferences) => {
    preferencesRef.current = next;
    setPreferences(next);
    applyTheme(next.theme);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }, []);

  const setTheme = useCallback(
    (theme: ThemePreference) => save({ ...preferencesRef.current, theme }),
    [save],
  );
  const setAccent = useCallback(
    (accent: AccentPreference) => save({ ...preferencesRef.current, accent }),
    [save],
  );

  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const value = useMemo(
    () => ({
      ...preferences,
      ready,
      accentTokens: ACCENT_PALETTES[preferences.accent][scheme],
      setTheme,
      setAccent,
    }),
    [preferences, ready, scheme, setTheme, setAccent],
  );

  return (
    <AppearancePreferencesContext.Provider value={value}>
      {children}
    </AppearancePreferencesContext.Provider>
  );
}

export function useAppearancePreferences() {
  const value = useContext(AppearancePreferencesContext);
  if (!value) {
    throw new Error('useAppearancePreferences must be used within AppearancePreferencesProvider.');
  }
  return value;
}

/** The saved theme choice, or "system" outside the provider (e.g. the root layout itself) */
export function useThemePreference(): ThemePreference {
  return useContext(AppearancePreferencesContext)?.theme ?? 'system';
}
