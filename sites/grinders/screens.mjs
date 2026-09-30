// 磨豆机站自己的截图页面：指定的型号、品牌、国家、筛选组合，以及要点按钮、滚动到某一块的场景。
// 通用页面（首页、第一款产品、第一个品牌……）在 scripts/screenshot.mjs；名字相同时以这里为准，
// 所以改造前截的基准图（首页、Niche Duo 产品页等）文件名和画面都对得上。
export default function screens({ desktop, laptop, mobile }) {
  return {
    "results-desktop": { context: desktop, path: "/?c=electric" },
    "filtered-desktop": { context: desktop, path: "/?shape=flat&burr=50-70&sort=weight-asc" },
    "empty-desktop": { context: desktop, path: "/?c=manual&shape=flat" },
    "results-mobile": { context: mobile, path: "/?c=manual" },
    "product-desktop": { context: desktop, path: "/specs/niche-duo/" },
    "product-desktop-full": { context: desktop, path: "/specs/niche-duo/", fullPage: true },
    "product-baratza": { context: desktop, path: "/specs/baratza-forte-ap/" },
    "product-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/specs/baratza-forte-ap/" },
    "product-mobile-full": { context: mobile, path: "/specs/baratza-encore/", fullPage: true },
    "product-manual-full": { context: desktop, path: "/specs/1zpresso-j-ultra/", fullPage: true },
    "product-eureka-full": { context: desktop, path: "/specs/eureka-mignon-specialita/", fullPage: true },
    "product-retailer-full": { context: desktop, path: "/specs/comandante-c60-baracuda/", fullPage: true },
    "product-source": {
      context: desktop,
      path: "/specs/niche-duo/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
        await page
          .getByRole("button", { name: /^Source 1/ })
          .first()
          .click();
        await page.waitForTimeout(400);
      },
    },
    "compare-two": { context: desktop, path: "/compare/?items=niche-duo,niche-zero" },
    "compare-two-full": { context: desktop, path: "/compare/?items=niche-duo,niche-zero", fullPage: true },
    "compare-four-scrolled": {
      context: desktop,
      path: "/compare/?items=niche-duo,fellow-ode-brew-grinder-gen-2,baratza-forte-ap,baratza-vario-w-plus",
      act: async (page) => {
        await page.mouse.wheel(0, 900);
        await page.waitForTimeout(500);
      },
    },
    "compare-diff": {
      context: desktop,
      path: "/compare/?items=baratza-encore,baratza-encore-esp",
      act: async (page) => {
        await page.getByRole("switch").click();
        await page.waitForTimeout(300);
      },
    },
    "compare-one": { context: desktop, path: "/compare/?items=baratza-encore" },
    "compare-mobile": {
      context: mobile,
      path: "/compare/?items=niche-duo,niche-zero,baratza-forte-ap",
      fullPage: true,
    },
    "compare-picker": {
      context: desktop,
      path: "/compare/?items=niche-duo",
      act: async (page) => {
        await page.getByRole("button", { name: "Add a grinder" }).first().click();
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(400);
      },
    },
    "brand-timemore": { context: desktop, path: "/brands/timemore/" },
    "brand-timemore-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/brands/timemore/" },
    "brand-comandante": { context: desktop, path: "/brands/comandante/" },
    "brand-niche": { context: desktop, path: "/brands/niche/" },
    "brand-eureka-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/brands/eureka/" },
    "country-desktop": { context: desktop, path: "/countries/united-states/" },
    "country-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/countries/taiwan/" },
    "country-mobile": { context: mobile, path: "/countries/china/", fullPage: true },
    "country-italy": { context: desktop, path: "/countries/italy/" },
    "brand-mahlkonig": { context: desktop, path: "/brands/mahlkonig/" },
    "product-x54-full": { context: desktop, path: "/specs/mahlkonig-x54/", fullPage: true },
    "home-countries": {
      context: desktop,
      path: "/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Browse by country" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(300);
      },
    },
    "home-countries-dark": {
      context: { ...desktop, colorScheme: "dark" },
      path: "/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Browse by country" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(300);
      },
    },
    "home-countries-mobile": {
      context: mobile,
      path: "/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Browse by country" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(300);
      },
    },
    "product-brand-row": {
      context: desktop,
      path: "/specs/timemore-chestnut-s3/",
      act: async (page) => {
        await page.getByText("Made by").scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(300);
      },
    },
    "sort-menu": {
      context: desktop,
      path: "/?c=electric",
      act: async (page) => {
        await page.getByRole("button", { name: /^Sort:/ }).click();
        await page.waitForTimeout(300);
      },
    },
    "sort-menu-mobile": {
      context: mobile,
      path: "/?c=electric",
      act: async (page) => {
        await page.getByRole("button", { name: /^Sort:/ }).click();
        await page.waitForTimeout(300);
      },
    },
    "table-sorted": { context: desktop, path: "/?c=electric&view=table&sort=weight-desc" },
    "product-position": {
      context: desktop,
      path: "/specs/baratza-encore/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 200);
        await page.waitForTimeout(300);
      },
    },
    "product-position-dark": {
      context: { ...desktop, colorScheme: "dark" },
      path: "/specs/1zpresso-j-ultra/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 200);
        await page.waitForTimeout(300);
      },
    },
    "product-specs-mobile": {
      context: mobile,
      path: "/specs/baratza-encore/",
      act: async (page) => {
        await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, -60);
        await page.waitForTimeout(300);
      },
    },
    "search-typo": { context: desktop, path: "/?q=comandate" },
    "search-pill-typo": {
      context: desktop,
      path: "/",
      act: async (page) => {
        await page.getByRole("combobox", { name: "Search grinders" }).fill("nich zero");
        await page.waitForTimeout(400);
      },
    },
    "filters-country": {
      context: desktop,
      path: "/",
      act: async (page) => {
        await page.getByRole("button", { name: /^Filters/ }).click();
        await page.getByRole("dialog").waitFor();
        await page.getByRole("dialog").getByText("Brand country").scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
      },
    },
    "brand-desktop": { context: desktop, path: "/brands/baratza/" },
    "brand-mobile": { context: mobile, path: "/brands/1zpresso/", fullPage: true },
    "ranking-desktop": { context: desktop, path: "/rankings/lightest-hand/", fullPage: true },
    "ranking-mobile": { context: mobile, path: "/rankings/largest-burrs/" },
    "term-desktop": { context: desktop, path: "/glossary/burr-size/", fullPage: true },
    "term-options": { context: desktop, path: "/glossary/burr-shape/", fullPage: true },
    "term-mobile": { context: mobile, path: "/glossary/weight/", fullPage: true },
    "table-desktop": { context: desktop, path: "/?c=electric&view=table" },
    "filters-desktop": {
      context: desktop,
      path: "/",
      act: async (page) => {
        await page.getByRole("button", { name: /^Filters/ }).click();
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(400);
      },
    },
    "filters-mobile": {
      context: mobile,
      path: "/",
      act: async (page) => {
        await page.getByRole("button", { name: /^Filters/ }).click();
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(400);
      },
    },
    "search-desktop": {
      context: desktop,
      path: "/",
      act: async (page) => {
        await page.getByRole("combobox", { name: "Search grinders" }).fill("ba");
        await page.waitForTimeout(400);
      },
    },
    "compare-desktop": {
      context: desktop,
      path: "/",
      act: async (page) => {
        const buttons = page.getByRole("button", { name: /to comparison$/ });
        await buttons.nth(0).click();
        await buttons.nth(2).click();
        await page.mouse.move(10, 10);
        await page.waitForTimeout(500);
      },
    },
  };
}
