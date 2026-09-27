import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

export function sqliteWasmAssetPlugin(assetsDir: string): Plugin {
  const packageEntry = fileURLToPath(import.meta.resolve('sqlite-wasm-http'));
  const packageRoot = dirname(dirname(packageEntry));
  const sqliteWasm = readFileSync(resolve(packageRoot, 'deps/dist/sqlite3.wasm'));
  const normalizedAssetsDir = assetsDir.replace(/^\/+|\/+$/g, '');
  const fileName = normalizedAssetsDir ? `${normalizedAssetsDir}/sqlite3.wasm` : 'sqlite3.wasm';
  let development = false;

  return {
    name: 'sqlite-wasm-http-wasm-asset',
    enforce: 'pre',
    configResolved(config) {
      development = config.command === 'serve';
    },
    transform(code, id) {
      if (
        !development ||
        id.split('?')[0]?.replaceAll('\\', '/') !== packageEntry.replaceAll('\\', '/')
      ) {
        return null;
      }
      const source = "new Worker(new URL('./sqlite-worker.js', import.meta.url))";
      const replacement =
        "new Worker(new URL('./sqlite-worker.js', import.meta.url), { type: 'module' })";
      return code.includes(source) ? { code: code.replace(source, replacement), map: null } : null;
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName,
        source: sqliteWasm,
      });
    },
  };
}
