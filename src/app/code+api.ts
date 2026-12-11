/**
 * Jarvis Code on the website (https://jarvisai.expo.app/code), for Chrome and Edge on a computer: bridge-web.js reaches
 * the folder you pick through the browser and uses your JarvisAI sign-in on this site; app.js builds the page. Both,
 * and style.css, are plain files in public/code/. The Mac and Windows app's version of this page is public/code/desktop.html.
 *
 * The page is sent from here, not as a file in public/, because files there can't carry response headers: these let it
 * run only its own files, talk only to this site, and never be shown inside another site's frame.
 */
const PAGE = `<!doctype html>
<html lang="en" data-entry="web">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>Jarvis Code</title>
    <link rel="icon" href="/icon-192.png" />
    <link rel="stylesheet" href="/code/style.css" />
  </head>
  <body>
    <script src="/code/bridge-web.js"></script>
    <script src="/code/app.js"></script>
  </body>
</html>
`;

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(), camera=(), geolocation=(), payment=()',
  'Cache-Control': 'no-cache',
};

export function GET() {
  return new Response(PAGE, { headers: HEADERS });
}

export function HEAD() {
  return new Response(null, { headers: HEADERS });
}
