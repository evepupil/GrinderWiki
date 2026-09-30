// 上线后抽查：刚发上去的网址打开几页看看——页面能打开、找不到的网址回 404、给搜索引擎的文件都在，
// 临时网址带「不要收录」、正式域名不带。网络请求由调用方传进来，测试时换成假的。

export interface FetchedResponse {
  readonly status: number;
  readonly headers: { get(name: string): string | null };
}

export type Fetcher = (url: string) => Promise<FetchedResponse>;

export interface SmokeOptions {
  /** 这次发布的网址，例如 https://grinder-wiki.yeton.workers.dev，不带结尾斜杠。 */
  readonly baseUrl: string;
  /** 抽查的网页路径，例如 /、一个产品页；都要能打开并且是网页。 */
  readonly pages: readonly string[];
  /** 抽查的其他文件，例如 /robots.txt、/sitemap.xml。 */
  readonly files: readonly string[];
  /** 临时网址要带「不要收录」的响应头；正式域名不能带。 */
  readonly expectNoindex: boolean;
  /** 刚发布时各地节点几秒内才换上新版本：网络出错、5xx，或者该在的网址回了 404，都重试几次。 */
  readonly attempts?: number;
  readonly wait?: (ms: number) => Promise<void>;
}

export interface SmokeCheck {
  readonly url: string;
  readonly ok: boolean;
  readonly detail: string;
}

/** 一个肯定不存在的网址，用来确认找不到的页面回 404 而不是首页。 */
export const MISSING_PATH = "/__wiki-forge-missing-page__/";

async function fetchWithRetry(
  fetcher: Fetcher,
  url: string,
  options: SmokeOptions,
  expectFound: boolean,
): Promise<FetchedResponse | Error> {
  const attempts = options.attempts ?? 4;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let last: FetchedResponse | Error = new Error("没有发出请求");
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      last = await fetcher(url);
      const notYet = last.status >= 500 || (expectFound && last.status === 404);
      if (!notYet) return last;
    } catch (error) {
      last = error instanceof Error ? error : new Error(String(error));
    }
    if (attempt < attempts) await wait(2000 * attempt);
  }
  return last;
}

function robotsNote(response: FetchedResponse, expectNoindex: boolean): string | undefined {
  const noindex = (response.headers.get("x-robots-tag") ?? "").toLowerCase().includes("noindex");
  if (expectNoindex && !noindex) return "临时网址没有「不要收录」的响应头";
  if (!expectNoindex && noindex) return "正式域名带着「不要收录」的响应头";
  return undefined;
}

export async function smokeTest(options: SmokeOptions, fetcher: Fetcher): Promise<SmokeCheck[]> {
  const checks: SmokeCheck[] = [];
  const check = async (path: string, verify: (response: FetchedResponse) => string | undefined, expectFound = true) => {
    const url = `${options.baseUrl}${path}`;
    const response = await fetchWithRetry(fetcher, url, options, expectFound);
    if (response instanceof Error) {
      checks.push({ url, ok: false, detail: `打不开：${response.message}` });
      return;
    }
    const problem = verify(response);
    checks.push({ url, ok: problem === undefined, detail: problem ?? `HTTP ${String(response.status)}` });
  };

  for (const path of options.pages) {
    await check(path, (response) => {
      if (response.status !== 200) return `应该是 200，实际 ${String(response.status)}`;
      if (!(response.headers.get("content-type") ?? "").includes("text/html")) return "返回的不是网页";
      return robotsNote(response, options.expectNoindex);
    });
  }
  await check(
    MISSING_PATH,
    (response) => (response.status === 404 ? undefined : `找不到的网址应该回 404，实际 ${String(response.status)}`),
    false,
  );
  for (const path of options.files) {
    await check(path, (response) =>
      response.status === 200 ? undefined : `应该是 200，实际 ${String(response.status)}`,
    );
  }
  return checks;
}
