import type { Metadata } from "next";
import { Download } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { loadBrands, loadProducts } from "@/lib/catalog/data";
import { paramDescription, paramName } from "@/lib/catalog/parameters";
import type { I18n } from "@/lib/i18n/translator";
import { columnName, datasetPaths } from "@/lib/publish/dataset";
import { latestCheckedAt } from "@/lib/publish/site-pages";
import { datasetId, ldUrl, websiteId } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

// 数据页（/data/）：整库下载。三个文件：参数表格、逐值来源表格、全部数据的 JSON，写明字段怎么读、没有值的格子什么意思、怎么用。
// 文件在构建后生成（scripts/publish-files.tsx，写法见 lib/publish/dataset.ts），只用默认语言写；各语言的页面都指向同一批文件。

export function dataMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.data.title"),
    description: i18n.t("meta.data.description"),
    path: "/data/",
  });
}

function DataStructuredData({ i18n }: { i18n: I18n }) {
  const url = ldUrl(i18n, i18n.path("/data/"));
  return (
    <JsonLd
      data={{
        "@graph": [
          {
            "@type": "WebPage",
            "@id": url,
            url,
            name: i18n.t("meta.data.title"),
            inLanguage: i18n.locale.tag,
            isPartOf: { "@id": websiteId(i18n) },
            about: { "@id": datasetId(i18n) },
          },
        ],
      }}
    />
  );
}

function FileRow({ name, text, href, action }: { name: string; text: string; href: string; action: string }) {
  return (
    <li className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold">{name}</p>
        <p className="mt-1 text-muted-foreground">{text}</p>
      </div>
      <a
        href={href}
        download
        className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-lg border border-foreground px-4 text-sm font-semibold transition hover:bg-muted"
      >
        <Download className="size-4" strokeWidth={2.25} aria-hidden="true" />
        {action}
      </a>
    </li>
  );
}

export function DataPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const products = loadProducts();
  const brands = loadBrands();
  const updated = latestCheckedAt(products);
  const paths = datasetPaths(i18n.site.config);
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <DataStructuredData i18n={i18n} />
      <div className="max-w-2xl">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{i18n.t("data.heading")}</h1>
        <p className="mt-4 text-lg leading-relaxed">
          {i18n.t("data.intro", { products: products.length, brands: brands.length })}
        </p>
        <ul className="mt-6 divide-y divide-border border-y border-border">
          <FileRow
            name={i18n.t("data.specsName")}
            text={i18n.t("data.specsText")}
            href={paths.specsCsv}
            action={i18n.t("data.download")}
          />
          <FileRow
            name={i18n.t("data.sourcesName")}
            text={i18n.t("data.sourcesText")}
            href={paths.sourcesCsv}
            action={i18n.t("data.download")}
          />
          <FileRow
            name={i18n.t("data.jsonName")}
            text={i18n.t("data.jsonText")}
            href={paths.json}
            action={i18n.t("data.download")}
          />
        </ul>
        <section aria-labelledby="data-reading" className="mt-10">
          <h2 id="data-reading" className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {i18n.t("data.readingHeading")}
          </h2>
          <p className="mt-3 leading-relaxed">{i18n.t("data.reading")}</p>
        </section>
        <section aria-labelledby="data-terms" className="mt-10">
          <h2 id="data-terms" className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {i18n.t("data.termsHeading")}
          </h2>
          <p className="mt-3 leading-relaxed">{i18n.t("data.terms")}</p>
        </section>
        <details className="mt-10 border-t border-border pt-4">
          <summary className="cursor-pointer font-semibold">{i18n.t("data.columns")}</summary>
          <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[minmax(0,14rem)_1fr]">
            {i18n.site.params.map((def) => (
              <div key={def.key} className="contents">
                <dt className="font-mono break-all">{columnName(def)}</dt>
                <dd className="text-muted-foreground">
                  {paramName(i18n, def.key)}. {paramDescription(i18n, def.key)}
                </dd>
              </div>
            ))}
          </dl>
        </details>
        {updated === null ? null : (
          <p className="mt-10 text-sm text-muted-foreground">{i18n.t("about.updated", { date: i18n.date(updated) })}</p>
        )}
      </div>
    </div>
  );
}
