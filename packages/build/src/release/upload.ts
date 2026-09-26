import { createReadStream } from 'node:fs';
import { S3Client } from '@aws-sdk/client-s3';
import type { S3ClientConfig } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import type { Options as UploadOptions } from '@aws-sdk/lib-storage';
import type { CloudflareAdapterDependencies } from './adapters.js';
import type { ReleasePlan } from './types.js';
import { verifyPlanFreshness } from './verify.js';

export const R2_MULTIPART_PART_SIZE = 5 * 1024 * 1024;
export const R2_MULTIPART_QUEUE_SIZE = 4;

export async function uploadDatabaseToR2(
  plan: ReleasePlan,
  env: Readonly<Record<string, string | undefined>>,
  dependencies: CloudflareAdapterDependencies,
): Promise<void> {
  const accountIdValue = env['R2_ACCOUNT_ID'];
  const accessKeyIdValue = env['R2_ACCESS_KEY_ID'];
  const secretAccessKeyValue = env['R2_SECRET_ACCESS_KEY'];
  if (typeof accountIdValue !== 'string' || accountIdValue.trim().length === 0) {
    throw new Error('R2 upload credential is missing: R2_ACCOUNT_ID.');
  }
  if (typeof accessKeyIdValue !== 'string' || accessKeyIdValue.trim().length === 0) {
    throw new Error('R2 upload credential is missing: R2_ACCESS_KEY_ID.');
  }
  if (typeof secretAccessKeyValue !== 'string' || secretAccessKeyValue.trim().length === 0) {
    throw new Error('R2 upload credential is missing: R2_SECRET_ACCESS_KEY.');
  }
  const accountId: string = accountIdValue;
  const accessKeyId: string = accessKeyIdValue;
  const secretAccessKey: string = secretAccessKeyValue;

  const deployment = plan.site.deployment;
  if (deployment === undefined || plan.database.objectPath === null) {
    throw new Error('The release plan has no R2 bucket or database object key.');
  }
  await verifyPlanFreshness(plan);

  const clientConfig: S3ClientConfig = {
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  };
  const client = (dependencies.createS3Client ?? createS3Client)(clientConfig);
  const uploadOptions: UploadOptions = {
    client,
    params: {
      Bucket: deployment.bucket,
      Key: plan.database.objectPath,
      Body: createReadStream(plan.database.localPath),
      ContentType: 'application/vnd.sqlite3',
      CacheControl: 'public, max-age=31536000, immutable, no-transform',
    },
    partSize: R2_MULTIPART_PART_SIZE,
    queueSize: R2_MULTIPART_QUEUE_SIZE,
    leavePartsOnError: false,
  };

  try {
    await (dependencies.createUpload ?? createUpload)(uploadOptions).done();
  } catch {
    throw new Error('R2 multipart database upload failed.');
  } finally {
    client.destroy();
  }
}

function createS3Client(config: S3ClientConfig): S3Client {
  return new S3Client(config);
}

function createUpload(options: UploadOptions): Pick<Upload, 'done'> {
  return new Upload(options);
}
