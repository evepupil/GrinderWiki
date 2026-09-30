import { isMessageTree, type MessageTree } from "./types.js";

// 译文树的几个小工具：按路径取出要翻的那部分、数有几处、看某个分组在不在。

/** 沿路径走到底取出那一项（一句话、几段话或一整组）；路径中间断了返回 undefined。 */
function valueAt(tree: MessageTree, path: readonly string[]): MessageTree[string] | undefined {
  let node: MessageTree[string] | undefined = tree;
  for (const key of path) {
    if (!isMessageTree(node)) return undefined;
    node = node[key];
  }
  return node;
}

/** 按路径清单从原文里取出这些句子，保持原来的分组和先后顺序。路径在原文里找不到的整条跳过，不留空分组。 */
export function subsetByPaths(tree: MessageTree, paths: readonly (readonly string[])[]): MessageTree {
  const result: MessageTree = {};
  for (const path of paths) {
    const found = valueAt(tree, path);
    const last = path.at(-1);
    if (found === undefined || last === undefined) continue;
    let to: MessageTree = result;
    for (const key of path.slice(0, -1)) {
      const existing = to[key];
      const next: MessageTree = isMessageTree(existing) ? existing : {};
      to[key] = next;
      to = next;
    }
    to[last] = found;
  }
  return result;
}

/** 一句话、几段话算一处，整组的递归数下去。 */
export function countLeaves(tree: MessageTree): number {
  return Object.values(tree).reduce<number>((sum, value) => sum + (isMessageTree(value) ? countLeaves(value) : 1), 0);
}

/** 这条路径在译文树里有没有（组或句子都算）。 */
export function hasPath(tree: MessageTree, path: readonly string[]): boolean {
  return valueAt(tree, path) !== undefined;
}
