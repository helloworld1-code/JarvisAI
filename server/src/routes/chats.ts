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
const message = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(100_000),
  attachments: z.array(attachment).max(10).optional(),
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
      messages: row.messages.map((turn) =>
        Array.isArray(turn.attachments) && turn.attachments.length
          ? { role: turn.role, content: turn.content, attachments: turn.attachments }
          : { role: turn.role, content: turn.content },
      ),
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
  await prisma.$transaction([
    prisma.chatConversation.upsert({
      where: { id: conversationId.data },
      create: { id: conversationId.data, userId: owner, ...details },
      update: details,
    }),
    prisma.chatMessage.deleteMany({ where: { conversationId: conversationId.data, userId: owner } }),
    prisma.chatMessage.createMany({
      data: body.messages.map((turn, position) => ({
        conversationId: conversationId.data,
        position,
        userId: owner,
        role: turn.role,
        content: turn.content,
        attachments: turn.attachments?.length ? turn.attachments : Prisma.DbNull,
      })),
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
