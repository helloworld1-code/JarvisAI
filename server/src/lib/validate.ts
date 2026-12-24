import type { Context } from 'hono';
import { z } from 'zod';

import { storableText } from './text.js';

/** Reads and checks a JSON body; on failure answers 400 with the first problem in plain words (no internals) */
export async function readJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T> | Response> {
  const raw = await c.req
    .text()
    .then((text): unknown => JSON.parse(text, storableText))
    .catch(() => undefined);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    return c.json({ error: `${where}${issue?.message ?? 'The request was not valid.'}` }, 400);
  }
  return parsed.data;
}

export const isoDate = z.iso.datetime({ offset: true });
export const id = z.uuid();
