"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { CompareToggle } from "@/components/catalog/card-actions";
import { ComparisonCard } from "@/components/catalog/comparison-card";
import { ProductCard } from "@/components/catalog/product-card";
import { ProductCarousel } from "@/components/catalog/product-carousel";
import { Switch } from "@/components/ui/switch";
import { summarizeDifferences } from "@/lib/catalog/differences";
import { popularComparisons, suggestionsFor } from "@/lib/catalog/similar";
import { productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { ShareButton } from "@/features/product/share-button";
import { AddProductDialog } from "./add-product-dialog";
import { CompareTable } from "./compare-table";
import { MAX_ITEMS, useCompareItems, useHydrated } from "./use-compare-items";

type PickerState = { mode: "add" } | { mode: "replace"; slug: string } | null;

/**
 * 对比页（页面清单 3）：比哪几款写在网址里，能分享和恢复（功能 8.7）。
 * 顶部是主要差异，下面是并排参数表，再往下是可以一键加入的相近型号。
 */
export function CompareView({ products }: { products: readonly Product[] }) {
  const i18n = useI18n();
  const site = i18n.site;
  const hydrated = useHydrated();
  const { items, add, remove, replace } = useCompareItems(products);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [picker, setPicker] = useState<PickerState>(null);
  const listed = useMemo(() => products.filter((p) => p.availability === "available"), [products]);

  if (!hydrated) return <CompareSkeleton />;

  const title =
    items.length === 0
      ? i18n.t("compare.title")
      : items.length === 1
        ? i18n.t("compare.titleOne", { name: productName(items[0]!) })
        : items.map(productName).join(i18n.t("compare.separator"));
  const differences = summarizeDifferences(i18n, items);
  const suggestions = items.length > 0 ? suggestionsFor(site, items, listed, 10) : [];
  const full = items.length >= MAX_ITEMS;
  const replacing = picker?.mode === "replace" ? items.find((p) => p.slug === picker.slug) : undefined;

  return (
    <>
      <div className="mx-auto max-w-[1168px] px-5 pt-6 md:px-6">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>

        {items.length === 0 ? (
          <EmptyCompare onAdd={() => setPicker({ mode: "add" })} pairs={popularComparisons(site, listed, 6)} />
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button
                type="button"
                onClick={() => setPicker({ mode: "add" })}
                disabled={full}
                className="flex h-10 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-semibold transition hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
                {i18n.t("compare.add")}
              </button>
              {items.length >= 2 ? (
                <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                  <Switch checked={onlyDifferences} onCheckedChange={setOnlyDifferences} />
                  {i18n.t("compare.onlyDifferences")}
                </label>
              ) : null}
              <div className="-mr-3 ml-auto">
                <ShareButton title={title} />
              </div>
            </div>

            {differences.length > 0 ? (
              <section aria-labelledby="differences" className="mt-6 rounded-xl border border-input bg-card p-5 md:p-6">
                <h2 id="differences" className="font-semibold">
                  {i18n.t("compare.keyDifferences")}
                </h2>
                <ul className="mt-3 space-y-2">
                  {differences.map((line) => (
                    <li key={line} className="flex gap-3">
                      <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground" />
                      <span className="tabular-nums">{line}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="mt-6">
              <CompareTable
                items={items}
                onlyDifferences={onlyDifferences}
                onAdd={() => setPicker({ mode: "add" })}
                onRemove={remove}
                onReplace={(slug) => setPicker({ mode: "replace", slug })}
              />
            </div>
          </>
        )}
      </div>

      <div className="pb-24">
        {suggestions.length > 0 ? (
          <ProductCarousel
            title={i18n.t(items.length === 1 ? "compare.similarOne" : "compare.similarMany")}
            items={suggestions}
            getKey={(product) => product.slug}
            renderItem={(product) => (
              <ProductCard
                product={product}
                action={
                  <CompareToggle
                    name={productName(product)}
                    selected={false}
                    disabled={full}
                    onToggle={() => add(product.slug)}
                  />
                }
              />
            )}
          />
        ) : null}
      </div>

      <AddProductDialog
        open={picker !== null}
        onOpenChange={(open) => {
          if (!open) setPicker(null);
        }}
        title={replacing ? i18n.t("compare.replace", { name: productName(replacing) }) : i18n.t("compare.add")}
        products={listed}
        selected={items.map((p) => p.slug)}
        anchor={replacing ?? items[0]}
        onPick={(slug) => (replacing ? replace(replacing.slug, slug) : add(slug))}
      />
    </>
  );
}

/** 空状态（页面清单 3.7）：一句话、添加按钮和热门对比组合当入口。 */
function EmptyCompare({ onAdd, pairs }: { onAdd: () => void; pairs: readonly (readonly [Product, Product])[] }) {
  const i18n = useI18n();
  return (
    <>
      <p className="mt-2 text-muted-foreground">{i18n.t("compare.empty", { max: MAX_ITEMS })}</p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-foreground px-6 font-semibold text-background transition-opacity hover:opacity-90"
      >
        <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
        {i18n.t("compare.add")}
      </button>
      {pairs.length > 0 ? (
        <section aria-labelledby="popular" className="mt-12">
          <h2 id="popular" className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {i18n.t("compare.popular")}
          </h2>
          <div className="mt-4 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map((pair) => (
              <ComparisonCard key={`${pair[0].slug}-${pair[1].slug}`} pair={pair} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** 浏览器接管前的占位：灰色图块，和卡片同一个样子。 */
function CompareSkeleton() {
  return (
    <div aria-hidden="true" className="mx-auto max-w-[1168px] px-5 pt-6 md:px-6">
      <div className="h-8 w-72 max-w-full rounded-lg bg-muted" />
      <div className="mt-8 grid grid-cols-2 gap-5 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
