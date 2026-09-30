import { describe, expect, it } from "vitest";
import { MISSING_PATH, smokeTest, type FetchedResponse, type Fetcher } from "./smoke.js";

function response(status: number, headers: Record<string, string> = {}): FetchedResponse {
  const lower = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return { status, headers: { get: (name: string) => lower.get(name.toLowerCase()) ?? null } };
}

const html = { "content-type": "text/html; charset=utf-8" };
const noWait = () => Promise.resolve();

function site(routes: Record<string, FetchedResponse | Error>): Fetcher {
  return (url: string) => {
    const route = routes[new URL(url).pathname];
    if (route instanceof Error) return Promise.reject(route);
    return Promise.resolve(route ?? response(404));
  };
}

const base = {
  baseUrl: "https://abc-demo.yeton.workers.dev",
  pages: ["/", "/specs/a/"],
  files: ["/robots.txt"],
  wait: noWait,
};

describe("smoke test after publishing", () => {
  it("passes when pages open, a missing page is a 404 and the files are there", async () => {
    const preview = { ...html, "x-robots-tag": "noindex" };
    const fetcher = site({
      "/": response(200, preview),
      "/specs/a/": response(200, preview),
      "/robots.txt": response(200),
    });
    const checks = await smokeTest({ ...base, expectNoindex: true }, fetcher);
    expect(checks.map((check) => check.ok)).toEqual([true, true, true, true]);
    expect(checks[2]?.url).toBe(`https://abc-demo.yeton.workers.dev${MISSING_PATH}`);
  });

  it("catches a temporary address that search engines could index, and an official one that they could not", async () => {
    const fetcher = site({
      "/": response(200, html),
      "/specs/a/": response(200, { ...html, "x-robots-tag": "noindex" }),
    });
    const preview = await smokeTest({ ...base, files: [], expectNoindex: true }, fetcher);
    const official = await smokeTest({ ...base, files: [], expectNoindex: false }, fetcher);
    expect(preview.map((check) => check.ok)).toEqual([false, true, true]);
    expect(official.map((check) => check.ok)).toEqual([true, false, true]);
  });

  it("catches a hosting that answers every address with the home page", async () => {
    const fetcher: Fetcher = () => Promise.resolve(response(200, html));
    const checks = await smokeTest({ ...base, pages: ["/"], files: [], expectNoindex: false }, fetcher);
    expect(checks[1]).toMatchObject({ ok: false });
  });

  it("retries while the new deployment is not answering yet, then reports what went wrong", async () => {
    let calls = 0;
    const flaky: Fetcher = (url) => {
      calls += 1;
      if (new URL(url).pathname === "/" && calls < 3) return Promise.reject(new Error("ECONNRESET"));
      return site({ "/": response(200, html) })(url);
    };
    const checks = await smokeTest({ ...base, pages: ["/"], files: [], expectNoindex: false }, flaky);
    expect(checks[0]).toMatchObject({ ok: true });
    const down = await smokeTest(
      { ...base, pages: ["/"], files: [], expectNoindex: false, attempts: 2 },
      site({ "/": new Error("timeout") }),
    );
    expect(down[0]?.detail).toContain("timeout");
  });

  it("waits for a page that still answers 404 right after publishing, and gives up after the last try", async () => {
    let calls = 0;
    const settling: Fetcher = (url) => {
      calls += 1;
      if (new URL(url).pathname === "/" && calls < 3) return Promise.resolve(response(404));
      return site({ "/": response(200, html) })(url);
    };
    const checks = await smokeTest({ ...base, pages: ["/"], files: [], expectNoindex: false }, settling);
    expect(checks[0]).toMatchObject({ ok: true });
    const gone = await smokeTest(
      { ...base, pages: ["/nope/"], files: [], expectNoindex: false, attempts: 2 },
      site({}),
    );
    expect(gone[0]).toMatchObject({ ok: false });
  });
});
