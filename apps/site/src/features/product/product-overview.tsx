import { checkedSentence, productOverview } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";

/**
 * 产品页的一段介绍（GEO）：一两句完整的事实句，AI 回答问题时能直接摘；下面一行灰字写数据哪天、对照几个来源核对过。
 * 位置照 Airbnb 房源页要点下面的那段介绍文字。
 */
export function ProductOverview({ i18n, product }: { i18n: I18n; product: Product }) {
  const checked = checkedSentence(i18n, product);
  return (
    <div>
      <p className="leading-relaxed">{productOverview(i18n, product)}</p>
      {checked === null ? null : <p className="mt-3 text-sm text-muted-foreground">{checked}</p>}
    </div>
  );
}
