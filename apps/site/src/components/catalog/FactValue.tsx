import type { ParameterDefinition, ProductFact } from '@wiki-forge/catalog';
import { formatFact } from '@wiki-forge/catalog';
import { SourcePopover } from './SourcePopover';

export interface FactValueProps {
  fact: ProductFact | undefined;
  definition: ParameterDefinition;
  sourceNumber?: number;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function FactValue({ fact, definition, sourceNumber = 1 }: FactValueProps) {
  const formatted = formatFact(fact, definition);
  const manualUrl =
    definition.key === 'manual_url' &&
    fact !== undefined &&
    typeof fact.value === 'string' &&
    isHttpUrl(fact.value)
      ? fact.value
      : null;

  return (
    <div className="catalog-fact-value">
      <div className="catalog-fact-value__main">
        {manualUrl === null ? (
          <span
            className={
              definition.type === 'number'
                ? 'catalog-fact-value__text catalog-fact-value__text--numeric'
                : 'catalog-fact-value__text'
            }
          >
            {formatted.primary}
          </span>
        ) : (
          <a
            aria-label={`Manual for ${definition.label}`}
            className="catalog-fact-value__manual"
            href={manualUrl}
          >
            Manual
          </a>
        )}
        {fact !== undefined && fact.sources.length > 0 && (
          <SourcePopover
            label={`View source for ${definition.label}`}
            number={sourceNumber}
            sources={fact.sources}
          />
        )}
      </div>
      {formatted.secondary !== null && (
        <span className="catalog-fact-value__secondary">{formatted.secondary}</span>
      )}
    </div>
  );
}
