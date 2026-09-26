import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { verifyRemoteDatabase } from '../../packages/build/src/release/verify.js';
import type { ReleaseDatabaseSample } from '../../packages/build/src/release/types.js';

type RangeMode = 'good' | 'bad200' | 'encoded' | 'wrong-bytes' | 'truncated';

interface RangeServer {
  readonly url: string;
  readonly bodyClosed: Promise<void>;
  close(): Promise<void>;
}

const BYTES = Buffer.from([0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88]);
const SAMPLES: readonly ReleaseDatabaseSample[] = [
  { offset: 0, hex: '00' },
  { offset: 4, hex: '44' },
  { offset: 8, hex: '88' },
];

async function startRangeServer(mode: RangeMode): Promise<RangeServer> {
  let resolveBodyClosed: () => void = () => undefined;
  const bodyClosed = new Promise<void>((resolve) => {
    resolveBodyClosed = resolve;
  });
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader(
      'Access-Control-Expose-Headers',
      'Accept-Ranges, Content-Length, Content-Range, Content-Encoding',
    );
    response.setHeader('Accept-Ranges', 'bytes');
    if (mode === 'bad200' && request.method !== 'HEAD') {
      response.once('close', () => {
        resolveBodyClosed();
      });
    }

    if (request.method === 'HEAD') {
      if (mode === 'encoded') response.setHeader('Content-Encoding', 'gzip');
      response.writeHead(200, { 'Content-Length': String(BYTES.length) });
      response.end();
      return;
    }

    if (mode === 'bad200') {
      response.writeHead(200, { 'Content-Length': String(BYTES.length) });
      response.write(BYTES);
      return;
    }

    const range = /^bytes=(\d+)-(\d+)$/u.exec(request.headers.range ?? '');
    if (range === null) {
      response.writeHead(416, { 'Content-Range': `bytes */${String(BYTES.length)}` });
      response.end();
      return;
    }
    const start = Number(range[1]);
    const end = Number(range[2]);
    const expected = BYTES.subarray(start, end + 1);
    const content = Buffer.from(expected);
    if (mode === 'wrong-bytes' && content.length > 0) {
      const firstByte = content.at(0);
      if (firstByte !== undefined) content[0] = firstByte ^ 0xff;
    }
    response.writeHead(206, {
      'Content-Length': String(mode === 'truncated' ? 0 : content.length),
      'Content-Range': `bytes ${String(start)}-${String(end)}/${String(BYTES.length)}`,
    });
    response.end(mode === 'truncated' ? undefined : content);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('Range server has no TCP address');
  return {
    url: `http://127.0.0.1:${String(address.port)}/catalog.sqlite`,
    bodyClosed,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}

async function verifyAgainst(server: RangeServer): Promise<void> {
  await verifyRemoteDatabase({
    url: server.url,
    expectedSizeBytes: BYTES.length,
    origin: 'https://catalog.example.test',
    samples: SAMPLES,
    timeoutMs: 2_000,
  });
}

describe('M4 remote database Range verification', () => {
  it('accepts exact 206 ranges, CORS headers, lengths, and sampled bytes', async () => {
    const server = await startRangeServer('good');
    try {
      await expect(verifyAgainst(server)).resolves.toBeUndefined();
    } finally {
      await server.close();
    }
  });

  it('cancels an un-ranged 200 response instead of reading the database', async () => {
    const server = await startRangeServer('bad200');
    try {
      await expect(verifyAgainst(server)).rejects.toThrow(/ignored Range/);
      await expect(
        Promise.race([
          server.bodyClosed.then(() => true),
          new Promise<boolean>((resolve) => {
            setTimeout(() => {
              resolve(false);
            }, 1_000);
          }),
        ]),
      ).resolves.toBe(true);
    } finally {
      await server.close();
    }
  });

  it.each([
    ['encoded', /Content-Encoding/],
    ['wrong-bytes', /bytes differ/],
    ['truncated', /Content-Length is invalid/],
  ] as const)('rejects %s database responses', async (mode, message) => {
    const server = await startRangeServer(mode);
    try {
      await expect(verifyAgainst(server)).rejects.toThrow(message);
    } finally {
      await server.close();
    }
  });
});
