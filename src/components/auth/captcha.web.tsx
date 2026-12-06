import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';

/**
 * Cloudflare Turnstile on the web (phones use captcha.tsx; same interface). Most people never see it; when Cloudflare
 * wants a click it shows as a small card with one checkbox. Without EXPO_PUBLIC_TURNSTILE_SITE_KEY there is no check.
 * Turnstile refuses hostnames not listed for the site key, so it can't run on localhost with the real key.
 */
export const TURNSTILE_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? '';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TIMEOUT_MS = 45_000;

export class CaptchaCancelled extends Error {
  constructor() {
    super('Complete the security check to continue.');
    this.name = 'CaptchaCancelled';
  }
}

type TurnstileOptions = {
  sitekey: string;
  theme: 'light' | 'dark';
  appearance: 'interaction-only';
  execution: 'execute';
  callback: (token: string) => void;
  'before-interactive-callback': () => void;
  'error-callback': (code: string) => boolean;
  'expired-callback': () => void;
};
type Turnstile = {
  render: (container: HTMLElement, options: TurnstileOptions) => string;
  execute: (widgetId: string) => void;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};
type Pending = { resolve: (token: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

let scriptLoad: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  const existing = (window as unknown as { turnstile?: Turnstile }).turnstile;
  if (existing) return Promise.resolve(existing);
  if (!scriptLoad) {
    scriptLoad = new Promise<Turnstile>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => {
        const loaded = (window as unknown as { turnstile?: Turnstile }).turnstile;
        if (loaded) resolve(loaded);
        else reject(new Error('The security check couldn’t load.'));
      };
      script.onerror = () => {
        scriptLoad = null;
        reject(new Error('The security check couldn’t load. Check your connection and try again.'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptLoad;
}

export function useCaptcha(): { captcha: ReactNode; getToken: () => Promise<string | undefined> } {
  const dark = useStableColorScheme() === 'dark';
  const colors = usePipColors();
  const container = useRef<HTMLDivElement | null>(null);
  const widget = useRef<{ api: Turnstile; id: string } | null>(null);
  const pending = useRef<Pending | null>(null);
  const [interactive, setInteractive] = useState(false);

  const finish = useCallback((outcome: { token: string } | { error: Error }) => {
    const waiting = pending.current;
    pending.current = null;
    setInteractive(false);
    // a token works once; the next submit gets a fresh check
    if (widget.current) widget.current.api.reset(widget.current.id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    if ('token' in outcome) waiting.resolve(outcome.token);
    else waiting.reject(outcome.error);
  }, []);

  // the widget belongs to this screen; take it down when the screen goes
  useEffect(
    () => () => {
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
    },
    [],
  );

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!TURNSTILE_SITE_KEY) return undefined;
    const api = await loadTurnstile();
    const element = container.current;
    if (!element) throw new Error('The security check is still loading. Try again in a moment.');
    if (pending.current) {
      clearTimeout(pending.current.timer);
      pending.current.reject(new CaptchaCancelled());
      pending.current = null;
    }
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => finish({ error: new Error('The security check took too long. Check your connection and try again.') }),
        TIMEOUT_MS,
      );
      pending.current = { resolve, reject, timer };
      if (!widget.current) {
        const id = api.render(element, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: dark ? 'dark' : 'light',
          appearance: 'interaction-only',
          execution: 'execute',
          callback: (token) => finish({ token }),
          'before-interactive-callback': () => setInteractive(true),
          // Cloudflare's code (e.g. 110200, 600010) says why, so it's shown for reporting problems
          'error-callback': (code) => {
            finish({ error: new Error(`The security check didn’t work. Please try again. (code ${code})`) });
            return true;
          },
          'expired-callback': () => finish({ error: new Error('The security check expired. Please try again.') }),
        });
        widget.current = { api, id };
      }
      api.execute(widget.current.id);
    });
  }, [dark, finish]);

  const captcha = TURNSTILE_SITE_KEY ? (
    // always in the page so Turnstile has somewhere to run; seen only when Cloudflare asks for a click
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: interactive ? colors.scrim : 'transparent',
        pointerEvents: interactive ? 'auto' : 'none',
        visibility: interactive ? 'visible' : 'hidden',
      }}>
      <div
        role="dialog"
        aria-modal={interactive}
        aria-label="Quick security check"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          padding: '18px 16px 8px',
          borderRadius: 22,
          background: colors.card,
          border: `1px solid ${colors.rim}`,
        }}>
        <span style={{ fontFamily: FONT.semibold, fontSize: 16, color: colors.ink }}>Quick security check</span>
        <div ref={container} />
        <button
          type="button"
          onClick={() => finish({ error: new CaptchaCancelled() })}
          style={{ fontFamily: FONT.medium, fontSize: 15, color: colors.muted, background: 'none', border: 'none', padding: '10px 18px', cursor: 'pointer' }}>
          Cancel
        </button>
      </div>
    </div>
  ) : null;

  return { captcha, getToken };
}
