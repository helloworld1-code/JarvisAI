/**
 * Checks chat, voice, the usage cap and delete account without spending real AI credits: it runs a fake AI service
 * and starts its own copy of the API (port 4100) pointed at it. Needs the Docker stack (database, storage, Mailpit).
 * From server/: npm run check:ai
 *
 * Throwaway accounts (random passwords, never printed) are deleted at the end. Exits with code 1 if any check fails.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { env } from '../src/env.js';
import { prisma } from '../src/lib/prisma.js';
import { CAPTCHA_HEADER, startOwnApi } from './own-api.js';

const FAKE_PORT = 4555;
const API_PORT = 4100;
const API = `http://localhost:${API_PORT}`;
const MAIL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const ORIGIN = env.APP_ORIGINS[0] ?? 'http://localhost:8081';
const LEAK = 'SECRET-PROVIDER-DETAIL';

const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok, detail });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- the fake AI service ----------
const seen: { path: string; body: Record<string, unknown> }[] = [];
let slowStreamClosedAt = 0;
/** models whose free allowance is used up, as the check sets them */
const busy = new Set<string>();

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function sse(response: ServerResponse, events: unknown[]) {
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const event of events) response.write(`data: ${JSON.stringify(event)}\n\n`);
  response.end('data: [DONE]\n\n');
}

const fake = createServer(async (request, response) => {
  const raw = await readBody(request);
  if (request.url?.endsWith('/audio/transcriptions')) {
    seen.push({ path: request.url, body: {} });
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ text: '  hello voice  ', duration: 2 }));
  }
  const body = JSON.parse(raw.toString() || '{}') as { model?: string; stream?: boolean; messages?: { content?: unknown }[] };
  seen.push({ path: request.url ?? '', body });
  const lastText = JSON.stringify(body.messages?.at(-1)?.content ?? '');
  const fail = (status: number) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { message: `${LEAK} for ${body.model}` } }));
  };
  if (lastText.includes('FAIL_ALL')) return fail(500);
  if (body.model?.includes('busy') || busy.has(body.model ?? '')) return fail(429);

  if (lastText.includes('SLOW') && body.stream) {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.on('close', () => (slowStreamClosedAt = Date.now()));
    for (let index = 0; index < 50 && !response.destroyed; index++) {
      response.write(`data: ${JSON.stringify({ model: 'fake/slow:free', choices: [{ delta: { content: `word${index} ` } }] })}\n\n`);
      await wait(200);
    }
    return response.end();
  }
  if (lastText.includes('population of Rome') && body.stream) {
    // a page it read, a fact from it, and one that isn't on it
    const page = 'L0: Rome\nL1: URL: https://rome.example/facts\nL2: \nL3: Rome has a population of 2.7 million people.';
    return sse(response, [
      { model: body.model, choices: [{ delta: { executed_tools: [{ index: 0, type: 'browser.open', arguments: '{}' }] } }] },
      { model: body.model, choices: [{ delta: { executed_tools: [{ index: 0, type: 'browser.open', arguments: '{}', output: page }] } }] },
      { model: body.model, choices: [{ delta: { content: 'Rome has a population of 2.7 million people【0†L3-L3】. ' } }] },
      { model: body.model, choices: [{ delta: { content: 'Its trams fly to Mars【0†L90-L95】.' } }] },
    ]);
  }
  if (body.stream) {
    return sse(response, [
      { model: 'fake/answer:free', choices: [{ delta: { reasoning: 'Thinking it over' } }] },
      { model: 'fake/answer:free', choices: [{ delta: { content: 'Hello' } }] },
      { model: 'fake/answer:free', choices: [{ delta: { content: ' there' } }] },
      { model: 'fake/answer:free', choices: [], usage: { total_tokens: 42 } },
    ]);
  }
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ model: 'fake/answer:free', choices: [{ message: { content: 'Hello there' } }], usage: { total_tokens: 42 } }));
});

// ---------- accounts and calls ----------
type Account = { email: string; cookie: string };
const emails: string[] = [];

async function linkFromEmail(email: string, marker: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json())) as { messages?: { ID: string }[] };
    for (const message of search.messages ?? []) {
      const full = (await fetch(`${MAIL}/api/v1/message/${message.ID}`).then((r) => r.json())) as { Text?: string };
      const link = full.Text?.match(/https?:\/\/\S+/g)?.find((url) => url.includes(marker));
      if (link) return link;
    }
    await wait(500);
  }
  throw new Error(`No ${marker} email arrived`);
}

