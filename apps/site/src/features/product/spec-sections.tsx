import { MissingValue } from "@/components/catalog/missing-value";
import { SourceMarks } from "@/components/catalog/source-marks";
import { SpecLabel } from "@/components/catalog/spec-label";
import { displaySpec } from "@/lib/catalog/display";
import { paramDescription, paramName, specGroupsFor } from "@/lib/catalog/parameters";
import { positionSummary } from "@/lib/catalog/position";
import type { GeneratedAnswer } from "@/lib/catalog/questions";
import { sourceMeta, type SourceNumbering } from "@/lib/catalog/sources";
import type { Product } from "@/lib/catalog/types";
import { missingState, valueState } from "@/lib/catalog/value-status";
import type { I18n } from "@/lib/i18n/translator";
import { SpecGroup } from "./spec-group";

/** 同类水平刻度（功能 10.1）：一条短线，圆点标出这款在同类里的位置，左小右大。 */
function PositionScale({ fraction }: { fraction: number }) {
  return (
    <span aria-hidden="true" className="relative inline-block h-1 w-10 shrink-0 rounded-full bg-input">
      <span
        className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground"
        style={{ left: `${String(Math.round(fraction * 100))}%` }}
      />
    </span>
  );
}

/**
 * 完整参数表（功能 6.3～6.6）：按分组两列排，参数名可看解释，值带来源角标；没有值的写「未公开」或「来源说法不一」，
 * 这款产品用不上的参数（例如手摇磨的电机）整行不显示。
 * 标了位置刻度的数值参数下面写出在同类里的位置（功能 10.1），同类指全站在售的同一类产品。
 */
export function SpecSections({
  i18n,
  product,
  numbering,
  population,
}: {
  i18n: I18n;
  product: Product;
  numbering: SourceNumbering;
  population: readonly Product[];
}) {
  return (
    <div>
      <h2 id="specs" className="text-[22px] font-semibold tracking-[-0.01em]">
        {i18n.t("product.specifications")}
      </h2>
      <div className="max-sm:mt-4 max-sm:border-t max-sm:border-border">
        {specGroupsFor(i18n, product).map((group, index) => (
          <SpecGroup key={group.id} id={group.id} label={group.label} defaultOpen={index === 0}>
            <dl className="grid gap-x-10 gap-y-5 sm:mt-4 sm:grid-cols-2">
              {group.params.map((def) => {
                const value = displaySpec(i18n, def.key, product.specs[def.key]);
                const state = valueState(i18n.site, product, def.key);
                const position =
                  value && def.position ? positionSummary(i18n, product, def.key, population) : undefined;
                return (
                  <div key={def.key} className="min-w-0">
                    <dt className="text-sm text-muted-foreground">
                      <SpecLabel label={paramName(i18n, def.key)} description={paramDescription(i18n, def.key)} />
                    </dt>
                    <dd className="mt-1 break-words">
                      {value ? (
                        <>
                          <span className="tabular-nums">{value.text}</span>
                          {value.metric ? (
                            <span className="text-muted-foreground tabular-nums"> ({value.metric})</span>
                          ) : null}
                          <SourceMarks marks={numbering.marksFor(def.key)} sources={numbering.sources} />
                          {position ? (
                            <span className="mt-1.5 flex items-center gap-2 text-[13px] leading-4 text-muted-foreground">
                              <PositionScale fraction={position.fraction} />
                              {position.text}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <MissingValue i18n={i18n} state={missingState(state)} />
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </SpecGroup>
        ))}
      </div>
    </div>
  );
}

/** 由参数生成的问答（功能 10.6），答案带来源角标。 */
export function ProductAnswers({
  i18n,
  answers,
  numbering,
}: {
  i18n: I18n;
  answers: readonly GeneratedAnswer[];
  numbering: SourceNumbering;
}) {
  if (answers.length === 0) return null;
  return (
    <div>
      <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{i18n.t("product.quickAnswers")}</h2>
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
export function SourceList({ i18n, numbering }: { i18n: I18n; numbering: SourceNumbering }) {
  if (numbering.sources.length === 0) return null;
  return (
    <div>
      <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{i18n.t("product.sources")}</h2>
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
              <p className="text-sm text-muted-foreground">{sourceMeta(i18n, source)}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
