// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

// M0 只建立可构建的空站点工程；正式页面与 C 方向主题在 M1 实现。
export default defineConfig({
  output: 'static',
  integrations: [react()],
  build: {
    format: 'directory',
  },
});
