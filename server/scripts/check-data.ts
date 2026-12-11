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
  return { email, cookie };
}

function call(who: Account | null, method: string, path: string, body?: unknown, contentType = 'application/json') {
  const headers: Record<string, string> = { origin: ORIGIN };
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

  // a shorter save replaces the old messages completely
  await call(a, 'PUT', `/api/conversations/${chatId}`, conversation('A chat', 2, projectId));
  const shorter = (await (await call(a, 'GET', '/api/conversations')).json()) as { id: string; messages: unknown[] }[];
  check('Saving a shorter chat leaves no old messages behind', shorter.find((item) => item.id === chatId)?.messages.length === 2);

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