async function account(label: string): Promise<Account> {
  const email = `check-${label}-${randomUUID().slice(0, 8)}@jarvisai.test`;
  const password = `Aa1${randomBytes(12).toString('base64url')}`;
  emails.push(email);
  const headers = { 'content-type': 'application/json', origin: ORIGIN, ...CAPTCHA_HEADER };
  const signUp = await fetch(`${API}/api/auth/sign-up/email`, { method: 'POST', headers, body: JSON.stringify({ email, password, name: label, agreement: 2 }) });
  if (signUp.status !== 200) throw new Error(`Sign-up for ${label} answered ${signUp.status}`);
  await fetch(await linkFromEmail(email, 'verify-email'), { redirect: 'manual' });
  const signIn = await fetch(`${API}/api/auth/sign-in/email`, { method: 'POST', headers, body: JSON.stringify({ email, password }) });
  const cookie = signIn.headers.getSetCookie().map((value) => value.split(';')[0]!).filter((pair) => pair.includes('session_token')).join('; ');
  return { email, cookie };
}

function call(who: Account | null, method: string, path: string, body?: unknown, signal?: AbortSignal) {
  const headers: Record<string, string> = { origin: ORIGIN, 'content-type': 'application/json' };
  if (who) headers.cookie = who.cookie;
  return fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
}

const ask = (text: string, extra: Record<string, unknown> = {}) => ({ messages: [{ role: 'user', content: text }], ...extra });
const usage = async (who: Account) => (await (await call(who, 'GET', '/api/usage')).json()) as { used: number; cap: number; resetsAt: string | null };

async function readStream(response: Response) {
  const text = await response.text();
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as { t: string; v?: unknown; message?: string; fellBack?: boolean });
}

// ---------- the checks ----------
/** Auto takes turns: when a model's free allowance is used up, the next one answers */
async function takingTurns() {
  const c = await account('c');
  /** The models asked for one message, and the answer */
  const turns = async (text: string, models: string[], extra: Record<string, unknown> = {}) => {
    busy.clear();
    models.forEach((model) => busy.add(model));
    const from = seen.length;
    const answer = await call(c, 'POST', '/api/chat', ask(text, { citations: true, ...extra }));
    busy.clear();
    const events = extra.stream ? await readStream(answer) : [];
    return { status: answer.status, events, asked: seen.slice(from).map((request) => (request.body as { model?: string }).model) };
  };
  const [large, qwen, small, free] = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'openrouter/free'];
  const second = await turns('Why is the sky blue?', [large!], { stream: true });
  check('Auto: the second model answers when the first is used up', second.events.at(-1)?.t === 'done' && second.events.at(-1)?.fellBack === false && second.asked.join() === [large, small].join(), second.asked.join());
  const writing = await turns('Rewrite this: helo wrld', [large!]);
  check('…one that can’t search too, when nothing has to be looked up', writing.status === 200 && writing.asked.join() === [large, qwen].join(), writing.asked.join());
  const last = await turns('Why is the sky blue?', [large!, qwen!, small!]);
  check('…and the free router after all three', last.status === 200 && last.asked.join() === [large, small, qwen, free].join(), last.asked.join());
  const search = await turns('Pax Silica', [large!], { stream: true });
  check('A web search gets the second model that can search', search.asked.join() === [large, small].join() && search.events.at(-1)?.t === 'done', search.asked.join());
  const noSearch = await turns('Pax Silica', [large!, small!]);
  check('…and no model that can’t', noSearch.status === 429 && noSearch.asked.join() === [large, small].join(), `${noSearch.status} ${noSearch.asked.join()}`);
  // replies with sources
  const cited = await turns('Search for the population of Rome', [], { stream: true });
  const answer = cited.events.filter((event) => event.t === 'c').map((event) => event.v).join('');
  const source = cited.events.find((event) => event.t === 'src')?.v as { url?: string } | undefined;
  check('A fact from a page is cited, with the page as its source', /million people.{0,3}\[1\]/.test(answer), answer);
  check('…at its real address', source?.url === 'https://rome.example/facts', source?.url);
  check('A sentence that no page backs is left out', answer !== '' && !answer.includes('Mars'), answer);
  const unsearched = await turns('Search for the best noodles', [], { stream: true });
  check('Asked to search, it doesn’t answer from memory', unsearched.events.at(-1)?.t === 'error' && !unsearched.events.some((event) => event.t === 'c'), JSON.stringify(unsearched.events.at(-1)));

  const cUser = await prisma.user.findUnique({ where: { email: c.email }, select: { id: true } });
  const counted = await prisma.$queryRaw<{ requests: number }[]>`select requests::int from ai_daily_requests where user_id = ${cUser!.id}`;
  check('A model that was used up doesn’t count toward your day', counted[0]?.requests === 7, `${counted[0]?.requests}`);
}

