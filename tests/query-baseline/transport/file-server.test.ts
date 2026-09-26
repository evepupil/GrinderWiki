import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestFileServer } from '../contracts.js';
import { afterEach, describe, expect, it } from 'vitest';

describe('read-only test file server', () => {
  let directory = '';
  let server: TestFileServer | undefined;

  afterEach(async () => {
    if (server) await server.close();
    server = undefined;
    if (directory) rmSync(directory, { recursive: true, force: true });
    directory = '';
  });

  async function startServer() {
    directory = mkdtempSync(join(tmpdir(), 'wiki-forge-file-server-'));
    const databasePath = join(directory, 'fixture.sqlite');
    const contents = Uint8Array.from({ length: 64 }, (_value, index) => index);
    writeFileSync(databasePath, contents);
    const { startTestFileServer } = await import('./file-server.js');
    server = await startTestFileServer({ databasePath });
    return { contents: Buffer.from(contents), fileServer: server };
  }

  it('serves GET and HEAD with CORS, no-store, and accurate lengths', async () => {
    const { contents, fileServer } = await startServer();
    const response = await fetch(fileServer.databaseUrl, {
      headers: { Origin: 'https://baseline.invalid' },
    });

    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(contents);
    expect(response.headers.get('content-length')).toBe(String(contents.byteLength));
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('access-control-allow-origin')).toMatch(
      /\*|https:\/\/baseline\.invalid/,
    );
    expect(response.headers.get('access-control-expose-headers')).toMatch(/content-range/i);

    const head = await fetch(fileServer.databaseUrl, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    expect(head.headers.get('content-length')).toBe(String(contents.byteLength));
    expect(head.headers.get('accept-ranges')).toBe('bytes');

    const samples = fileServer.getTransfers();
    expect(samples).toHaveLength(2);
    expect(samples[0]).toMatchObject({ method: 'GET', status: 200, bytesSent: 64 });
    expect(samples[1]).toMatchObject({ method: 'HEAD', status: 200, bytesSent: 0 });
  });

  it.each([
    ['closed', 'bytes=4-11', 4, 8],
    ['open-ended', 'bytes=60-', 60, 4],
    ['suffix', 'bytes=-7', 57, 7],
  ])('serves a %s byte range as an exact 206 response', async (_name, range, start, length) => {
    const { contents, fileServer } = await startServer();
    const response = await fetch(fileServer.databaseUrl, { headers: { Range: range } });
    const end = start + length - 1;

    expect(response.status).toBe(206);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(contents.subarray(start, end + 1));
    expect(response.headers.get('content-range')).toBe(
      `bytes ${String(start)}-${String(end)}/${String(contents.byteLength)}`,
    );
    expect(response.headers.get('content-length')).toBe(String(length));
    expect(response.headers.get('accept-ranges')).toBe('bytes');

    await expect
      .poll(() => fileServer.getTransfers().at(-1))
      .toMatchObject({
        method: 'GET',
        range,
        status: 206,
        bytesSent: length,
        contentRange: `bytes ${String(start)}-${String(end)}/${String(contents.byteLength)}`,
      });
  });

  it.each(['bytes=64-', 'bytes=12-8', 'bytes=0-2,4-6'])(
    'returns 416 for invalid or unsatisfiable Range: %s',
    async (range) => {
      const { contents, fileServer } = await startServer();
      const response = await fetch(fileServer.databaseUrl, { headers: { Range: range } });

      expect(response.status).toBe(416);
      expect(response.headers.get('content-range')).toBe(`bytes */${String(contents.byteLength)}`);
      expect(response.headers.get('accept-ranges')).toBe('bytes');
      const sample = fileServer.getTransfers().at(-1);
      expect(sample).toMatchObject({
        method: 'GET',
        range,
        status: 416,
        bytesSent: 0,
        contentRange: `bytes */${String(contents.byteLength)}`,
      });
    },
  );

  it('allows CORS preflight for range reads but rejects other methods and traversal', async () => {
    const { fileServer } = await startServer();
    const preflight = await fetch(fileServer.databaseUrl, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://baseline.invalid',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'range',
      },
    });
    expect([200, 204]).toContain(preflight.status);
    expect(preflight.headers.get('access-control-allow-methods')).toMatch(/GET/i);
    expect(preflight.headers.get('access-control-allow-headers')).toMatch(/range/i);

    const post = await fetch(fileServer.databaseUrl, { method: 'POST' });
    expect(post.status).toBe(405);

    const secretPath = join(directory, 'private.txt');
    writeFileSync(secretPath, 'must not be exposed');
    const traversal = await fetch(`${fileServer.baseUrl}/%2e%2e%2fprivate.txt`);
    expect([400, 403, 404]).toContain(traversal.status);
    expect(await traversal.text()).not.toContain('must not be exposed');
  });

  it('records clearable transfer samples and releases the listening socket on close', async () => {
    const { fileServer } = await startServer();
    await fetch(fileServer.databaseUrl, { method: 'HEAD' });
    expect(fileServer.getTransfers()).toHaveLength(1);
    fileServer.clearTransfers();
    expect(fileServer.getTransfers()).toEqual([]);

    await fileServer.close();
    server = undefined;
    await expect(
      fetch(fileServer.databaseUrl, { signal: AbortSignal.timeout(1000) }),
    ).rejects.toThrow();
  });
});
