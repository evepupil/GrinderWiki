import type { Metadata } from "next";
import { JsonLd } from "@/components/site/json-ld";
import { glossaryTerms, termHref, type GlossaryTerm } from "@/lib/catalog/glossary";
import { ldUrl } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { cn } from "@/lib/utils";
import { pageMetadata } from "./page-metadata";

export function glossaryMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.glossary.title"),
    description: i18n.t("meta.glossary.description"),
    path: "/glossary/",
  });
}

/** 术语名按哪个字母归组：去掉重音后的首字母，例如 Ä 归到 A。 */
function initialOf(name: string, tag: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .slice(0, 1)
    .toLocaleUpperCase(tag);
}

/**
 * 术语总表（页面清单 8，功能 11.4）：按字母跳转，每个参数一句解释，点进术语页。
 * 这种语言没有字母表时（例如日文）不分组，直接列全部术语。
 */
export function GlossaryPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const terms = glossaryTerms(i18n);
  const alphabet = [...i18n.t("glossary.alphabet")];
  const groups: { letter: string | null; terms: readonly GlossaryTerm[] }[] =
    alphabet.length === 0
      ? [{ letter: null, terms }]
      : alphabet
          .map((letter) => ({
            letter,
            terms: terms.filter((term) => initialOf(term.name, i18n.locale.tag) === letter),
          }))
          .filter((group) => group.terms.length > 0);
  const present = new Set(groups.map((group) => group.letter));

  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <JsonLd
        data={{
          "@type": "DefinedTermSet",
          name: i18n.t("meta.glossary.title"),
          url: ldUrl(i18n, i18n.path("/glossary/")),
          hasDefinedTerm: terms.map((term) => ({
            "@type": "DefinedTerm",
            name: term.name,
            description: term.summary,
            url: ldUrl(i18n, termHref(i18n, term)),
          })),
        }}
      />
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{i18n.t("glossary.heading")}</h1>
      {alphabet.length > 0 ? (
        <nav aria-label={i18n.t("glossary.jump")} className="mt-5">
          <ul className="flex flex-wrap gap-1.5">
            {alphabet.map((letter) => (
              <li key={letter}>
                {present.has(letter) ? (
                  <a
                    href={`#letter-${letter}`}
                    className="grid size-9 place-items-center rounded-full border border-input bg-card text-sm font-semibold transition hover:border-foreground"
                  >
                    {letter}
                  </a>
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn("grid size-9 place-items-center text-sm font-semibold text-muted-foreground/40")}
                  >
                    {letter}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {groups.map((group) => (
        <section
          key={group.letter ?? "all"}
          id={group.letter === null ? undefined : `letter-${group.letter}`}
          className="mt-10 scroll-mt-28"
        >
          {group.letter === null ? null : (
            <h2 className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">{group.letter}</h2>
          )}
          <ul className="mt-4 grid gap-x-12 gap-y-5 md:grid-cols-2">
            {group.terms.map((term) => (
              <li key={term.slug}>
                <a href={termHref(i18n, term)} className="font-semibold underline-offset-2 hover:underline">
                  {term.name}
                </a>
                <p className="text-muted-foreground">{term.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
