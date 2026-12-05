/**
 * End-to-end check of sign-in and its security rules. Needs the Docker stack (database, Mailpit) and starts its own
 * copy of the API (port 4101), so test emails never reach real inboxes. Run from server/: npm run check:auth
 *
 * Uses a throwaway account with a random password (never printed), reads the emails from Mailpit, and deletes the
 * account at the end. Exits with code 1 if any check fails.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { prisma } from '../src/lib/prisma.js';
import { CAPTCHA_HEADER, startOwnApi } from './own-api.js';

// GitHub sign-in switched on with made-up keys: enough to check where it sends people, never used to sign in
const ownApi = await startOwnApi(4101, { GITHUB_CLIENT_ID: 'check-github-id', GITHUB_CLIENT_SECRET: 'check-github-secret' });
const API = ownApi.url;
const MAIL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const ORIGIN = (process.env.APP_ORIGINS ?? 'http://localhost:8081').split(',')[0]!.trim();

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];
function check(name: string, ok: boolean, detail = '') {
  results.push({ name, ok, detail });
}

const email = `check-${randomUUID().slice(0, 8)}@jarvisai.test`;
const strongPassword = () => `Aa1${randomBytes(12).toString('base64url')}`;
let password = strongPassword();

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...CAPTCHA_HEADER, ...headers },
    body: JSON.stringify(body),
    redirect: 'manual',
  });
}

/** The session cookie from a response, as a Cookie header value */
function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0]!)
    .filter((pair) => pair.includes('session_token'))
    .join('; ');
}

