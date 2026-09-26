import type { WorkerEnv } from './types.js';

export const MAX_PRODUCT_BYTES = 64 * 1024;
export const MAX_IMAGE_BYTES = 1024 * 1024;
export const MAX_ASSET_REQUESTS = 8;
export const SHARE_TIMEOUT_MS = 5000;

export type ShareAssetFailure = 'not-found' | 'too-large' | 'timeout' | 'unavailable' | 'invalid';

export class ShareAssetError extends Error {
  readonly kind: ShareAssetFailure;

  constructor(kind: ShareAssetFailure, message: string) {
    super(message);
    this.name = 'ShareAssetError';
    this.kind = kind;
  }
}

export interface AssetBudget {
  readonly deadline: number;
  requests: number;
}

export function createAssetBudget(): AssetBudget {
  return { deadline: Date.now() + SHARE_TIMEOUT_MS, requests: 0 };
}

function joinChunks(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function readBounded(response: Response, maximumBytes: number): Promise<Uint8Array> {
  const body: ReadableStream<Uint8Array> | null = response.body;
  if (body === null) throw new ShareAssetError('unavailable', 'Asset has no body');
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let done = false;
  try {
    while (!done) {
      const result = await reader.read();
      if (result.done) {
        done = true;
        continue;
      }
      total += result.value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new ShareAssetError('too-large', 'Asset exceeds the size limit');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  return joinChunks(chunks, total);
}

export async function fetchAsset(
  env: WorkerEnv,
  requestUrl: string,
  assetPath: string,
  maximumBytes: number,
  budget: AssetBudget,
): Promise<Uint8Array> {
  if (budget.requests >= MAX_ASSET_REQUESTS) {
    throw new ShareAssetError('unavailable', 'Asset request limit reached');
  }
  budget.requests += 1;

  const remaining = budget.deadline - Date.now();
  if (remaining <= 0) throw new ShareAssetError('timeout', 'Share request timed out');

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, remaining);
  try {
    const assetUrl = new URL(assetPath, requestUrl);
    const response = await env.ASSETS.fetch(
      new Request(assetUrl, { method: 'GET', signal: controller.signal }),
    );
    if (response.status === 404) throw new ShareAssetError('not-found', 'Asset not found');
    if (!response.ok) throw new ShareAssetError('unavailable', 'Asset could not be read');
    return await readBounded(response, maximumBytes);
  } catch (error) {
    if (controller.signal.aborted) throw new ShareAssetError('timeout', 'Share request timed out');
    if (error instanceof ShareAssetError) throw error;
    throw new ShareAssetError('unavailable', 'Asset could not be read');
  } finally {
    clearTimeout(timer);
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
