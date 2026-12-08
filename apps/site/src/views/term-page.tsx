import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { RankingCard } from "@/components/catalog/ranking-card";
import { JsonLd } from "@/components/site/json-ld";
import { NumericDistribution, OptionDistribution } from "@/features/glossary/term-distribution";
import { loadProducts } from "@/lib/catalog/data";
import {
  browseLinksFor,
  glossaryTerms,
  numericStats,
  optionShares,
  termBySlug,
  termHref,
} from "@/lib/catalog/glossary";
import { buildRankings } from "@/lib/catalog/rankings";
import { breadcrumbList, ldUrl } from "@/lib/publish/structured-data";
import { isNumeric } from "@/lib/site/model";
import { getI18n } from "@/lib/site/load";
import { cn } from "@/lib/utils";
import { pageMetadata } from "./page-metadata";
import { slugParams } from "./static-params";

export function termParams() {
  return slugParams(glossaryTerms(getI18n()).map((term) => term.slug));
}

export function termMetadata(locale: string | undefined, slug: string): Metadata {
  const i18n = getI18n(locale);
  const term = termBySlug(i18n, slug);
  if (term === undefined) return {};
  return pageMetadata(i18n, {
    title: i18n.t("meta.term.title", { name: term.name }),
    description: i18n.t("meta.term.description", { summary: term.summary }),
    path: `/glossary/${term.slug}/`,
  });
}

/** 术语页（页面清单 9，功能 11.3）：目录、是什么、怎么看、同类常见范围和分布小图、相关入口。 */
export function TermPage({ locale, slug }: { locale?: string; slug: string }) {
  const i18n = getI18n(locale);
  const term = termBySlug(i18n, slug) ?? notFound();
  const terms = glossaryTerms(i18n);
  const listed = loadProducts().filter((p) => p.availability === "available");
  const stats = isNumeric(term.def) ? numericStats(listed, term.key) : null;
  const shares = term.def.type === "enum" || term.def.type === "boolean" ? optionShares(listed, term.key) : [];
  const rankings = buildRankings(i18n.site, listed).filter((ranking) => ranking.key === term.key);
  const links = browseLinksFor(i18n, term.key);
  const glossaryLabel = i18n.t("glossary.heading");

  return (
    <div className="mx-auto grid max-w-[1168px] gap-x-16 px-5 pt-6 pb-16 md:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "DefinedTerm",
              name: term.name,
              description: term.summary,
              url: ldUrl(i18n, termHref(i18n, term)),
              inDefinedTermSet: {
                "@type": "DefinedTermSet",
                name: i18n.t("meta.glossary.title"),
                url: ldUrl(i18n, i18n.path("/glossary/")),
              },
            },
            breadcrumbList(i18n, [{ name: glossaryLabel, path: i18n.path("/glossary/") }, { name: term.name }]),
          ],
        }}
      />
      <aside aria-label={i18n.t("glossary.allTerms")} className="hidden lg:block">
        <div className="sticky top-28">
          <Link
            href={i18n.path("/glossary/")}
            className="text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            {glossaryLabel}
          </Link>
          <ul className="mt-3 space-y-0.5">
            {terms.map((other) => (
              <li key={other.slug}>
                <a
                  href={termHref(i18n, other)}
                  aria-current={other.slug === term.slug ? "page" : undefined}
                  className={cn(
                    "block rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    other.slug === term.slug && "bg-muted font-semibold text-foreground",
                  )}
                >
                  {other.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <article className="min-w-0">
        <nav aria-label={i18n.t("common.breadcrumb")} className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href={i18n.path("/glossary/")} className="hover:text-foreground hover:underline">
                {glossaryLabel}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-foreground">
              {term.name}
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 text-[32px] leading-tight font-semibold tracking-[-0.015em]">{term.name}</h1>
        <p className="mt-3 max-w-2xl text-lg">{term.summary}</p>
        {term.guide.length > 0 ? (
          <div className="mt-4 max-w-2xl space-y-3 leading-relaxed text-muted-foreground">
            {term.guide.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        ) : null}

        {stats || shares.length > 0 ? (
          <section aria-labelledby="typical" className="mt-10 border-t border-border pt-8">
            <h2 id="typical" className="text-[22px] font-semibold tracking-[-0.01em]">
              {i18n.t("glossary.across")}
            </h2>
            <div className="mt-4 max-w-2xl">
              {stats ? <NumericDistribution i18n={i18n} paramKey={term.key} stats={stats} products={listed} /> : null}
              {!stats && shares.length > 0 ? (
                <OptionDistribution i18n={i18n} paramKey={term.key} shares={shares} />
              ) : null}
            </div>
          </section>
        ) : null}

        {links.length > 0 || rankings.length > 0 ? (
          <section aria-labelledby="related" className="mt-10 border-t border-border pt-8">
            <h2 id="related" className="text-[22px] font-semibold tracking-[-0.01em]">
              {i18n.t("glossary.related")}
            </h2>
            {links.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {links.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className="flex h-10 items-center gap-1 rounded-full border border-input bg-card pr-3 pl-4 text-sm font-medium transition hover:border-foreground"
                    >
                      {link.label}
                      <ChevronRight className="size-4" strokeWidth={2.25} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            {rankings.length > 0 ? (
              <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 xl:grid-cols-3">
                {rankings.map((ranking) => (
                  <RankingCard key={ranking.slug} i18n={i18n} ranking={ranking} />
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section aria-labelledby="more-terms" className="mt-10 border-t border-border pt-8 lg:hidden">
          <h2 id="more-terms" className="text-lg font-semibold">
            {i18n.t("glossary.moreTerms")}
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
            {terms
              .filter((other) => other.slug !== term.slug)
              .map((other) => (
                <li key={other.slug}>
                  <a href={termHref(i18n, other)} className="text-sm underline-offset-2 hover:underline">
                    {other.name}
                  </a>
                </li>
              ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
