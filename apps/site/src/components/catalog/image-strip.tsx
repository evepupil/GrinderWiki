import type { Product } from "@/lib/catalog/types";
import { ProductTile } from "./product-tile";

/**
 * 几款产品的图并排拼成一块，用在品牌卡片和排行卡片上。
 * 整块固定 9:4（正好三张 3:4 并排）；不足三款时几张平分宽度，同一排卡片高度一致。
 */
export function ImageStrip({ products, sizes }: { products: readonly Product[]; sizes: string }) {
  const shown = products.slice(0, 3);
  return (
    <div
      className="grid aspect-[9/4] overflow-hidden rounded-xl"
      style={{ gridTemplateColumns: `repeat(${Math.max(1, shown.length)}, minmax(0, 1fr))`, gap: "2px" }}
    >
      {shown.map((product) => (
        <ProductTile
          key={product.slug}
          image={product.image}
          alt=""
          sizes={sizes}
          // 只有一款时图块是宽幅，不透明照片铺满会被裁掉太多，改成完整居中显示。
          fit={shown.length === 1 ? "contain" : "card"}
          className="h-full"
          imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
        />
      ))}
    </div>
  );
}
