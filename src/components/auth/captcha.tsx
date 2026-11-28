import ConfirmHcaptcha from '@hcaptcha/react-native-hcaptcha';
import { useCallback, useRef, type ReactNode } from 'react';

import { useStableColorScheme } from '@/theme/pip';

/**
 * hCaptcha on phones (the web version is captcha.web.tsx). Supabase's Attack Protection requires a token for sign
 * in, sign up and password resets. The check is invisible for most people; a puzzle appears only when hCaptcha is
 * unsure. Without EXPO_PUBLIC_HCAPTCHA_SITE_KEY there is no check and getToken() gives undefined.
 */
export const HCAPTCHA_SITE_KEY = process.env.EXPO_PUBLIC_HCAPTCHA_SITE_KEY ?? '';

/** You closed the puzzle; not an error to report */
export class CaptchaCancelled extends Error {
  constructor() {
    super('Complete the security check to continue.');
    this.name = 'CaptchaCancelled';
  }
}

type Pending = { resolve: (token: string) => void; reject: (error: Error) => void };

export function useCaptcha(): { captcha: ReactNode; getToken: () => Promise<string | undefined> } {
  const dark = useStableColorScheme() === 'dark';
  const ref = useRef<ConfirmHcaptcha>(null);
  const pending = useRef<Pending | null>(null);

  const getToken = useCallback((): Promise<string | undefined> => {
    if (!HCAPTCHA_SITE_KEY) return Promise.resolve(undefined);
    return new Promise<string>((resolve, reject) => {
      pending.current = { resolve, reject };
      ref.current?.show();
    });
  }, []);

  const onMessage = useCallback((event: Parameters<NonNullable<React.ComponentProps<typeof ConfirmHcaptcha>['onMessage']>>[0]) => {
    const data = event?.nativeEvent?.data;
    if (!data || data === 'open') return;
    const waiting = pending.current;
    if (event.success) {
      event.markUsed?.();
      ref.current?.hide();
      pending.current = null;
      waiting?.resolve(data);
      return;
    }
    ref.current?.hide();
    pending.current = null;
    if (data === 'challenge-closed' || data === 'cancel') waiting?.reject(new CaptchaCancelled());
    else if (data === 'network-error' || data === 'script-error') waiting?.reject(new Error('The security check couldn’t load. Check your connection and try again.'));
    else waiting?.reject(new Error('The security check didn’t work. Please try again.'));
  }, []);

  const captcha = HCAPTCHA_SITE_KEY ? (
    <ConfirmHcaptcha
      ref={ref}
      size="invisible"
      siteKey={HCAPTCHA_SITE_KEY}
      baseUrl="https://hcaptcha.com"
      languageCode="en"
      theme={dark ? 'dark' : 'light'}
      onMessage={onMessage}
    />
  ) : null;

  return { captcha, getToken };
}
