import { displayInline } from "@/lib/catalog/display";
import { histogram } from "@/lib/catalog/filters";
import type { NumericStats } from "@/lib/catalog/glossary";
import type { ParameterDef } from "@/lib/catalog/parameters";
import type { Product } from "@/lib/catalog/types";

const BUCKETS = 12;

function formatValue(def: ParameterDef, value: number): string {
  return displayInline(def, { kind: "number", value: Math.round(value * 10) / 10 }) ?? String(value);
}

/** 数值参数的同类常见范围（功能 9.3）：一句话写中间一半和中位数，再配一张分布小图。 */
export function NumericDistribution({
  def,
  stats,
  products,
}: {
  def: ParameterDef;
  stats: NumericStats;
  products: readonly Product[];
}) {
  const buckets = histogram(products, def.key, { min: stats.min, max: stats.max }, BUCKETS);
  const peak = Math.max(1, ...buckets);
  return (
    <div>
      <p className="text-lg">
        Most are between <strong className="font-semibold">{formatValue(def, stats.low)}</strong> and{" "}
        <strong className="font-semibold">{formatValue(def, stats.high)}</strong>; the median is{" "}
        <strong className="font-semibold">{formatValue(def, stats.median)}</strong>.
      </p>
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
          <span>{formatValue(def, stats.min)}</span>
          <span>{formatValue(def, stats.max)}</span>
        </div>
        <figcaption className="mt-3 text-sm text-muted-foreground">
          {def.label} of the {stats.count} grinders we list with this spec.
        </figcaption>
      </figure>
    </div>
  );
}

/** 选项和是非参数的分布：每个值一条横条，写上几款。 */
export function OptionDistribution({
  def,
  shares,
}: {
  def: ParameterDef;
  shares: readonly { value: string; count: number }[];
}) {
  const total = shares.reduce((sum, share) => sum + share.count, 0);
  const peak = Math.max(1, ...shares.map((share) => share.count));
  const label = (value: string) =>
    def.optionLabels?.[value] ??
    (value === "yes" ? "Yes" : value === "no" ? "No" : value[0]!.toUpperCase() + value.slice(1));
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
        {def.label} across the {total} grinders we list with this spec.
      </figcaption>
    </figure>
  );
}
