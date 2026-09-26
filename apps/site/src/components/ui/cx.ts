/** 合并条件类名；只处理字符串，避免引入额外依赖。 */
export function cx(...values: readonly (string | false | null | undefined)[]): string {
  return values
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .join(' ');
}
