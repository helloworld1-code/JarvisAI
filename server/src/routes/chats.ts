import { Hono } from 'hono';
import { z } from 'zod';

import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { userId, type SignedIn } from '../lib/session.js';
import { id, isoDate, readJson } from '../lib/validate.js';

/**
 * Chat history and projects, in the shapes the app already uses (src/lib/chat-history.ts, chat-projects.ts).
 * Ownership: every query includes the signed-in user's id, and someone else's id answers 404 as if it didn't exist.
 */
export const chats = new Hono<SignedIn>();

const attachment = z.object({
  kind: z.enum(['image', 'text']),
  name: z.string().max(255),
  mimeType: z.string().max(100),
});
const webAddress = z
  .string()
  .max(2_100)
  .refine((value) => /^https?:\/\/[^\s]+$/i.test(value), 'sources must be web pages (http or https)');
/** A web page an answer cites, numbered as in the answer's text */
const source = z.object({
  id: z.number().int().min(1).max(50),
  title: z.string().max(300),
  publisher: z.string().max(253),
  domain: z.string().max(253),
  url: webAddress,
  faviconUrl: webAddress.nullable(),
});
/** A research run shown with an answer: its steps and the progress updates written as each step finished */
const run = z.object({
  id: z.uuid(),
  status: z.enum(['running', 'done', 'failed', 'stopped']),
  steps: z
    .array(
      z.object({
        id: z.string().max(80),
        title: z.string().max(200),
        status: z.enum(['queued', 'active', 'done', 'failed', 'blocked', 'cancelled']),
        reason: z.string().max(300).optional(),
      }),
    )
    .max(10),
  updates: z.array(z.object({ id: z.string().max(80), stepId: z.string().max(80), text: z.string().max(8_000) })).max(20),
  /** the last run event the app has applied, so it can pick the run up again without repeats */
  seq: z.number().int().min(0).max(10_000),
});
/** What Jarvis Code did in a project folder for an answer: files it looked at, and changes with their lines */
const work = z.object({
  folder: z.string().max(120),
  mode: z.enum(['manual', 'acceptEdits', 'auto', 'plan']),
  status: z.enum(['working', 'done', 'stopped', 'failed']),
  items: z
    .array(
      z.discriminatedUnion('kind', [
        z.object({
          id: z.string().max(40),
          kind: z.literal('activity'),
          text: z.string().max(500),
          tool: z.enum(['read', 'list', 'search', 'command']).optional(),
          target: z.string().max(300).optional(),
        }),
        z.object({ id: z.string().max(40), kind: z.literal('reply'), text: z.string().max(8_000) }),
        z.object({ id: z.string().max(40), kind: z.literal('note'), text: z.string().max(1_000), tone: z.enum(['error', 'muted']) }),
        z.object({
          id: z.string().max(40),
          kind: z.literal('change'),
          path: z.string().max(500),
          title: z.string().max(600),
          lines: z.array(z.object({ kind: z.enum(['same', 'added', 'removed']), text: z.string().max(2_000) })).max(610),
          added: z.number().int().min(0).max(1_000_000),
          removed: z.number().int().min(0).max(1_000_000),
          created: z.boolean(),
          state: z.enum(['asking', 'allowed', 'auto', 'declined', 'skipped', 'undone']),
          note: z.string().max(1_000).optional(),
        }),
      ]),
    )
    .max(80),
  plan: z.boolean().optional(),
});
const message = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(100_000),
  attachments: z.array(attachment).max(10).optional(),
  sources: z.array(source).max(20).optional(),
  run: run.optional(),
  work: work.optional(),
});
const conversationBody = z.object({
  title: z.string().trim().min(1).max(200),
  createdAt: isoDate,
  updatedAt: isoDate,
  projectId: id.nullable().optional(),
  /** "code" for Jarvis Code chats; older apps don't send it, so it means a normal chat */
  mode: z.enum(['chat', 'code']).default('chat'),
  messages: z.array(message).max(2_000),
});
const projectBody = z.object({
  name: z.string().trim().min(1).max(80),
  instructions: z.string().max(4_000),
  createdAt: isoDate,
  updatedAt: isoDate,
});

const notFound = { error: 'Not found.' };

chats.get('/conversations', async (c) => {
  const rows = await prisma.chatConversation.findMany({
    where: { userId: userId(c) },
    orderBy: { updatedAt: 'desc' },
    include: { messages: { orderBy: { position: 'asc' } } },
  });
  return c.json(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      mode: row.mode === 'code' ? 'code' : 'chat',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      projectId: row.projectId,
      messages: row.messages.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(Array.isArray(turn.attachments) && turn.attachments.length ? { attachments: turn.attachments } : {}),
        ...(Array.isArray(turn.sources) && turn.sources.length ? { sources: turn.sources } : {}),
        ...(turn.run && typeof turn.run === 'object' ? { run: turn.run } : {}),
        ...(turn.work && typeof turn.work === 'object' ? { work: turn.work } : {}),
      })),
    })),
  );
});

