// 用本机 Edge 给静态导出的网站截图，看实际画面（界面不写单测，只做实际画面检查）。
// 不启动服务：浏览器的请求被拦下来，直接从构建产物目录里取文件。
// 截哪些页面分两批：
// - 通用页面：每个站都有的首页、结果页、产品页、对比、品牌、国家、术语、排行、404。
//   具体截哪一款产品、哪个品牌，从构建产物里按名字排序取前几个，换了站也不用改。
// - 站点自己的页面：sites/<站点>/screens.mjs（可以没有），写指定型号、筛选组合、要点按钮的场景；
//   名字和通用页面相同时以站点的为准。
// 用法：node scripts/screenshot.mjs [--locale de] [页面名...]，截图在 artifacts/screens/。
// 加 --locale 时截这种语言的同一批页面（网址前面加语言前缀，文件名后面加语言），要点按钮的场景跳过（按钮文字随语言变；语言菜单的两个场景按图标找按钮，标了 localeSafe，各语言下都截）。
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";

const OUT_DIR = "apps/site/out";
const SHOT_DIR = "artifacts/screens";
const BUNDLE_FILE = "apps/site/src/data/site.json";
const ORIGIN = "http://site.local";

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
const laptop = { viewport: { width: 1024, height: 768 } };
const tablet = { viewport: { width: 800, height: 900 } };
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const dark = { ...desktop, colorScheme: "dark" };

/** 构建产物里某一类页面的网址片段（例如 specs 下的每款产品），按名字排序。 */
function pagesUnder(section) {
  const dir = join(OUT_DIR, section);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, "index.html")))
    .sort();
}

/** 每个站都有的页面。某类页面这个站没有（例如没有国家页）就不截。 */
function genericScenes(bundle) {
  const scenes = {
    "home-desktop": { context: desktop, path: "/" },
    "home-desktop-full": { context: desktop, path: "/", fullPage: true },
    "home-laptop": { context: laptop, path: "/" },
    "home-tablet": { context: tablet, path: "/" },
    "home-mobile": { context: mobile, path: "/" },
    "home-dark": { context: dark, path: "/" },
    "compare-empty": { context: desktop, path: "/compare/", fullPage: true },
    "brands-desktop": { context: desktop, path: "/brands/" },
    "brands-desktop-full": { context: desktop, path: "/brands/", fullPage: true },
    "brands-mobile": { context: mobile, path: "/brands/", fullPage: true },
    "brands-dark": { context: dark, path: "/brands/" },
    "glossary-desktop": { context: desktop, path: "/glossary/", fullPage: true },
    "rankings-desktop": { context: desktop, path: "/rankings/", fullPage: true },
    "about-desktop": { context: desktop, path: "/about/", fullPage: true },
    "about-mobile": { context: mobile, path: "/about/", fullPage: true },
    "about-dark": { context: dark, path: "/about/" },
    "notfound-desktop": { context: desktop, path: "/no-such-page/" },
  };
  // 语言菜单点开的样子：顶栏的地球按钮、页脚的语言名。只开一种语言的站没有菜单。
  // 按图标找按钮，不看文字，各语言页面的按钮都是同一个地球；各语言下都能截，所以标 localeSafe。
  if (bundle.site.locales.length > 1) {
    const openLanguageMenu = (where) => async (page) => {
      const button = page.locator(`${where} button:has(svg.lucide-globe)`).first();
      await button.scrollIntoViewIfNeeded();
      await button.click();
      await page.waitForTimeout(600);
    };
    scenes["language-menu-header"] = { context: desktop, path: "/", act: openLanguageMenu("header"), localeSafe: true };
    scenes["language-menu-footer"] = { context: desktop, path: "/", act: openLanguageMenu("footer"), localeSafe: true };
  }
  const firstScene = bundle.display.scenes[0]?.id;
  if (firstScene !== undefined) {
    scenes["results-desktop"] = { context: desktop, path: `/?c=${firstScene}` };
    scenes["results-mobile"] = { context: mobile, path: `/?c=${firstScene}` };
    scenes["table-desktop"] = { context: desktop, path: `/?c=${firstScene}&view=table` };
  }
  const products = pagesUnder("specs");
  if (products.length > 0) {
    const product = `/specs/${products[0]}/`;
    scenes["product-desktop"] = { context: desktop, path: product };
    scenes["product-desktop-full"] = { context: desktop, path: product, fullPage: true };
    scenes["product-dark"] = { context: dark, path: product };
    scenes["product-mobile-full"] = { context: mobile, path: product, fullPage: true };
  }
  if (products.length > 1) {
    const items = products.slice(0, 3).join(",");
    scenes["compare-two"] = { context: desktop, path: `/compare/?items=${products.slice(0, 2).join(",")}` };
    scenes["compare-two-full"] = {
      context: desktop,
      path: `/compare/?items=${products.slice(0, 2).join(",")}`,
      fullPage: true,
    };
    scenes["compare-mobile"] = { context: mobile, path: `/compare/?items=${items}`, fullPage: true };
  }
  const single = (name, section, context, fullPage = false) => {
    const first = pagesUnder(section)[0];
    if (first !== undefined) scenes[name] = { context, path: `/${section}/${first}/`, fullPage };
  };
  single("brand-desktop", "brands", desktop);
  single("brand-mobile", "brands", mobile, true);
  single("country-desktop", "countries", desktop);
  single("country-mobile", "countries", mobile, true);
  single("term-desktop", "glossary", desktop, true);
  single("term-mobile", "glossary", mobile, true);
  single("ranking-desktop", "rankings", desktop, true);
  single("ranking-mobile", "rankings", mobile);
  if (bundle.site.ageGate === true) {
    scenes["age-gate-desktop"] = { context: desktop, path: "/", ageGate: true };
    scenes["age-gate-mobile"] = { context: mobile, path: "/", ageGate: true };
  }
  return scenes;
}

