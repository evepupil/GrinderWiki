import type { SiteModel } from "./model";

// 展示配置里用到的每一样东西，站点包的默认语言文件里都得有对应的文字：参数名、场景名、筛选标题……
// 其他语言缺的句子会退回默认语言，所以只查默认语言。构建时一次列全，免得上线后才发现空着。

type Has = (path: readonly string[]) => boolean;

export function missingMessages(site: SiteModel, has: Has): string[] {
  const missing: string[] = [];
  const need = (...path: string[]) => {
    if (!has(path)) missing.push(path.join("."));
  };
  const display = site.display;

  const shownParams = new Set([
    ...site.params.map((def) => def.key),
    ...(display.keyFacts.manual ? [display.keyFacts.manual] : []),
  ]);
  for (const key of shownParams) {
    const def = site.paramByKey.get(key);
    if (def === undefined) continue;
    need("params", key, "name");
    need("params", key, "description");
    if (def.type === "enum" || def.type === "multiselect")
      def.options.forEach((option) => need("params", key, "options", option));
    if (def.better !== undefined) need("params", key, "best");
    if (def.position) {
      need("params", key, "more");
      need("params", key, "less");
    }
  }
  display.specGroups.forEach((group) => need("groups", group.id));
  display.scenes.forEach((scene) => {
    need("scenes", scene.id, "label");
    need("scenes", scene.id, "title");
    need("scenes", scene.id, "results");
  });
  display.filters.forEach((filter) => {
    if ("builtin" in filter) return;
    need("filters", filter.id, filter.control === "feature" ? "label" : "title");
  });
  display.search.segments.forEach((segment) =>
    segment.presets?.forEach((preset) => need("filters", segment.filter, "presets", preset.id)),
  );
  display.sort.fields.forEach((field) => {
    need("sort", field.id, "asc", "short");
    need("sort", field.id, "desc", "short");
  });
  display.highlights.forEach((item) => {
    if (item.kind === "option") {
      Object.keys(item.icons).forEach((option) => {
        need("highlights", item.id, option, "title");
        need("highlights", item.id, option, "text");
      });
    } else {
      need("highlights", item.id, "title");
      need("highlights", item.id, "text");
    }
  });
  display.superlatives.forEach((key) => {
    need("superlatives", key, "label");
    need("superlatives", key, "text");
  });
  display.questions.forEach((question) => {
    need("questions", question.id, "question");
    need("questions", question.id, "answer");
  });
  display.rankings.metrics.forEach((metric) =>
    display.rankings.scopes.forEach((scope) => need("rankings", "titles", metric.param, scope.id)),
  );
  display.differences.options.forEach((key) => need("differences", "options", key));
  display.differences.numbers.forEach((key) => {
    need("differences", "numbers", key, "pair");
    need("differences", "numbers", key, "group");
  });
  display.differences.flags.forEach((key) => need("differences", "flags", key));
  Object.values(display.glossary.links)
    .flat()
    .forEach((link) => {
      if ("label" in link) need("glossaryLinks", link.label);
    });
  return missing;
}
