import { SourceMarks } from "@/components/catalog/source-marks";
import { SpecLabel } from "@/components/catalog/spec-label";
import { displaySpec } from "@/lib/catalog/display";
import { groupedParameters } from "@/lib/catalog/parameters";
import type { GeneratedAnswer } from "@/lib/catalog/questions";
import { formatCheckedDate, sourceHost, type SourceNumbering } from "@/lib/catalog/sources";
import { enumValue } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";

/** 完整参数表（功能 6.3～6.6）：按分组两列排，参数名可看解释，值带来源角标，缺的写「—」。 */
export function SpecSections({ product, numbering }: { product: Product; numbering: SourceNumbering }) {
  const groups = groupedParameters(enumValue(product, "grinder_type") === "manual");
  return (
    <div>
      <h2 id="specs" className="text-[22px] font-semibold tracking-[-0.01em]">
        Specifications
      </h2>
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`group-${group.key}`} className="mt-8">
          <h3 id={`group-${group.key}`} className="font-semibold">
            {group.label}
          </h3>
          <dl className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2">
            {group.parameters.map((def) => {
              const value = displaySpec(def, product.specs[def.key]);
              return (
                <div key={def.key} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">
                    <SpecLabel label={def.label} description={def.description} />
                  </dt>
                  <dd className="mt-1 break-words">
                    {value ? (
                      <>
                        <span className="tabular-nums">{value.text}</span>
                        {value.metric ? (
                          <span className="text-muted-foreground tabular-nums"> ({value.metric})</span>
                        ) : null}
                        <SourceMarks marks={numbering.marksFor(def.key)} sources={numbering.sources} />
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** 由参数生成的问答（功能 10.6），答案带来源角标。 */
export function ProductAnswers({
  answers,
  numbering,
}: {
  answers: readonly GeneratedAnswer[];
  numbering: SourceNumbering;
}) {
  if (answers.length === 0) return null;
  return (
    <div>
      <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Quick answers</h2>
      <dl className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {answers.map((item) => (
          <div key={item.question}>
            <dt className="font-semibold">{item.question}</dt>
            <dd className="mt-1 text-muted-foreground">
              {item.answer}
              <SourceMarks marks={item.keys.flatMap((key) => numbering.marksFor(key))} sources={numbering.sources} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** 页面底部的来源列表（功能 6.4、2.11），编号和角标对应。 */
export function SourceList({ numbering }: { numbering: SourceNumbering }) {
  if (numbering.sources.length === 0) return null;
  return (
    <div>
      <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Sources</h2>
      <ol className="mt-5 space-y-4">
        {numbering.sources.map((source) => (
          <li key={source.number} className="flex gap-3">
            <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{source.number}.</span>
            <div className="min-w-0">
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium break-words underline underline-offset-2"
              >
                {source.title}
              </a>
              <p className="text-sm text-muted-foreground">
                {sourceHost(source.url)} · Checked {formatCheckedDate(source.retrievedAt)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
