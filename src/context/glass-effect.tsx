import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { isLiquidGlassAvailable } from 'expo-glass-effect';

const GlassEffectContext = createContext(false);

export function GlassEffectProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;

    let active = true;
    const update = (reduceTransparency: boolean) => {
      let available = false;
      if (!reduceTransparency) {
        try {
          available = isLiquidGlassAvailable();
        } catch {
          available = false;
        }
      }
      if (active) setEnabled(available);
    };

    AccessibilityInfo.isReduceTransparencyEnabled()
      .then(update)
      .catch(() => update(true));
    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      update,
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return (
    <GlassEffectContext.Provider value={enabled}>
      {children}
    </GlassEffectContext.Provider>
  );
}

export function useLiquidGlass() {
  return useContext(GlassEffectContext);
}
