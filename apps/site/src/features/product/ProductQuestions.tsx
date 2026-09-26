import type { CategoryDefinition, PublicProduct } from '@wiki-forge/catalog';
import { formatFact } from '@wiki-forge/catalog';
import { FactValue } from '../../components/catalog/FactValue';

interface ProductQuestionsProps {
  readonly category: CategoryDefinition;
  readonly product: PublicProduct;
  readonly sourceNumberByParameter: Readonly<Record<string, number>>;
}

const QUESTION_ORDER = [
  'weight',
  'capacity',
  'burr_diameter',
  'burr_shape',
  'grinder_type',
  'adjustment',
  'power',
] as const;

const QUESTIONS: Readonly<Record<string, string>> = {
  weight: 'How much does it weigh?',
  capacity: 'What is its capacity?',
  burr_diameter: 'What is the burr diameter?',
  burr_shape: 'What is the burr shape?',
  adjustment: 'How is the grind adjustment described?',
  power: 'What is its power rating?',
};

function orderedDefinitions(category: CategoryDefinition) {
  const seen = new Set<string>();
  const definitions = [];
  for (const key of QUESTION_ORDER) {
    const definition = category.parameters.find((item) => item.key === key);
    if (definition !== undefined) {
      seen.add(key);
      definitions.push(definition);
    }
  }
  for (const definition of category.parameters) {
    if (!seen.has(definition.key)) definitions.push(definition);
  }
  return definitions;
}

export function ProductQuestions({
  category,
  product,
  sourceNumberByParameter,
}: ProductQuestionsProps) {
  const questions = orderedDefinitions(category)
    .flatMap((definition) => {
      const fact = product.facts[definition.key];
      const question =
        QUESTIONS[definition.key] ?? `What is the ${definition.label.toLocaleLowerCase('en-US')}?`;
      if (fact === undefined || fact.sources.length === 0) return [];
      return [{ definition, fact, question }];
    })
    .slice(0, 5);

  if (questions.length === 0) return null;
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: questions.map(({ definition, fact, question }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: formatFact(fact, definition).primary,
        citation: fact.sources.map((source) => ({ '@type': 'CreativeWork', url: source.url })),
      },
    })),
  };

  return (
    <section
      aria-labelledby="product-questions-title"
      className="product-content-section product-questions"
      data-product-questions
    >
      <h2 id="product-questions-title">Common questions</h2>
      <ol className="product-questions__list">
        {questions.map(({ definition, fact, question }) => (
          <li className="product-question" key={definition.key}>
            <h3>
              <a href={`/glossary/${encodeURIComponent(definition.key)}/`}>{question}</a>
            </h3>
            <FactValue
              definition={definition}
              fact={fact}
              {...(sourceNumberByParameter[definition.key] === undefined
                ? {}
                : { sourceNumber: sourceNumberByParameter[definition.key] })}
            />
          </li>
        ))}
      </ol>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replaceAll('<', '\\u003c'),
        }}
      />
    </section>
  );
}
