import type { CSSProperties } from 'react';
import type { ParameterDefinition, ParameterPosition } from '@wiki-forge/catalog';
import { formatFact } from '@wiki-forge/catalog';

interface ParameterMiniScaleProps {
  readonly definition: ParameterDefinition;
  readonly position: ParameterPosition | undefined;
  readonly size?: 'normal' | 'detail';
}

export function isUsableParameterPosition(
  position: ParameterPosition | undefined,
): position is ParameterPosition {
  return (
    position !== undefined &&
    position.count >= 3 &&
    Number.isFinite(position.value) &&
    Number.isFinite(position.min) &&
    Number.isFinite(position.max) &&
    position.max > position.min
  );
}

function displayValue(value: number, definition: ParameterDefinition): string {
  return formatFact({ value, unit: definition.unit, sources: [] }, definition).primary;
}

export function ParameterMiniScale({
  definition,
  position,
  size = 'normal',
}: ParameterMiniScaleProps) {
  if (!isUsableParameterPosition(position)) return null;

  const percent = Math.min(
    100,
    Math.max(0, ((position.value - position.min) / (position.max - position.min)) * 100),
  );
  const style = { '--parameter-mini-position': `${String(percent)}%` } as CSSProperties;
  const value = displayValue(position.value, definition);
  const label = `${definition.label}: ${value}; ${String(position.count)} recorded samples; ${String(position.lowerCount)} lower and ${String(position.equalCount)} at this value.`;

  return (
    <span
      aria-label={label}
      className="catalog-parameter-mini-scale"
      data-parameter-mini-scale={definition.key}
      data-size={size}
      role="img"
      style={style}
      tabIndex={0}
      title={label}
    >
      <span aria-hidden="true" className="catalog-parameter-mini-scale__ticks">
        {[0, 1, 2, 3, 4].map((tick) => (
          <span key={tick} />
        ))}
      </span>
      <span aria-hidden="true" className="catalog-parameter-mini-scale__marker" />
    </span>
  );
}