async function siteScenes(siteId) {
  const file = join("sites", siteId, "screens.mjs");
  if (!existsSync(file)) return {};
  const module = await import(pathToFileURL(file).href);
  return module.default({ desktop, laptop, tablet, mobile, dark });
}

if (!existsSync(join(OUT_DIR, "index.html"))) {
  throw new Error(`还没有构建产物：先在 apps/site 里跑 pnpm build（${OUT_DIR}）`);
}
const bundle = JSON.parse(readFileSync(BUNDLE_FILE, "utf8"));
const SCENES = { ...genericScenes(bundle), ...(await siteScenes(bundle.site.id)) };

const args = process.argv.slice(2);
const localeIndex = args.indexOf("--locale");
const locale = localeIndex === -1 ? null : args[localeIndex + 1];
const wanted = args.filter((_, index) => localeIndex === -1 || (index !== localeIndex && index !== localeIndex + 1));
const names = (wanted.length > 0 ? wanted : Object.keys(SCENES)).filter(
  (name) => locale === null || !SCENES[name]?.act || SCENES[name]?.localeSafe === true,
);
mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const name of names) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`unknown scene: ${name}`);
    const context = await browser.newContext({ ...scene.context, reducedMotion: "reduce" });
    // 开了年龄确认的站（功能 16.10）：截图默认当作已经确认过，不然每张都被遮罩盖住；ageGate 场景专门截遮罩。
    // 记在浏览器存储里的键和 apps/site/src/components/site/age-gate.tsx 一致。
    if (scene.ageGate !== true) {
      await context.addInitScript(() => window.localStorage.setItem("wiki:age-confirmed", "1"));
    }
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
    await page.goto(`${ORIGIN}${locale === null ? "" : `/${locale}`}${scene.path}`, { waitUntil: "networkidle" });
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
    const shot = locale === null ? name : `${name}-${locale}`;
    await page.screenshot({ path: join(SHOT_DIR, `${shot}.png`), fullPage: scene.fullPage === true });
    console.log(`${shot}: ok${errors.length ? `, errors: ${errors.join(" | ")}` : ""}`);
    await context.close();
  }
} finally {
  await browser.close();
}
