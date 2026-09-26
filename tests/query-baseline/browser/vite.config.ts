import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const browserRoot = dirname(fileURLToPath(import.meta.url));
const packageEntry = fileURLToPath(import.meta.resolve('sqlite-wasm-http'));
const packageRoot = dirname(dirname(packageEntry));
const sqliteWasm = readFileSync(resolve(packageRoot, 'deps/dist/sqlite3.wasm'));

function copySqliteWasm(): Plugin {
  return {
    name: 'copy-sqlite-wasm-http-wasm',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'assets/sqlite3.wasm',
        source: sqliteWasm,
      });
    },
  };
}

export default defineConfig({
  root: browserRoot,
  base: './',
  publicDir: false,
  plugins: [copySqliteWasm()],
  build: {
    outDir: resolve(browserRoot, '../../../artifacts/query-baseline/browser'),
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      input: resolve(browserRoot, 'index.html'),
    },
  },
});
