import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { JsonLd } from "@/components/site/json-ld";
import { ProsePage, proseLinkClass } from "@/components/site/prose-page";
import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";
import { ldUrl, organizationId, websiteId } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

// 联系页（/contact/）：一个邮箱，加上最常见的几类来信该写什么（纠错、补型号、撤图、用数据）。
// 站点没填联系邮箱时这一页没有内容：显示 404 并写不收录，站点地图和页脚都不链它（见 site-pages.ts）。

export function contactMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.contact.title"),
    description: i18n.t("meta.contact.description"),
    path: "/contact/",
  });
}

/** 来信的几类，顺序即页面上的顺序；文字在 contact.<键>。 */
const TOPICS = ["correction", "missing", "removal", "reuse"] as const;

function ContactStructuredData({ i18n }: { i18n: I18n }) {
  const url = ldUrl(i18n, i18n.path("/contact/"));
  return (
    <JsonLd
      data={{
        "@type": "ContactPage",
        "@id": url,
        url,
        name: i18n.t("meta.contact.title"),
        inLanguage: i18n.locale.tag,
        isPartOf: { "@id": websiteId(i18n) },
        about: { "@id": organizationId(i18n) },
      }}
    />
  );
}

export function ContactPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const email = i18n.site.config.contactEmail ?? notFound();
  const mail = (content: ReactNode) => (
    <a href={`mailto:${email}`} className={`${proseLinkClass} break-all`}>
      {content}
    </a>
  );
  return (
    <ProsePage heading={i18n.t("contact.heading")}>
      <ContactStructuredData i18n={i18n} />
      <p className="mt-4 text-lg leading-relaxed">{rich(i18n, "contact.intro", { email }, { link: mail })}</p>
      <ul className="mt-6 list-disc space-y-3 pl-5 leading-relaxed marker:text-muted-foreground">
        {TOPICS.map((topic) => (
          <li key={topic}>{i18n.t(["contact", topic])}</li>
        ))}
      </ul>
    </ProsePage>
  );
}
