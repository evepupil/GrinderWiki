import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JsonLd } from "@/components/site/json-ld";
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

const linkClass = "underline underline-offset-2 hover:text-foreground";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
        {title}
      </h2>
      <p className="mt-3 leading-relaxed">{children}</p>
    </section>
  );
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
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <AboutStructuredData i18n={i18n} intro={intro} updated={updated} />
      <div className="max-w-2xl">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{i18n.t("about.heading")}</h1>
        <p className="mt-4 text-lg leading-relaxed">{intro}</p>
        <Section id="about-sources" title={i18n.t("about.sourcesHeading")}>
          {i18n.t("about.sources")}
        </Section>
        <Section id="about-checking" title={i18n.t("about.checkingHeading")}>
          {i18n.t("about.checking")}
        </Section>
        <Section id="about-not-here" title={i18n.t("about.notHereHeading")}>
          {i18n.t("about.notHere")}
        </Section>
        {email === null ? null : (
          <Section id="about-contact" title={i18n.t("about.contactHeading")}>
            {rich(
              i18n,
              "about.contact",
              { email },
              {
                link: (content) => (
                  <a href={`mailto:${email}`} className={linkClass}>
                    {content}
                  </a>
                ),
              },
            )}
          </Section>
        )}
        <Section id="about-data" title={i18n.t("about.dataHeading")}>
          {rich(
            i18n,
            "about.data",
            {},
            {
              full: (content) => (
                <a href="/llms-full.txt" className={linkClass}>
                  {content}
                </a>
              ),
              summary: (content) => (
                <a href="/llms.txt" className={linkClass}>
                  {content}
                </a>
              ),
              download: (content) => (
                <a href={i18n.path("/data/")} className={linkClass}>
                  {content}
                </a>
              ),
            },
          )}
        </Section>
        {updated === null ? null : (
          <p className="mt-10 text-sm text-muted-foreground">{i18n.t("about.updated", { date: i18n.date(updated) })}</p>
        )}
      </div>
    </div>
  );
}
