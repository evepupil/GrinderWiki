// 翻译派活工具共用的类型。一种语言的翻译分三路：模板界面文字（ui）、站点文字（site）、数据原话（values）。

export const LANES = ["ui", "site", "values"] as const;
export type Lane = (typeof LANES)[number];

export const LANE_LABELS: Readonly<Record<Lane, string>> = {
  ui: "模板界面文字",
  site: "站点文字",
  values: "数据原话",
};

export function parseLane(text: string): Lane {
  const lane = LANES.find((item) => item === text.trim());
  if (lane === undefined) throw new Error(`翻译的路只有 ${LANES.join("、")}，没有「${text}」`);
  return lane;
}

/** 「ui,site」这样的写法；不写就是三路都要。 */
export function parseLanes(text: string | undefined): readonly Lane[] {
  if (text === undefined) return LANES;
  const lanes = text.split(",").map(parseLane);
  return LANES.filter((lane) => lanes.includes(lane));
}

/** 译文树：分组套分组，末端是一句话（ICU 消息格式）或几段话。和网站的 MessageTree 同一个形状。 */
export interface MessageTree {
  [key: string]: string | readonly string[] | MessageTree;
}

export function isMessageTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 账本里的一条：派出去的一路苦工。kind 是 review 的是复核，lanes 写它复核了哪几路。 */
export interface LaneRecord {
  readonly id: string;
  readonly locale: string;
  readonly kind: Lane | "review";
  readonly lanes: readonly Lane[];
  readonly title: string;
  /** 任务书的位置，相对项目目录。 */
  readonly brief: string;
  readonly at: string;
}

/** 账本里的一条：一次验收（把苦工交的稿并进译文文件）的结果。 */
export interface OutcomeRecord {
  readonly locale: string;
  readonly lane: Lane;
  readonly ok: boolean;
  readonly changed: number;
  readonly stillMissing: number;
  readonly problems: readonly string[];
  readonly at: string;
}

export function isLaneRecord(value: unknown): value is LaneRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    typeof record["locale"] === "string" &&
    (record["kind"] === "review" || LANES.some((lane) => lane === record["kind"])) &&
    Array.isArray(record["lanes"]) &&
    typeof record["title"] === "string" &&
    typeof record["brief"] === "string" &&
    typeof record["at"] === "string"
  );
}

export function isOutcomeRecord(value: unknown): value is OutcomeRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["locale"] === "string" &&
    LANES.some((lane) => lane === record["lane"]) &&
    typeof record["ok"] === "boolean" &&
    typeof record["changed"] === "number" &&
    typeof record["stillMissing"] === "number" &&
    Array.isArray(record["problems"]) &&
    typeof record["at"] === "string"
  );
}
