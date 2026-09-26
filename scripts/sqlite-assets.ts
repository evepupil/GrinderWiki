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

  return {
    name: 'sqlite-wasm-http-wasm-asset',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName,
        source: sqliteWasm,
      });
    },
  };
}
