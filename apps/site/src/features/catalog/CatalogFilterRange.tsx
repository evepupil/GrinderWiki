import { useState } from 'react';
import type { ParameterDefinition } from '@wiki-forge/catalog';
import { filterUnit, fromDisplayFilter, toDisplayFilter } from '@wiki-forge/catalog';
import { Input } from '../../components/ui/Input';

interface CatalogFilterRangeProps {
  readonly definition: ParameterDefinition;
  readonly value: { readonly min?: number; readonly max?: number } | undefined;
  readonly onChange: (value: { readonly min?: number; readonly max?: number } | undefined) => void;
}

function displayValue(value: number | undefined, definition: ParameterDefinition): string {
  if (value === undefined) return '';
  return String(Number(toDisplayFilter(value, definition).toPrecision(6)));
}

export function CatalogFilterRange({ definition, value, onChange }: CatalogFilterRangeProps) {
  const [min, setMin] = useState(() => displayValue(value?.min, definition));
  const [max, setMax] = useState(() => displayValue(value?.max, definition));
  const [error, setError] = useState('');
  const unit = filterUnit(definition);

  const apply = (): void => {
    const parsedMin = min.trim() === '' ? undefined : Number(min);
    const parsedMax = max.trim() === '' ? undefined : Number(max);
    if (
      (parsedMin !== undefined && (!Number.isFinite(parsedMin) || parsedMin < 0)) ||
      (parsedMax !== undefined && (!Number.isFinite(parsedMax) || parsedMax < 0))
    ) {
      setError('Enter a valid non-negative value.');
      return;
    }
    if (parsedMin !== undefined && parsedMax !== undefined && parsedMin > parsedMax) {
      setError('Minimum must not exceed maximum.');
      return;
    }
    setError('');
    onChange({
      ...(parsedMin === undefined ? {} : { min: fromDisplayFilter(parsedMin, definition) }),
      ...(parsedMax === undefined ? {} : { max: fromDisplayFilter(parsedMax, definition) }),
    });
  };

  return (
    <div className="catalog-range-filter" data-filter-key={definition.key}>
      <div className="catalog-range-filter__inputs">
        <label className="catalog-range-filter__field">
          <span>Min{unit ? ` (${unit})` : ''}</span>
          <Input
            aria-describedby={error ? `${definition.key}-range-error` : undefined}
            aria-label={`${definition.label} minimum${unit ? ` in ${unit}` : ''}`}
            inputMode="decimal"
            min="0"
            onBlur={apply}
            onChange={(event) => {
              setMin(event.currentTarget.value);
            }}
            step="any"
            type="number"
            value={min}
          />
        </label>
        <label className="catalog-range-filter__field">
          <span>Max{unit ? ` (${unit})` : ''}</span>
          <Input
            aria-describedby={error ? `${definition.key}-range-error` : undefined}
            aria-label={`${definition.label} maximum${unit ? ` in ${unit}` : ''}`}
            inputMode="decimal"
            min="0"
            onBlur={apply}
            onChange={(event) => {
              setMax(event.currentTarget.value);
            }}
            step="any"
            type="number"
            value={max}
          />
        </label>
      </div>
      {error && (
        <p
          className="catalog-range-filter__error"
          id={`${definition.key}-range-error`}
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