/** Saves a whole chat: its details and all its messages, replacing the previous copy in one transaction */
chats.put('/conversations/:id', async (c) => {
  const conversationId = id.safeParse(c.req.param('id'));
  if (!conversationId.success) return c.json(notFound, 404);
  const body = await readJson(c, conversationBody);
  if (body instanceof Response) return body;
  const owner = userId(c);

  const existing = await prisma.chatConversation.findUnique({ where: { id: conversationId.data }, select: { userId: true } });
  if (existing && existing.userId !== owner) return c.json(notFound, 404);
  if (body.projectId) {
    const project = await prisma.chatProject.findFirst({ where: { id: body.projectId, userId: owner }, select: { id: true } });
    if (!project) return c.json({ error: 'projectId: that project was not found.' }, 400);
  }

  const details = {
    title: body.title,
    createdAt: new Date(body.createdAt),
    updatedAt: new Date(body.updatedAt),
    projectId: body.projectId ?? null,
    mode: body.mode,
  };
  // An older app saves messages without their sources or research run: an answer it didn't change keeps what it had
  const before = existing
    ? await prisma.chatMessage.findMany({
        where: { conversationId: conversationId.data, userId: owner },
        select: { position: true, role: true, content: true, sources: true, run: true, work: true },
      })
    : [];
  const kept = new Map(before.map((turn) => [turn.position, turn]));
  const keptFor = (position: number, role: string, content: string) => {
    const turn = kept.get(position);
    return turn && turn.role === role && turn.content === content ? turn : undefined;
  };
  await prisma.$transaction([
    prisma.chatConversation.upsert({
      where: { id: conversationId.data },
      create: { id: conversationId.data, userId: owner, ...details },
      update: details,
    }),
    prisma.chatMessage.deleteMany({ where: { conversationId: conversationId.data, userId: owner } }),
    prisma.chatMessage.createMany({
      data: body.messages.map((turn, position) => {
        const previous = turn.sources === undefined || turn.run === undefined || turn.work === undefined ? keptFor(position, turn.role, turn.content) : undefined;
        const sources = turn.sources ?? previous?.sources;
        const runRecord = turn.run ?? previous?.run;
        const workRecord = turn.work ?? previous?.work;
        return {
          conversationId: conversationId.data,
          position,
          userId: owner,
          role: turn.role,
          content: turn.content,
          attachments: turn.attachments?.length ? turn.attachments : Prisma.DbNull,
          sources: Array.isArray(sources) && sources.length ? (sources as Prisma.InputJsonValue) : Prisma.DbNull,
          run: runRecord && typeof runRecord === 'object' ? (runRecord as Prisma.InputJsonValue) : Prisma.DbNull,
          work: workRecord && typeof workRecord === 'object' ? (workRecord as Prisma.InputJsonValue) : Prisma.DbNull,
        };
      }),
    }),
  ]);
  return c.json({ saved: true });
});

chats.delete('/conversations/:id', async (c) => {
  const conversationId = id.safeParse(c.req.param('id'));
  if (conversationId.success) {
    // deleting something that isn't there (or isn't yours) is quietly fine, so deletes can be retried
    await prisma.chatConversation.deleteMany({ where: { id: conversationId.data, userId: userId(c) } });
  }
  return c.body(null, 204);
});

// Settings → Your data → Delete all chats: every chat of this account and their messages (Library copies stay)
chats.delete('/conversations', async (c) => {
  const { count } = await prisma.chatConversation.deleteMany({ where: { userId: userId(c) } });
  return c.json({ deleted: count });
});

chats.get('/projects', async (c) => {
  const rows = await prisma.chatProject.findMany({ where: { userId: userId(c) }, orderBy: { updatedAt: 'desc' } });
  return c.json(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      instructions: row.instructions,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
  );
});

chats.put('/projects/:id', async (c) => {
  const projectId = id.safeParse(c.req.param('id'));
  if (!projectId.success) return c.json(notFound, 404);
  const body = await readJson(c, projectBody);
  if (body instanceof Response) return body;
  const owner = userId(c);

  const existing = await prisma.chatProject.findUnique({ where: { id: projectId.data }, select: { userId: true } });
  if (existing && existing.userId !== owner) return c.json(notFound, 404);
  const details = {
    name: body.name,
    instructions: body.instructions,
    createdAt: new Date(body.createdAt),
    updatedAt: new Date(body.updatedAt),
  };
  await prisma.chatProject.upsert({
    where: { id: projectId.data },
    create: { id: projectId.data, userId: owner, ...details },
    update: details,
  });
  return c.json({ saved: true });
});

chats.delete('/projects/:id', async (c) => {
  const projectId = id.safeParse(c.req.param('id'));
  if (projectId.success) {
    // its chats stay, just without a project
    await prisma.chatProject.deleteMany({ where: { id: projectId.data, userId: userId(c) } });
  }
  return c.body(null, 204);
});
