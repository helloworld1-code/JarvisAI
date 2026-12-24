import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// the loading Pip's and the LED dots' animations (no React Native code in it, only numbers and CSS text)
import { LOADER_CSS } from '@/components/loading/loader-css';

// PALETTE.light.page and PALETTE.dark.page from src/theme/pip.ts, copied so this server-rendered shell stays free of
// React Native imports; keep them in step when the palette changes
const PAGE_LIGHT = '#E9E5DD';
const PAGE_DARK = '#262522';

// The web page around the app (web only), matching Expo's default page plus a few rules: the page behind the app is
// the canvas colour (seen while loading and when overscrolling), its default type is Inter (the browser's default is a
// serif, which anything without its own font would otherwise get), text fields draw their own focus look, so the
// browser's blue focus box is turned off for them, and the loaders' animations (so the loading Pip in the page the
// server sends moves before any script runs).
const GLOBAL_CSS = `
html, body { background-color: ${PAGE_LIGHT}; font-family: Inter_400Regular, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
/* scrollbars and form controls in the system's theme until the app applies yours (app/_layout.tsx) */
:root { color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
  html, body { background-color: ${PAGE_DARK}; }
}
input:focus, input:focus-visible, textarea:focus, textarea:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}
/* iPhone and iPad browsers zoom the page into any text box with letters under 16px, and stay zoomed. Only they know
   -webkit-touch-callout, so everywhere else the boxes keep their own size */
@supports (-webkit-touch-callout: none) {
  input, textarea { font-size: 16px !important; }
  /* the hint stays as it was, or "How can I help you today?" no longer fits on a phone */
  textarea::placeholder { font-size: 15px; }
}
/* browser autofill paints fields light blue; keep the field's own colours */
input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus {
  -webkit-text-fill-color: currentColor;
  caret-color: currentColor;
  transition: background-color 600000s 0s, color 600000s 0s;
}
${LOADER_CSS}`;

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
  // the JarvisAI server, and where profile photos are served from (signed links)
  const api = origin(process.env.EXPO_PUBLIC_API_URL);
  const media = origin(process.env.EXPO_PUBLIC_MEDIA_URL);
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the browser compile Skia's WebAssembly (the robot); it doesn't allow eval() of JavaScript
    `script-src 'self' 'wasm-unsafe-eval' ${EXPO_HYDRATE_SCRIPT_HASH} ${TURNSTILE}`,
    // React Native for Web writes its styles at runtime
    "style-src 'self' 'unsafe-inline'",
    // https: the icons of web pages an answer cites, loaded from each site (see components/chat/source-icon.tsx)
    `img-src 'self' data: blob: https: ${media}`,
    "font-src 'self' data:",
    // blob: lets the app read back a photo it just resized in the browser before uploading it; blob: links can only
    // be made by this page's own scripts, so this doesn't open a way to any other server
    // ipc: and http://ipc.localhost: the JarvisAI app for Mac and Windows (11.1 and later) passes its folder dialog and file
    // calls through these addresses inside the app; in a browser nothing answers there
    `connect-src 'self' blob: ipc: http://ipc.localhost ${api} ${TURNSTILE}`,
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
        {/* "Add to Home Screen" opens JarvisAI full screen with its own icon and name, like an app */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="JarvisAI" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="theme-color" content={PAGE_LIGHT} media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content={PAGE_DARK} media="(prefers-color-scheme: dark)" />
        {process.env.NODE_ENV === 'production' ? (
          <>
            <meta httpEquiv="Content-Security-Policy" content={contentSecurityPolicy()} />
            {/* don't send this page's address to other sites */}
            <meta name="referrer" content="no-referrer" />
          </>
        ) : null}
        {/* before the app's own scripts: reloads once if a page opened before an update can't find them */}
        <script src="/reload-on-update.js" />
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
