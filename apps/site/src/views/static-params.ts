/**
 * 带参数的页面（产品、品牌、国家、排行、术语）在静态导出时至少要生成一个网址；数据少的站可能一个都没有
 * （刚开站还没收到产品、国家页要至少三款在售），这时整站构建会失败。没有时生成一个占位网址：
 * 页面找不到对应的内容会显示 404，站点地图和站内链接都不会指向它。
 */
export const PLACEHOLDER_SLUG = "_";

export function slugParams(slugs: readonly string[]): { slug: string }[] {
  return (slugs.length > 0 ? slugs : [PLACEHOLDER_SLUG]).map((slug) => ({ slug }));
}
