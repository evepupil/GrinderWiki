import type { Metadata } from "next";
import { JsonLd } from "@/components/site/json-ld";
import { ProseFootnote, ProsePage, ProseSection, proseLinkClass } from "@/components/site/prose-page";
import { loadBrands, loadProducts } from "@/lib/catalog/data";
import { paramName } from "@/lib/catalog/parameters";
import { absoluteUrl } from "@/lib/i18n/paths";
import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";
import { datasetPaths } from "@/lib/publish/dataset";
import { latestCheckedAt } from "@/lib/publish/site-pages";
import { datasetId, ldUrl, organizationId, websiteId } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

// 关于页（页面清单 14，功能 16.8）：数据从哪来、怎么核对、这里没有什么、怎么纠错，以及给程序和 AI 的数据文件。
// Google 看重「谁做的、数据哪来的」，AI 也更愿意引用讲清来源的站。整站的数据集（Dataset）写在这一页。

export function aboutMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.about.title"),
    description: i18n.t("meta.about.description"),
    path: "/about/",
  });
}

function AboutStructuredData({ i18n, intro, updated }: { i18n: I18n; intro: string; updated: string | null }) {
  const config = i18n.site.config;
  const url = ldUrl(i18n, i18n.path("/about/"));
  const files = datasetPaths(config);
  return (
    <JsonLd
      data={{
        "@graph": [
          {
            "@type": "AboutPage",
            "@id": url,
            url,
            name: i18n.t("meta.about.title"),
            inLanguage: i18n.locale.tag,
            isPartOf: { "@id": websiteId(i18n) },
            about: { "@id": organizationId(i18n) },
          },
          {
            "@type": "Dataset",
            "@id": datasetId(i18n),
            name: i18n.t("meta.home.title"),
            description: `${intro} ${i18n.t("about.sources")}`,
            url,
            creator: { "@id": organizationId(i18n) },
            inLanguage: i18n.locale.tag,
            isAccessibleForFree: true,
            ...(updated === null ? {} : { dateModified: updated }),
            variableMeasured: i18n.site.params.map((def) => paramName(i18n, def.key)),
            distribution: [
              { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: absoluteUrl(config, files.specsCsv) },
              {
                "@type": "DataDownload",
                encodingFormat: "text/csv",
                contentUrl: absoluteUrl(config, files.sourcesCsv),
              },
              {
                "@type": "DataDownload",
                encodingFormat: "application/json",
                contentUrl: absoluteUrl(config, files.json),
              },
              {
                "@type": "DataDownload",
                encodingFormat: "text/markdown",
                contentUrl: absoluteUrl(config, "/llms-full.txt"),
              },
            ],
          },
        ],
      }}
    />
  );
}

export function AboutPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const products = loadProducts();
  const brands = loadBrands();
  const updated = latestCheckedAt(products);
  const email = i18n.site.config.contactEmail;
  const intro = i18n.t("about.intro", { products: products.length, brands: brands.length });
  return (
    <ProsePage heading={i18n.t("about.heading")}>
      <AboutStructuredData i18n={i18n} intro={intro} updated={updated} />
      <p className="mt-4 text-lg leading-relaxed">{intro}</p>
      <ProseSection id="about-sources" title={i18n.t("about.sourcesHeading")}>
        {i18n.t("about.sources")}
      </ProseSection>
      <ProseSection id="about-checking" title={i18n.t("about.checkingHeading")}>
        {i18n.t("about.checking")}
      </ProseSection>
      <ProseSection id="about-not-here" title={i18n.t("about.notHereHeading")}>
        {i18n.t("about.notHere")}
      </ProseSection>
      {email === null ? null : (
        <ProseSection id="about-contact" title={i18n.t("about.contactHeading")}>
          {rich(
            i18n,
            "about.contact",
            { email },
            {
              link: (content) => (
                <a href={`mailto:${email}`} className={proseLinkClass}>
                  {content}
                </a>
              ),
            },
          )}
        </ProseSection>
      )}
      <ProseSection id="about-data" title={i18n.t("about.dataHeading")}>
        {rich(
          i18n,
          "about.data",
          {},
          {
            full: (content) => (
              <a href="/llms-full.txt" className={proseLinkClass}>
                {content}
              </a>
            ),
            summary: (content) => (
              <a href="/llms.txt" className={proseLinkClass}>
                {content}
              </a>
            ),
            download: (content) => (
              <a href={i18n.path("/data/")} className={proseLinkClass}>
                {content}
              </a>
            ),
          },
        )}
      </ProseSection>
      {updated === null ? null : <ProseFootnote>{i18n.t("about.updated", { date: i18n.date(updated) })}</ProseFootnote>}
    </ProsePage>
  );
}
