import { describe, expect, it } from "vitest";
import { testSite } from "@/lib/site/test-site";
import { directoryTabs, OTHER_TAB, type DirectoryTab } from "./directory";
import { choice, flag, makeProduct } from "./test-fixtures";

const electric = (slug: string, brand: string, model: string, scale = false) =>
  makeProduct({
    slug,
    brand,
    model,
    specs: { grinder_type: choice("electric"), ...(scale ? { scale_dosing: flag(true) } : {}) },
  });
const manual = (slug: string, brand: string, model: string) =>
  makeProduct({ slug, brand, model, specs: { grinder_type: choice("manual") } });
const slugs = (tab: DirectoryTab | undefined) => tab?.products.map((product) => product.slug);

describe("home directory", () => {
  it("has one tab per home section, sorted by name with numbers in order; a product can sit in two tabs", () => {
    const products = [
      electric("g10", "Acme", "Grinder 10", true),
      electric("encore", "Baratza", "Encore", true),
      electric("g9", "Acme", "Grinder 9", true),
      manual("c40", "Comandante", "C40"),
      manual("j", "1Zpresso", "J"),
      manual("skerton", "Hario", "Skerton"),
    ];
    const tabs = directoryTabs(testSite, products, "en-US");
    expect(tabs.map((tab) => tab.id)).toEqual(["electric", "manual", "scale"]);
    expect(slugs(tabs[0])).toEqual(["g9", "g10", "encore"]);
    expect(slugs(tabs[1])).toEqual(["j", "c40", "skerton"]);
    expect(slugs(tabs[2])).toEqual(["g9", "g10", "encore"]);
  });

  it("puts products no home section covers in a last tab and skips sections with too few products", () => {
    const products = [
      electric("a", "Acme", "A", true),
      electric("b", "Acme", "B"),
      electric("c", "Acme", "C"),
      manual("mini", "Hario", "Mini"),
      makeProduct({ slug: "mystery", brand: "Zed", model: "Unknown" }),
    ];
    const tabs = directoryTabs(testSite, products, "en-US");
    expect(tabs.map((tab) => tab.id)).toEqual(["electric", OTHER_TAB]);
    expect(slugs(tabs[1])).toEqual(["mini", "mystery"]);
  });
});
