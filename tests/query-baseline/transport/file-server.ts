import { createReadStream, type ReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { TestFileServer, TestFileServerOptions, TransferSample } from '../contracts.js';

interface ByteRange {
  readonly start: number;
  readonly end: number;
}

const CORS_HEADERS: Readonly<Record<string, string>> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'Range, Content-Type',
  'access-control-expose-headers': 'Accept-Ranges, Content-Length, Content-Range',
  'access-control-max-age': '600',
};

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function applyCommonHeaders(response: ServerResponse): void {
  response.setHeader('cache-control', 'no-store, no-cache, must-revalidate');
  response.setHeader('pragma', 'no-cache');
  response.setHeader('accept-ranges', 'bytes');
  for (const [name, value] of Object.entries(CORS_HEADERS)) response.setHeader(name, value);
}

function sendEmpty(response: ServerResponse, status: number): void {
  if (response.destroyed || response.writableEnded) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.statusCode = status;
  if (status !== 204) response.setHeader('content-length', '0');
  response.end();
}

function decodeRequestPath(requestUrl: string | undefined): string | null {
  const rawPath = (requestUrl ?? '/').split(/[?#]/, 1)[0] ?? '/';
  if (!rawPath.startsWith('/')) return null;
  let decoded = rawPath;
  try {
    for (let pass = 0; pass < 8; pass += 1) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
    if (decodeURIComponent(decoded) !== decoded) return null;
  } catch {
    return null;
  }
  const containsControl = decoded.split('').some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
  if (decoded.includes(String.fromCharCode(92)) || containsControl) return null;
  const segments = decoded.split('/');
  if (segments.some((segment) => segment === '..' || segment.includes(':'))) return null;
  return `/${segments.filter((segment) => segment !== '' && segment !== '.').join('/')}`;
}
function parseRange(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || size <= 0) return null;
  const first = match[1] ?? '';
  const last = match[2] ?? '';
  if (first === '' && last === '') return null;
  const startOrSuffix = first === '' ? Number(last) : Number(first);
  const requestedEnd = last === '' ? size - 1 : Number(last);
  if (!Number.isSafeInteger(startOrSuffix) || !Number.isSafeInteger(requestedEnd)) return null;
  if (first === '') {
    if (startOrSuffix <= 0) return null;
    return { start: Math.max(0, size - startOrSuffix), end: size - 1 };
  }
  if (startOrSuffix >= size || requestedEnd < startOrSuffix) return null;
  return { start: startOrSuffix, end: Math.min(requestedEnd, size - 1) };
}

function isWithinDirectory(directory: string, candidate: string): boolean {
  const pathFromRoot = relative(directory, candidate);
  return (
    pathFromRoot === '' ||
    (pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${sep}`) && !isAbsolute(pathFromRoot))
  );
}

function contentType(filePath: string): string {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function waitForDrain(response: ServerResponse): Promise<void> {
  return new Promise((resolveDrain) => {
    const done = () => {
      response.off('drain', done);
      response.off('close', done);
      response.off('error', done);
      resolveDrain();
    };
    response.once('drain', done);
    response.once('close', done);
    response.once('error', done);
  });
}

export async function startTestFileServer(options: TestFileServerOptions): Promise<TestFileServer> {
  const databasePath = await realpath(options.databasePath);
  if (!(await stat(databasePath)).isFile()) throw new Error('databasePath must point to a file');

  let assetsRoot: string | undefined;
  if (options.assetsDirectory !== undefined) {
    assetsRoot = await realpath(options.assetsDirectory);
    if (!(await stat(assetsRoot)).isDirectory()) {
      throw new Error('assetsDirectory must point to a directory');
    }
  }

  const transfers: TransferSample[] = [];
  const activeStreams = new Set<ReadStream>();
  const streamClosed = new Map<ReadStream, Promise<void>>();
  const sockets = new Set<Socket>();
  let transferGeneration = 0;
  const lifecycle = { closed: false };
  let closePromise: Promise<void> | undefined;
  const isClosed = (): boolean => lifecycle.closed;

  async function sendFile(
    request: IncomingMessage,
    response: ServerResponse,
    filePath: string,
    fileSize: number,
    isDatabase: boolean,
    transfer: { bytesSent: number },
    rangeHeader?: string,
  ): Promise<void> {
    let start = 0;
    let end = fileSize - 1;
    let status = 200;

    if (rangeHeader !== undefined) {
      const range = parseRange(rangeHeader, fileSize);
      if (range === null) {
        response.statusCode = 416;
        response.setHeader('content-range', `bytes */${String(fileSize)}`);
        response.setHeader('content-length', '0');
        response.end();
        return;
      }
      ({ start, end } = range);
      status = 206;
      response.setHeader(
        'content-range',
        `bytes ${String(start)}-${String(end)}/${String(fileSize)}`,
      );
    }

    const contentLength = fileSize === 0 ? 0 : end - start + 1;
    response.statusCode = status;
    response.setHeader(
      'content-type',
      isDatabase ? 'application/octet-stream' : contentType(filePath),
    );
    response.setHeader('content-length', String(contentLength));
    if (request.method === 'HEAD' || contentLength === 0) {
      response.end();
      return;
    }

    const stream = createReadStream(filePath, { start, end });
    activeStreams.add(stream);
    const closeSignal = new Promise<void>((resolveClose) => {
      stream.once('close', resolveClose);
    });
    streamClosed.set(stream, closeSignal);
    void closeSignal.then(() => {
      activeStreams.delete(stream);
      streamClosed.delete(stream);
    });

    try {
      for await (const chunk of stream) {
        if (lifecycle.closed || response.destroyed) break;
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const canContinue = response.write(bytes);
        if (isDatabase) transfer.bytesSent += bytes.byteLength;
        if (!canContinue) await waitForDrain(response);
      }
      if (!response.destroyed && !response.writableEnded) response.end();
    } finally {
      stream.destroy();
    }
  }

  async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    applyCommonHeaders(response);
    const pathname = decodeRequestPath(request.url);
    if (pathname === null) {
      sendEmpty(response, 400);
      return;
    }

    const isDatabase = pathname === '/fixture.sqlite';
    const rangeHeader = request.headers.range;
    const transfer = { bytesSent: 0 };
    const generation = transferGeneration;
    let finalized = false;

    if (isDatabase) {
      const sample: TransferSample = {
        method: request.method ?? 'GET',
        path: pathname,
        range: rangeHeader ?? null,
        status: 0,
        bytesSent: 0,
        contentRange: null,
      };
      const finalize = () => {
        if (finalized) return;
        finalized = true;
        if (generation !== transferGeneration) return;
        const contentRange = response.getHeader('content-range');
        transfers.push({
          ...sample,
          status: response.statusCode,
          bytesSent: transfer.bytesSent,
          contentRange: typeof contentRange === 'string' ? contentRange : null,
        });
      };
      response.once('finish', finalize);
      response.once('close', finalize);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS') {
      response.setHeader('allow', 'GET, HEAD, OPTIONS');
      sendEmpty(response, 405);
      return;
    }
    if (request.method === 'OPTIONS') {
      sendEmpty(response, 204);
      return;
    }
    if (lifecycle.closed) {
      sendEmpty(response, 503);
      return;
    }

    if (isDatabase) {
      try {
        const fileStats = await stat(databasePath);
        if (isClosed() || response.destroyed) return;
        await sendFile(
          request,
          response,
          databasePath,
          fileStats.size,
          true,
          transfer,
          rangeHeader,
        );
      } catch {
        sendEmpty(response, 404);
      }
      return;
    }

    if (assetsRoot === undefined) {
      sendEmpty(response, 404);
      return;
    }

    try {
      const relativePath = pathname === '/' ? 'index.html' : pathname.slice(1);
      const candidate = resolve(assetsRoot, ...relativePath.split('/'));
      if (!isWithinDirectory(assetsRoot, candidate)) {
        sendEmpty(response, 403);
        return;
      }

      let filePath = await realpath(candidate);
      if (!isWithinDirectory(assetsRoot, filePath)) {
        sendEmpty(response, 403);
        return;
      }
      let fileStats = await stat(filePath);
      if (fileStats.isDirectory()) {
        filePath = await realpath(resolve(filePath, 'index.html'));
        if (!isWithinDirectory(assetsRoot, filePath)) {
          sendEmpty(response, 403);
          return;
        }
        fileStats = await stat(filePath);
      }
      if (isClosed() || response.destroyed) return;
      if (!fileStats.isFile()) {
        sendEmpty(response, 404);
        return;
      }
      await sendFile(request, response, filePath, fileStats.size, false, transfer);
    } catch {
      sendEmpty(response, 404);
    }
  }

  const server: Server = createServer((request, response) => {
    void handleRequest(request, response).catch(() => {
      sendEmpty(response, 500);
    });
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    const onError = (error: Error) => {
      rejectListen(error);
    };
    server.once('error', onError);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', onError);
      resolveListen();
    });
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    await new Promise<void>((resolveClose, rejectClose) => {
      server.close((error) => {
        if (error) rejectClose(error);
        else resolveClose();
      });
    });
    throw new Error('Unable to determine test file server address');
  }

  const baseUrl = `http://127.0.0.1:${String(address.port)}`;
  return {
    baseUrl,
    databaseUrl: `${baseUrl}/fixture.sqlite`,
    getTransfers: () => transfers.map((sample) => ({ ...sample })),
    clearTransfers: () => {
      transfers.length = 0;
      transferGeneration += 1;
    },
    close: () => {
      if (closePromise !== undefined) return closePromise;
      lifecycle.closed = true;
      for (const stream of activeStreams) stream.destroy();
      for (const socket of sockets) socket.destroy();
      const pendingStreams = [...streamClosed.values()];
      closePromise = new Promise<void>((resolveClose, rejectClose) => {
        if (!server.listening) {
          resolveClose();
          return;
        }
        server.close((error) => {
          if (error) rejectClose(error);
          else resolveClose();
        });
      }).then(async () => {
        await Promise.all(pendingStreams);
      });
      return closePromise;
    },
  };
}
