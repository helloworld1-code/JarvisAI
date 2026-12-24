/**
 * Checks that the data routes work and that one account can never read, change or delete another account's chats,
 * projects, saved replies, profile or photos. Needs the Docker stack and starts its own copy of the API (port 4102),
 * so test emails never reach real inboxes. From server/: npm run check:data
 *
 * Makes two throwaway accounts (random passwords, never printed), confirms them through Mailpit, and deletes both
 * accounts and their photos at the end. Exits with code 1 if any check fails.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';

import { env } from '../src/env.js';
import { prisma } from '../src/lib/prisma.js';
import { s3 } from '../src/lib/storage.js';
import { CAPTCHA_HEADER, startOwnApi } from './own-api.js';

const ownApi = await startOwnApi(4102);
const API = ownApi.url;
const MAIL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const ORIGIN = env.APP_ORIGINS[0] ?? 'http://localhost:8081';

const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok, detail });

type Account = { id: string; email: string; cookie: string };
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

/** A confirmed, signed-in throwaway account */
async function account(label: string): Promise<Account> {
  const email = `check-${label}-${randomUUID().slice(0, 8)}@jarvisai.test`;
  const password = `Aa1${randomBytes(12).toString('base64url')}`;
  emails.push(email);
  const json = { 'content-type': 'application/json', origin: ORIGIN, ...CAPTCHA_HEADER };
  const signUp = await fetch(`${API}/api/auth/sign-up/email`, { method: 'POST', headers: json, body: JSON.stringify({ email, password, name: label, agreement: 2 }) });
  if (signUp.status !== 200) throw new Error(`Sign-up for ${label} answered ${signUp.status}`);
  await fetch(await linkFromEmail(email, 'verify-email'), { redirect: 'manual' });
  const signIn = await fetch(`${API}/api/auth/sign-in/email`, { method: 'POST', headers: json, body: JSON.stringify({ email, password }) });
  if (signIn.status !== 200) throw new Error(`Sign-in for ${label} answered ${signIn.status}`);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(';')[0]!)
    .filter((pair) => pair.includes('session_token'))
    .join('; ');
  return { id: ((await signIn.json()) as { user: { id: string } }).user.id, email, cookie };
}

function call(who: Account | null, method: string, path: string, body?: unknown, contentType = 'application/json', extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { origin: ORIGIN, ...extra };
  if (who) headers.cookie = who.cookie;
  if (body !== undefined) headers['content-type'] = contentType;
  return fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
  });
}

const now = () => new Date().toISOString();
const conversation = (title: string, messages: number, projectId: string | null = null) => ({
  title,
  createdAt: now(),
  updatedAt: now(),
  projectId,
  messages: Array.from({ length: messages }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: `${title} message ${index}`,
    ...(index === 0 ? { attachments: [{ kind: 'image', name: 'photo.jpg', mimeType: 'image/jpeg' }] } : {}),
  })),
});
// a file that starts like a JPEG, which is what the server checks
const fakeJpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...randomBytes(256), 0xff, 0xd9]);

/**
 * One chat used on two devices. An app always saves the whole chat as far as that device knows it, so a device that
 * hasn't caught up sends an older copy: no save may remove messages it doesn't know about.
 */
