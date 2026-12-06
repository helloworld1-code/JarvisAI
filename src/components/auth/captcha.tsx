import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';

/**
 * Cloudflare Turnstile on phones (the web version is captcha.web.tsx; same interface). JarvisAI's server
 * requires a token for sign in, sign up and password resets. Turnstile runs in a hidden web view; most people never
 * see it, and when Cloudflare wants a click it shows as a small card with one checkbox. Without
 * EXPO_PUBLIC_TURNSTILE_SITE_KEY there is no check and getToken() gives undefined.
 */
export const TURNSTILE_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? '';

/**
 * The page the check runs on. Turnstile only accepts hostnames listed for the site key, so the web view says it is
 * on the live web app's address (nothing is loaded from there).
 */
const CHECK_PAGE_ORIGIN = 'https://jarvisai.expo.app';

/** No answer from Cloudflare by then: give up instead of leaving the button spinning */
const TIMEOUT_MS = 45_000;

/** You closed the check; not an error to report */
export class CaptchaCancelled extends Error {
  constructor() {
    super('Complete the security check to continue.');
    this.name = 'CaptchaCancelled';
  }
}

type Pending = { resolve: (token: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
type Message = { type: 'token'; token: string } | { type: 'interactive' } | { type: 'error'; code?: string } | { type: 'expired' };

function checkPage(siteKey: string, theme: 'light' | 'dark') {
  // the key and theme are ours, not user input; JSON.stringify keeps them safe inside the script
  return `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>html,body{margin:0;background:transparent;display:flex;align-items:center;justify-content:center;height:100%}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=start&render=explicit" async defer></script>
</head><body><div id="check"></div>
<script>
  function send(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function start() {
    turnstile.render('#check', {
      sitekey: ${JSON.stringify(siteKey)},
      theme: ${JSON.stringify(theme)},
      appearance: 'interaction-only',
      callback: function (token) { send({ type: 'token', token: token }); },
      'before-interactive-callback': function () { send({ type: 'interactive' }); },
      'error-callback': function (code) { send({ type: 'error', code: String(code) }); return true; },
      'expired-callback': function () { send({ type: 'expired' }); },
    });
  }
</script>
</body></html>`;
}

export function useCaptcha(): { captcha: ReactNode; getToken: () => Promise<string | undefined> } {
  const dark = useStableColorScheme() === 'dark';
  const colors = usePipColors();
  const pending = useRef<Pending | null>(null);
  // a new key mounts a fresh web view for every check; a Turnstile token works once
  const [run, setRun] = useState(0);
  const [interactive, setInteractive] = useState(false);

  const finish = useCallback((outcome: { token: string } | { error: Error }) => {
    const waiting = pending.current;
    pending.current = null;
    setRun(0);
    setInteractive(false);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    if ('token' in outcome) waiting.resolve(outcome.token);
    else waiting.reject(outcome.error);
  }, []);

  const getToken = useCallback((): Promise<string | undefined> => {
    if (!TURNSTILE_SITE_KEY) return Promise.resolve(undefined);
    // a second tap while a check is running replaces the first
    pending.current?.reject(new CaptchaCancelled());
    if (pending.current) clearTimeout(pending.current.timer);
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => finish({ error: new Error('The security check took too long. Check your connection and try again.') }),
        TIMEOUT_MS,
      );
      pending.current = { resolve, reject, timer };
      setInteractive(false);
      setRun((current) => current + 1);
    });
  }, [finish]);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let message: Message;
      try {
        message = JSON.parse(event.nativeEvent.data) as Message;
      } catch {
        return;
      }
      if (message.type === 'token' && message.token) finish({ token: message.token });
      else if (message.type === 'interactive') setInteractive(true);
      else if (message.type === 'expired') finish({ error: new Error('The security check expired. Please try again.') });
      else if (message.type === 'error')
        // Cloudflare's code says why, so it's shown for reporting problems
        finish({ error: new Error(`The security check didn’t work. Please try again.${message.code ? ` (code ${message.code})` : ''}`) });
    },
    [finish],
  );

  const captcha =
    TURNSTILE_SITE_KEY && run > 0 ? (
      <Modal transparent visible animationType="fade" onRequestClose={() => finish({ error: new CaptchaCancelled() })}>
        <View style={[styles.backdrop, interactive && { backgroundColor: colors.scrim }]}>
          {/* stays fully transparent unless Cloudflare asks for a click */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.rim }, !interactive && styles.hidden]}>
            <Text style={[styles.title, { color: colors.ink }]}>Quick security check</Text>
            <WebView
              key={run}
              style={styles.web}
              containerStyle={styles.webContainer}
              originWhitelist={['*']}
              source={{ html: checkPage(TURNSTILE_SITE_KEY, dark ? 'dark' : 'light'), baseUrl: CHECK_PAGE_ORIGIN }}
              onMessage={onMessage}
              onError={() => finish({ error: new Error('The security check couldn’t load. Check your connection and try again.') })}
              javaScriptEnabled
              scrollEnabled={false}
              setSupportMultipleWindows={false}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => finish({ error: new CaptchaCancelled() })}
              style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]}>
              <Text style={[styles.cancelText, { color: colors.muted }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    ) : null;

  return { captcha, getToken };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'transparent' },
  card: { width: '100%', maxWidth: 360, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingTop: 18, paddingBottom: 8, paddingHorizontal: 16, alignItems: 'center' },
  hidden: { opacity: 0 },
  title: { fontFamily: FONT.semibold, fontSize: 16, marginBottom: 8 },
  webContainer: { width: 310, height: 80, backgroundColor: 'transparent' },
  web: { backgroundColor: 'transparent' },
  cancel: { paddingVertical: 10, paddingHorizontal: 18, marginTop: 4 },
  cancelText: { fontFamily: FONT.medium, fontSize: 15 },
});
