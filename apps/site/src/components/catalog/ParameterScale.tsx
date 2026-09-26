import type { CSSProperties } from 'react';
import type { ParameterDefinition, ParameterPosition, ProductFact } from '@wiki-forge/catalog';
import { formatFact } from '@wiki-forge/catalog';
import { FactValue } from './FactValue';

interface ParameterScaleProps {
  readonly definition: ParameterDefinition;
  readonly fact: ProductFact | undefined;
  readonly position: ParameterPosition;
  readonly sourceNumber?: number;
  readonly leader: boolean;
}

function formattedPosition(value: number, definition: ParameterDefinition): string {
  return formatFact(
    {
      value,
      unit: definition.unit,
      sources: [],
    },
    definition,
  ).primary;
}

export function ParameterScale({
  definition,
  fact,
  position,
  sourceNumber,
  leader,
}: ParameterScaleProps) {
  if (
    !Number.isFinite(position.value) ||
    !Number.isFinite(position.min) ||
    !Number.isFinite(position.max) ||
    position.max <= position.min ||
    position.count < 3
  ) {
    return null;
  }

  const relativePosition = Math.min(
    100,
    Math.max(0, ((position.value - position.min) / (position.max - position.min)) * 100),
  );
  const scaleStyle = {
    '--parameter-position': `${String(relativePosition)}%`,
  } as CSSProperties;
  const leaderLabel =
    definition.preferredDirection === 'lower' ? 'Lowest recorded' : 'Highest recorded';

  return (
    <article
      aria-label={`${definition.label} position among ${String(position.count)} recorded products`}
      className="product-parameter-scale"
      data-parameter-scale={definition.key}
    >
      <div className="product-parameter-scale__heading">
        <a
          className="product-parameter-scale__label"
          href={`/glossary/${encodeURIComponent(definition.key)}/`}
        >
          {definition.label}
        </a>
        <div className="product-parameter-scale__links">
          {leader && <span className="product-parameter-scale__leader">{leaderLabel}</span>}
          {definition.preferredDirection !== undefined && (
            <a href={`/rankings/${encodeURIComponent(definition.key)}/`}>View ranking</a>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="product-parameter-scale__track" style={scaleStyle}>
        <div className="product-parameter-scale__ticks">
          {[0, 1, 2, 3, 4].map((tick) => (
            <span key={tick} />
          ))}
        </div>
        <span className="product-parameter-scale__marker" />
      </div>
      <div className="product-parameter-scale__range" aria-hidden="true">
        <span>{formattedPosition(position.min, definition)}</span>
        <span>{formattedPosition(position.max, definition)}</span>
      </div>
      <div className="product-parameter-scale__value">
        <FactValue
          definition={definition}
          fact={fact}
          {...(sourceNumber === undefined ? {} : { sourceNumber })}
        />
        <p>
          {String(position.count)} models in this group · {String(position.lowerCount)} lower ·{' '}
          {String(position.equalCount)} equal
        </p>
      </div>
    </article>
  );
}
