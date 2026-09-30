/** 网址片段：小写，去掉重音，其余符号换成连字符，例如 Burr size → burr-size、Café → cafe。 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
