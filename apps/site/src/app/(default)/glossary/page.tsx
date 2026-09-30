import type { Metadata } from "next";
import { GLOSSARY, termHref } from "@/lib/catalog/glossary";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Coffee grinder glossary",
  description: "What each coffee grinder spec means and how to read it: burr size, burr shape, adjustment and more.",
  alternates: { canonical: "/glossary/" },
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** 术语总表（页面清单 8，功能 11.4）：A～Z 跳转，每个参数一句解释，点进术语页。 */
export default function GlossaryPage() {
  const groups = ALPHABET.map((letter) => ({
    letter,
    terms: GLOSSARY.filter((term) => term.name.toUpperCase().startsWith(letter)),
  })).filter((group) => group.terms.length > 0);
  const present = new Set(groups.map((group) => group.letter));

  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">Glossary</h1>
      <nav aria-label="Jump to letter" className="mt-5">
        <ul className="flex flex-wrap gap-1.5">
          {ALPHABET.map((letter) => (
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
      {groups.map((group) => (
        <section key={group.letter} id={`letter-${group.letter}`} className="mt-10 scroll-mt-28">
          <h2 className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">{group.letter}</h2>
          <ul className="mt-4 grid gap-x-12 gap-y-5 md:grid-cols-2">
            {group.terms.map((term) => (
              <li key={term.slug}>
                <a href={termHref(term)} className="font-semibold underline-offset-2 hover:underline">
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
