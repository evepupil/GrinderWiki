import { createReadStream, promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

export interface AssetServer {
  readonly baseUrl: string;
  close(): Promise<void>;
}

export interface HangingRangeServer {
  readonly baseUrl: string;
  readonly hits: number;
  waitForRequest(timeoutMs: number): Promise<void>;
  close(): Promise<void>;
}

export async function startAssetServer(directory: string): Promise<AssetServer> {
  const root = await fs.realpath(directory);
  const server = createServer((request, response) => {
    void serveAsset(root, request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  const baseUrl = await listen(server);
  return { baseUrl, close: () => closeServer(server) };
}

async function serveAsset(
  root: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end();
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
  } catch {
    response.writeHead(400);
    response.end();
    return;
  }
  const target = resolve(root, `.${pathname}`);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    response.writeHead(403);
    response.end();
    return;
  }

  try {
    const stat = await fs.stat(target);
    if (!stat.isFile()) throw new Error('Not a file');
    response.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Length': String(stat.size),
      'Content-Type': contentType(target),
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(target).pipe(response);
  } catch {
    response.writeHead(404);
    response.end();
  }
}

function contentType(path: string): string {
  switch (extname(path).toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.wasm':
      return 'application/wasm';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.woff2':
      return 'font/woff2';
    default:
      return 'application/octet-stream';
  }
}

export async function startHangingRangeServer(): Promise<HangingRangeServer> {
  const pendingResponses = new Set<ServerResponse>();
  const waiters = new Set<() => void>();
  let requestCount = 0;
  const server = createServer((request, response) => {
    if (request.method === 'HEAD' && request.url === '/fixture.sqlite') {
      response.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Length': String(1024 * 1024),
        'Content-Type': 'application/vnd.sqlite3',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      });
      response.end();
      return;
    }
    if (request.method === 'OPTIONS' && request.url === '/fixture.sqlite') {
      response.writeHead(204, {
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Max-Age': '0',
      });
      response.end();
      return;
    }
    if (request.method !== 'GET' || request.url !== '/fixture.sqlite') {
      response.writeHead(404);
      response.end();
      return;
    }
    requestCount += 1;
    for (const resolveWaiter of waiters) resolveWaiter();
    const range = request.headers.range;
    let status = 200;
    let start = 0;
    let end: number;
    const total = 1024 * 1024;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/i.exec(range);
      if (!match) {
        response.writeHead(416, { 'Content-Range': `bytes */${String(total)}` });
        response.end();
        return;
      }
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : start + 4095;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start >= total ||
        end < start
      ) {
        response.writeHead(416, { 'Content-Range': `bytes */${String(total)}` });
        response.end();
        return;
      }
      end = Math.min(end, total - 1);
      status = 206;
    } else {
      end = total - 1;
    }
    const length = end - start + 1;
    response.writeHead(status, {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Content-Length': String(length),
      ...(status === 206
        ? { 'Content-Range': `bytes ${String(start)}-${String(end)}/${String(total)}` }
        : {}),
      'Content-Type': 'application/vnd.sqlite3',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    });
    pendingResponses.add(response);
    response.on('close', () => pendingResponses.delete(response));
    response.write(Buffer.from([0x53]));
  });
  server.timeout = 0;
  server.requestTimeout = 0;
  const baseUrl = await listen(server);

  return {
    baseUrl,
    get hits() {
      return requestCount;
    },
    waitForRequest(timeoutMs) {
      if (requestCount > 0) return Promise.resolve();
      return new Promise((resolvePromise, reject) => {
        const resolveWaiter = () => {
          clearTimeout(timeout);
          waiters.delete(resolveWaiter);
          resolvePromise();
        };
        const timeout = setTimeout(() => {
          waiters.delete(resolveWaiter);
          reject(new Error(`No hanging range request arrived within ${String(timeoutMs)}ms`));
        }, timeoutMs);
        waiters.add(resolveWaiter);
      });
    },
    async close() {
      for (const response of pendingResponses) response.destroy();
      await closeServer(server);
    },
  };
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolvePromise();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Test server did not bind a TCP port');
  return `http://127.0.0.1:${String(address.port)}`;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolvePromise();
    });
    server.closeAllConnections();
  });
}
