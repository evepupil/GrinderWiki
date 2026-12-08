import type { StoredProduct } from "@wiki-forge/catalog";

// 发布前看一眼：会随时间变的参数（现在只有标价，美元或日元）的来源是多久以前取的。
// 只提醒，不拦发布：来源太旧，页面上的标价就可能和官方商店对不上。

/** 来源比这更旧（天）就提醒重取。 */
export const STALE_AFTER_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SourceAge {
  /** 参数键。 */
  readonly key: string;
  /** 有这项参数的款数。 */
  readonly products: number;
  /** 各款这项参数最新那个来源里，最早的取页日期（YYYY-MM-DD）。 */
  readonly oldest: string;
  /** 最早那个来源距今几天。 */
  readonly oldestDays: number;
  /** 距今超过 STALE_AFTER_DAYS 天的款数。 */
  readonly stale: number;
}

/** 展示配置里按标价显示的参数（display 是 currency）：这类值会随时间变，要定期重取。 */
export function currencyParameterKeys(display: unknown): string[] {
  if (typeof display !== "object" || display === null) return [];
  const parameters = (display as { parameters?: unknown }).parameters;
  if (typeof parameters !== "object" || parameters === null) return [];
  return Object.entries(parameters as Record<string, unknown>).flatMap(([key, config]) =>
    typeof config === "object" && config !== null && (config as { display?: unknown }).display === "currency"
      ? [key]
      : [],
  );
}

/** 取页日期（YYYY-MM-DD，后面带时间也行）换成当天零点的毫秒数；写坏了返回 null。 */
function dayStart(retrievedAt: string): number | null {
  const time = Date.parse(retrievedAt.slice(0, 10));
  return Number.isNaN(time) ? null : time;
}

/** 这几项参数各自的来源新旧：每款取这项参数最新的那个来源，再看这些来源里最早的是哪天。 */
export function sourceAges(products: readonly StoredProduct[], keys: readonly string[], today: Date): SourceAge[] {
  const todayStart = Date.parse(today.toISOString().slice(0, 10));
  const daysAgo = (day: number): number => Math.round((todayStart - day) / DAY_MS);
  return keys.flatMap((key) => {
    const freshest: number[] = [];
    for (const product of products) {
      const days = (product.facts[key]?.sources ?? [])
        .map((source) => dayStart(source.retrievedAt))
        .filter((day): day is number => day !== null);
      if (days.length > 0) freshest.push(Math.max(...days));
    }
    if (freshest.length === 0) return [];
    const oldest = Math.min(...freshest);
    return [
      {
        key,
        products: freshest.length,
        oldest: new Date(oldest).toISOString().slice(0, 10),
        oldestDays: daysAgo(oldest),
        stale: freshest.filter((day) => daysAgo(day) > STALE_AFTER_DAYS).length,
      },
    ];
  });
}

/** 给人看的几行；有超过期限的就明说发布前建议先重取。 */
export function sourceAgeLines(ages: readonly SourceAge[], labelOf: (key: string) => string): string[] {
  if (ages.length === 0) return [];
  return [
    "会变的参数，来源新旧（发布前看一眼）：",
    ...ages.map((age) => {
      const base = `  ${labelOf(age.key)}：${String(age.products)} 款，来源最早取于 ${age.oldest}（${String(age.oldestDays)} 天前）`;
      return age.stale === 0
        ? base
        : `${base}；超过 ${String(STALE_AFTER_DAYS)} 天的有 ${String(age.stale)} 款，发布前建议先重取一遍，免得和官方商店对不上`;
    }),
  ];
}
