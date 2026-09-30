import type { I18n } from "@/lib/i18n/translator";
import { matchesCondition } from "@/lib/site/model";
import { displaySpec } from "./display";
import { productVars } from "./summary";
import type { Product } from "./types";

/** 由参数生成的一条问答；答案直接给数据，并引用这些参数的来源（功能 10.6）。 */
export interface GeneratedAnswer {
  question: string;
  answer: string;
  keys: string[];
}

/**
 * 只为有数据的参数出题，缺的不问也不猜。出哪几道题来自站点包的 questions，
 * 问句和答句写在语言文件的 questions 里，答句按这款产品的参数填空。
 */
export function productQuestions(i18n: I18n, product: Product): GeneratedAnswer[] {
  const site = i18n.site;
  const hasValue = (key: string) => displaySpec(i18n, key, product.specs[key]) !== null;
  const vars = productVars(i18n, product);
  return site.display.questions.flatMap((question) => {
    const required = question.requireAny ?? question.params.slice(0, 1);
    if (!required.some(hasValue)) return [];
    const keys = question.params.filter((key) => {
      if (product.specs[key] === undefined) return false;
      const condition = question.citeOnly?.[key];
      return condition === undefined || matchesCondition(site, product, condition);
    });
    return [
      {
        question: i18n.t(["questions", question.id, "question"], vars),
        answer: i18n.t(["questions", question.id, "answer"], vars),
        keys,
      },
    ];
  });
}
