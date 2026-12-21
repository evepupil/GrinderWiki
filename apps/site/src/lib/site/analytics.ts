// Google Analytics 4（GA4）的脚本地址和初始化代码。
// 站点配了正式域名（origin）时，只在正式域名上启用上报；本机开发和 workers.dev 预览网址用 Google 官方的
// ga-disable 开关静默关闭，避免测试流量污染正式统计，同时保留标准标签便于 Google 后台校验。

const GA_ID_PATTERN = /^G-[A-Z0-9]{6,20}$/;

function assertMeasurementId(measurementId: string): void {
  if (!GA_ID_PATTERN.test(measurementId)) {
    throw new Error(`无效的 GA4 衡量 ID：${measurementId}`);
  }
}

export function gaScriptUrl(measurementId: string): string {
  assertMeasurementId(measurementId);
  return `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
}

export function gaInitScript(measurementId: string, origin: string | null): string {
  assertMeasurementId(measurementId);
  const idJson = JSON.stringify(measurementId);
  const disableKey = JSON.stringify(`ga-disable-${measurementId}`);
  const hostGuard =
    origin === null
      ? ""
      : `if(location.hostname!==${JSON.stringify(new URL(origin).hostname)})window[${disableKey}]=true;`;
  return `${hostGuard}window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config",${idJson});`;
}
