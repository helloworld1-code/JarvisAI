// Serves the Jarvis Code test page to this computer only: http://localhost:8081/ is this folder's index.html, and
// /code/<file> is the real window's file from public/code/. Nothing else in the repo is reachable through it.
// Run from the repo root: node desktop/code-ui-dev/serve.mjs  (PORT=8082 to use another port)
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const codeFolder = join(here, '..', '..', 'public', 'code');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
const port = Number(process.env.PORT) || 8081;

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  // only plain file names: no folders, no "..", so nothing outside these two places
  const file = pathname === '/' || pathname === '/index.html' ? join(here, 'index.html') : /^\/code\/[\w-]+\.(html|js|css)$/.test(pathname) ? join(codeFolder, pathname.slice('/code/'.length)) : null;
  try {
    if (!file) throw new Error('not served');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()], 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Jarvis Code test page: http://localhost:${port}/`));
