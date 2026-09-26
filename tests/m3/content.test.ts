import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareSite } from '../../packages/build/src/index.js';
import { openCatalog } from '@wiki-forge/storage';
import type { ProductFact, ProductRelations, StoredProduct } from '@wiki-forge/catalog';
import {
  expectDefined,
  source,
  TEST_SITE,
  withTempDirectory,
  writeFixtureImage,
} from '../m1/helpers.js';
import { M3_CATEGORY, m3Product } from './fixtures.js';

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function relationTargets(relations: ProductRelations): string[] {
  return [
    ...(typeof relations.previousSlug === 'string' ? [relations.previousSlug] : []),
    ...relations.variantSlugs,
  ];
}

describe('M3 generated content contract', () => {
  it('emits enriched public JSON without private image/unresolved data or unresolved relation links', async () => {
    await withTempDirectory('wiki-forge-m3-content-', async (directory) => {
      writeFixtureImage(directory);
      const store = openCatalog(join(directory, 'input.sqlite'), TEST_SITE.id);
      let products!: StoredProduct[];
      try {
        const unresolvedCandidates: ProductFact[] = [
          {
            value: ['espresso'],
            unit: null,
            sources: [source('https://maker.example/methods-espresso')],
          },
          {
            value: ['filter'],
            unit: null,
            sources: [source('https://maker.example/methods-filter')],
          },
        ];
        const successorBase = m3Product({
          slug: 'successor-product',
          model: 'Successor Product',
        });
        const successor = {
          ...successorBase,
          facts: Object.fromEntries(
            Object.entries(successorBase.facts).filter(([key]) => key !== 'brew_methods'),
          ),
          relations: {
            series: 'verified-series',
            family: null,
            previousSlug: 'not-published',
            variantSlugs: ['target-product', 'also-not-published'],
            source: source('https://maker.example/history'),
          },
          unresolvedFacts: [{ key: 'brew_methods', candidates: unresolvedCandidates }],
        };
        const target = m3Product({ slug: 'target-product', model: 'Target Product' });
        await store.saveProduct(successor, M3_CATEGORY, directory);
        await store.saveProduct(target, M3_CATEGORY, directory);
        products = store.readProducts();
      } finally {
        store.close();
      }

      const outputDirectory = join(directory, 'prepared');
      await prepareSite({
        site: TEST_SITE,
        category: M3_CATEGORY,
        products,
        outputDirectory,
      });
      const productDirectory = join(outputDirectory, 'public', 'data', 'products');
      const publicDocuments = ['successor-product', 'target-product'].map((slug) =>
        readJson(join(productDirectory, `${slug}.json`)),
      );
      const publishedSlugs = new Set(publicDocuments.map((document) => document['slug'] as string));
      const successorDocument = publicDocuments.find(
        (document) => document['slug'] === 'successor-product',
      );
      expect(successorDocument).toBeDefined();
      const serialized = JSON.stringify(publicDocuments);
      expect(serialized).not.toMatch(/"bytes"\s*:|"path"\s*:|"unresolvedFacts"\s*:/);
      expect(serialized).not.toContain(directory);

      const enrichment = successorDocument?.['enrichment'] as
        { readonly relatedSlugs?: readonly string[] } | undefined;
      expect(enrichment).toBeDefined();
      expect(enrichment?.relatedSlugs).toContain('target-product');
      for (const relatedSlug of enrichment?.relatedSlugs ?? []) {
        expect(publishedSlugs.has(relatedSlug)).toBe(true);
      }

      const relations = expectDefined(
        successorDocument?.['relations'] as ProductRelations | undefined,
      );
      expect(relations.series).toBe('verified-series');
      expect(relations.variantSlugs).toContain('target-product');
      for (const targetSlug of relationTargets(relations)) {
        expect(publishedSlugs.has(targetSlug)).toBe(true);
      }
      expect(relations.previousSlug).toBeNull();
    });
  });
});
