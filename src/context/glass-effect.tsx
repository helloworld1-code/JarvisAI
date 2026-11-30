import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

const GlassEffectContext = createContext(false);

/**
 * Whether this device draws Apple's Liquid Glass (iOS 26 and later). Reduce Transparency and Increase Contrast are
 * left to iOS, which frosts the glass by itself for people who turn them on.
 */
function detectLiquidGlass() {
  if (Platform.OS !== 'ios') return false;
  try {
    // the second check avoids a crash on some iOS 26 betas whose glass API is incomplete
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

export function GlassEffectProvider({ children }: { children: ReactNode }) {
  // the device can't change while the app runs, so this is worked out once
  const [enabled] = useState(detectLiquidGlass);
  return <GlassEffectContext.Provider value={enabled}>{children}</GlassEffectContext.Provider>;
}

export function useLiquidGlass() {
  return useContext(GlassEffectContext);
}
