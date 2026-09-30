/** 能被搜到的最少信息：品牌、型号和别名。顶栏只拿这几项，不带全部参数。 */
export interface Searchable {
  brand: string;
  model: string;
  aliases: readonly string[];
}

/**
 * 搜索用的规范写法：忽略大小写、重音、空格和连字符（功能 9.3）。
 * 只留字母和数字，各种文字都算字母，日文、中文型号名也搜得到。
 */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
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

/**
 * 编辑距离：query 最少改几个字母，能对上 text 里的某一段（text 前后多出来的字不算）。
 * 相邻两个字母写反算改一次，例如 nihce 和 niche。
 */
function substringDistance(query: string, text: string): number {
  let before = new Array<number>(text.length + 1).fill(0);
  let previous = new Array<number>(text.length + 1).fill(0);
  for (let i = 1; i <= query.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= text.length; j += 1) {
      const cost = query[i - 1] === text[j - 1] ? 0 : 1;
      let best = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && query[i - 1] === text[j - 2] && query[i - 2] === text[j - 1]) {
        best = Math.min(best, (before[j - 2] ?? 0) + 1);
      }
      current[j] = best;
    }
    before = previous;
    previous = current;
  }
  return Math.min(...previous);
}

/** 拼错时最多允许改几个字母：词越长允许越多。 */
function allowedEdits(length: number): number {
  return length <= 5 ? 1 : length <= 9 ? 2 : 3;
}

/** 太短的词拼错了也猜不准，不给建议。 */
const MIN_FUZZY_LENGTH = 4;

interface CloseMatch<T> {
  item: T;
  distance: number;
  /** 品牌名本身就对得最好，说明要找的多半是这个品牌。 */
  brandOnly: boolean;
}

function closeMatches<T extends Searchable>(items: readonly T[], query: string): CloseMatch<T>[] {
  const needle = normalizeForSearch(query);
  if (needle.length < MIN_FUZZY_LENGTH) return [];
  const limit = allowedEdits(needle.length);
  return items
    .flatMap((item) => {
      const brand = substringDistance(needle, normalizeForSearch(item.brand));
      const distance = Math.min(brand, ...haystack(item).map((text) => substringDistance(needle, text)));
      return distance <= limit ? [{ item, distance, brandOnly: brand === distance }] : [];
    })
    .sort(
      (a, b) =>
        a.distance - b.distance || a.item.brand.localeCompare(b.item.brand) || a.item.model.localeCompare(b.item.model),
    );
}

/** 搜不到时写法最接近的几款（功能 9.5），给顶栏候选用。 */
export function closestMatches<T extends Searchable>(items: readonly T[], query: string, limit = 4): T[] {
  return closeMatches(items, query)
    .slice(0, limit)
    .map((match) => match.item);
}

/**
 * 搜不到时建议换成的搜索词（功能 9.5）：品牌名拼错了就建议品牌名，型号拼错了建议完整型号。
 * 例如 comandate → Comandante，nich zero → Niche Zero。
 */
export function didYouMean(items: readonly Searchable[], query: string, limit = 3): string[] {
  const words: string[] = [];
  for (const match of closeMatches(items, query)) {
    const { brand, model } = match.item;
    const word = match.brandOnly
      ? brand
      : model.toLowerCase().startsWith(brand.toLowerCase())
        ? model
        : `${brand} ${model}`;
    if (!words.includes(word)) words.push(word);
    if (words.length === limit) break;
  }
  return words;
}
