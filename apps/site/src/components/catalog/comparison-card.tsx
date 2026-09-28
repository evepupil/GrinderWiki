import { formatBurr } from "@/lib/catalog/format";
import { compareHref } from "@/lib/catalog/similar";
import { numericSpan, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { ProductTile } from "./product-tile";

/** 热门对比组合（功能 8.9）：两款并排的图块，下面写「A vs B」和磨盘尺寸差别，点开进对比页。 */
export function ComparisonCard({ pair }: { pair: readonly [Product, Product] }) {
  const [a, b] = pair;
  const burrA = numericSpan(a, "burr_diameter");
  const burrB = numericSpan(b, "burr_diameter");
  return (
    <article className="group relative">
      <div className="grid grid-cols-2 gap-0.5 overflow-hidden rounded-xl">
        {[a, b].map((product) => (
          <ProductTile
            key={product.slug}
            image={product.image}
            alt=""
            sizes="(min-width: 1024px) 180px, 45vw"
            className="aspect-square"
            imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
          />
        ))}
      </div>
      <h3 className="mt-3 text-[15px] leading-5 font-medium">
        <a href={compareHref(pair)} className="after:absolute after:inset-0 after:rounded-xl">
          {productName(a)} vs {productName(b)}
        </a>
      </h3>
      {burrA && burrB ? (
        <p className="text-[15px] leading-5 text-muted-foreground tabular-nums">
          {formatBurr(burrA)} vs {formatBurr(burrB)} burrs
        </p>
      ) : null}
    </article>
  );
}
