import type { FormattedFact, NumericRange, ParameterDefinition, ProductFact } from '../types.js';
import { isValidDateValue } from '../schema/primitives.js';

const GRAMS_PER_POUND = 453.59237;
const GRAMS_PER_OUNCE = 28.349523125;
const MILLIMETERS_PER_INCH = 25.4;

function formatNumber(value: number, minimumPrecision = 2): string {
  if (!Number.isFinite(value)) return new Intl.NumberFormat('en-US').format(value);
  if (value === 0) return '0';

  for (let precision = minimumPrecision; precision <= 12; precision += 1) {
    const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: precision }).format(
      value,
    );
    if (Number(formatted.replaceAll(',', '')) !== 0) return formatted;
  }
  return '<0.000000000001';
}

function isNumericRange(value: ProductFact['value']): value is NumericRange {
  return typeof value === 'object' && !Array.isArray(value) && 'min' in value && 'max' in value;
}

function optionLabel(value: string): string {
  const known: Readonly<Record<string, string>> = {
    AeroPress: 'AeroPress',
    'French press': 'French press',
  };
  const preserved = known[value];
  if (preserved !== undefined) return preserved;
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function formatRange(min: number, max: number, suffix: string): string {
  const values = `${formatNumber(min)} - ${formatNumber(max)}`;
  return suffix.length === 0 ? values : `${values} ${suffix}`;
}

function metricValue(value: number, definition: ParameterDefinition): string {
  const unit = definition.unit;
  if (unit === 'mm') return `${formatNumber(value / MILLIMETERS_PER_INCH)} in`;
  if (unit === 'g' && definition.key === 'weight') {
    return value >= GRAMS_PER_POUND
      ? `${formatNumber(value / GRAMS_PER_POUND)} lb`
      : `${formatNumber(value / GRAMS_PER_OUNCE)} oz`;
  }
  if (unit === 'g' && definition.key === 'capacity')
    return `${formatNumber(value / GRAMS_PER_OUNCE)} oz`;
  if (unit === 'year' || unit === 'count' || unit === null) return formatNumber(value);
  return `${formatNumber(value)} ${unit}`;
}

function secondaryValue(value: number, definition: ParameterDefinition): string | null {
  if (definition.unit === 'mm') return `${formatNumber(value)} mm`;
  if (definition.unit === 'g' && (definition.key === 'weight' || definition.key === 'capacity')) {
    return `${formatNumber(value)} g`;
  }
  return null;
}

function numericFact(value: number | NumericRange, definition: ParameterDefinition): FormattedFact {
  if (typeof value === 'number') {
    return {
      primary: metricValue(value, definition),
      secondary: secondaryValue(value, definition),
    };
  }

  const rangeUsesPounds =
    definition.unit === 'g' && definition.key === 'weight' && value.max >= GRAMS_PER_POUND;
  const displayRange = (min: number, max: number): string => {
    if (definition.unit === 'mm') {
      return formatRange(min / MILLIMETERS_PER_INCH, max / MILLIMETERS_PER_INCH, 'in');
    }
    if (definition.unit === 'g' && definition.key === 'weight') {
      const divisor = rangeUsesPounds ? GRAMS_PER_POUND : GRAMS_PER_OUNCE;
      return formatRange(min / divisor, max / divisor, rangeUsesPounds ? 'lb' : 'oz');
    }
    if (definition.unit === 'g' && definition.key === 'capacity') {
      return formatRange(min / GRAMS_PER_OUNCE, max / GRAMS_PER_OUNCE, 'oz');
    }
    return formatRange(
      min,
      max,
      definition.unit === 'year' || definition.unit === 'count' ? '' : (definition.unit ?? ''),
    );
  };
  const displaySecondaryRange = (min: number, max: number): string | null => {
    if (definition.unit === 'mm') return formatRange(min, max, 'mm');
    if (definition.unit === 'g' && (definition.key === 'weight' || definition.key === 'capacity')) {
      return formatRange(min, max, 'g');
    }
    return null;
  };

  return {
    primary: displayRange(value.min, value.max),
    secondary: displaySecondaryRange(value.min, value.max),
  };
}

export function formatFact(
  fact: ProductFact | undefined,
  definition: ParameterDefinition,
): FormattedFact {
  if (fact === undefined) return { primary: '\u2014', secondary: null };

  const value = fact.value;
  if (typeof value === 'number' || isNumericRange(value)) return numericFact(value, definition);
  if (typeof value === 'boolean') return { primary: value ? 'Yes' : 'No', secondary: null };
  if (typeof value === 'string') {
    return {
      primary: definition.type === 'enum' ? optionLabel(value) : value,
      secondary: null,
    };
  }
  return { primary: value.map(optionLabel).join(', '), secondary: null };
}

export function formatDate(date: string): string {
  if (!isValidDateValue(date)) throw new RangeError('Invalid date');
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
}
