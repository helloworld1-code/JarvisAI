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
