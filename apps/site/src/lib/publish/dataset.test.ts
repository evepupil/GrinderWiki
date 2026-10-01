import { describe, expect, it } from "vitest";
import { choice, flag, list, makeProduct, num, range } from "@/lib/catalog/test-fixtures";
import type { Product } from "@/lib/catalog/types";
import { testI18nAt } from "@/lib/site/test-site";
import { columnName, datasetFiles, datasetJson, datasetPaths, specCell, specsCsv, sourcesCsv } from "./dataset";

const BOM = String.fromCharCode(0xfeff);
const ORIGIN = "https://example.com";
const i18n = testI18nAt(ORIGIN);

const electric: Product = makeProduct({
  slug: "acme-one",
  brand: "Acme",
  model: 'One, "Pro"',
  brandCountry: "IT",
  officialUrl: "https://acme.example/one",
  specs: {
    grinder_type: choice("electric"),
    burr_diameter: num(64),
    capacity: range(35, 40),
    scale_dosing: flag(false),
    brew_methods: list("espresso", "filter"),
  },
  sources: [
    { url: "https://acme.example/one", title: "Acme One", retrievedAt: "2026-09-28", kind: "official" },
    { url: "https://shop.example/one", title: "Shop, page", retrievedAt: "2026-09-29", kind: "retailer" },
  ],
  citations: {
    burr_diameter: [{ source: 0, quote: "64 mm" }],
    capacity: [{ source: 1, quote: "35-40 g" }],
  },
  disputed: ["height"],
});

const manual: Product = makeProduct({
  slug: "acme-hand",
  brand: "Acme",
  model: "Hand",
  specs: { grinder_type: choice("manual") },
});

describe("columnName", () => {
  it("adds the unit to numeric columns unless the key already says it", () => {
    expect(columnName({ key: "burr_diameter", unit: "mm" })).toBe("burr_diameter_mm");
    expect(columnName({ key: "grind_speed", unit: "g/s" })).toBe("grind_speed_g_per_s");
    expect(columnName({ key: "power", unit: "W" })).toBe("power_w");
    expect(columnName({ key: "rpm", unit: "rpm" })).toBe("rpm");
    expect(columnName({ key: "release_year", unit: "year" })).toBe("release_year");
    expect(columnName({ key: "grinder_type", unit: null })).toBe("grinder_type");
  });
});

describe("specCell", () => {
  it("writes each kind of value in storage units as plain text", () => {
    expect(specCell(num(64))).toBe("64");
    expect(specCell(range(35, 40))).toBe("35-40");
    expect(specCell(flag(true))).toBe("true");
    expect(specCell(flag(false))).toBe("false");
    expect(specCell(list("espresso", "filter"))).toBe("espresso; filter");
    expect(specCell(choice("flat"))).toBe("flat");
    expect(specCell(undefined)).toBe("");
  });
});