/** Waits for an email to the test address whose text contains `marker`, and returns the first link with it */
async function linkFromEmail(marker: string): Promise<string | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    for (const message of (search as { messages?: { ID: string }[] }).messages ?? []) {
      const full = (await fetch(`${MAIL}/api/v1/message/${message.ID}`).then((r) => r.json())) as { Text?: string };
      const link = full.Text?.match(/https?:\/\/\S+/g)?.find((url) => url.includes(marker));
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

async function run() {
  // 1. the API is up, and every response carries the security headers
  const health = await fetch(`${API}/health`);
  check('Health check answers ok', health.status === 200 && ((await health.json()) as { ok?: boolean }).ok === true);
  check('Header: no framing (X-Frame-Options DENY)', health.headers.get('x-frame-options') === 'DENY');
  check('Header: no content sniffing', health.headers.get('x-content-type-options') === 'nosniff');
  check('Header: no referrer', health.headers.get('referrer-policy') === 'no-referrer');
  check("Header: content policy default-src 'none'", (health.headers.get('content-security-policy') ?? '').includes("default-src 'none'"));

  // 2. the password rule is enforced by the server
  const weak = await post('/api/auth/sign-up/email', { email, password: 'alllowercase1', name: 'Check', agreement: 2 });
  check('Weak password is refused at sign-up', weak.status === 400, `status ${weak.status}`);

  // 3. sign up only after agreeing to the Terms; no sign-in before the email is confirmed
  const config = (await fetch(`${API}/api/config`).then((r) => r.json())) as { agreementVersion?: number; socialProviders?: unknown };
  check('Config says the Terms version and sign-in options', config.agreementVersion === 2 && Array.isArray(config.socialProviders));
  check('Config offers GitHub once its keys are set', Array.isArray(config.socialProviders) && config.socialProviders.includes('github'));

  // GitHub sign-in goes to GitHub itself, asks only for the profile and email (no access to code), and refuses to
  // send people back to an address JarvisAI doesn't trust
  const github = await post('/api/auth/sign-in/social', { provider: 'github', callbackURL: `${ORIGIN}/` });
  const githubUrl = github.ok ? new URL(((await github.json()) as { url?: string }).url ?? 'about:blank') : null;
  const githubScopes = (githubUrl?.searchParams.get('scope') ?? '').split(/[ ,]+/).filter(Boolean).sort();
  check(
    'GitHub sign-in goes to github.com with the app callback',
    githubUrl?.origin === 'https://github.com' && githubUrl.searchParams.get('redirect_uri') === `${API}/api/auth/callback/github`,
    githubUrl?.toString() ?? `status ${github.status}`,
  );
  check('GitHub asks only for the profile and email', githubScopes.join(' ') === 'read:user user:email', githubScopes.join(' '));
  const githubElsewhere = await post('/api/auth/sign-in/social', { provider: 'github', callbackURL: 'https://evil.example/' });
  check('GitHub sign-in refuses an outside return address', githubElsewhere.status === 403, `status ${githubElsewhere.status}`);
  const noAgreement = await post('/api/auth/sign-up/email', { email, password, name: 'Check' });
  check('Sign-up without agreeing to the Terms is refused', noAgreement.status === 400, `status ${noAgreement.status}`);
  const signUp = await post('/api/auth/sign-up/email', { email, password, name: 'Check', agreement: 2 });
  check('Sign-up succeeds', signUp.status === 200, `status ${signUp.status}`);
  const created = await prisma.user.findUnique({ where: { email }, select: { agreementVersion: true, agreedAt: true } });
  check('The agreement is recorded with a server-set time', created?.agreementVersion === 2 && created.agreedAt instanceof Date);
  const early = await post('/api/auth/sign-in/email', { email, password });
  check('Sign-in is refused before the email is confirmed', early.status === 403, `status ${early.status}`);

  // 4. the confirmation email arrives, and its link confirms and signs in
  const verifyLink = await linkFromEmail('verify-email');
  check('Confirmation email arrives (Mailpit)', verifyLink !== null);
  if (verifyLink) {
    const verified = await fetch(verifyLink, { redirect: 'manual' });
    check('Confirmation link works', verified.status === 302 || verified.status === 200, `status ${verified.status}`);
  }

  // 5. sign in; the session cookie is http-only, so page scripts can't read it
  const signIn = await post('/api/auth/sign-in/email', { email, password });
  check('Sign-in succeeds after confirming', signIn.status === 200, `status ${signIn.status}`);
  const cookie = sessionCookie(signIn);
  const rawCookie = signIn.headers.getSetCookie().find((value) => value.includes('session_token')) ?? '';
  check('Session cookie is HttpOnly', /;\s*HttpOnly/i.test(rawCookie));
  check('Session cookie is SameSite=Lax', /;\s*SameSite=Lax/i.test(rawCookie));
  const session = (await fetch(`${API}/api/auth/get-session`, { headers: { cookie } }).then((r) => r.json())) as {
    user?: { email?: string; emailVerified?: boolean };
  } | null;
  check('Session belongs to the signed-in user', session?.user?.email === email && session.user.emailVerified === true);
  const wrongVersion = await fetch(`${API}/api/me/agreement`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie }, body: JSON.stringify({ version: 1 }) });
  check('Agreeing to an outdated Terms version is refused', wrongVersion.status === 400, `status ${wrongVersion.status}`);
  const agreed = await fetch(`${API}/api/me/agreement`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie }, body: JSON.stringify({ version: 2 }) });
  check('Agreeing to the current Terms is recorded', agreed.status === 200, `status ${agreed.status}`);
  const sneaky = await fetch(`${API}/api/auth/update-user`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie }, body: JSON.stringify({ agreementVersion: 99 }) });
  const afterSneaky = await prisma.user.findUnique({ where: { email }, select: { agreementVersion: true } });
  check("The agreement can't be changed through update-user", afterSneaky?.agreementVersion === 2, `update-user answered ${sneaky.status}`);

  // 6. other websites can't use the API
  const foreign = await post('/api/auth/sign-in/email', { email, password }, { origin: 'https://evil.example' });
  check('Sign-in from another website is refused', foreign.status === 403, `status ${foreign.status}`);
  const preflightBad = await fetch(`${API}/api/auth/sign-in/email`, {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
  });
  check('CORS: other websites get no permission', preflightBad.headers.get('access-control-allow-origin') === null);
  const preflightGood = await fetch(`${API}/api/auth/sign-in/email`, {
    method: 'OPTIONS',
    headers: { origin: ORIGIN, 'access-control-request-method': 'POST' },
  });
  check('CORS: the JarvisAI web app is allowed', preflightGood.headers.get('access-control-allow-origin') === ORIGIN);

  // 7. unknown routes and oversized requests
  const missing = await fetch(`${API}/nothing-here`);
  check('Unknown routes answer 404 without details', missing.status === 404);
  const huge = await fetch(`${API}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email, password: 'x'.repeat(13 * 1024 * 1024) }),
  });
  check('Requests over 12 MB are refused', huge.status === 413, `status ${huge.status}`);

  // 8. password reset: weak new password refused, strong accepted, old sessions signed out
  const noCaptcha = await fetch(`${API}/api/auth/request-password-reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email, redirectTo: `${ORIGIN}/reset-password` }),
  });
  check('A request without passing the CAPTCHA is refused', noCaptcha.status === 400, `status ${noCaptcha.status}`);
  // a script can't mail confirmation links over and over without passing the CAPTCHA either
  const resendNoCaptcha = await fetch(`${API}/api/auth/send-verification-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email }),
  });
  check('Resending a confirmation email without the CAPTCHA is refused', resendNoCaptcha.status === 400, `status ${resendNoCaptcha.status}`);
  const requestReset = await post('/api/auth/request-password-reset', { email, redirectTo: `${ORIGIN}/reset-password` });
  check('Password reset can be requested', requestReset.status === 200, `status ${requestReset.status}`);
  const resetLink = await linkFromEmail('reset-password');
  check('Reset email arrives (Mailpit)', resetLink !== null);
  const token = resetLink ? new URL(resetLink).pathname.split('/').pop() : undefined;
  if (token) {
    const weakReset = await post('/api/auth/reset-password', { token, newPassword: 'nouppercase1' });
    check('Weak new password is refused', weakReset.status === 400, `status ${weakReset.status}`);
    password = strongPassword();
    const reset = await post('/api/auth/reset-password', { token, newPassword: password });
    check('Strong new password is accepted', reset.status === 200, `status ${reset.status}`);
    const oldSession = await fetch(`${API}/api/auth/get-session`, { headers: { cookie } }).then((r) => r.json());
    check('Old sessions are signed out after a reset', oldSession === null || !(oldSession as { user?: unknown }).user);
    const again = await post('/api/auth/sign-in/email', { email, password });
    check('Sign-in works with the new password', again.status === 200, `status ${again.status}`);
  }

  // 9. password guessing is limited, even when the caller fakes a different address each time
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 7; attempt++) {
    const guess = await post('/api/auth/sign-in/email', { email, password: `Wrong${attempt}Guess` }, {
      'x-forwarded-for': `203.0.113.${attempt + 1}`,
      'x-jarvis-client-ip': `198.51.100.${attempt + 1}`,
    });
    statuses.push(guess.status);
  }
  check('Password guessing is rate limited (faked addresses ignored)', statuses.includes(429), statuses.join(','));
}

try {
  await run();
} catch (error) {
  check('The check ran to the end', false, error instanceof Error ? error.message : String(error));
} finally {
  // the throwaway account and everything linked to it
  await prisma.user.deleteMany({ where: { email } }).catch(() => undefined);
  await prisma.$disconnect();
  ownApi.stop();
}

check('The API had no unhandled errors', !ownApi.errors().includes('Unhandled'), ownApi.errors().slice(0, 200));
const width = Math.max(...results.map((result) => result.name.length));
for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${result.ok ? '' : result.detail}`);
}
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
