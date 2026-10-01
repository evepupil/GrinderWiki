import type { ValueState } from "@/lib/catalog/value-status";
import type { I18n } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";

/**
 * 没有值的格子（功能 6.5）：灰字写「未公开」「来源说法不一」或「不适用」；前两种悬停时多一句解释。
 * 用浏览器自带的 title 而不用悬浮卡片：列表表格里这样的格子有几百个。
 */
export function MissingValue({
  i18n,
  state,
  className,
}: {
  i18n: I18n;
  state: Exclude<ValueState, "value">;
  className?: string;
}) {
  const hint =
    state === "notApplicable"
      ? undefined
      : i18n.t(state === "disputed" ? "format.disputedHint" : "format.notPublishedHint");
  return (
    <span title={hint} className={cn("text-muted-foreground", className)}>
      {i18n.t(`format.${state}`)}
    </span>
  );
}