async function twoDevices(who: Account, projectId: string) {
  type Saved = {
    id: string;
    title: string;
    mode: string;
    projectId: string | null;
    updatedAt: string;
    messages: { role: string; content: string; attachments?: unknown; sources?: { title: string }[]; run?: { id: string; status: string }; work?: unknown }[];
  };
  const talk = (...texts: string[]) => texts.map((content, index) => ({ role: index % 2 ? 'assistant' : 'user', content }));
  const save = async (id: string, title: string, messages: unknown[], changes: Record<string, unknown> = {}) => {
    const answer = await call(who, 'PUT', `/api/conversations/${id}`, { title, createdAt: now(), updatedAt: now(), projectId: null, messages, ...changes });
    if (answer.status !== 200) throw new Error(`Saving "${title}" answered ${answer.status}`);
  };
  /** every chat whose title starts with these words */
  const chats = async (title: string) =>
    ((await (await call(who, 'GET', '/api/conversations')).json()) as Saved[]).filter((chat) => chat.title.startsWith(title));
  const words = (chat?: Saved) => chat?.messages.map((turn) => turn.content).join(' ');

  // the laptop renames a chat that went on on the phone
  const renamed = randomUUID();
  await save(renamed, 'Rename', talk('q1', 'a1', 'q2', 'a2'));
  const renamedAt = now();
  await save(renamed, 'Rename, new title', talk('q1', 'a1'), { updatedAt: renamedAt });
  const [afterRename, ...renameExtras] = await chats('Rename');
  check('Renaming an older copy keeps the newer messages', words(afterRename) === 'q1 a1 q2 a2', words(afterRename));
  check('…and the new title, in the same chat', afterRename?.title === 'Rename, new title' && renameExtras.length === 0, `${renameExtras.length} extra`);
  check('…and the device that renamed it sees them at its next refresh', !!afterRename && afterRename.updatedAt > renamedAt, afterRename?.updatedAt);

  // the terminal app sends the name and project only once: you may have changed them in the app since
  const named = randomUUID();
  await save(named, 'Named in the app', talk('q1', 'a1'), { projectId });
  await save(named, 'Named', talk('q1', 'a1', 'q2', 'a2'), { title: undefined, projectId: undefined });
  const [afterNamed] = await chats('Named');
  check('A save without a name keeps the name and project', afterNamed?.title === 'Named in the app' && afterNamed.projectId === projectId, `${afterNamed?.title} ${afterNamed?.projectId}`);
  check('…and its messages are saved', words(afterNamed) === 'q1 a1 q2 a2', words(afterNamed));
  const nameless = await call(who, 'PUT', `/api/conversations/${randomUUID()}`, { createdAt: now(), updatedAt: now(), messages: talk('q1') });
  check('A new chat needs a name (404 without one)', nameless.status === 404, `status ${nameless.status}`);

  // a question's own save arriving after its answer's
  const late = randomUUID();
  await save(late, 'Late', talk('q1', 'a1'));
  await save(late, 'Late', talk('q1'), { updatedAt: new Date(Date.now() - 5_000).toISOString() });
  check('A save that arrives late keeps the answer', words((await chats('Late'))[0]) === 'q1 a1', words((await chats('Late'))[0]));

  // both devices added messages
  const both = randomUUID();
  const work = { folder: 'demo', mode: 'manual', status: 'done', items: [{ id: 'w1', kind: 'activity', text: 'Read a.js' }] };
  const phone = talk('q1', 'a1', 'q2', 'a2').map((turn, index) => (index === 3 ? { ...turn, work } : turn));
  const inProject = { projectId, mode: 'code' };
  await save(both, 'Both', phone, inProject);
  await save(both, 'Both', talk('q1', 'a1', 'q3'), inProject);
  await save(both, 'Both', talk('q1', 'a1', 'q3', 'a3'), inProject);
  const afterBoth = await chats('Both');
  const mine = afterBoth.find((chat) => chat.id === both);
  const other = afterBoth.find((chat) => chat.id !== both);
  check('Messages from two devices: the chat has the latest ones', words(mine) === 'q1 a1 q3 a3' && mine?.title === 'Both', words(mine));
  check('…and the others stay in a chat of their own', afterBoth.length === 2 && words(other) === 'q1 a1 q2 a2', afterBoth.map(words).join(' / '));
  check('…named after the first, in the same project and workspace', other?.title === 'Both (other copy)' && other.projectId === projectId && other.mode === 'code', other?.title);
  check('…with the work shown in its answers', isDeepStrictEqual(other?.messages[3]?.work, work));

  // the laptop wrote its messages first, offline, and sends them after the phone's: each device fetches a chat that is
  // newer than its own version of it
  const offline = randomUUID();
  const [laptopWrote, phoneWrote] = [60_000, 30_000].map((ago) => new Date(Date.now() - ago).toISOString());
  await save(offline, 'Offline', talk('q1', 'a1', 'q2', 'a2'), { updatedAt: phoneWrote });
  await save(offline, 'Offline', talk('q1', 'a1', 'q3'), { updatedAt: laptopWrote });
  const afterOffline = await chats('Offline');
  const parted = afterOffline.find((chat) => chat.id === offline);
  check('Messages written offline and sent late don’t replace the other device’s', afterOffline.length === 2 && words(parted) === 'q1 a1 q3', afterOffline.map(words).join(' / '));
  check('…and both devices get the chat as it is now', !!parted && parted.updatedAt > phoneWrote!, `${parted?.updatedAt} after ${phoneWrote}`);

  // a device whose clock is behind goes on in the chat
  const slowClock = randomUUID();
  await save(slowClock, 'Slow clock', talk('q1', 'a1'), { updatedAt: phoneWrote });
  await save(slowClock, 'Slow clock', talk('q1', 'a1', 'q2'), { updatedAt: laptopWrote });
  const [afterSlow, ...slowExtras] = await chats('Slow clock');
  check('A message from a device whose clock is behind reaches the others', !!afterSlow && afterSlow.updatedAt > phoneWrote! && !slowExtras.length, afterSlow?.updatedAt);
  // the same save again (the answer to the first one got lost)
  await save(slowClock, 'Slow clock', talk('q1', 'a1', 'q2'), { updatedAt: afterSlow?.updatedAt });
  check('The same save twice changes nothing', (await chats('Slow clock'))[0]?.updatedAt === afterSlow?.updatedAt);

  // the same words at the same place, after the two copies part, aren't the same answer
  const alike = randomUUID();
  await save(alike, 'Alike', [...talk('q1', 'a1', 'q2'), { role: 'assistant', content: 'Done.', work }]);
  await save(alike, 'Alike', talk('q1', 'a1', 'q3', 'Done.'));
  const afterAlike = (await chats('Alike')).find((chat) => chat.id === alike);
  check('An answer never gets another device’s work', words(afterAlike) === 'q1 a1 q3 Done.' && !afterAlike?.messages[3]?.work, JSON.stringify(afterAlike?.messages[3]));

  // back and forth, neither screen reopened
  await save(both, 'Both', talk('q1', 'a1', 'q2', 'a2', 'q4', 'a4'), inProject);
  await save(both, 'Both', talk('q1', 'a1', 'q3', 'a3', 'q5', 'a5'), inProject);
  await save(both, 'Both', talk('q1', 'a1', 'q2', 'a2', 'q4', 'a4', 'q6', 'a6'), inProject);
  const afterTurns = await chats('Both');
  const everything = afterTurns.map(words).join(' ');
  check('Going back and forth loses nothing', ['q4', 'a4', 'q5', 'a5', 'q6', 'a6'].every((text) => everything.includes(text)), everything);
  check('…and makes one extra chat for each device, not one per message', afterTurns.length === 3, `${afterTurns.length} chats`);

  // you carried on in the extra chat, then the two devices part at the same message again
  const extra = afterTurns.find((chat) => words(chat)?.startsWith('q1 a1 q3'));
  if (extra) {
    await save(extra.id, 'Both, renamed by you', [...extra.messages, ...talk('yours', 'ok')], inProject);
    await save(both, 'Both', talk('q1', 'a1', 'q3', 'a3', 'q5', 'a5', 'q7', 'a7'), inProject);
    await save(both, 'Both', talk('q1', 'a1', 'q2', 'a2', 'q8', 'a8'), inProject);
  }
  const afterYours = await chats('Both');
  const yours = afterYours.find((chat) => chat.id === extra?.id);
  check('An extra chat you went on in is left alone', words(yours) === 'q1 a1 q3 a3 q5 a5 yours ok' && yours?.title === 'Both, renamed by you', words(yours));
  check('…and nothing is lost there either', ['q6', 'q7', 'a7', 'q8'].every((text) => afterYours.map(words).join(' ').includes(text)), afterYours.map(words).join(' / '));

  // both devices asked the same thing and got different answers
  const twice = randomUUID();
  await save(twice, 'Twice', talk('hi', 'phone answer'));
  await save(twice, 'Twice', talk('hi', 'laptop answer'));
  const answers = (await chats('Twice')).map(words).join(' ');
  check('Two answers to the same question are both kept', answers.includes('phone answer') && answers.includes('laptop answer'), answers);

  // a research answer is filled in later, in place
  const research = randomUUID();
  const answered = (content: string, status: string) => [...talk('q1'), { role: 'assistant', content, run: { id: research, status, steps: [], updates: [], seq: 1 } }];
  await save(research, 'Research', answered('', 'running'));
  await save(research, 'Research', answered('found it', 'done'));
  await save(research, 'Research', answered('', 'running'));
  const [afterResearch, ...researchExtras] = await chats('Research');
  check('Research filled in later stays one chat', researchExtras.length === 0 && afterResearch?.messages.length === 2, `${researchExtras.length} extra`);
  check('…and an older copy without the answer yet doesn’t empty it', words(afterResearch) === 'q1 found it' && afterResearch?.messages[1]?.run?.status === 'done', words(afterResearch));

  // another device finds the run gone (they are deleted after a day) and saves that it stopped
  const gone = now();
  await save(research, 'Research', answered('This research stopped before it finished.', 'stopped'), { updatedAt: gone });
  const [afterGone] = await chats('Research');
  check('A device that lost the research doesn’t replace the finished answer', words(afterGone) === 'q1 found it' && afterGone?.messages[1]?.run?.status === 'done', words(afterGone));
  check('…and gets that answer at its next refresh', !!afterGone && afterGone.updatedAt > gone, afterGone?.updatedAt);
  const failed = randomUUID();
  await save(failed, 'Failed', answered('', 'running'));
  await save(failed, 'Failed', answered('This research stopped before it finished.', 'stopped'));
  check('Research that really stopped says so', words((await chats('Failed'))[0]) === 'q1 This research stopped before it finished.');

  // you stop a research on one device, which has what it found so far; the other one finds the run gone a day later
  const halfway = randomUUID();
  const until = (content: string, status: string, seq: number) => [...talk('q1'), { role: 'assistant', content, run: { id: halfway, status, steps: [], updates: [], seq } }];
  await save(halfway, 'Halfway', until('', 'running', 1));
  await save(halfway, 'Halfway', until('found so far', 'stopped', 5));
  await save(halfway, 'Halfway', until('This research stopped before it finished.', 'stopped', 1));
  check('What a stopped research found so far stays', words((await chats('Halfway'))[0]) === 'q1 found so far', words((await chats('Halfway'))[0]));

  // the same question on two devices, each with its own research still running
  const asked = randomUUID();
  const runs = [randomUUID(), randomUUID()];
  for (const run of runs) await save(asked, 'Asked twice', [...talk('yes'), { role: 'assistant', content: '', run: { id: run, status: 'running', steps: [], updates: [], seq: 1 } }]);
  const askedTwice = (await chats('Asked twice')).map((chat) => chat.messages[1]?.run?.id);
  check('Two researches still running are both kept', runs.every((run) => askedTwice.includes(run)), `${askedTwice.length} chats`);

  // research that was still running when the two devices parted, before or at its place in the chat
  for (const { place, phoneAsks, laptopHas } of [
    { place: 'after', phoneAsks: talk('q1', 'a1', 'phone asks'), laptopHas: talk('q1', 'a1', 'laptop asks', 'laptop answer') },
    { place: 'at', phoneAsks: talk('both ask'), laptopHas: talk('both ask', 'laptop answer') },
  ]) {
    const title = `Parted ${place}`;
    const [parted, run] = [randomUUID(), randomUUID()];
    const phoneHas = (content: string, status: string) => [...phoneAsks, { role: 'assistant', content, run: { id: run, status, steps: [], updates: [], seq: 1 } }];
    await save(parted, title, phoneHas('', 'running'));
    await save(parted, title, laptopHas);
    await save(parted, title, phoneHas('found it', 'done'));
    await save(parted, title, [...laptopHas, ...talk('laptop goes on')]);
    const found = await chats(title);
    const answer = found.flatMap((chat) => chat.messages).find((turn) => turn.content === 'found it');
    check(`Research finished after the devices parted (${place} its place) is kept`, answer?.run?.status === 'done', found.map(words).join(' / '));
    check('…in the extra chat that already had it, not in one more', found.length === 3, `${found.length} chats`);

    // a third device never got the answer, and went on
    await save(parted, title, [...phoneHas('', 'running'), ...talk('tablet goes on')]);
    await save(parted, title, [...laptopHas, ...talk('laptop goes on', 'ok')]);
    const after = await chats(title);
    const [finished, wentOn] = ['found it', 'tablet goes on'].map((text) => after.find((chat) => words(chat)?.includes(text)));
    check('…and a longer copy without the answer yet doesn’t empty it', !!finished && finished === wentOn && after.length === 3, after.map(words).join(' / '));
  }

  // you wrote in the extra chat, and both devices go on in the first one
  const goOn = randomUUID();
  const [onPhone, onLaptop] = [talk('q1', 'a1', 'q2', 'a2'), talk('q1', 'a1', 'q3', 'a3')];
  await save(goOn, 'Go on', onPhone);
  await save(goOn, 'Go on', onLaptop);
  const extraChat = (await chats('Go on')).find((chat) => chat.id !== goOn);
  if (extraChat) await save(extraChat.id, extraChat.title, [...onPhone, ...talk('yours', 'ok')]);
  for (let round = 1; round <= 4; round++) {
    onPhone.push(...talk(`phone ${round}`, 'ok'));
    await save(goOn, 'Go on', onPhone);
    onLaptop.push(...talk(`laptop ${round}`, 'ok'));
    await save(goOn, 'Go on', onLaptop);
  }
  const afterGoOn = await chats('Go on');
  const allWords = afterGoOn.map(words).join(' / ');
  check('An extra chat you wrote in doesn’t lead to one more chat per message', afterGoOn.length === 4, `${afterGoOn.length} chats`);
  check('…and everything is still there', ['yours', 'phone 1', 'phone 4', 'laptop 4'].every((text) => allWords.includes(text)), allWords);

  // everyday use: one device, message by message, with a photo and an emoji cut in half by the length limit
  const everyday = randomUUID();
  const lines: unknown[] = [];
  for (const [text, reply] of [['photo', 'nice'], ['cut \ud83d', 'ok'], ['more', 'sure']]) {
    lines.push({ role: 'user', content: text, ...(text === 'photo' ? { attachments: [{ kind: 'image', name: 'a.png', mimeType: 'image/png' }] } : {}) });
    await save(everyday, 'Everyday', lines);
    lines.push({ role: 'assistant', content: reply });
    await save(everyday, 'Everyday', lines);
  }
  const afterEveryday = await chats('Everyday');
  check('Everyday use on one device stays one chat', afterEveryday.length === 1 && afterEveryday[0]?.messages.length === 6, `${afterEveryday.length} chats`);

  // a page title or a line of code cut in the middle of an emoji, and a zero character
  const cut = randomUUID();
  const source = { id: 1, title: 'Ferry times \ud83c', publisher: 'Port', domain: 'port.example', url: 'https://port.example/', faviconUrl: null };
  const cutSaved = await call(who, 'PUT', `/api/conversations/${cut}`, {
    title: 'Cut',
    createdAt: now(),
    updatedAt: now(),
    messages: [...talk('q1'), { role: 'assistant', content: 'a\u00001', sources: [source], run: { id: cut, status: 'done', steps: [], updates: [{ id: 'u1', stepId: 's1', text: 'half \ud83c' }], seq: 1 } }],
  });
  const [afterCut] = await chats('Cut');
  check('A chat with half an emoji in a page title, or a zero character, can be saved', cutSaved.status === 200 && words(afterCut) === 'q1 a1', `status ${cutSaved.status}: ${words(afterCut)}`);
  check('…and shows the emoji as “�”', afterCut?.messages[1]?.sources?.[0]?.title === 'Ferry times \ufffd', afterCut?.messages[1]?.sources?.[0]?.title);

  // both devices save in the same instant
  let missing = 0;
  for (let round = 0; round < 8; round++) {
    const instant = randomUUID();
    await save(instant, `Instant ${round}`, talk('q1', 'a1'));
    await Promise.all(['phone', 'laptop', 'tablet'].map((device) => save(instant, `Instant ${round}`, talk('q1', 'a1', device))));
    const kept = (await chats(`Instant ${round}`)).map(words).join(' ');
    missing += ['phone', 'laptop', 'tablet'].filter((device) => !kept.includes(device)).length;
  }
  check('Devices saving in the same instant all keep their messages', missing === 0, `${missing} of 24 missing`);
}

