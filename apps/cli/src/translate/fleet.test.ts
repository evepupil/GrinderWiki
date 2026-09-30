import { describe, expect, it } from "vitest";
import { createFleet, isRunning, parseFleetList, parseWorkerId, reportExcerpt } from "./fleet.js";
import { argAfter, fakeRunner } from "./test-support.js";

const PS = [
  "编号    状态                  角色  池      时长      标题                                  最近活动",
  "wah55k  工作中                收集  luna    14分36秒  摸底：手摇磨豆机专门品牌 A（换池重…   read · C:/code/x.txt",
  "wsjqbe  已完成                收集  glmf    12分15秒  摸底：手摇磨豆机专门品牌 B            bash · node check.cjs",
  "wp2qvf  失败                  收集  glmf    7分14秒   摸底：库里没有的",
].join("\n");

describe("reading fleet output", () => {
  it("reads the worker list and skips the header", () => {
    const rows = parseFleetList(PS);
    expect(rows.map((row) => row.id)).toEqual(["wah55k", "wsjqbe", "wp2qvf"]);
    expect(rows[0]).toMatchObject({ status: "工作中", role: "收集", pool: "luna", duration: "14分36秒" });
    expect(rows[2]?.title).toBe("摸底：库里没有的");
  });

  it("knows which statuses are still running", () => {
    expect(["工作中", "排队中", "启动中（第 2 次）"].every(isRunning)).toBe(true);
    expect(["已完成", "失败", "已取消"].some(isRunning)).toBe(false);
  });

  it("finds the worker id in the dispatch output", () => {
    expect(parseWorkerId("wabc12\n已排队，池 luna")).toBe("wabc12");
    expect(parseWorkerId("用法错误")).toBeUndefined();
  });

  it("pulls one section out of the latest report, squeezed into one line", () => {
    const show = ["最新回报：", "【SUMMARY】", "翻完了  三路里的", "第一路", "【BLOCKED】", "无"].join("\n");
    expect(reportExcerpt(show, "SUMMARY")).toBe("翻完了 三路里的 第一路");
    expect(reportExcerpt(show, "BLOCKED")).toBe("无");
    expect(reportExcerpt(show, "FILES")).toBe("");
    expect(reportExcerpt(`最新回报：\n【SUMMARY】\n${"字".repeat(400)}`, "SUMMARY", 10)).toBe(`${"字".repeat(10)}…`);
  });
});

describe("createFleet", () => {
  it("builds the dispatch command with role, title, timeout, pool and brief file", () => {
    const { run, calls } = fakeRunner(() => ({ ok: true, output: "wxy789\n已排队" }));
    const fleet = createFleet("C:/proj", run);
    const result = fleet.dispatch({
      role: "worker",
      title: '翻译："站点文字"',
      timeoutMinutes: 40,
      pool: "luna",
      promptFile: "C:/proj/.fleet/brief.md",
    });
    expect(result.id).toBe("wxy789");
    const call = calls[0];
    expect(call?.command).toBe("fleet");
    expect(call?.args.slice(0, 2)).toEqual(["run", "--role"]);
    // 标题里的英文双引号换成中文引号，命令行才不会被截断。
    expect(argAfter(call?.args ?? [], "--title")).toBe("翻译：”站点文字”");
    expect(argAfter(call?.args ?? [], "--pool")).toBe("luna");
    expect(argAfter(call?.args ?? [], "--timeout")).toBe("40");
    expect(argAfter(call?.args ?? [], "--prompt-file")).toBe("C:/proj/.fleet/brief.md");
  });

  it("leaves the pool out when none is named, and sends follow-ups to the same worker", () => {
    const { run, calls } = fakeRunner(() => ({ ok: true, output: "" }));
    const fleet = createFleet("C:/proj", run);
    fleet.dispatch({ role: "reviewer", title: "复核", timeoutMinutes: 30, pool: undefined, promptFile: "b.md" });
    expect(calls[0]?.args).not.toContain("--pool");
    fleet.send("wxy789", "fix.md", 20);
    expect(calls[1]?.args).toEqual(["send", "wxy789", "--timeout", "20", "--prompt-file", "fix.md"]);
    fleet.wait(["wa0001", "wa0002"], 60);
    expect(calls[2]?.args).toEqual(["wait", "wa0001", "wa0002", "--any", "--timeout", "60"]);
  });
});
