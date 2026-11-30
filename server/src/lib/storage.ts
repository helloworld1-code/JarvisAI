import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';

import { env } from '../env.js';

const credentials = { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY };

/**
 * Photo storage over the S3 API: RustFS in Docker during development, Cloudflare R2 or S3 in production. Path-style
 * addressing (endpoint/bucket/key) works with all of them without extra DNS.
 */
export const s3 = new S3Client({ endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: true, credentials });

/**
 * Signs the short-lived photo links that phones and browsers open. Inside Docker the API reaches storage as
 * http://storage:9000, but a link must name the address the device can reach, and the signature covers that host.
 */
export const s3Links = new S3Client({
  endpoint: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: true,
  credentials,
});

const linkClients = new Map<string, S3Client>();

/**
 * The client that signs photo links for a request. During development S3_PUBLIC_ENDPOINT is localhost, which a phone
 * can't reach, so links are addressed to whichever address the device used to reach the API (e.g. the Mac's Wi-Fi
 * address), on the storage port. In production S3_PUBLIC_ENDPOINT is a real address and is used as it is.
 */
export function linkSignerFor(requestHost: string | undefined): S3Client {
  const publicUrl = new URL(env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT);
  const local = publicUrl.hostname === 'localhost' || publicUrl.hostname === '127.0.0.1';
  const deviceHost = requestHost?.split(':')[0];
  if (!local || !deviceHost || deviceHost === 'localhost' || deviceHost === '127.0.0.1' || !/^[a-z0-9.-]+$/i.test(deviceHost)) return s3Links;
  const endpoint = `${publicUrl.protocol}//${deviceHost}:${publicUrl.port || '9000'}`;
  let client = linkClients.get(endpoint);
  if (!client) {
    client = new S3Client({ endpoint, region: env.S3_REGION, forcePathStyle: true, credentials });
    linkClients.set(endpoint, client);
  }
  return client;
}

/** Creates the private photo bucket if it isn't there yet (new buckets allow no anonymous access) */
export async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status !== 404) throw error;
    await s3.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
    console.log(`Created the private storage bucket "${env.S3_BUCKET}".`);
  }
}
