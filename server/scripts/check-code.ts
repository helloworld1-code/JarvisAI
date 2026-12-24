/**
 * Checks Jarvis Code's server side: the sign-in token the desktop Code window and the CLI use, and the step route
 * with its rules. Needs the Docker stack and starts its own copy of the API (port 4103), so test emails never reach
 * real inboxes. From server/: npm run check:code
 *
 * Makes two throwaway accounts (random passwords, never printed), confirms them through Mailpit and deletes them at
 * the end. A stand-in answers for the AI service; with REAL_MODEL=1 two checks ask a real free Groq model for one step
 * each instead, which uses two requests of the free allowance. Exits with code 1 if any check fails.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { env } from '../src/env.js';
import { prisma } from '../src/lib/prisma.js';
import { CAPTCHA_HEADER, startOwnApi } from './own-api.js';

// ---------- the stand-in for the AI service: the first model's allowance is used up, the next one uses a tool, then answers
const asked: string[] = [];
const fake = createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  const { model, messages } = JSON.parse(text) as { model: string; messages: { role: string }[] };
  asked.push(model);
  const usedUp = model === 'openai/gpt-oss-120b';
  const list = { id: 'call_1', type: 'function', function: { name: 'list_files', arguments: '{}' } };
  const message = messages.at(-1)?.role === 'tool' ? { content: 'There are three.' } : { content: '', tool_calls: [list] };
  response.writeHead(usedUp ? 429 : 200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(usedUp ? { error: { message: 'used up' } } : { model, choices: [{ message, finish_reason: 'stop' }], usage: { total_tokens: 42 } }));
});
const real = process.env.REAL_MODEL === '1';
if (!real) await new Promise<void>((resolve) => fake.listen(4556, resolve));

const ownApi = await startOwnApi(4103, real ? {} : { GROQ_BASE_URL: 'http://localhost:4556', GROQ_API_KEY: 'fake-key-for-checks' });
const API = ownApi.url;
const MAIL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const ORIGIN = env.APP_ORIGINS[0] ?? 'http://localhost:8081';

const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok, detail });

type Account = { email: string; cookie: string };
const emails: string[] = [];

async function linkFromEmail(email: string, marker: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json())) as {
      messages?: { ID: string }[];
    };
    for (const message of search.messages ?? []) {
      const full = (await fetch(`${MAIL}/api/v1/message/${message.ID}`).then((r) => r.json())) as { Text?: string };
      const link = full.Text?.match(/https?:\/\/\S+/g)?.find((url) => url.includes(marker));
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No ${marker} email arrived`);
}

/** A confirmed, signed-in throwaway account (website-style: a session cookie) */
async function account(label: string): Promise<Account> {
  const email = `check-code-${label}-${randomUUID().slice(0, 8)}@jarvisai.test`;
  const password = `Aa1${randomBytes(12).toString('base64url')}`;
  emails.push(email);
  const json = { 'content-type': 'application/json', origin: ORIGIN, ...CAPTCHA_HEADER };
  const signUp = await fetch(`${API}/api/auth/sign-up/email`, { method: 'POST', headers: json, body: JSON.stringify({ email, password, name: label, agreement: env.AGREEMENT_VERSION }) });
  if (signUp.status !== 200) throw new Error(`Sign-up for ${label} answered ${signUp.status}`);
  await fetch(await linkFromEmail(email, 'verify-email'), { redirect: 'manual' });
  const signIn = await fetch(`${API}/api/auth/sign-in/email`, { method: 'POST', headers: json, body: JSON.stringify({ email, password }) });
  if (signIn.status !== 200) throw new Error(`Sign-in for ${label} answered ${signIn.status}`);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(';')[0]!)
    .filter((pair) => pair.includes('session_token'))
    .join('; ');
  return { email, cookie };
}

