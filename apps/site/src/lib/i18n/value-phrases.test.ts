import { describe, expect, it } from "vitest";
import {
  collectValuePhrases,
  defaultTextDisplay,
  isPhraseDisplay,
  missingCountryCodes,
  missingValuePhrases,
  type PhraseProduct,
} from "./value-phrases";

const products: PhraseProduct[] = [
  {
    specs: {
      burr_material: { kind: "text", value: "Ceramic" },
      body_material: { kind: "text", value: "Metal" },
      handle: { kind: "text", value: "Ceramic" },
      type: { kind: "enum", value: "manual" },
      weight: { kind: "number", value: 500 },
      made_in: { kind: "text", value: "US" },
      manual: { kind: "text", value: "https://example.com/manual.pdf" },
    },
  },
  { specs: { burr_material: { kind: "text", value: "Ceramic" }, body_material: { kind: "text", value: "Wood" } } },
];

// 国家和说明书网址这两个参数不按原话翻译。
const isPhrase = (parameter: string) => parameter !== "made_in" && parameter !== "manual";

describe("value phrases", () => {
  it("lists text values that show as plain text, once each, with how many products use them", () => {
    expect(collectValuePhrases(products, isPhrase)).toEqual([
      { value: "Metal", parameter: "body_material", products: 1 },
      { value: "Wood", parameter: "body_material", products: 1 },
      // 同一句原话用在两个参数里只算一条，参数取字母排最前的；同一款里出现两次也只数一款。
      { value: "Ceramic", parameter: "burr_material", products: 2 },
    ]);
  });

  it("reports the phrases that have no translation yet", () => {
    const phrases = collectValuePhrases(products, isPhrase);
    expect(missingValuePhrases(phrases, { Ceramic: "Keramik", Metal: "" }).map((phrase) => phrase.value)).toEqual([
      "Metal",
      "Wood",
    ]);
    // 译文和原话一样（品牌名、型号这类）也算译过。
    expect(missingValuePhrases(phrases, { Ceramic: "Ceramic", Metal: "Metal", Wood: "Wood" })).toEqual([]);
    expect(missingValuePhrases(phrases, undefined)).toHaveLength(3);
    expect(missingValuePhrases(phrases, ["not", "a", "table"])).toHaveLength(3);
  });

  it("only asks for country spellings in languages that keep their own list", () => {
    expect(missingCountryCodes(["US", "DE"], undefined)).toEqual([]);
    expect(missingCountryCodes(["US", "DE"], {})).toEqual([]);
    expect(missingCountryCodes(["US", "DE", "TW", "DE"], { US: "den USA" })).toEqual(["DE", "TW"]);
  });

  it("decides which text values are translated phrases", () => {
    expect(defaultTextDisplay("country")).toBe("country");
    expect(defaultTextDisplay("url")).toBe("url");
    expect(defaultTextDisplay(undefined)).toBe("text");
    expect(isPhraseDisplay("text")).toBe(true);
    expect(isPhraseDisplay("country")).toBe(false);
    expect(isPhraseDisplay("url")).toBe(false);
  });
});
