import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { Hono } from 'hono';
import { z } from 'zod';

import { auth } from '../auth.js';
import { env } from '../env.js';
import { withAppToken } from '../lib/app-token.js';
import { prisma } from '../lib/prisma.js';
import { userId, type SignedIn } from '../lib/session.js';
import { s3 } from '../lib/storage.js';
import { readJson } from '../lib/validate.js';

/** Deleting your account for good (Settings → Delete account), and the apps' "who am I" and sign-out */
export const account = new Hono<SignedIn>();

/** Who is signed in: the desktop Jarvis Code window and the CLI show this */
account.get('/me', async (c) => {
  const user = await prisma.user.findUnique({ where: { id: userId(c) }, select: { email: true, name: true } });
  return user ? c.json(user) : c.json({ error: 'Sign in to continue.' }, 401);
});

/** Signs out the app that sent this request (its own session only; the website and other devices stay signed in) */
account.post('/me/sign-out', async (c) => {
  await auth.api.signOut({ headers: await withAppToken(c.req.raw.headers) });
  return c.json({ signedOut: true });
});

/** Removes every stored file under a user's folder, a page at a time */
async function deletePhotos(owner: string) {
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: `${owner}/`, ContinuationToken: token }));
    const keys = (page.Contents ?? []).flatMap((item) => (item.Key ? [{ Key: item.Key }] : []));
    if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: env.S3_BUCKET, Delete: { Objects: keys, Quiet: true } }));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}

/** Records that you agreed to the current Terms of Use and Privacy Policy (e.g. after your first Google or GitHub sign-in) */
account.post('/me/agreement', async (c) => {
  const body = await readJson(c, z.object({ version: z.literal(env.AGREEMENT_VERSION) }));
  if (body instanceof Response) return body;
  await prisma.user.update({ where: { id: userId(c) }, data: { agreementVersion: body.version, agreedAt: new Date() } });
  return c.json({ agreementVersion: body.version });
});

account.delete('/me', async (c) => {
  // an explicit confirmation from the app, so a stray request can't delete an account
  const body = await readJson(c, z.object({ confirm: z.literal('DELETE') }));
  if (body instanceof Response) return body;
  const owner = userId(c);
  try {
    await deletePhotos(owner);
  } catch (error) {
    console.error('[account] photos could not be deleted:', error instanceof Error ? error.message : error);
    return c.json({ error: 'Your account could not be deleted right now. Please try again.' }, 503);
  }
  // the account, its sign-ins and sessions, and all its data (chats, projects, Library, profile, usage) go together
  await prisma.user.delete({ where: { id: owner } });
  return c.json({ deleted: true });
});
