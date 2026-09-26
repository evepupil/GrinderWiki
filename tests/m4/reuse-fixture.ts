import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
  CategoryDefinition,
  ProductFact,
  ProductInput,
  SiteConfig,
  SourceEvidence,
} from '../../packages/catalog/src/types.js';
import { FIXED_DATE } from '../m1/helpers.js';

const CALIPER_PNG_BYTES: Uint8Array = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 4, 0, 0,
  0, 181, 28, 12, 2, 0, 0, 0, 11, 73, 68, 65, 84, 120, 218, 99, 100, 248, 15, 0, 1, 5, 1, 1, 39, 24,
  227, 102, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

export const CALIPER_CATEGORY: CategoryDefinition = {
  id: 'calipers',
  schemaVersion: 1,
  name: 'Precision calipers',
  productName: 'caliper',
  productNamePlural: 'calipers',
  groups: [
    { key: 'basics', label: 'Basics' },
    { key: 'dimensions', label: 'Dimensions' },
    { key: 'precision', label: 'Precision' },
  ],
  parameters: [
    {
      key: 'type',
      label: 'Type',
      description: 'Caliper operating type.',
      group: 'basics',
      type: 'enum',
      unit: null,
      options: ['digital', 'vernier'],
      sortable: false,
    },
    {
      key: 'material',
      label: 'Material',
      description: 'Primary body material.',
      group: 'basics',
      type: 'text',
      unit: null,
      options: [],
      sortable: false,
    },
    {
      key: 'measurement_range',
      label: 'Measurement range',
      description: 'Maximum measurement range.',
      group: 'dimensions',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
    },
    {
      key: 'length',
      label: 'Length',
      description: 'Overall instrument length.',
      group: 'dimensions',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
    },
    {
      key: 'width',
      label: 'Width',
      description: 'Overall instrument width.',
      group: 'dimensions',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
    },
    {
      key: 'weight',
      label: 'Weight',
      description: 'Instrument weight.',
      group: 'dimensions',
      type: 'number',
      unit: 'g',
      options: [],
      sortable: true,
      preferredDirection: 'lower',
    },
    {
      key: 'accuracy',
      label: 'Accuracy',
      description: 'Stated measurement accuracy.',
      group: 'precision',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
      preferredDirection: 'lower',
    },
  ],
  listFields: ['measurement_range', 'length', 'accuracy', 'weight'],
  requiredFields: ['measurement_range', 'length', 'width', 'weight', 'accuracy'],
  minimumFacts: 5,
};

export function caliperSite(
  id: string,
  name: string,
  origin: string,
  accentColor: string,
): SiteConfig {
  return {
    id,
    name,
    locale: 'en-US',
    origin,
    contactEmail: `${id}@example.test`,
    accentColor,
    adsEnabled: false,
  };
}

function source(url: string, excerpt: string): SourceEvidence {
  return {
    url,
    title: 'Caliper manufacturer specification',
    retrievedAt: FIXED_DATE,
    excerpt,
  };
}

function imagePath(slug: string): string {
  return `images/${slug}.png`;
}

function fact(
  value: ProductFact['value'],
  unit: ProductFact['unit'],
  evidence: SourceEvidence,
): ProductFact {
  return { value, unit, sources: [evidence] };
}

export function caliperProduct(
  site: SiteConfig,
  slug: string,
  brand: string,
  model: string,
  values: {
    readonly range: number;
    readonly length: number;
    readonly width: number;
    readonly weight: number;
    readonly accuracy: number;
    readonly type: 'digital' | 'vernier';
  },
): ProductInput {
  const siteOrigin = site.origin;
  if (siteOrigin === null) throw new Error('Synthetic Calipers sites require an origin');
  const evidence = source(
    `${siteOrigin}/sources/${slug}`,
    `Verified ${model} caliper measurements for the ${site.name} test catalog.`,
  );
  return {
    slug,
    brand,
    model,
    aliases: [model, `${brand} ${model}`],
    officialUrl: `${siteOrigin}/products/${slug}`,
    marketEvidence: evidence,
    availability: 'available',
    availabilitySource: evidence,
    facts: {
      type: fact(values.type, null, evidence),
      material: fact('stainless steel', null, evidence),
      measurement_range: fact(values.range, 'mm', evidence),
      length: fact(values.length, 'mm', evidence),
      width: fact(values.width, 'mm', evidence),
      weight: fact(values.weight, 'g', evidence),
      accuracy: fact(values.accuracy, 'mm', evidence),
    },
    unresolvedFacts: [],
    images: [
      {
        path: imagePath(slug),
        alt: `${model} precision caliper`,
        source: evidence,
      },
    ],
  };
}

export function writeCaliperImage(baseDirectory: string, slug: string): void {
  const target = join(baseDirectory, imagePath(slug));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, CALIPER_PNG_BYTES);
}
