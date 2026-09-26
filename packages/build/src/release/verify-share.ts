import type { ReleasePlan } from './types.js';

const MAX_SHARE_BYTES = 1024 * 1024;
const MAX_HTML_BYTES = 96 * 1024;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export async function verifyShareRoutes(
  plan: ReleasePlan,
  origin: URL,
  fetcher: typeof fetch,
): Promise<void> {
  const slugs = plan.files
    .map(
      ({ path: filePath }) =>
        /^products\/([a-z0-9][a-z0-9-]{0,95})\/index\.html$/.exec(filePath)?.[1],
    )
    .filter((slug): slug is string => slug !== undefined)
    .slice(0, 2);
  if (slugs.length < 2) {
    throw new Error('The release contains fewer than two product pages for share verification.');
  }

  const query = new URLSearchParams();
  for (const slug of slugs) query.append('product', slug);
  const queryString = query.toString();
  const shareUrl = new URL(`/share/compare.png?${queryString}`, origin);
  const compareUrl = new URL(`/compare/?${queryString}`, origin);

  const pngResponse = await request(fetcher, shareUrl, 'image/png');
  await verifyPng(pngResponse, shareUrl.pathname);

  const compareResponse = await request(fetcher, compareUrl, 'text/html');
  const html = new TextDecoder()
    .decode(await readBounded(compareResponse, MAX_HTML_BYTES))
    .toLowerCase();
  const sharePath = '/share/compare.png';
  if (!html.includes('og:title') || !html.includes(sharePath)) {
    throw new Error('Share verification found no dynamic comparison metadata.');
  }
  if (!slugs.every((slug) => html.includes(slug))) {
    throw new Error('Share verification metadata does not include both selected products.');
  }
}

async function request(fetcher: typeof fetch, url: URL, expectedType: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      headers: { Accept: expectedType },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error(`Share verification request failed for ${url.pathname}.`);
  }

  if (response.status !== 200) {
    await cancelResponseBody(response);
    throw new Error(`Share verification expected HTTP 200 for ${url.pathname}.`);
  }
  if (!(response.headers.get('content-type') ?? '').toLowerCase().includes(expectedType)) {
    await cancelResponseBody(response);
    throw new Error(`Share verification received an unexpected content type for ${url.pathname}.`);
  }
  return response;
}

async function verifyPng(response: Response, pathname: string): Promise<void> {
  const bytes = await readBounded(response, MAX_SHARE_BYTES);
  if (bytes.length < 24 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    throw new Error(`Share verification received an invalid PNG for ${pathname}.`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkType = new TextDecoder().decode(bytes.subarray(12, 16));
  if (chunkType !== 'IHDR' || view.getUint32(16) !== 1200 || view.getUint32(20) !== 630) {
    throw new Error(`Share verification received the wrong PNG dimensions for ${pathname}.`);
  }
}

async function readBounded(response: Response, maximumBytes: number): Promise<Uint8Array> {
  if (response.body === null) throw new Error('Share verification response has no body.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total <= maximumBytes) {
      const result = await reader.read();
      if (result.done) break;
      const value: unknown = result.value;
      if (!(value instanceof Uint8Array)) {
        throw new Error('Share verification response contained a non-byte stream chunk.');
      }
      const remaining = maximumBytes + 1 - total;
      const chunk = value.subarray(0, remaining);
      chunks.push(chunk);
      total += chunk.byteLength;
      if (total > maximumBytes || chunk.byteLength < value.byteLength) {
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (total > maximumBytes) throw new Error('Share verification PNG exceeds 1 MiB.');
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Cancellation is best-effort after a failed verification response.
  }
}
