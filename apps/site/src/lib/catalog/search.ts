/** 能被搜到的最少信息：品牌、型号和别名。顶栏只拿这几项，不带全部参数。 */
export interface Searchable {
  brand: string;
  model: string;
  aliases: readonly string[];
}

/** 搜索用的规范写法：忽略大小写、重音、空格和连字符（功能 9.3）。 */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function haystack(item: Searchable): string[] {
  return [`${item.brand}${item.model}`, item.model, item.brand, ...item.aliases].map(normalizeForSearch);
}

export function matchesQuery(item: Searchable, query: string): boolean {
  const needle = normalizeForSearch(query);
  if (needle === "") return true;
  return haystack(item).some((text) => text.includes(needle));
}

/** 边打边出的候选（功能 9.2）：开头就对上的排前面，其次是中间对上的。 */
export function suggest<T extends Searchable>(items: readonly T[], query: string, limit = 6): T[] {
  const needle = normalizeForSearch(query);
  if (needle === "") return [];
  const scored = items.flatMap((item) => {
    const texts = haystack(item);
    if (texts.some((t) => t.startsWith(needle))) return [{ item, score: 0 }];
    if (texts.some((t) => t.includes(needle))) return [{ item, score: 1 }];
    return [];
  });
  scored.sort(
    (a, b) => a.score - b.score || a.item.brand.localeCompare(b.item.brand) || a.item.model.localeCompare(b.item.model),
  );
  return scored.slice(0, limit).map((entry) => entry.item);
}
