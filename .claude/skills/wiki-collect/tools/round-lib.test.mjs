import { describe, expect, it } from "vitest";
import {
  checkVerdicts,
  chunk,
  isRunning,
  laneForSlug,
  parseFleetList,
  passedCheck,
  pendingReviews,
  readBrief,
  reportExcerpt,
} from "./round-lib.mjs";

const productBrief = [
  "# 任务书：收一款（Kiyomi Hamono Gyuto 210）",
  "",
  "## 范围",
  "",
  "- 只写这个文件夹：`C:\\code\\knives\\sites\\example\\inbox\\products\\kiyomi-hamono\\kiyomi-gyuto-210\\`。",
].join("\n");

const reviewBriefText = [
  "# 任务书：复核（example 第 2 批）",
  "",
  "只读，不改任何文件。要查的资料（每款一行）：",
  "- C:\\code\\knives\\sites\\example\\inbox\\products\\kiyomi-hamono\\kiyomi-gyuto-210\\product.json",
  "- /home/me/knives/sites/example/inbox/products/klingenwerk/klingenwerk-classic-chef-20/product.json",
].join("\n");

describe("readBrief", () => {
  it("reads a product brief: board title, worker role, time limit and where the file will be", () => {
    expect(readBrief(productBrief, "example")).toEqual({
      kind: "product",
      title: "收数据：Kiyomi Hamono Gyuto 210",
      role: "collector",
      timeout: 60,
      slug: "kiyomi-gyuto-210",
      file: "sites/example/inbox/products/kiyomi-hamono/kiyomi-gyuto-210/product.json",
    });
  });

  it("lists the products a review brief covers, whatever the path separator", () => {
    expect(readBrief(reviewBriefText, "example")).toEqual({
      kind: "review",
      title: "复核：example 第 2 批",
      role: "reviewer",
      timeout: 40,
      slugs: ["kiyomi-gyuto-210", "klingenwerk-classic-chef-20"],
    });
  });

  it("refuses briefs it does not recognise", () => {
    expect(() => readBrief("# 随便写的说明", "example")).toThrow("不像是 wiki-collect");
    expect(() => readBrief("# 任务书：翻译（德语）", "example")).toThrow("不认识的任务书种类：翻译");
    expect(() => readBrief("# 任务书：收一款（A B）\n没写文件夹", "example")).toThrow("找不到资料文件夹");
  });
});

describe("parseFleetList", () => {
  it("reads rows with statuses and titles that contain spaces, and skips the header", () => {
    const output = [
      "编号    状态                  角色  池      时长      标题                                  最近活动",
      "wq6vxp  工作中                评审  glmf    29分54秒  复核：example 第 1 批                 bash · cd C:/code",
      "wrwkan  已完成（自评不通过）  实现  luna    3分19秒   收数据：Kiyomi Hamono Gyuto 210       -",
      "w8ab29  排队中（第1位）       实现  luna    0秒       列型号：Klingenwerk                   -",
      "",
    ].join("\n");
    const rows = parseFleetList(output);
    expect(rows.map((row) => [row.id, row.status, row.duration, row.title])).toEqual([
      ["wq6vxp", "工作中", "29分54秒", "复核：example 第 1 批"],
      ["wrwkan", "已完成（自评不通过）", "3分19秒", "收数据：Kiyomi Hamono Gyuto 210"],
      ["w8ab29", "排队中（第1位）", "0秒", "列型号：Klingenwerk"],
    ]);
    expect(rows.map((row) => isRunning(row.status))).toEqual([true, false, true]);
    expect(isRunning("失败")).toBe(false);
  });
});

describe("bookkeeping", () => {
  const lanes = [
    { id: "wa0001", kind: "product", slug: "a" },
    { id: "wb0002", kind: "product", slug: "b" },
    { id: "wa0003", kind: "product", slug: "a" },
    { id: "wr0004", kind: "review", slugs: ["b"] },
  ];

  it("finds the latest worker that collected a product", () => {
    expect(laneForSlug(lanes, "a")?.id).toBe("wa0003");
    expect(laneForSlug(lanes, "z")).toBeUndefined();
  });

  it("keeps products waiting for review once, with their latest file, until a review covers them", () => {
    const queue = [
      { slug: "a", file: "old/a.json" },
      { slug: "b", file: "b.json" },
      { slug: "c", file: "c.json" },
      { slug: "a", file: "new/a.json" },
    ];
    expect(pendingReviews(queue, lanes)).toEqual([
      { slug: "a", file: "new/a.json" },
      { slug: "c", file: "c.json" },
    ]);
  });

  it("splits a list into batches", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(() => chunk([1], 0)).toThrow("正整数");
  });
});

describe("reading command output", () => {
  it("pulls one section out of a worker's report in either format", () => {
    const bracketed =
      "最新回报：\n【SUMMARY】\n收了 9 个参数、\n2 张图。\n\n【FILES】\nproduct.json\n\n【BLOCKED】\n官网规格页打不开";
    expect(reportExcerpt(bracketed, "SUMMARY")).toBe("收了 9 个参数、 2 张图。");
    expect(reportExcerpt(bracketed, "BLOCKED")).toBe("官网规格页打不开");
    const plain = "最新回报：\nSUMMARY: 已改完。\nFILES:\nx\nSELF_REPORT: pass";
    expect(reportExcerpt(plain, "SUMMARY")).toBe("已改完。");
    expect(reportExcerpt(plain, "BLOCKED")).toBe("");
    expect(reportExcerpt(`最新回报：\nSUMMARY: ${"很长".repeat(200)}`, "SUMMARY", 10)).toBe(`${"很长".repeat(5)}…`);
  });

  it("tells passed files from failed ones in the check output", () => {
    const output = [
      "合格    sites\\example\\inbox\\products\\k\\a\\product.json（产品 a：10 个参数，2 张图）",
      "不合格  sites\\example\\inbox\\products\\k\\b\\product.json",
      "  - facts.weight.unit：要写单位",
      "",
      "共 2 个文件，1 个合格，1 个不合格",
    ].join("\n");
    expect(passedCheck(output)).toBe(true);
    expect(passedCheck("不合格  x\\product.json")).toBe(false);
    expect([...checkVerdicts(output)]).toEqual([
      ["sites/example/inbox/products/k/a/product.json", "合格"],
      ["sites/example/inbox/products/k/b/product.json", "不合格"],
    ]);
  });
});