type Caller = { cookie?: string; token?: string } | null;
function call(who: Caller, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { origin: ORIGIN };
  if (who?.cookie) headers.cookie = who.cookie;
  if (who?.token) headers.authorization = `Bearer ${who.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** The desktop sign-in, as the Code window and the CLI do it: returns the poll's answer once the browser approves */
async function appSignIn(approver: Account, wantsToken: boolean) {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const before = (await (await call(null, 'POST', '/api/auth/desktop-signin/poll', { verifier, token: wantsToken })).json()) as { status?: string };
  const approve = await call(approver, 'POST', '/api/auth/desktop-signin/approve', { challenge });
  const poll = await call(null, 'POST', '/api/auth/desktop-signin/poll', { verifier, ...(wantsToken ? { token: true } : {}) });
  const after = (await poll.json()) as { status?: string; token?: string };
  const again = (await (await call(null, 'POST', '/api/auth/desktop-signin/poll', { verifier, token: wantsToken })).json()) as { status?: string };
  return { before: before.status, approved: approve.status, after, setCookie: poll.headers.getSetCookie().length > 0, again: again.status };
}

const dailyCount = async (email: string) => {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const rows = await prisma.aiDailyRequests.findMany({ where: { userId: user!.id } });
  return rows.reduce((sum, row) => sum + row.requests, 0);
};

async function run() {
  const a = await account('a');
  const b = await account('b');

  // ---- the app sign-in token
  const signIn = await appSignIn(a, true);
  check('Before you approve in the browser, the app keeps waiting', signIn.before === 'pending', `${signIn.before}`);
  check('Approving in the browser works', signIn.approved === 200, `status ${signIn.approved}`);
  const token = signIn.after.token ?? '';
  check('The app that holds the verifier gets a signed token', signIn.after.status === 'done' && /^[^.]+\.[^.]+$/.test(token));
  check('The approval works only once', signIn.again === 'pending', `${signIn.again}`);

  const me = await call({ token }, 'GET', '/api/me');
  const meBody = (await me.json()) as { email?: string };
  check('The token signs the app in as its owner', me.status === 200 && meBody.email === a.email, `status ${me.status}`);

  const [sessionPart, signature] = token.split('.');
  const flipped = signature!.startsWith('A') ? `B${signature!.slice(1)}` : `A${signature!.slice(1)}`;
  check('A token with a changed signature is refused', (await call({ token: `${sessionPart}.${flipped}` }, 'GET', '/api/me')).status === 401);
  check('A token without its signature is refused', (await call({ token: sessionPart }, 'GET', '/api/me')).status === 401);
  check('A made-up token is refused', (await call({ token: `${randomBytes(24).toString('base64url')}.${randomBytes(32).toString('base64url')}` }, 'GET', '/api/me')).status === 401);
  const both = (await (await call({ cookie: b.cookie, token }, 'GET', '/api/me')).json()) as { email?: string };
  check('A website cookie wins over a token (no mixing accounts)', both.email === b.email);

  const website = await appSignIn(b, false);
  check('The desktop app\'s own sign-in still gets a cookie and no token', website.after.status === 'done' && !website.after.token && website.setCookie);

  // ---- the step route's rules (no model is asked for these)
  const step = (who: Caller, body: unknown) => call(who, 'POST', '/api/code/step', body);
  const task = [{ role: 'user', content: 'List the files in the project folder.' }];
  check('Signed out: Code steps answer 401', (await step(null, { messages: task })).status === 401);
  check('A task must start with your message (400)', (await step({ token }, { messages: [{ role: 'tool', tool_call_id: 'x', content: 'hi' }] })).status === 400);
  const endsWithAssistant = [...task, { role: 'assistant', content: 'Done.' }];
  check('A step can\'t end with Jarvis\'s own message (400)', (await step({ token }, { messages: endsWithAssistant })).status === 400);
  const unknownTool = [...task, { role: 'assistant', content: '', tool_calls: [{ id: 'c1', name: 'delete_everything', arguments: '{}' }] }, { role: 'tool', tool_call_id: 'c1', content: 'ok' }];
  check('Tools that don\'t exist are refused (400)', (await step({ token }, { messages: unknownTool })).status === 400);
  const tooLong = [{ role: 'user', content: 'Read this.' }, { role: 'assistant', content: '', tool_calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.ts"}' }] }, { role: 'tool', tool_call_id: 'c1', content: 'x'.repeat(18_500) }];
  check('Steps too long for the free plan are refused (400)', (await step({ token }, { messages: tooLong })).status === 400);

  // ---- two steps with a model
  const countBefore = await dailyCount(a.email);
  const project = { name: 'demo-app', files: 'package.json\nsrc/\nREADME.md' };
  const first = await step({ token }, { messages: task, project });
  const firstBody = (await first.json()) as { message?: { content: string; tool_calls: { id: string; name: string; arguments: string }[] }; error?: string; retryAfter?: number };
  const call1 = firstBody.message?.tool_calls[0];
  check('A step comes back with a tool call', first.status === 200 && call1?.name === 'list_files', first.status === 200 ? JSON.stringify(firstBody.message).slice(0, 160) : `status ${first.status} ${firstBody.error ?? ''}`);

  if (call1) {
    const withResult = [
      ...task,
      { role: 'assistant', content: firstBody.message!.content, tool_calls: [call1] },
      { role: 'tool', tool_call_id: call1.id, content: 'package.json\nREADME.md\nsrc/ (folder)' },
    ];
    const second = await step({ token }, { messages: withResult, project });
    const secondBody = (await second.json()) as { message?: { content: string; tool_calls: unknown[] }; error?: string };
    check('Sending the tool\'s result back gets the next step', second.status === 200 && !!secondBody.message, `status ${second.status} ${secondBody.error ?? ''}`);
    check('Each answered step counts once toward the daily limit', (await dailyCount(a.email)) - countBefore === (second.status === 200 ? 2 : 1));
  }

  if (!real) check('When a model is used up, the next one answers', asked.slice(0, 2).join() === 'openai/gpt-oss-120b,qwen/qwen3.8-27b', asked.join());

  // ---- signing the app out
  const signOut = await call({ token }, 'POST', '/api/me/sign-out');
  check('The app can sign itself out', signOut.status === 200, `status ${signOut.status}`);
  check('After signing out, the token no longer works', (await call({ token }, 'GET', '/api/me')).status === 401);
  check('Signing the app out leaves the website signed in', (await call({ cookie: a.cookie }, 'GET', '/api/me')).status === 200);

  check('The API had no unhandled errors', !/Something went wrong|TypeError|ReferenceError/.test(ownApi.errors()), ownApi.errors().slice(0, 300));
}

try {
  await run();
} catch (error) {
  check('The check ran to the end', false, error instanceof Error ? error.message : String(error));
} finally {
  await prisma.user.deleteMany({ where: { email: { in: emails } } }).catch(() => undefined);
  await prisma.$disconnect();
  ownApi.stop();
  fake.close();
}

const width = Math.max(...results.map((result) => result.name.length));
for (const result of results) console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${result.ok ? '' : result.detail}`);
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
