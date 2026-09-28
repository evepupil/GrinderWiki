import { displayInline } from "./display";
import { parameterDef } from "./parameters";
import { booleanValue, enumValue, numericSpan, productName } from "./specs";
import type { Product } from "./types";

/** 由参数生成的一条问答；答案直接给数据，并引用这些参数的来源（功能 10.6）。 */
export interface GeneratedAnswer {
  question: string;
  answer: string;
  keys: string[];
}

const inline = (product: Product, key: string) => displayInline(parameterDef(key)!, product.specs[key]);

/** 只为有数据的参数出题，缺的不问也不猜。 */
export function productQuestions(product: Product): GeneratedAnswer[] {
  const name = productName(product);
  const answers: GeneratedAnswer[] = [];

  const burr = inline(product, "burr_diameter");
  const shape = enumValue(product, "burr_shape");
  if (burr !== null || shape !== undefined) {
    const parts = [burr, shape, "burrs"].filter((part) => part !== null && part !== undefined).join(" ");
    const model = product.specs.burr_model?.kind === "text" ? ` (${product.specs.burr_model.value})` : "";
    answers.push({
      question: `What burrs does the ${name} use?`,
      answer: `${parts[0]!.toUpperCase()}${parts.slice(1)}${model}.`,
      keys: ["burr_diameter", "burr_shape", "burr_model"].filter((key) => product.specs[key] !== undefined),
    });
  }

  const adjustment = enumValue(product, "adjustment");
  if (adjustment !== undefined) {
    const settings = product.specs.settings?.kind === "text" ? product.specs.settings.value : undefined;
    answers.push({
      question: `Is the ${name} stepless?`,
      answer:
        adjustment === "stepless"
          ? "Yes. Grind size adjusts continuously, without fixed steps."
          : `No. It has stepped settings${settings ? `: ${settings}` : ""}.`,
      keys: settings && adjustment !== "stepless" ? ["adjustment", "settings"] : ["adjustment"],
    });
  }

  const weight = inline(product, "weight");
  if (weight !== null) {
    answers.push({ question: `How much does the ${name} weigh?`, answer: `${weight}.`, keys: ["weight"] });
  }

  const capacity = inline(product, "capacity");
  if (capacity !== null) {
    answers.push({
      question: `How many beans does the ${name} hold?`,
      answer: `Up to ${capacity} in the hopper.`,
      keys: ["capacity"],
    });
  }

  const scale = booleanValue(product, "scale_dosing");
  if (scale !== undefined) {
    answers.push({
      question: `Does the ${name} have a built-in scale?`,
      answer: scale ? "Yes. It can dose by weight." : "No.",
      keys: ["scale_dosing"],
    });
  }

  if (numericSpan(product, "grind_speed") !== undefined) {
    answers.push({
      question: `How fast does the ${name} grind?`,
      answer: `${inline(product, "grind_speed")}.`,
      keys: ["grind_speed"],
    });
  }

  return answers;
}
