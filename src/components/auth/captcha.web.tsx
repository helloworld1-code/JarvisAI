import HCaptchaWidget from '@hcaptcha/react-hcaptcha';
import { useCallback, useRef, type ReactNode } from 'react';

import { useStableColorScheme } from '@/theme/pip';

/**
 * hCaptcha on the web (phones use captcha.tsx; same interface). An invisible widget: execute() runs the check and
 * shows a puzzle only when hCaptcha is unsure. Without EXPO_PUBLIC_HCAPTCHA_SITE_KEY there is no check.
 */
export const HCAPTCHA_SITE_KEY = process.env.EXPO_PUBLIC_HCAPTCHA_SITE_KEY ?? '';

export class CaptchaCancelled extends Error {
  constructor() {
    super('Complete the security check to continue.');
    this.name = 'CaptchaCancelled';
  }
}

export function useCaptcha(): { captcha: ReactNode; getToken: () => Promise<string | undefined> } {
  const dark = useStableColorScheme() === 'dark';
  const ref = useRef<HCaptchaWidget>(null);

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!HCAPTCHA_SITE_KEY) return undefined;
    const widget = ref.current;
    if (!widget) throw new Error('The security check is still loading. Try again in a moment.');
    try {
      const { response } = await widget.execute({ async: true });
      // a token works once; the next submit gets a fresh check
      widget.resetCaptcha();
      return response;
    } catch (error) {
      widget.resetCaptcha();
      if (error === 'challenge-closed' || error === 'challenge-expired') throw new CaptchaCancelled();
      throw new Error('The security check didn’t work. Please try again.');
    }
  }, []);

  const captcha = HCAPTCHA_SITE_KEY ? (
    <HCaptchaWidget ref={ref} sitekey={HCAPTCHA_SITE_KEY} size="invisible" theme={dark ? 'dark' : 'light'} languageOverride="en" />
  ) : null;

  return { captcha, getToken };
}
