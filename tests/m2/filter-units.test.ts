import { describe, expect, it } from 'vitest';
import type { ParameterDefinition } from '../../packages/catalog/src/types.js';
import {
  filterUnit,
  fromDisplayFilter,
  toDisplayFilter,
} from '../../packages/catalog/src/units/filter.js';
import { expectDefined } from '../m1/helpers.js';
import { M2_CATEGORY } from './fixtures.js';

function definition(key: string): ParameterDefinition {
  return expectDefined(M2_CATEGORY.parameters.find((parameter) => parameter.key === key));
}

describe('M2 filter units', () => {
  it('selects inches, pounds, and ounces for the corresponding canonical units', () => {
    expect(filterUnit(definition('burr_diameter'))).toBe('in');
    expect(filterUnit(definition('weight'))).toBe('lb');
    expect(filterUnit(definition('power'))).toBe('W');
    expect(filterUnit(definition('release_year'))).toBe('year');
    expect(filterUnit(definition('drive_type'))).toBeNull();

    const capacity: ParameterDefinition = {
      ...definition('weight'),
      key: 'capacity',
      unit: 'g',
    };
    expect(filterUnit(capacity)).toBe('oz');
  });

  it('converts exact imperial boundaries and round-trips filter values', () => {
    const diameter = definition('burr_diameter');
    const weight = definition('weight');
    const capacity: ParameterDefinition = { ...weight, key: 'capacity' };

    expect(toDisplayFilter(25.4, diameter)).toBe(1);
    expect(fromDisplayFilter(1, diameter)).toBe(25.4);
    expect(toDisplayFilter(453.59237, weight)).toBe(1);
    expect(fromDisplayFilter(1, weight)).toBe(453.59237);
    expect(toDisplayFilter(28.349523125, capacity)).toBe(1);
    expect(fromDisplayFilter(1, capacity)).toBe(28.349523125);

    for (const [value, parameter] of [
      [0, diameter],
      [0.1, diameter],
      [25.4, diameter],
      [0, weight],
      [1, weight],
      [453.59237, weight],
      [28.349523125, capacity],
      [900, capacity],
    ] as const) {
      expect(fromDisplayFilter(toDisplayFilter(value, parameter), parameter)).toBeCloseTo(
        value,
        10,
      );
    }
  });
});
