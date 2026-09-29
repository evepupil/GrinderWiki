import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { ImageStrip } from "@/components/catalog/image-strip";
import { brandHref, type BrandInfo } from "@/lib/catalog/brands";

/** 品牌卡片：三连产品图、品牌圆标、品牌名、在售几款和官网；款数和点进品牌页默认列出的一致。 */
export function BrandCard({ brand, headingLevel = "h2" }: { brand: BrandInfo; headingLevel?: "h2" | "h3" }) {
  const listed = brand.products.filter((p) => p.availability === "available").length;
  const Heading = headingLevel;
  return (
    <article className="group relative">
      <ImageStrip products={brand.products} sizes="(min-width: 1280px) 90px, (min-width: 640px) 15vw, 30vw" />
      <div className="mt-3 flex items-center gap-3">
        <BrandAvatar name={brand.name} icon={brand.icon} className="size-8 text-xs" />
        <div className="min-w-0">
          <Heading className="text-[15px] leading-5 font-medium">
            <a href={brandHref(brand.name)} className="after:absolute after:inset-0 after:rounded-xl">
              {brand.name}
            </a>
          </Heading>
          <p className="truncate text-sm text-muted-foreground">
            {listed} {listed === 1 ? "grinder" : "grinders"} · {brand.host}
          </p>
        </div>
      </div>
    </article>
  );
}