async function run() {
  // signed-out callers get nothing
  const anonymous = await call(null, 'GET', '/api/conversations');
  check('Signed out: data routes answer 401', anonymous.status === 401, `status ${anonymous.status}`);

  const a = await account('a');
  const b = await account('b');

  // ---- projects and chats
  const projectId = randomUUID();
  const project = await call(a, 'PUT', `/api/projects/${projectId}`, { name: 'A project', instructions: 'Be brief.', createdAt: now(), updatedAt: now() });
  check('A saves a project', project.status === 200, `status ${project.status}`);
  const chatId = randomUUID();
  const saved = await call(a, 'PUT', `/api/conversations/${chatId}`, conversation('A chat', 4, projectId));
  check('A saves a chat in the project', saved.status === 200, `status ${saved.status}`);
  const aChats = (await (await call(a, 'GET', '/api/conversations')).json()) as { id: string; messages: unknown[]; projectId: string | null }[];
  const aChat = aChats.find((item) => item.id === chatId);
  check('A reads the chat back with all messages', aChat?.messages.length === 4 && aChat.projectId === projectId);

  const bChats = (await (await call(b, 'GET', '/api/conversations')).json()) as unknown[];
  check("B can't see A's chats", Array.isArray(bChats) && bChats.length === 0);
  const overwrite = await call(b, 'PUT', `/api/conversations/${chatId}`, conversation('Taken over', 1));
  check("B can't overwrite A's chat (404)", overwrite.status === 404, `status ${overwrite.status}`);
  await call(b, 'DELETE', `/api/conversations/${chatId}`);
  const stillThere = (await (await call(a, 'GET', '/api/conversations')).json()) as { id: string; title: string }[];
  check("B can't delete A's chat", stillThere.some((item) => item.id === chatId && item.title === 'A chat'));
  const borrow = await call(b, 'PUT', `/api/conversations/${randomUUID()}`, conversation('B chat', 1, projectId));
  check("B can't file a chat under A's project", borrow.status === 400, `status ${borrow.status}`);

  const bProjects = (await (await call(b, 'GET', '/api/projects')).json()) as unknown[];
  check("B can't see A's projects", Array.isArray(bProjects) && bProjects.length === 0);
  const projectTakeover = await call(b, 'PUT', `/api/projects/${projectId}`, { name: 'Mine now', instructions: '', createdAt: now(), updatedAt: now() });
  check("B can't overwrite A's project (404)", projectTakeover.status === 404, `status ${projectTakeover.status}`);
  await call(b, 'DELETE', `/api/projects/${projectId}`);
  const aProjects = (await (await call(a, 'GET', '/api/projects')).json()) as { id: string; name: string }[];
  check("B can't delete A's project", aProjects.some((item) => item.id === projectId && item.name === 'A project'));

  // the app says whose chats a request is about: someone else may have signed in on that device while it waited
  const bChat = randomUUID();
  await call(b, 'PUT', `/api/conversations/${bChat}`, conversation('B chat', 1));
  const asA = { 'x-jarvis-user': a.id };
  const lateDelete = await call(b, 'DELETE', '/api/conversations', undefined, undefined, asA);
  const lateSave = await call(b, 'PUT', `/api/conversations/${randomUUID()}`, conversation('A private chat', 1), undefined, asA);
  const lateList = await call(b, 'GET', '/api/conversations', undefined, undefined, asA);
  check("A request about A's chats is refused once B is signed in (409)", [lateDelete, lateSave, lateList].every((answer) => answer.status === 409), [lateDelete, lateSave, lateList].map((answer) => answer.status).join(' '));
  const bKept = (await (await call(b, 'GET', '/api/conversations', undefined, undefined, { 'x-jarvis-user': b.id })).json()) as { title: string }[];
  check("…and B's chats stay as they are", bKept.length === 1 && bKept[0]?.title === 'B chat', JSON.stringify(bKept).slice(0, 200));

  await twoDevices(a, projectId);

  // bad input is refused with a plain message
  const bad = await call(a, 'PUT', `/api/conversations/${randomUUID()}`, { title: '', messages: 'nope' });
  check('Invalid chat data is refused (400)', bad.status === 400, `status ${bad.status}`);
  const badId = await call(a, 'PUT', '/api/conversations/not-a-uuid', conversation('x', 1));
  check('A malformed chat id answers 404', badId.status === 404, `status ${badId.status}`);

  // ---- Jarvis Code chats: each chat remembers its workspace; chats saved without one are normal chats
  const codeId = randomUUID();
  await call(a, 'PUT', `/api/conversations/${codeId}`, { ...conversation('A code chat', 2), mode: 'code' });
  const modes = (await (await call(a, 'GET', '/api/conversations')).json()) as { id: string; mode?: string }[];
  check('A Code chat reads back as a Code chat', modes.find((item) => item.id === codeId)?.mode === 'code');
  check('A chat saved without a workspace is a normal chat', modes.find((item) => item.id === chatId)?.mode === 'chat');
  const badMode = await call(a, 'PUT', `/api/conversations/${randomUUID()}`, { ...conversation('x', 1), mode: 'admin' });
  check('An unknown workspace is refused (400)', badMode.status === 400, `status ${badMode.status}`);
  const badChatMode = await call(a, 'POST', '/api/chat', { messages: [{ role: 'user', content: 'hi' }], mode: 'admin' });
  check('Chat requests with an unknown workspace are refused (400)', badChatMode.status === 400, `status ${badChatMode.status}`);

  // a Code reply keeps the work shown with it (what Jarvis read and changed, and your answers); bad work is refused
  const work = {
    folder: 'demo-shop',
    mode: 'manual',
    status: 'done',
    items: [
      { id: 'w1', kind: 'activity', text: 'Read src/app.js', tool: 'read', target: 'src/app.js' },
      {
        id: 'w2',
        kind: 'change',
        path: 'src/app.js',
        title: 'Edit src/app.js',
        lines: [
          { kind: 'removed', text: 'return 1;' },
          { kind: 'added', text: 'return 2;' },
        ],
        added: 1,
        removed: 1,
        created: false,
        state: 'undone',
        note: 'Keep it short',
      },
    ],
  };
  const workId = randomUUID();
  const withWork = (messages: unknown[]) => ({ ...conversation('A code task', 0), mode: 'code', messages });
  const workSaved = await call(a, 'PUT', `/api/conversations/${workId}`, withWork([{ role: 'user', content: 'Change the total' }, { role: 'assistant', content: 'Done.', work }]));
  check('A Code reply saves with its work', workSaved.status === 200, `status ${workSaved.status}`);
  const workChats = (await (await call(a, 'GET', '/api/conversations')).json()) as { id: string; messages: { work?: unknown }[] }[];
  check('The work reads back as it was saved', isDeepStrictEqual(workChats.find((item) => item.id === workId)?.messages[1]?.work, work));
  const badWork = await call(a, 'PUT', `/api/conversations/${randomUUID()}`, withWork([{ role: 'assistant', content: 'Done.', work: { ...work, items: [{ ...work.items[1], state: 'hacked' }] } }]));
  check('Work with an unknown change state is refused (400)', badWork.status === 400, `status ${badWork.status}`);

  // ---- saved replies
  const replyId = randomUUID();
  const sourceKey = `${chatId}:1`;
  const reply = { id: replyId, sourceKey, conversationId: chatId, conversationTitle: 'A chat', content: 'A saved reply', createdAt: now() };
  const savedReply = await call(a, 'POST', '/api/saved-replies', reply);
  check('A saves a reply to the Library', savedReply.status === 200, `status ${savedReply.status}`);
  const twice = await call(a, 'POST', '/api/saved-replies', reply);
  check('Saving the same reply twice keeps one copy', twice.status === 200);
  const bLibrary = (await (await call(b, 'GET', '/api/saved-replies')).json()) as unknown[];
  check("B can't see A's Library", Array.isArray(bLibrary) && bLibrary.length === 0);
  const stealId = await call(b, 'POST', '/api/saved-replies', { ...reply, content: 'B text' });
  check("B can't reuse A's saved reply id (409)", stealId.status === 409, `status ${stealId.status}`);
  await call(b, 'DELETE', `/api/saved-replies/by-source/${encodeURIComponent(sourceKey)}`);
  const aLibrary = (await (await call(a, 'GET', '/api/saved-replies')).json()) as { id: string; content: string }[];
  check("B can't delete A's saved reply", aLibrary.length === 1 && aLibrary[0]?.content === 'A saved reply');

  // ---- profile and photos
  const profile = await call(a, 'PUT', '/api/me/profile', { fullName: 'Alice Check', birthdate: '1999-04-01', phoneCountry: 'PH', phoneNumber: '9171234567', address: 'Somewhere' });
  check('A saves profile details', profile.status === 200, `status ${profile.status}`);
  const badDate = await call(a, 'PUT', '/api/me/profile', { fullName: '', birthdate: '2999-01-01', phoneCountry: 'PH', phoneNumber: '', address: '' });
  check('A future birthdate is refused', badDate.status === 400, `status ${badDate.status}`);
  const bProfile = (await (await call(b, 'GET', '/api/me/profile')).json()) as { fullName: string; avatarUrl: string | null };
  check("B's profile shows nothing of A's", bProfile.fullName === '' && bProfile.avatarUrl === null);

  const upload = await call(a, 'PUT', '/api/me/photos/avatar', fakeJpeg(), 'image/jpeg');
  const uploaded = (await upload.json()) as { url?: string };
  check('A uploads a profile photo', upload.status === 200 && typeof uploaded.url === 'string', `status ${upload.status}`);
  if (uploaded.url) {
    const viaLink = await fetch(uploaded.url);
    check('The signed photo link works', viaLink.status === 200, `status ${viaLink.status}`);
    const unsigned = new URL(uploaded.url);
    const direct = await fetch(`${unsigned.origin}${unsigned.pathname}`);
    check('The photo is private without a signed link', direct.status === 403 || direct.status === 401, `status ${direct.status}`);
    const tampered = await fetch(uploaded.url.replace(/X-Amz-Signature=[0-9a-f]+/, 'X-Amz-Signature=' + '0'.repeat(64)));
    check('A tampered photo link is refused', tampered.status === 403, `status ${tampered.status}`);
  }
  const notImage = await call(a, 'PUT', '/api/me/photos/avatar', new TextEncoder().encode('<script>alert(1)</script>'), 'image/jpeg');
  check('A non-image file sent as a photo is refused (415)', notImage.status === 415, `status ${notImage.status}`);
  const tooBig = await call(a, 'PUT', '/api/me/photos/cover', new Uint8Array([0xff, 0xd8, 0xff, ...new Uint8Array(6 * 1024 * 1024)]), 'image/jpeg');
  check('Photos over 5 MB are refused (413)', tooBig.status === 413, `status ${tooBig.status}`);
  const bAfter = (await (await call(b, 'GET', '/api/me/profile')).json()) as { avatarUrl: string | null };
  check("B still can't see A's photo", bAfter.avatarUrl === null);

  const replaced = await call(a, 'PUT', '/api/me/photos/avatar', fakeJpeg(), 'image/jpeg');
  const owner = await prisma.user.findUnique({ where: { email: a.email }, select: { id: true } });
  const stored = await s3.send(new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: `${owner?.id}/` }));
  check('Replacing a photo removes the old file', replaced.status === 200 && stored.KeyCount === 1, `files ${stored.KeyCount}`);
}

try {
  await run();
} catch (error) {
  check('The check ran to the end', false, error instanceof Error ? error.message : String(error));
} finally {
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  for (const user of users) {
    const listed = await s3.send(new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: `${user.id}/` })).catch(() => null);
    const keys = (listed?.Contents ?? []).map((item) => ({ Key: item.Key! }));
    if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: env.S3_BUCKET, Delete: { Objects: keys } })).catch(() => undefined);
  }
  await prisma.user.deleteMany({ where: { email: { in: emails } } }).catch(() => undefined);
  await prisma.$disconnect();
  ownApi.stop();
}

const width = Math.max(...results.map((result) => result.name.length));
for (const result of results) console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(width)}  ${result.ok ? '' : result.detail}`);
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
