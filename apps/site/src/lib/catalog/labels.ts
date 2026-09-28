// 选项值在界面上的叫法。以后多语言时，这里换成按语言取翻译。

export const GRINDER_TYPE_LABELS: Record<string, string> = {
  electric: "Electric",
  manual: "Manual",
};

export const BURR_SHAPE_LABELS: Record<string, string> = {
  flat: "Flat burrs",
  conical: "Conical burrs",
};

export const ADJUSTMENT_LABELS: Record<string, string> = {
  stepped: "Stepped",
  stepless: "Stepless",
};

export function labelOf(labels: Record<string, string>, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return labels[value] ?? value;
}
