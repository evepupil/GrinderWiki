import type { z } from "zod";

// 资料检查的出错清单：每条带字段位置和一句中文说明，苦工照着改就行。

export interface InputIssue {
  /** 出错字段，例如 facts.weight.unit；整份文件的问题为空字符串。 */
  readonly path: string;
  readonly message: string;
}

export class InputError extends Error {
  constructor(readonly issues: readonly InputIssue[]) {
    super(issues.map(formatIssue).join("\n"));
    this.name = "InputError";
  }
}

export function formatIssue(issue: InputIssue): string {
  return issue.path === "" ? issue.message : `${issue.path}: ${issue.message}`;
}

export function joinPath(path: readonly PropertyKey[]): string {
  return path.map(String).join(".");
}

/** 把结构检查的报错换成统一的出错清单；未知字段单独说清楚是哪个。 */
export function issuesFromZod(error: z.ZodError, prefix: readonly PropertyKey[] = []): InputIssue[] {
  return error.issues.map((issue) => {
    const path = joinPath([...prefix, ...issue.path]);
    if (issue.code === "unrecognized_keys") {
      return { path, message: `多了不认识的字段：${issue.keys.join("、")}` };
    }
    if (issue.code === "invalid_type" && issue.message.includes("received undefined")) {
      return { path, message: "缺少这个字段" };
    }
    return { path, message: issue.message };
  });
}
