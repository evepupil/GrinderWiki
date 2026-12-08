// 文字属于哪种书写系统：网站默认语言是英语这类用拉丁字母的语言时，参数值和图片说明不能写成中文、日文；
// 引用是来源网页的原话，日文、中文页面照原样收，但英文原话里夹着汉字多半是收集时加的批注。

const EAST_ASIAN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff66-\uff9f]/;
const KANA = /[\u3040-\u30ff]/;
const HAN = /[\u3400-\u9fff]/g;
const LATIN = /[A-Za-z]/g;
const FULL_WIDTH_MARKS = /[（）；：，]/;
// 从开头起没有汉字、先出现一个完整的英文单词，再跟着装了汉字的全角括号，例如「Weight 5 kg（官网规格表）」。
// 中文、日文页面的原话以汉字开头，数字、单位、缩写后面跟括号（「￥5,000（税抜）」「TPE（热塑性弹性体）」）都不算。
const ENGLISH_THEN_NOTE = /^[^\u3400-\u9fff]*[A-Za-z]{3,}[^（\u3400-\u9fff]*（[^）]*[\u3400-\u9fff][^）]*）/;

/** 默认语言本身就用汉字、假名或韩文写的语言。 */
const EAST_ASIAN_LANGUAGES = new Set(["ja", "zh", "ko"]);

export function hasEastAsianText(text: string): boolean {
  return EAST_ASIAN.test(text);
}

/** 这种默认语言下，参数值和图片说明里能不能出现中文、日文、韩文。 */
export function allowsEastAsianText(defaultLocale: string): boolean {
  return EAST_ASIAN_LANGUAGES.has(defaultLocale.split("-")[0] ?? defaultLocale);
}

/**
 * 引用像不像夹了批注：以拉丁字母为主的原话里出现汉字或全角括号、分号（日文假名开头的原话不算）。
 * 旧版收集时常在英文原话后面用全角括号补一句中文说明，例如「Weight 5 kg（官网规格表）」。
 */
export function looksAnnotated(excerpt: string): boolean {
  if (KANA.test(excerpt)) return false;
  const han = (excerpt.match(HAN) ?? []).length;
  const latin = (excerpt.match(LATIN) ?? []).length;
  if (han === 0) return latin > 0 && FULL_WIDTH_MARKS.test(excerpt);
  // 英文后面跟着全角括号里的中文，例如「Weight 5 kg（官网规格表）」。
  if (ENGLISH_THEN_NOTE.test(excerpt)) return true;
  // 以英文为主的原话里夹着几个汉字；中文页面的原话（汉字多、只夹着型号字母）不算。
  return latin >= 3 && latin >= han * 2;
}
