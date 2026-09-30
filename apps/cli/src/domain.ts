import { resolveNs } from "node:dns/promises";

// 正式域名接入 Cloudflare 了没有：看域名的 DNS 服务器是不是 Cloudflare 的（在 Cloudflare 买的域名就是）。
// 接入了，发布时就把域名绑到 Worker 上；还没买、或还在别家管着时，只发到临时网址。

export function isCloudflareNameserver(nameserver: string): boolean {
  return nameserver.toLowerCase().replace(/\.$/, "").endsWith(".ns.cloudflare.com");
}

export async function domainOnCloudflare(origin: string): Promise<boolean> {
  try {
    const nameservers = await resolveNs(new URL(origin).hostname);
    return nameservers.length > 0 && nameservers.every(isCloudflareNameserver);
  } catch {
    return false;
  }
}
