/**
 * Starts a private copy of the API for a check script, so checks never touch the API you're using: test emails go to
 * Mailpit (never to real inboxes), and the check's sign-ups don't use up the real API's rate limits.
 */
import { spawn } from 'node:child_process';

/**
 * Cloudflare's published Turnstile test keys: the secret accepts the dummy token, so checks pass the CAPTCHA the
 * same way the app does, without a real browser. https://developers.cloudflare.com/turnstile/troubleshooting/testing/
 */
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';
export const CAPTCHA_HEADER = { 'x-captcha-response': 'XXXX.DUMMY.TOKEN.XXXX' };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startOwnApi(port: number, extraEnv: Record<string, string> = {}) {
  const url = `http://localhost:${port}`;
  const api = spawn('npx', ['tsx', 'src/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      BETTER_AUTH_URL: url,
      // test emails go to Mailpit, never to real inboxes
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      SMTP_USER: '',
      SMTP_PASS: '',
      // your own .env may have these for the real server: without the first, checks could email through Brevo, and with
      // the second the API turns away callers that don't come through the website
      BREVO_API_KEY: '',
      PROXY_SECRET: '',
      REQUIRE_EMAIL_VERIFICATION: 'true',
      TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET,
      ...extraEnv,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  api.stderr?.on('data', (chunk: Buffer) => (errors += chunk.toString()));

  for (let attempt = 0; attempt < 60; attempt++) {
    if (await fetch(`${url}/health`).then((r) => r.ok).catch(() => false)) break;
    await wait(500);
  }

  return {
    url,
    /** what the API printed as errors while the check ran */
    errors: () => errors,
    stop: () => api.kill(),
  };
}
