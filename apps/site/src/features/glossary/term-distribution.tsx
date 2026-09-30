import { displayInline, flagLabel, optionLabel } from "@/lib/catalog/display";
import { histogram } from "@/lib/catalog/filters";
import type { NumericStats } from "@/lib/catalog/glossary";
import { paramName } from "@/lib/catalog/parameters";
import type { Product } from "@/lib/catalog/types";
import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";

const BUCKETS = 12;

function formatValue(i18n: I18n, key: string, value: number): string {
  return displayInline(i18n, key, { kind: "number", value: Math.round(value * 10) / 10 }) ?? String(value);
}

/** 数值参数的同类常见范围（功能 9.3）：一句话写中间一半和中位数，再配一张分布小图。 */
export function NumericDistribution({
  i18n,
  paramKey,
  stats,
  products,
}: {
  i18n: I18n;
  paramKey: string;
  stats: NumericStats;
  products: readonly Product[];
}) {
  const buckets = histogram(products, paramKey, { min: stats.min, max: stats.max }, BUCKETS);
  const peak = Math.max(1, ...buckets);
  const summary = rich(
    i18n,
    "glossary.numericSummary",
    {
      low: formatValue(i18n, paramKey, stats.low),
      high: formatValue(i18n, paramKey, stats.high),
      median: formatValue(i18n, paramKey, stats.median),
    },
    {
      b: (content) => <strong className="font-semibold">{content}</strong>,
    },
  );
  return (
    <div>
      <p className="text-lg">{summary}</p>
      <figure className="mt-6 rounded-xl border border-border bg-card p-5">
        <div aria-hidden="true" className="flex h-32 items-end gap-1">
          {buckets.map((count, index) => (
            <div
              key={index}
              className="flex-1 rounded-t-sm bg-foreground/80"
              style={{ height: count === 0 ? "2px" : `${Math.max(8, (count / peak) * 100)}%` }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-sm text-muted-foreground tabular-nums">
          <span>{formatValue(i18n, paramKey, stats.min)}</span>
          <span>{formatValue(i18n, paramKey, stats.max)}</span>
        </div>
        <figcaption className="mt-3 text-sm text-muted-foreground">
          {i18n.t("glossary.numericCaption", { name: paramName(i18n, paramKey), count: stats.count })}
        </figcaption>
      </figure>
    </div>
  );
}

/** 选项和是非参数的分布：每个值一条横条，写上几款。 */
export function OptionDistribution({
  i18n,
  paramKey,
  shares,
}: {
  i18n: I18n;
  paramKey: string;
  shares: readonly { value: string; count: number }[];
}) {
  const total = shares.reduce((sum, share) => sum + share.count, 0);
  const peak = Math.max(1, ...shares.map((share) => share.count));
  const label = (value: string) =>
    value === "yes" || value === "no" ? flagLabel(i18n, value === "yes") : optionLabel(i18n, paramKey, value);
  return (
    <figure className="rounded-xl border border-border bg-card p-5">
      <ul className="space-y-3">
        {shares.map((share) => (
          <li key={share.value} className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-3">
            <span className="truncate font-medium">{label(share.value)}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-foreground/80"
                style={{ width: `${(share.count / peak) * 100}%` }}
              />
            </span>
            <span className="text-right text-muted-foreground tabular-nums">{share.count}</span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-4 text-sm text-muted-foreground">
        {i18n.t("glossary.optionCaption", { name: paramName(i18n, paramKey), count: total })}
      </figcaption>
    </figure>
  );
}
