import { createHash } from "node:crypto";

// IndexNow（功能 12.4「新页面生成后通知搜索引擎」）：发布到正式域名后，把新增、改动、删掉的网页告诉
// Bing、Yandex 等支持 IndexNow 的搜索引擎（ChatGPT 搜索、Copilot 找网页靠的也是 Bing 的索引）。
// 网站根目录放一个钥匙文件 /<钥匙>.txt 证明网站是我们的；钥匙由正式域名算出来，不用另外保存。
// Google 不收 IndexNow，它按站点地图自己来抓。

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** 一次最多提交的网址数（IndexNow 的上限）。 */
const BATCH_SIZE = 10_000;

export function indexNowKey(origin: string): string {
  return createHash("sha256").update(`wiki-forge indexnow ${origin}`).digest("hex").slice(0, 32);
}

/** 钥匙文件在网站上的路径，例如 /3f2a….txt。 */
export function indexNowKeyPath(origin: string): string {
  return `/${indexNowKey(origin)}.txt`;
}

/** 网址 → 网页内容的摘要；比较两次发布时哪些网页变了。 */
export type PageHashes = Readonly<Record<string, string>>;

export function hashPages(pages: readonly { readonly url: string; readonly html: string }[]): Record<string, string> {
  return Object.fromEntries(pages.map((page) => [page.url, createHash("sha256").update(page.html).digest("hex")]));
}

/** 这次要通知的网址：新增的、内容变了的，以及上次有、这次没了的（告诉搜索引擎它已经删掉）。 */
export function changedUrls(previous: PageHashes, current: PageHashes): string[] {
  const changed = Object.entries(current)
    .filter(([url, hash]) => previous[url] !== hash)
    .map(([url]) => url);
  const removed = Object.keys(previous).filter((url) => !(url in current));
  return [...changed, ...removed].sort();
}

export type IndexNowPoster = (url: string, body: string) => Promise<{ readonly status: number }>;

export interface IndexNowResult {
  readonly submitted: number;
  readonly ok: boolean;
  readonly detail: string;
}

export interface IndexNowRetry {
  /** 回 403（钥匙文件还没被对方看到）时一共试几次。 */
  readonly attempts?: number;
  readonly wait?: (ms: number) => Promise<void>;
}

export async function submitIndexNow(
  origin: string,
  urls: readonly string[],
  post: IndexNowPoster,
  retry: IndexNowRetry = {},
): Promise<IndexNowResult> {
  if (urls.length === 0) return { submitted: 0, ok: true, detail: "没有变化的网页，不用通知" };
  const key = indexNowKey(origin);
  const host = new URL(origin).host;
  const attempts = retry.attempts ?? 4;
  const wait = retry.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let submitted = 0;
  for (let start = 0; start < urls.length; start += BATCH_SIZE) {
    const urlList = urls.slice(start, start + BATCH_SIZE);
    const body = JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList });
    let status = 0;
    // 刚发布时钥匙文件要几秒才传到对方看得到的地方，这时回 403；等一会儿再试。
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        status = (await post(INDEXNOW_ENDPOINT, body)).status;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { submitted, ok: false, detail: `通知失败：${reason}` };
      }
      if (status !== 403 || attempt === attempts) break;
      await wait(10_000 * attempt);
    }
    // 200 已收到；202 已收到、钥匙还在核实（第一次提交常见）。
    if (status !== 200 && status !== 202) {
      return { submitted, ok: false, detail: `通知失败：IndexNow 回了 HTTP ${String(status)}` };
    }
    submitted += urlList.length;
  }
  return { submitted, ok: true, detail: `已通知 ${String(submitted)} 个网址` };
}
