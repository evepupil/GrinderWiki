import { describe, expect, it } from "vitest";
import {
  changedUrls,
  hashPages,
  indexNowKey,
  indexNowKeyPath,
  submitIndexNow,
  type IndexNowPoster,
} from "./indexnow.js";

const ORIGIN = "https://example.com";

describe("IndexNow", () => {
  it("derives a stable key from the official origin, in the format IndexNow accepts", () => {
    expect(indexNowKey(ORIGIN)).toBe(indexNowKey(ORIGIN));
    expect(indexNowKey(ORIGIN)).toMatch(/^[a-f0-9]{32}$/);
    expect(indexNowKey("https://other.com")).not.toBe(indexNowKey(ORIGIN));
    expect(indexNowKeyPath(ORIGIN)).toBe(`/${indexNowKey(ORIGIN)}.txt`);
  });

  it("notifies new, changed and removed pages, and skips unchanged ones", () => {
    const before = hashPages([
      { url: `${ORIGIN}/a/`, html: "A" },
      { url: `${ORIGIN}/b/`, html: "B" },
      { url: `${ORIGIN}/gone/`, html: "G" },
    ]);
    const after = hashPages([
      { url: `${ORIGIN}/a/`, html: "A" },
      { url: `${ORIGIN}/b/`, html: "B2" },
      { url: `${ORIGIN}/new/`, html: "N" },
    ]);
    expect(changedUrls(before, after)).toEqual([`${ORIGIN}/b/`, `${ORIGIN}/gone/`, `${ORIGIN}/new/`]);
    expect(changedUrls(after, after)).toEqual([]);
  });

  it("posts the host, key, key location and pages, accepting 200 and 202", async () => {
    const bodies: unknown[] = [];
    const post: IndexNowPoster = (_url, body) => {
      bodies.push(JSON.parse(body));
      return Promise.resolve({ status: 202 });
    };
    const result = await submitIndexNow(ORIGIN, [`${ORIGIN}/a/`], post);
    expect(result).toMatchObject({ ok: true, submitted: 1 });
    expect(bodies[0]).toEqual({
      host: "example.com",
      key: indexNowKey(ORIGIN),
      keyLocation: `${ORIGIN}/${indexNowKey(ORIGIN)}.txt`,
      urlList: [`${ORIGIN}/a/`],
    });
  });

  it("reports a refusal or a network error instead of pretending it worked", async () => {
    const noWait = { wait: () => Promise.resolve() };
    const refused = await submitIndexNow(ORIGIN, [`${ORIGIN}/a/`], () => Promise.resolve({ status: 403 }), noWait);
    const offline = await submitIndexNow(ORIGIN, [`${ORIGIN}/a/`], () => Promise.reject(new Error("offline")), noWait);
    expect(refused).toMatchObject({ ok: false, submitted: 0 });
    expect(offline.detail).toContain("offline");
    expect(await submitIndexNow(ORIGIN, [], () => Promise.reject(new Error("unused")))).toMatchObject({ ok: true });
  });

  it("waits and tries again while the key file is not visible to IndexNow yet", async () => {
    let calls = 0;
    const waits: number[] = [];
    const post: IndexNowPoster = () => Promise.resolve({ status: ++calls < 3 ? 403 : 200 });
    const result = await submitIndexNow(ORIGIN, [`${ORIGIN}/a/`], post, {
      wait: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    expect(result).toMatchObject({ ok: true, submitted: 1 });
    expect(waits).toEqual([10_000, 20_000]);
  });
});
