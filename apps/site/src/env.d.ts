/// <reference types="astro/client" />

// 环境变量类型：M0 尚无自定义变量，保留入口供 M1 起按站点配置补充。
interface ImportMetaEnv {
  readonly PUBLIC_SITE_NAME?: string;
  readonly PUBLIC_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
