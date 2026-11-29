import { Hono } from 'hono';
import { z } from 'zod';

import { prisma } from '../lib/prisma.js';
import { userId, type SignedIn } from '../lib/session.js';
import { id, isoDate, readJson } from '../lib/validate.js';

/** Saved replies (the Library), in the shape the app uses (src/lib/saved-replies.ts) */
export const library = new Hono<SignedIn>();

const replyBody = z.object({
  id,
  // "<conversation id>:<message position>": one save per reply
  sourceKey: z.string().min(1).max(200),
  conversationId: id.nullable(),
  conversationTitle: z.string().max(200),
  content: z.string().min(1).max(40_000),
  createdAt: isoDate,
});

library.get('/saved-replies', async (c) => {
  const rows = await prisma.savedReply.findMany({ where: { userId: userId(c) }, orderBy: { createdAt: 'desc' } });
  return c.json(
    rows.map((row) => ({
      id: row.id,
      sourceKey: row.sourceKey,
      conversationId: row.conversationId,
      conversationTitle: row.conversationTitle,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
    })),
  );
});

/** Saving the same reply twice (e.g. from two phones) keeps the first copy */
library.post('/saved-replies', async (c) => {
  const body = await readJson(c, replyBody);
  if (body instanceof Response) return body;
  const owner = userId(c);
  const taken = await prisma.savedReply.findUnique({ where: { id: body.id }, select: { userId: true } });
  if (taken && taken.userId !== owner) return c.json({ error: 'id: choose another id.' }, 409);
  await prisma.savedReply.createMany({
    data: [{ ...body, userId: owner, createdAt: new Date(body.createdAt) }],
    skipDuplicates: true,
  });
  return c.json({ saved: true });
});

library.delete('/saved-replies/by-source/:sourceKey', async (c) => {
  const sourceKey = c.req.param('sourceKey');
  if (sourceKey.length <= 200) {
    await prisma.savedReply.deleteMany({ where: { userId: userId(c), sourceKey } });
  }
  return c.body(null, 204);
});
