import { categoryLabel } from "@/lib/catalog/categories";
import { directoryTabs, OTHER_TAB } from "@/lib/catalog/directory";
import { productHref, productName } from "@/lib/catalog/specs";
import { factLine } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";
import { DirectoryTabs } from "./directory-tabs";
import { SectionHeading } from "./section-heading";

/**
 * 首页最底下的全部产品清单（照 Airbnb 首页底部的链接清单）：标签按首页分组的那几类（用图标条上的短名），
 * 每条两行——产品名，和卡片上的主参数加第二行的第一项（磨豆机是「40 mm · Conical burrs」）。
 * 每款产品在首页都有一条链接，搜索引擎从首页一步就能到全部产品页。
 * 每条的样式写在清单上（见 DirectoryTabs），这里只写最少的标记。
 */
export function ProductDirectory({ i18n, products }: { i18n: I18n; products: readonly Product[] }) {
  const tabs = directoryTabs(i18n.site, products, i18n.locale.tag);
  if (tabs.length === 0) return null;
  const card = i18n.site.display.card;
  const detailIds = [card.headline, ...(card.lines[1]?.slice(0, 1) ?? [])];
  return (
    <section aria-labelledby="product-directory" className="mx-auto max-w-[1168px] px-5 pb-12 md:px-6 md:pt-2 md:pb-14">
      <SectionHeading id="product-directory" title={i18n.t("catalog.directory")} className="mb-2" />
      <DirectoryTabs
        showMore={i18n.t("catalog.showMore")}
        panels={tabs.map((tab) => ({
          id: tab.id,
          label: tab.id === OTHER_TAB ? i18n.t("catalog.directoryOther") : categoryLabel(i18n, tab.id),
          count: tab.products.length,
          items: tab.products.map((product) => (
            <li key={product.slug}>
              <a href={productHref(i18n, product)}>
                <span>{productName(product)}</span>
                <span>{factLine(i18n, product, detailIds, "card", "short")}</span>
              </a>
            </li>
          )),
        }))}
      />
    </section>
  );
}