async function run() {
  const anonymous = await call(null, 'POST', '/api/chat', ask('hi'));
  check('Signed out: chat answers 401', anonymous.status === 401, `status ${anonymous.status}`);

  const a = await account('a');
  const b = await account('b');
  check('Usage starts at zero', (await usage(a)).used === 0);

  // a plain reply, and what it sent to the model
  const plain = await call(a, 'POST', '/api/chat', ask('hi', { instructions: 'Answer like a pirate.' }));
  const plainBody = (await plain.json()) as { reply?: string; fellBack?: boolean };
  check('A reply comes back', plain.status === 200 && plainBody.reply === 'Hello there', `status ${plain.status}`);
  const sentToModel = seen.at(-1)?.body as { model?: string; messages?: { role: string; content: unknown }[]; tools?: { type?: string }[] } | undefined;
  check(
    'Auto answers with the web-searching Groq model',
    Boolean(seen.at(-1)?.path.includes('/groq')) && sentToModel?.model === 'openai/gpt-oss-120b' && Boolean(sentToModel?.tools?.some((tool) => tool.type === 'browser_search')),
  );
  check('The system prompt gives today’s date', String(sentToModel?.messages?.[0]?.content).includes(`Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}`));
  // a photo needs a model that can see it: Auto uses the free router then
  await call(b, 'POST', '/api/chat', { messages: [{ role: 'user', content: 'what is this', attachments: [{ kind: 'image', name: 'p.jpg', mimeType: 'image/jpeg', base64: 'AAAA' }] }] });
  check('Auto with a photo uses the free router', (seen.at(-1)?.body as { model?: string } | undefined)?.model === 'openrouter/free');
  check('The system prompt and project instructions go first', sentToModel?.messages?.[0]?.role === 'system' && String(sentToModel.messages[0].content).includes('pirate'));
  check('The reply counts toward usage (42 tokens)', (await usage(a)).used === 42);

  const paid = await call(a, 'POST', '/api/chat', ask('hi', { model: 'openai/gpt-4o' }));
  check('Paid models are refused (400)', paid.status === 400, `status ${paid.status}`);

  // streaming, in the same format the app reads today
  const streamed = await readStream(await call(a, 'POST', '/api/chat', ask('hi', { stream: true })));
  check('Streaming sends the thinking', streamed.some((event) => event.t === 'r' && event.v === 'Thinking it over'));
  check('Streaming sends the answer in pieces', streamed.filter((event) => event.t === 'c').map((event) => event.v).join('') === 'Hello there');
  check('Streaming ends with done', streamed.at(-1)?.t === 'done');
  check('The streamed reply counts too', (await usage(a)).used === 84);

  // a busy chosen model falls back to Auto
  const fallback = await readStream(await call(a, 'POST', '/api/chat', ask('hi', { model: 'fake/busy:free', stream: true })));
  check('A busy model falls back to Auto', fallback.at(-1)?.t === 'done' && fallback.at(-1)?.fellBack === true);

  await takingTurns();

  // provider error details never reach the app
  const failedPlain = await call(a, 'POST', '/api/chat', ask('FAIL_ALL'));
  const failedText = await failedPlain.text();
  check('Provider errors give a plain message (502)', failedPlain.status === 502 && !failedText.includes(LEAK), `status ${failedPlain.status}`);
  const failedStream = await call(a, 'POST', '/api/chat', ask('FAIL_ALL', { stream: true }));
  check("Provider error text doesn't leak (streaming)", !(await failedStream.text()).includes(LEAK));

  // Stop: the provider request ends right away, and what was written still counts
  const before = (await usage(a)).used;
  const stopper = new AbortController();
  const slow = await call(a, 'POST', '/api/chat', ask('SLOW', { stream: true }), stopper.signal);
  const reader = slow.body!.getReader();
  await reader.read();
  await wait(700);
  const stoppedAt = Date.now();
  stopper.abort();
  await wait(1_500);
  check('Stop ends the request to the AI service', slowStreamClosedAt >= stoppedAt - 50 && slowStreamClosedAt - stoppedAt < 1_500, `closed ${slowStreamClosedAt - stoppedAt} ms after stop`);
  check('A stopped reply still counts toward usage', (await usage(a)).used > before);

  // at most two replies streaming at once
  const holds = [new AbortController(), new AbortController()];
  const first = await call(a, 'POST', '/api/chat', ask('SLOW', { stream: true }), holds[0]!.signal);
  const second = await call(a, 'POST', '/api/chat', ask('SLOW', { stream: true }), holds[1]!.signal);
  const third = await call(a, 'POST', '/api/chat', ask('SLOW', { stream: true }));
  check('A third reply at once is refused (429)', first.status === 200 && second.status === 200 && third.status === 429, `${first.status},${second.status},${third.status}`);
  holds.forEach((hold) => hold.abort());
  await wait(800);

  // bad requests
  const lastIsAssistant = await call(a, 'POST', '/api/chat', { messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] });
  check('The last message must be yours (400)', lastIsAssistant.status === 400, `status ${lastIsAssistant.status}`);
  const assistantPhoto = await call(a, 'POST', '/api/chat', { messages: [{ role: 'assistant', content: 'x', attachments: [{ kind: 'image', name: 'p.jpg', mimeType: 'image/jpeg', base64: 'AAAA' }] }, { role: 'user', content: 'y' }] });
  check('Only your messages may have attachments (400)', assistantPhoto.status === 400, `status ${assistantPhoto.status}`);
  const badPhoto = await call(a, 'POST', '/api/chat', { messages: [{ role: 'user', content: 'x', attachments: [{ kind: 'image', name: 'p.jpg', mimeType: 'image/jpeg', base64: '<not base64>' }] }] });
  check('A malformed photo is refused (400)', badPhoto.status === 400, `status ${badPhoto.status}`);

  // voice
  const voiceBefore = (await usage(a)).used;
  const voice = await call(a, 'POST', '/api/transcribe', { audio: Buffer.from('fake audio').toString('base64'), mimeType: 'audio/m4a' });
  const voiceBody = (await voice.json()) as { text?: string };
  check('Voice is transcribed', voice.status === 200 && voiceBody.text === 'hello voice', `status ${voice.status}`);
  check('Voice counts 50 tokens a second', (await usage(a)).used - voiceBefore === 100);

  // the 5-hour cap
  const bUser = await prisma.user.findUnique({ where: { email: b.email }, select: { id: true } });
  await prisma.usageWindow.upsert({ where: { userId: bUser!.id }, create: { userId: bUser!.id, tokens: env.USAGE_CAP }, update: { tokens: env.USAGE_CAP, startedAt: new Date() } });
  const capped = await call(b, 'POST', '/api/chat', ask('hi'));
  const cappedBody = (await capped.json()) as { limit?: boolean; resetsAt?: string };
  check('Over the 5-hour cap: refused with the reset time', capped.status === 429 && cappedBody.limit === true && typeof cappedBody.resetsAt === 'string');
  const cappedVoice = await call(b, 'POST', '/api/transcribe', { audio: 'AAAA', mimeType: 'audio/m4a' });
  check('Over the cap: voice is refused too', cappedVoice.status === 429, `status ${cappedVoice.status}`);

  // too many messages too fast
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 22; attempt++) statuses.push((await call(a, 'POST', '/api/chat', ask('hi'))).status);
  check('Sending too fast is limited (429)', statuses.includes(429), statuses.slice(-5).join(','));

  // delete account
  await fetch(`${API}/api/me/photos/avatar`, { method: 'PUT', headers: { origin: ORIGIN, cookie: b.cookie, 'content-type': 'image/jpeg' }, body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]) });
  const noConfirm = await call(b, 'DELETE', '/api/me', {});
  check('Delete account needs the confirmation (400)', noConfirm.status === 400, `status ${noConfirm.status}`);
  const deleted = await call(b, 'DELETE', '/api/me', { confirm: 'DELETE' });
  check('Delete account works', deleted.status === 200, `status ${deleted.status}`);
  const afterDelete = await call(b, 'GET', '/api/usage');
  check('The deleted account is signed out everywhere (401)', afterDelete.status === 401, `status ${afterDelete.status}`);
  const leftovers = await prisma.user.count({ where: { email: b.email } });
  const leftoverRows = await prisma.usageWindow.count({ where: { userId: bUser!.id } });
  check('Its account and data are gone from the database', leftovers === 0 && leftoverRows === 0);
}

// ---------- run ----------
await new Promise<void>((resolve) => fake.listen(FAKE_PORT, resolve));
const ownApi = await startOwnApi(API_PORT, {
  OPENROUTER_BASE_URL: `http://localhost:${FAKE_PORT}/openrouter`,
  GROQ_BASE_URL: `http://localhost:${FAKE_PORT}/groq`,
  OPENROUTER_API_KEY: 'fake-key-for-checks',
  GROQ_API_KEY: 'fake-key-for-checks',
});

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

check('The API had no unhandled errors', !ownApi.errors().includes('Unhandled'), ownApi.errors().slice(0, 200));
const width = Math.max(...results.map((result) => result.name.length));
for (const result of results) console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${result.ok ? '' : result.detail}`);
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
