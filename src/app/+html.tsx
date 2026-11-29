import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// PALETTE.light.page and PALETTE.dark.page from src/theme/pip.ts, copied so this server-rendered shell stays free of
// React Native imports; keep them in step when the palette changes
const PAGE_LIGHT = '#E9E5DD';
const PAGE_DARK = '#262522';

// The web page around the app (web only), matching Expo's default page plus a few rules: the page behind the app is
// the canvas colour (seen while loading and when overscrolling), and text fields draw their own focus look, so the
// browser's blue focus box is turned off for them.
const GLOBAL_CSS = `
html, body { background-color: ${PAGE_LIGHT}; }
@media (prefers-color-scheme: dark) {
  html, body { background-color: ${PAGE_DARK}; }
}
input:focus, input:focus-visible, textarea:focus, textarea:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}
/* browser autofill paints fields light blue; keep the field's own colours */
input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus {
  -webkit-text-fill-color: currentColor;
  caret-color: currentColor;
  transition: background-color 600000s 0s, color 600000s 0s;
}
`;

function origin(url: string | undefined) {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

// Expo's one inline script (marks the page for hydration). Allowing exactly this text by its hash, and nothing else
// inline, means an injected <script> can never run. If an Expo update changes the text, the console names the new hash.
const EXPO_HYDRATE_SCRIPT_HASH = "'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8='";
const TURNSTILE = 'https://challenges.cloudflare.com';

/**
 * What the page may load and talk to (Content-Security-Policy), for release builds only: development needs live
 * reload. Scripts only from this site (plus Turnstile), no plugins, no other site may receive form posts, and network
 * calls only to Jarvis's own servers. Framing protection (frame-ancestors) can't be set from a meta tag; it belongs in
 * the host's response headers.
 */
function contentSecurityPolicy() {
  // the backends the app calls: the JarvisAI API, and Supabase until the app switches over
  const backends = [origin(process.env.EXPO_PUBLIC_API_URL), origin(process.env.EXPO_PUBLIC_SUPABASE_URL)].filter(Boolean).join(' ');
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the browser compile Skia's WebAssembly (the robot); it doesn't allow eval() of JavaScript
    `script-src 'self' 'wasm-unsafe-eval' ${EXPO_HYDRATE_SCRIPT_HASH} ${TURNSTILE}`,
    // React Native for Web writes its styles at runtime
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${backends}`,
    "font-src 'self' data:",
    `connect-src 'self' ${backends} ${TURNSTILE}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    `frame-src ${TURNSTILE}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

export default function Root({ children }: PropsWithChildren) {
  // the app's styles and page tags, which Expo adds to its default page
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        {process.env.NODE_ENV === 'production' ? (
          <>
            <meta httpEquiv="Content-Security-Policy" content={contentSecurityPolicy()} />
            {/* don't send this page's address to other sites */}
            <meta name="referrer" content="no-referrer" />
          </>
        ) : null}
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
