import type { ParameterDefinition } from '../types.js';

export function filterUnit(definition: ParameterDefinition): string | null {
  if (definition.unit === 'mm') return 'in';
  if (definition.unit === 'g') return definition.key === 'weight' ? 'lb' : 'oz';
  return definition.unit;
}

function filterFactor(definition: ParameterDefinition): number {
  if (definition.unit === 'mm') return 25.4;
  if (definition.unit === 'g') return definition.key === 'weight' ? 453.59237 : 28.349523125;
  return 1;
}

export function toDisplayFilter(value: number, definition: ParameterDefinition): number {
  return value / filterFactor(definition);
}

export function fromDisplayFilter(value: number, definition: ParameterDefinition): number {
  return value * filterFactor(definition);
}
