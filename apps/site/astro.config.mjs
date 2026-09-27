// @ts-check
import { fileURLToPath, pathToFileURL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@astrojs/react';
import { defineConfig } from 'astro/config';
import { sqliteWasmAssetPlugin } from '../../scripts/sqlite-assets.ts';

/**
 * 把环境变量里的目录解析为原生绝对路径。
 * 同时接受 `file://` 地址和 Windows 盘符路径，避免把 `C:` 当成 URL 协议。
 * @param {string} value
 * @returns {string}
 */
function resolveDirectory(value) {
  const url = value.startsWith('file:') ? new URL(value) : pathToFileURL(value);
  return fileURLToPath(url);
}

// 生成准备目录由构建命令通过环境变量传入，只在构建期使用，不进入客户端。
const preparedRoot = process.env['SITE_PREPARED_ROOT'];
const siteOutput = process.env['SITE_OUTPUT'];

export default defineConfig({
  output: 'static',
  integrations: [react()],
  build: {
    format: 'directory',
  },
  ...(preparedRoot ? { publicDir: `${resolveDirectory(preparedRoot)}/public` } : {}),
  ...(siteOutput ? { outDir: resolveDirectory(siteOutput) } : {}),
  vite: {
    optimizeDeps: { exclude: ['sqlite-wasm-http'] },
    plugins: [tailwindcss(), sqliteWasmAssetPlugin('_astro')],
    ssr: {
      external: [
        '@wiki-forge/build',
        '@wiki-forge/build/reader',
        '@wiki-forge/build/content',
        '@wiki-forge/build/seo',
        'better-sqlite3',
        'sharp',
      ],
    },
  },
});
