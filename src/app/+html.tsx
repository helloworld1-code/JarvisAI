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

export default function Root({ children }: PropsWithChildren) {
  // the app's styles and page tags, which Expo adds to its default page
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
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
