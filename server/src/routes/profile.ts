import { randomBytes } from 'node:crypto';

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Hono } from 'hono';
import { z } from 'zod';

import { env } from '../env.js';
import { prisma } from '../lib/prisma.js';
import { userId, type SignedIn } from '../lib/session.js';
import { linkSignerFor, s3 } from '../lib/storage.js';
import { readJson } from '../lib/validate.js';

/**
 * Your profile details and photos (src/lib/profile.ts in the app). The server names every stored photo and links it
 * to your profile itself, so a profile can never point at someone else's file. Photos are private; the app gets
 * short-lived signed links to show them.
 */
export const profile = new Hono<SignedIn>();

const LINK_SECONDS = 60 * 60;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const profileBody = z.object({
  fullName: z.string().trim().max(100),
  birthdate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
    .refine((value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && date <= new Date();
    }, 'not a real past date')
    .nullable(),
  phoneCountry: z.string().regex(/^[A-Z]{2}$/, 'use a two-letter country code'),
  phoneNumber: z.string().regex(/^([0-9]{4,15})?$/, 'digits only, 4 to 15 of them'),
  address: z.string().trim().max(300),
});

const kind = z.enum(['avatar', 'cover']);

async function link(path: string | null, requestHost: string | undefined) {
  if (!path) return null;
  return getSignedUrl(linkSignerFor(requestHost), new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: path }), { expiresIn: LINK_SECONDS });
}

/** What the file really is, from its first bytes; the type a client claims isn't trusted */
function imageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

profile.get('/me/profile', async (c) => {
  const row = await prisma.profile.findUnique({ where: { userId: userId(c) } });
  return c.json({
    fullName: row?.fullName ?? '',
    birthdate: row?.birthdate ? row.birthdate.toISOString().slice(0, 10) : null,
    phoneCountry: row?.phoneCountry ?? 'PH',
    phoneNumber: row?.phoneNumber ?? '',
    address: row?.address ?? '',
    avatarUrl: await link(row?.avatarPath ?? null, c.req.header('host')),
    coverUrl: await link(row?.coverPath ?? null, c.req.header('host')),
  });
});

profile.put('/me/profile', async (c) => {
  const body = await readJson(c, profileBody);
  if (body instanceof Response) return body;
  const details = {
    fullName: body.fullName || null,
    birthdate: body.birthdate ? new Date(`${body.birthdate}T00:00:00Z`) : null,
    phoneCountry: body.phoneCountry,
    phoneNumber: body.phoneNumber || null,
    address: body.address || null,
  };
  await prisma.profile.upsert({ where: { userId: userId(c) }, create: { userId: userId(c), ...details }, update: details });
  return c.json({ saved: true });
});

/** Upload a photo: the request body is the image itself (JPEG, PNG or WebP, up to 5 MB) */
profile.put('/me/photos/:kind', async (c) => {
  const which = kind.safeParse(c.req.param('kind'));
  if (!which.success) return c.json({ error: 'Not found.' }, 404);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length === 0) return c.json({ error: 'Send the photo as the request body.' }, 400);
  if (bytes.length > MAX_PHOTO_BYTES) return c.json({ error: 'Photos can be up to 5 MB.' }, 413);
  const type = imageType(bytes);
  if (!type) return c.json({ error: 'Use a JPEG, PNG or WebP photo.' }, 415);

  const owner = userId(c);
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
  // a new name for every upload, so no device shows a cached older photo
  const path = `${owner}/${which.data}-${Date.now()}-${randomBytes(4).toString('hex')}.${extension}`;
  await s3.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: path, Body: bytes, ContentType: type }));

  const field = which.data === 'avatar' ? 'avatarPath' : 'coverPath';
  const before = await prisma.profile.findUnique({ where: { userId: owner }, select: { avatarPath: true, coverPath: true } });
  await prisma.profile.upsert({ where: { userId: owner }, create: { userId: owner, [field]: path }, update: { [field]: path } });
  const previous = before?.[field];
  if (previous) await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: previous })).catch(() => undefined);

  return c.json({ url: await link(path, c.req.header('host')) });
});

profile.delete('/me/photos/:kind', async (c) => {
  const which = kind.safeParse(c.req.param('kind'));
  if (!which.success) return c.json({ error: 'Not found.' }, 404);
  const owner = userId(c);
  const field = which.data === 'avatar' ? 'avatarPath' : 'coverPath';
  const row = await prisma.profile.findUnique({ where: { userId: owner }, select: { avatarPath: true, coverPath: true } });
  const path = row?.[field];
  if (path) {
    await prisma.profile.update({ where: { userId: owner }, data: { [field]: null } });
    await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: path })).catch(() => undefined);
  }
  return c.body(null, 204);
});
