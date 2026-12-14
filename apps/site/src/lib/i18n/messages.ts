import type { MessageTree } from "@/lib/site/schema";

// 各语言文字的合并和查找。文字分两层：模板自带的通用界面文字（src/locales/<语言>.json），
// 和站点包里这个站自己的文字（参数名、场景、问答……），站点的同名文字覆盖模板。

export type MessageEntry = MessageTree[string];

function isTree(value: MessageEntry | undefined): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 深合并：排在后面的覆盖前面的；一句话或几段话整条替换。 */
export function mergeMessages(...trees: readonly (MessageTree | undefined)[]): MessageTree {
  const result: Record<string, MessageEntry> = {};
  for (const tree of trees) {
    if (tree === undefined) continue;
    for (const [key, value] of Object.entries(tree)) {
      const current = result[key];
      result[key] = isTree(current) && isTree(value) ? mergeMessages(current, value) : value;
    }
  }
  return result;
}

/** 按路径取一条文字；路径中间断了、或者取到的是一整组时返回 undefined。 */
export function lookupEntry(tree: MessageTree, path: readonly string[]): MessageEntry | undefined {
  let node: MessageEntry | undefined = tree;
  for (const segment of path) {
    if (!isTree(node)) return undefined;
    node = node[segment];
  }
  return node;
}

export function lookupText(tree: MessageTree, path: readonly string[]): string | undefined {
  const entry = lookupEntry(tree, path);
  return typeof entry === "string" ? entry : undefined;
}

/**
 * 只在构建页面时用到的文字：搜索引擎摘要、术语说明、问答、要点、404、关于页、联系页、隐私页、写给 AI 的说明。
 * 浏览器端的界面用不到，送进网页前去掉，减少每页带的数据。
 */
const SERVER_ONLY: readonly (readonly string[])[] = [
  ["meta"],
  ["questions"],
  ["highlights"],
  ["glossary"],
  ["glossaryLinks"],
  ["notFound"],
  ["countries"],
  ["about"],
  ["contact"],
  ["privacy"],
  ["llms"],
];

/** 参数下只在术语页用的两项：术语页标题和「怎么看」的说明。 */
const SERVER_ONLY_PARAM_FIELDS = new Set(["term", "guide"]);

export function clientMessages(tree: MessageTree): MessageTree {
  const result: Record<string, MessageEntry> = {};
  for (const [key, value] of Object.entries(tree)) {
    if (SERVER_ONLY.some((path) => path.length === 1 && path[0] === key)) continue;
    if (key === "params" && isTree(value)) {
      result[key] = Object.fromEntries(
        Object.entries(value).map(([param, fields]) => [
          param,
          isTree(fields)
            ? Object.fromEntries(Object.entries(fields).filter(([field]) => !SERVER_ONLY_PARAM_FIELDS.has(field)))
            : fields,
        ]),
      );
      continue;
    }
    result[key] = value;
  }
  return result;
}
