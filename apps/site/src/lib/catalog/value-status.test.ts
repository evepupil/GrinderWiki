import { describe, expect, it } from "vitest";
import { testSite as site } from "@/lib/site/test-site";
import { choice, makeProduct, num } from "./test-fixtures";
import { keysInState, valueState } from "./value-status";

const electric = makeProduct({
  slug: "electric",
  specs: { grinder_type: choice("electric"), adjustment: choice("stepped"), weight: num(2000) },
});
const manual = makeProduct({
  slug: "manual",
  specs: { grinder_type: choice("manual"), adjustment: choice("stepless") },
});

describe("valueState", () => {
  it("says a value is present whenever the product has one", () => {
    expect(valueState(site, electric, "weight")).toBe("value");
    expect(valueState(site, manual, "adjustment")).toBe("value");
  });

  it("says not published when the manufacturer's materials leave an applicable parameter out", () => {
    expect(valueState(site, electric, "capacity")).toBe("notPublished");
    expect(valueState(site, electric, "settings")).toBe("notPublished");
    expect(valueState(site, manual, "weight")).toBe("notPublished");
  });

  it("says sources disagree for a disputed parameter, which also has no value on the page", () => {
    const disputed = makeProduct({ slug: "disputed", specs: electric.specs, disputed: ["height", "capacity"] });
    expect(valueState(site, disputed, "height")).toBe("disputed");
    expect(valueState(site, disputed, "capacity")).toBe("disputed");
    expect(valueState(site, disputed, "width")).toBe("notPublished");
  });

  it("says not applicable for parameters the product cannot have", () => {
    // 手摇磨没有电机：整个电气分组不适用；也没有出粉速度、称重
    expect(valueState(site, manual, "power")).toBe("notApplicable");
    expect(valueState(site, manual, "rpm")).toBe("notApplicable");
    expect(valueState(site, manual, "grind_speed")).toBe("notApplicable");
    expect(valueState(site, manual, "scale_dosing")).toBe("notApplicable");
    // 电动磨没有摇把；无级调节没有档位数
    expect(valueState(site, electric, "handle")).toBe("notApplicable");
    expect(valueState(site, manual, "settings")).toBe("notApplicable");
  });

  it("lets a present value win over the not applicable rule", () => {
    const odd = makeProduct({ slug: "odd", specs: { grinder_type: choice("manual"), power: num(100) } });
    expect(valueState(site, odd, "power")).toBe("value");
  });
});

describe("keysInState", () => {
  it("keeps the given order and only the keys in the requested state", () => {
    const keys = ["weight", "capacity", "handle", "settings", "height"];
    expect(keysInState(site, electric, keys, "notPublished")).toEqual(["capacity", "settings", "height"]);
    expect(keysInState(site, electric, keys, "notApplicable")).toEqual(["handle"]);
    expect(keysInState(site, electric, keys, "disputed")).toEqual([]);
  });
});
