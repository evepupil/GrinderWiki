import type { Metadata } from "next";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { ImageStrip } from "@/components/catalog/image-strip";
import { brandHref, brandsOf } from "@/lib/catalog/brands";
import { loadProducts } from "@/lib/catalog/data";

export const metadata: Metadata = {
  title: "Grinder brands",
  description: "Every coffee grinder brand we list, with how many of their grinders we cover.",
  alternates: { canonical: "/brands/" },
};

/** 品牌列表页（页面清单 6，功能 11.1）：按字母排，每个品牌显示在售几款和官网；款数和点进品牌页默认列出的一致。 */
export default function BrandsPage() {
  const brands = brandsOf(loadProducts());
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">Brands</h1>
      <ul className="mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {brands.map((brand) => {
          const listed = brand.products.filter((p) => p.availability === "available").length;
          return (
            <li key={brand.slug}>
              <article className="group relative">
                <ImageStrip products={brand.products} sizes="(min-width: 1280px) 90px, (min-width: 640px) 15vw, 30vw" />
                <div className="mt-3 flex items-center gap-3">
                  <BrandAvatar name={brand.name} className="size-8 text-xs" />
                  <div className="min-w-0">
                    <h2 className="text-[15px] leading-5 font-medium">
                      <a href={brandHref(brand.name)} className="after:absolute after:inset-0 after:rounded-xl">
                        {brand.name}
                      </a>
                    </h2>
                    <p className="truncate text-sm text-muted-foreground">
                      {listed} {listed === 1 ? "grinder" : "grinders"} · {brand.host}
                    </p>
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
