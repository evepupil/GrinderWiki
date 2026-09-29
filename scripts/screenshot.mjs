// 用本机 Edge 给静态导出的网站截图，看实际画面（界面不写单测，只做实际画面检查）。
// 不启动服务：浏览器的请求被拦下来，直接从构建产物目录里取文件。
// 用法：node scripts/screenshot.mjs [场景名...]，截图在 artifacts/screens/。
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const OUT_DIR = "apps/site/out";
const SHOT_DIR = "artifacts/screens";
const ORIGIN = "http://grinder.local";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function resolveFile(pathname) {
  const clean = decodeURIComponent(pathname);
  const candidates = [join(OUT_DIR, clean), join(OUT_DIR, `${clean}.html`), join(OUT_DIR, clean, "index.html")];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile());
}

const desktop = { viewport: { width: 1440, height: 900 } };
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const SCENES = {
  "home-desktop": { context: desktop, path: "/" },
  "home-desktop-full": { context: desktop, path: "/", fullPage: true },
  "home-mobile": { context: mobile, path: "/" },
  "home-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/" },
  "results-desktop": { context: desktop, path: "/?c=electric" },
  "filtered-desktop": { context: desktop, path: "/?shape=flat&burr=50-70&sort=weight-asc" },
  "empty-desktop": { context: desktop, path: "/?c=manual&shape=flat" },
  "results-mobile": { context: mobile, path: "/?c=manual" },
  "product-desktop": { context: desktop, path: "/grinders/niche-duo/" },
  "product-desktop-full": { context: desktop, path: "/grinders/niche-duo/", fullPage: true },
  "product-baratza": { context: desktop, path: "/grinders/baratza-forte-ap/" },
  "product-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/grinders/baratza-forte-ap/" },
  "product-mobile-full": { context: mobile, path: "/grinders/baratza-encore/", fullPage: true },
  "product-manual-full": { context: desktop, path: "/grinders/1zpresso-j-ultra/", fullPage: true },
  "product-eureka-full": { context: desktop, path: "/grinders/eureka-mignon-specialita/", fullPage: true },
  "product-retailer-full": { context: desktop, path: "/grinders/comandante-c60-baracuda/", fullPage: true },
  "product-source": {
    context: desktop,
    path: "/grinders/niche-duo/",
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
  "compare-empty": { context: desktop, path: "/compare/", fullPage: true },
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
  "brands-desktop": { context: desktop, path: "/brands/" },
  "brands-desktop-full": { context: desktop, path: "/brands/", fullPage: true },
  "brands-mobile": { context: mobile, path: "/brands/", fullPage: true },
  "brands-dark": { context: { ...desktop, colorScheme: "dark" }, path: "/brands/" },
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
  "product-x54-full": { context: desktop, path: "/grinders/mahlkonig-x54/", fullPage: true },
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
    path: "/grinders/timemore-chestnut-s3/",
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
    path: "/grinders/baratza-encore/",
    act: async (page) => {
      await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(300);
    },
  },
  "product-position-dark": {
    context: { ...desktop, colorScheme: "dark" },
    path: "/grinders/1zpresso-j-ultra/",
    act: async (page) => {
      await page.getByRole("heading", { name: "Specifications" }).scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(300);
    },
  },
  "product-specs-mobile": {
    context: mobile,
    path: "/grinders/baratza-encore/",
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
  "rankings-desktop": { context: desktop, path: "/rankings/", fullPage: true },
  "ranking-desktop": { context: desktop, path: "/rankings/lightest-hand/", fullPage: true },
  "ranking-mobile": { context: mobile, path: "/rankings/largest-burrs/" },
  "glossary-desktop": { context: desktop, path: "/glossary/", fullPage: true },
  "term-desktop": { context: desktop, path: "/glossary/burr-size/", fullPage: true },
  "term-options": { context: desktop, path: "/glossary/burr-shape/", fullPage: true },
  "term-mobile": { context: mobile, path: "/glossary/weight/", fullPage: true },
  "notfound-desktop": { context: desktop, path: "/no-such-page/" },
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

const wanted = process.argv.slice(2);
const names = wanted.length > 0 ? wanted : Object.keys(SCENES);
mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const name of names) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`unknown scene: ${name}`);
    const context = await browser.newContext({ ...scene.context, reducedMotion: "reduce" });
    await context.route(`${ORIGIN}/**`, (route) => {
      const url = new URL(route.request().url());
      const file = resolveFile(url.pathname);
      // 不存在的网址返回构建出的 404 页，和静态托管的行为一致。
      if (!file) {
        const notFound = join(OUT_DIR, "404.html");
        return route.fulfill({
          status: 404,
          body: readFileSync(notFound),
          headers: { "content-type": TYPES[".html"] },
        });
      }
      return route.fulfill({
        status: 200,
        body: readFileSync(file),
        headers: { "content-type": TYPES[extname(file)] ?? "application/octet-stream" },
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.goto(`${ORIGIN}${scene.path}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    if (scene.act) await scene.act(page);
    if (scene.fullPage === true) {
      // 图片要滚动到才加载：截整页前先从头滚到底，再回到顶部。
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState("networkidle");
    }
    // 懒加载的图片可能在网络空闲之后才开始下载，下载完也要再解码才画得出来：
    // 等画面里的图片都解码完再截，否则会截到空白的图片底块。
    // 横向滚动条里藏在右边的图片不在画面里，不会加载，不用等。
    const imagesReady = await page.evaluate(async () => {
      const inView = [...document.images].filter((img) => {
        const box = img.getBoundingClientRect();
        return (
          box.width > 0 &&
          box.bottom > 0 &&
          box.top < window.innerHeight &&
          box.right > 0 &&
          box.left < window.innerWidth
        );
      });
      const decoded = Promise.all(inView.map((img) => img.decode().catch(() => undefined))).then(() => true);
      const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 5000));
      return Promise.race([decoded, timeout]);
    });
    if (!imagesReady) errors.push("images in view did not finish loading");
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: join(SHOT_DIR, `${name}.png`), fullPage: scene.fullPage === true });
    console.log(`${name}: ok${errors.length ? `, errors: ${errors.join(" | ")}` : ""}`);
    await context.close();
  }
} finally {
  await browser.close();
}
