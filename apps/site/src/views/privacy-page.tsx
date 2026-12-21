import type { Metadata } from "next";
import { JsonLd } from "@/components/site/json-ld";
import { ProseFootnote, ProsePage, ProseSection, proseLinkClass } from "@/components/site/prose-page";
import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";
import { ldUrl, organizationId, websiteId } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { CLOUDFLARE_PRIVACY_URL, GOOGLE_PRIVACY_URL, PRIVACY_UPDATED } from "@/lib/site/privacy";
import { pageMetadata } from "./page-metadata";

// 隐私页（/privacy/，页面清单 15，功能 20 的隐私政策部分）：照网站实际做的事写——没有账号、表单和评论，
// 网站自己不设 cookie；筛选、对比只在浏览器里算、记在网址上；托管在 Cloudflare（发布命令只发 Cloudflare Workers）。
// 站点开了年龄确认才写「选择记在浏览器里」，填了联系邮箱才写「来信怎么用」。
// 以后开广告（M7）时这一页必须跟着补上广告和 cookie 的说明，并改 lib/site/privacy.ts 的日期。

export function privacyMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.privacy.title"),
    description: i18n.t("meta.privacy.description"),
    path: "/privacy/",
  });
}

function PrivacyStructuredData({ i18n }: { i18n: I18n }) {
  const url = ldUrl(i18n, i18n.path("/privacy/"));
  return (
    <JsonLd
      data={{
        "@type": "WebPage",
        "@id": url,
        url,
        name: i18n.t("meta.privacy.title"),
        inLanguage: i18n.locale.tag,
        isPartOf: { "@id": websiteId(i18n) },
        publisher: { "@id": organizationId(i18n) },
        dateModified: PRIVACY_UPDATED,
      }}
    />
  );
}

export function PrivacyPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const config = i18n.site.config;
  const email = config.contactEmail;
  const hasAnalytics = config.gaMeasurementId !== undefined;
  return (
    <ProsePage heading={i18n.t("privacy.heading")}>
      <PrivacyStructuredData i18n={i18n} />
      <p className="mt-4 text-lg leading-relaxed">{i18n.t("privacy.intro")}</p>
      <ProseSection id="privacy-browser" title={i18n.t("privacy.browserHeading")} as="div">
        <p>{i18n.t(hasAnalytics ? "privacy.browserAnalytics" : "privacy.browser")}</p>
        {config.ageGate === true ? <p className="mt-3">{i18n.t("privacy.ageGate")}</p> : null}
      </ProseSection>
      <ProseSection id="privacy-hosting" title={i18n.t("privacy.hostingHeading")} as="div">
        <p>
          {rich(
            i18n,
            "privacy.hosting",
            {},
            {
              link: (content) => (
                <a href={CLOUDFLARE_PRIVACY_URL} className={proseLinkClass} rel="noopener">
                  {content}
                </a>
              ),
            },
          )}
        </p>
        {hasAnalytics ? (
          <p className="mt-3">
            {rich(
              i18n,
              "privacy.analytics",
              {},
              {
                link: (content) => (
                  <a href={GOOGLE_PRIVACY_URL} className={proseLinkClass} rel="noopener">
                    {content}
                  </a>
                ),
              },
            )}
          </p>
        ) : null}
      </ProseSection>
      <ProseSection id="privacy-links" title={i18n.t("privacy.linksHeading")}>
        {i18n.t("privacy.links")}
      </ProseSection>
      {email === null ? null : (
        <ProseSection id="privacy-email" title={i18n.t("privacy.emailHeading")}>
          {rich(
            i18n,
            "privacy.email",
            { email },
            {
              link: (content) => (
                <a href={`mailto:${email}`} className={`${proseLinkClass} break-all`}>
                  {content}
                </a>
              ),
            },
          )}
        </ProseSection>
      )}
      <ProseFootnote>{i18n.t("privacy.updated", { date: i18n.date(PRIVACY_UPDATED) })}</ProseFootnote>
    </ProsePage>
  );
}
