import type { QueryResult } from '../contracts.js';
import { generateCatalogProduct } from './fixture.js';
import type { ScenarioInputs } from './plans.js';

export interface ScenarioExpectation {
  readonly expectation: unknown;
  readonly matched: boolean;
  detail?: string | undefined;
}

interface ParsedRow {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly document: Record<string, unknown>;
}

function parseRows(result: QueryResult): ParsedRow[] {
  const documentIndex = result.columns.indexOf('document');
  if (documentIndex === -1) throw new Error('Scenario result has no document column');
  return result.rows.map((row) => {
    const raw = row[documentIndex];
    if (typeof raw !== 'string') throw new Error('Scenario document is not text');
    const document: unknown = JSON.parse(raw);
    if (typeof document !== 'object' || document === null) {
      throw new Error('Scenario document is not an object');
    }
    const record = document as Record<string, unknown>;
    return {
      slug: String(record['slug']),
      brand: String(record['brand']),
      model: String(record['model']),
      document: record,
    };
  });
}

function factValue(row: ParsedRow, key: string): unknown {
  const facts = row.document['facts'];
  if (typeof facts !== 'object' || facts === null) return undefined;
  const fact = (facts as Record<string, unknown>)[key];
  if (typeof fact !== 'object' || fact === null) return undefined;
  return (fact as Record<string, unknown>)['value'];
}

function rowsMatchBrandWeightElectric(
  row: ParsedRow,
  brand: string,
  min: number,
  max: number,
): boolean {
  if (row.brand !== brand) return false;
  if (factValue(row, 'grinder_type') !== 'electric') return false;
  const weight = factValue(row, 'weight');
  return typeof weight === 'number' && weight >= min && weight <= max;
}

/**
 * Hand-computed expectations straight from the deterministic fixture generator.
 * These never read SQL results, so both engines can be wrong the same way without passing.
 */
export function expectationFor(
  scenarioId: string,
  inputs: ScenarioInputs,
  rowCount: number,
  result: QueryResult,
  siblingResult?: QueryResult,
): ScenarioExpectation {
  switch (scenarioId) {
    case 'unique-model-alias-fts': {
      const rows = parseRows(result);
      const slugs = rows.map((row) => row.slug);
      const matched = slugs.length === 1 && slugs[0] === inputs.uniqueSlug;
      return { expectation: { slugs: [inputs.uniqueSlug] }, matched };
    }
    case 'hyphen-variant': {
      const rows = parseRows(result);
      const slugs = rows.map((row) => row.slug).sort();
      const expected = [hyphenSlugFor(inputs, rowCount)];
      const matchesSpace =
        siblingResult !== undefined &&
        JSON.stringify(siblingResult.rows) === JSON.stringify(result.rows) &&
        JSON.stringify(siblingResult.columns) === JSON.stringify(result.columns);
      const matched = JSON.stringify(slugs) === JSON.stringify(expected) && matchesSpace;
      return {
        expectation: { slugs: expected, sameAsHyphenVariant: true },
        matched,
        detail: matchesSpace ? undefined : 'hyphen and unhyphenated writings differ',
      };
    }
    case 'brand-weight-range-electric': {
      const rows = parseRows(result);
      let expectedCount = 0;
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateCatalogProduct(id);
        if (
          product.brand === inputs.brand &&
          product.grinderType === 'electric' &&
          product.weightG >= inputs.brandWeightMin &&
          product.weightG <= inputs.brandWeightMax
        ) {
          expectedCount += 1;
        }
      }
      const expectedPageSize = Math.min(12, expectedCount);
      const allValid = rows.every((row) =>
        rowsMatchBrandWeightElectric(
          row,
          inputs.brand,
          inputs.brandWeightMin,
          inputs.brandWeightMax,
        ),
      );
      const matched = rows.length === expectedPageSize && allValid;
      return {
        expectation: { expectedCount, expectedPageRows: expectedPageSize },
        matched,
        detail: allValid ? undefined : 'a returned product violated brand/weight/electric',
      };
    }
    case 'multiselect-false-excludes-missing': {
      const rows = parseRows(result);
      const actual = new Set(rows.map((row) => row.slug));
      const matching: ReturnType<typeof generateCatalogProduct>[] = [];
      let missingExcluded = true;
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateCatalogProduct(id);
        if (product.brewMethods.includes('espresso') && product.scaleDosing === false) {
          matching.push(product);
        }
      }
      for (const row of rows) {
        if (factValue(row, 'scale_dosing') !== false) missingExcluded = false;
      }
      const expected = new Set(
        matching
          .sort(
            (left, right) =>
              left.releaseYear - right.releaseYear ||
              left.brand.localeCompare(right.brand) ||
              left.model.localeCompare(right.model) ||
              left.slug.localeCompare(right.slug),
          )
          .slice(0, 12)
          .map((product) => product.slug),
      );
      const matched =
        missingExcluded &&
        actual.size === expected.size &&
        [...expected].every((slug) => actual.has(slug));
      return {
        expectation: {
          expectedCount: matching.length,
          expectedPageRows: expected.size,
          missingNeverMatches: true,
        },
        matched,
        detail: missingExcluded ? undefined : 'a row without explicit false matched the flag',
      };
    }
    case 'count': {
      let expectedCount = 0;
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateCatalogProduct(id);
        if (
          product.brand === inputs.brand &&
          product.grinderType === 'electric' &&
          product.weightG >= inputs.brandWeightMin &&
          product.weightG <= inputs.brandWeightMax
        ) {
          expectedCount += 1;
        }
      }
      const totalIndex = result.columns.indexOf('total');
      const total = totalIndex === -1 ? undefined : result.rows[0]?.[totalIndex];
      const matched = result.rows.length === 1 && total === expectedCount;
      return { expectation: { total: expectedCount }, matched };
    }
    case 'facet': {
      const valueIndex = result.columns.indexOf('value');
      const totalIndex = result.columns.indexOf('total');
      const actual = new Map<string, number>();
      for (const row of result.rows) {
        const value = row[valueIndex];
        const total = row[totalIndex];
        if (typeof value === 'string' && typeof total === 'number') actual.set(value, total);
      }
      const expected = new Map<string, number>();
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateCatalogProduct(id);
        if (
          product.grinderType === 'electric' &&
          product.weightG >= inputs.brandWeightMin &&
          product.weightG <= inputs.brandWeightMax
        ) {
          expected.set(product.brand, (expected.get(product.brand) ?? 0) + 1);
        }
      }
      const expectedObject = Object.fromEntries(
        [...expected].sort(([a], [b]) => a.localeCompare(b)),
      );
      let matched = actual.size === expected.size;
      for (const [brand, count] of expected) {
        if (actual.get(brand) !== count) {
          matched = false;
          break;
        }
      }
      return { expectation: { brandCounts: expectedObject }, matched };
    }
    case 'products-by-slug': {
      const rows = parseRows(result);
      const slugs = rows.map((row) => row.slug);
      const matched = JSON.stringify(slugs) === JSON.stringify([...inputs.slugList].sort());
      return { expectation: { slugs: [...inputs.slugList].sort() }, matched };
    }
    default:
      return { expectation: { unsupported: scenarioId }, matched: false };
  }
}

function hyphenSlugFor(inputs: ScenarioInputs, rowCount: number): string {
  for (let id = 1; id <= rowCount; id += 1) {
    const product = generateCatalogProduct(id);
    if (product.model === inputs.hyphenSearch) return product.slug;
  }
  return generateCatalogProduct(1).slug;
}
