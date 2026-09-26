import { createReadStream, type ReadStream } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

interface ByteRange {
  readonly start: number;
  readonly end: number;
}

export interface BuiltSiteServer {
  readonly baseUrl: string;
  close(): Promise<void>;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'Range, Content-Type',
  'access-control-expose-headers': 'Accept-Ranges, Content-Length, Content-Range',
  'access-control-max-age': '600',
};

function within(parent: string, candidate: string): boolean {
  const fromRoot = relative(parent, candidate);
  return (
    fromRoot === '' ||
    (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  );
}

function decodePath(requestUrl: string | undefined): string | null {
  const raw = (requestUrl ?? '/').split(/[?#]/, 1)[0] ?? '/';
  if (!raw.startsWith('/')) return null;
  let decoded = raw;
  try {
    for (let count = 0; count < 8; count += 1) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
    if (decodeURIComponent(decoded) !== decoded) return null;
  } catch {
    return null;
  }
  if (
    decoded.includes('\\') ||
    Array.from(decoded).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    })
  )
    return null;
  const segments = decoded.split('/');
  if (segments.some((part) => part === '..' || part.includes(':'))) return null;
  return `/${segments.filter((part) => part !== '' && part !== '.').join('/')}`;
}

function parseSingleRange(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || size <= 0) return null;
  const left = match[1] ?? '';
  const right = match[2] ?? '';
  if (left === '' && right === '') return null;
  const first = left === '' ? Number(right) : Number(left);
  const last = right === '' ? size - 1 : Number(right);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return null;
  if (left === '') {
    if (first <= 0) return null;
    return { start: Math.max(0, size - first), end: size - 1 };
  }
  if (first >= size || last < first) return null;
  return { start: first, end: Math.min(last, size - 1) };
}

function setCommonHeaders(response: ServerResponse): void {
  response.setHeader('cache-control', 'no-store, no-cache, must-revalidate');
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('accept-ranges', 'bytes');
  for (const [key, value] of Object.entries(CORS_HEADERS)) response.setHeader(key, value);
}

function empty(response: ServerResponse, status: number, headers?: Record<string, string>): void {
  if (response.destroyed || response.writableEnded) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, { 'content-length': '0', ...headers });
  response.end();
}

function contentType(filePath: string): string {
  if (/\/data\/catalog-[a-f0-9]{64}\.sqlite$/i.test(filePath.replaceAll(sep, '/'))) {
    return 'application/vnd.sqlite3';
  }
  return MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

async function directoryListing(directory: string, urlPath: string): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const rows = entries
    .filter((entry) => !entry.isSymbolicLink())
    .sort((left, right) => left.name.localeCompare(right.name, 'en-US'))
    .map((entry) => {
      const isDirectory = entry.isDirectory();
      const name = `${entry.name}${isDirectory ? '/' : ''}`;
      const href = `${urlPath.replace(/\/$/, '')}/${encodeURIComponent(entry.name)}${isDirectory ? '/' : ''}`;
      const escaped = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      return `<li><a href="${href}">${escaped}</a></li>`;
    })
    .join('\n');
  const title = urlPath.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Index of ${title}</title><h1>Index of ${title}</h1><ul>${rows}</ul></html>`;
}

export async function startBuiltSiteServer(siteDirectory: string): Promise<BuiltSiteServer> {
  const root = await realpath(siteDirectory);
  if (!(await stat(root)).isDirectory()) throw new Error(`Built site is not a directory: ${root}`);

  const sockets = new Set<Socket>();
  const activeStreams = new Set<ReadStream>();
  let closing = false;
  let closePromise: Promise<void> | undefined;

  async function serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    setCommonHeaders(response);
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS') {
      empty(response, 405, { allow: 'GET, HEAD, OPTIONS' });
      return;
    }
    if (request.method === 'OPTIONS') {
      empty(response, 204);
      return;
    }
    if (closing) {
      empty(response, 503);
      return;
    }

    const pathname = decodePath(request.url);
    if (pathname === null) {
      empty(response, 400);
      return;
    }
    const candidate = resolve(root, `.${pathname}`);
    if (!within(root, candidate)) {
      empty(response, 403);
      return;
    }

    try {
      let filePath = await realpath(candidate);
      if (!within(root, filePath)) {
        empty(response, 403);
        return;
      }
      let fileInfo = await stat(filePath);
      if (fileInfo.isDirectory()) {
        const indexCandidate = resolve(filePath, 'index.html');
        try {
          const indexPath = await realpath(indexCandidate);
          if (!within(root, indexPath)) {
            empty(response, 403);
            return;
          }
          const indexInfo = await stat(indexPath);
          if (indexInfo.isFile()) {
            filePath = indexPath;
            fileInfo = indexInfo;
          } else {
            const html = await directoryListing(filePath, pathname);
            response.writeHead(200, {
              'content-type': 'text/html; charset=utf-8',
              'content-length': String(Buffer.byteLength(html)),
            });
            response.end(request.method === 'HEAD' ? undefined : html);
            return;
          }
        } catch {
          const html = await directoryListing(filePath, pathname);
          response.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'content-length': String(Buffer.byteLength(html)),
          });
          response.end(request.method === 'HEAD' ? undefined : html);
          return;
        }
      }
      if (!fileInfo.isFile()) {
        empty(response, 404);
        return;
      }

      const size = fileInfo.size;
      const rangeHeader = request.headers.range;
      let start = 0;
      let end = size - 1;
      let status = 200;
      if (rangeHeader !== undefined) {
        const range = parseSingleRange(rangeHeader, size);
        if (range === null) {
          empty(response, 416, { 'content-range': `bytes */${String(size)}` });
          return;
        }
        ({ start, end } = range);
        status = 206;
      }
      const length = size === 0 ? 0 : end - start + 1;
      response.statusCode = status;
      response.setHeader('content-type', contentType(filePath));
      response.setHeader('content-length', String(length));
      if (status === 206) {
        response.setHeader(
          'content-range',
          `bytes ${String(start)}-${String(end)}/${String(size)}`,
        );
      }
      if (request.method === 'HEAD' || length === 0) {
        response.end();
        return;
      }

      const stream = createReadStream(filePath, { start, end });
      activeStreams.add(stream);
      stream.once('close', () => activeStreams.delete(stream));
      stream.once('error', () => {
        if (!response.headersSent) empty(response, 500);
        else response.destroy();
      });
      stream.pipe(response);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      empty(response, code === 'ENOENT' || code === 'ENOTDIR' ? 404 : 500);
    }
  }

  const server: Server = createServer((request, response) => {
    void serve(request, response).catch(() => {
      empty(response, 500);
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
  if (address === null || typeof address === 'string')
    throw new Error('Static service did not bind');

  return {
    baseUrl: `http://127.0.0.1:${String(address.port)}`,
    close() {
      if (closePromise !== undefined) return closePromise;
      closing = true;
      for (const stream of activeStreams) stream.destroy();
      for (const socket of sockets) socket.destroy();
      closePromise = new Promise<void>((resolveClose, rejectClose) => {
        server.close((error) => {
          if (error) rejectClose(error);
          else resolveClose();
        });
        server.closeAllConnections();
      });
      return closePromise;
    },
  };
}