describe("specsCsv", () => {
  const lines = specsCsv(i18n, [electric, manual]).trimEnd().split("\n");
  const header = lines[0]!.split(",");

  it("has one row per product after a header with the fixed columns, one column per spec and the two gap columns", () => {
    expect(lines).toHaveLength(3);
    expect(header.slice(0, 9)).toEqual([
      "slug",
      "name",
      "brand",
      "brand_country",
      "url",
      "availability",
      "official_url",
      "checked_at",
      "image",
    ]);
    expect(header).toContain("burr_diameter_mm");
    expect(header.slice(-2)).toEqual(["not_published", "disputed"]);
  });

  it("quotes names that contain commas and quotes", () => {
    expect(lines[1]).toContain('"Acme One, ""Pro"""');
  });

  it("puts the value in the matching column and leaves unknown values empty", () => {
    const value = (line: string, column: string) => parseRow(line)[header.indexOf(column)];
    expect(value(lines[1]!, "burr_diameter_mm")).toBe("64");
    expect(value(lines[1]!, "capacity_g")).toBe("35-40");
    expect(value(lines[1]!, "brew_methods")).toBe("espresso; filter");
    expect(value(lines[1]!, "scale_dosing")).toBe("false");
    expect(value(lines[1]!, "weight_g")).toBe("");
    expect(value(lines[1]!, "brand_country")).toBe("IT");
    expect(value(lines[1]!, "url")).toBe(`${ORIGIN}/specs/acme-one/`);
    expect(value(lines[1]!, "checked_at")).toBe("2026-09-29");
  });

  it("lists which parameters the manufacturer left out and which sources disagree on", () => {
    const value = (line: string, column: string) => parseRow(line)[header.indexOf(column)];
    const notPublished = value(lines[1]!, "not_published")!.split("; ");
    expect(notPublished).toContain("weight");
    expect(notPublished).not.toContain("burr_diameter");
    expect(notPublished).not.toContain("height");
    expect(notPublished).not.toContain("handle");
    expect(value(lines[1]!, "disputed")).toBe("height");
    // 手摇磨没有电机，电气参数不算「没公布」
    expect(value(lines[2]!, "not_published")!.split("; ")).not.toContain("power");
  });
});

/** 测试里解析一行表格：只处理本文件造的数据（引号里的逗号、两个引号表示一个引号）。 */
function parseRow(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!;
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

describe("sourcesCsv", () => {
  it("has one row per cited value with the same source numbers as the product page", () => {
    const lines = sourcesCsv(i18n, [electric]).trimEnd().split("\n");
    expect(lines[0]).toBe("slug,parameter,source,source_url,source_title,source_kind,retrieved_at");
    const rows = lines.slice(1).map(parseRow);
    expect(rows).toHaveLength(2);
    const bySpec = new Map(rows.map((cells) => [cells[1], cells]));
    expect(bySpec.get("burr_diameter")).toEqual([
      "acme-one",
      "burr_diameter",
      "1",
      "https://acme.example/one",
      "Acme One",
      "official",
      "2026-09-28",
    ]);
    expect(bySpec.get("capacity")?.[2]).toBe("2");
    expect(bySpec.get("capacity")?.[4]).toBe("Shop, page");
    expect(bySpec.get("capacity")?.[5]).toBe("retailer");
  });
});

describe("datasetJson", () => {
  const data = datasetJson(i18n, [electric, manual]) as {
    formatVersion: number;
    count: number;
    updated: string | null;
    parameters: { key: string; column: string; unit: string | null; options?: string[] }[];
    products: { name: string; notPublished: unknown[] }[];
  };

  it("describes every parameter and holds every product in the per-product format", () => {
    expect(data.formatVersion).toBe(1);
    expect(data.count).toBe(2);
    expect(data.updated).toBe("2026-09-29");
    expect(data.parameters.find((item) => item.key === "burr_diameter")).toMatchObject({
      column: "burr_diameter_mm",
      unit: "mm",
    });
    expect(data.parameters.find((item) => item.key === "adjustment")?.options).toEqual(["stepped", "stepless"]);
    expect(data.products.map((item) => item.name)).toEqual(['Acme One, "Pro"', "Acme Hand"]);
    expect(Array.isArray(data.products[0]?.notPublished)).toBe(true);
  });
});

describe("datasetFiles", () => {
  it("name the three files after the site and start the tables with a byte order mark", () => {
    const paths = datasetPaths({ id: "grinders" });
    expect(paths).toEqual({
      specsCsv: "/data/grinders.csv",
      sourcesCsv: "/data/grinders-sources.csv",
      json: "/data/grinders.json",
    });
    const files = datasetFiles(i18n, [electric]);
    expect(files.map((file) => file.path)).toEqual(Object.values(datasetPaths(i18n.site.config)));
    expect(files[0]?.content.startsWith(BOM + "slug,")).toBe(true);
    expect(files[1]?.content.startsWith(BOM + "slug,")).toBe(true);
    expect(files[2]?.content.startsWith("{")).toBe(true);
  });
});
