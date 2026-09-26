import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type {
  CategoryDefinition,
  ImageInput,
  ProductFact,
  ProductInput,
  SiteConfig,
  SourceEvidence,
} from '../../packages/catalog/src/types.js';

export const FIXED_DATE = '2025-04-03T12:30:00.000Z';
export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

export const TEST_SITE: SiteConfig = {
  id: 'grinders-test',
  name: 'Grinder Test Catalog',
  locale: 'en-US',
  origin: null,
  contactEmail: null,
  accentColor: '#186b63',
  adsEnabled: false,
};

export const TEST_CATEGORY: CategoryDefinition = {
  id: 'grinders',
  schemaVersion: 1,
  name: 'Coffee grinders',
  groups: [
    { key: 'design', label: 'Design' },
    { key: 'performance', label: 'Performance' },
  ],
  parameters: [
    {
      key: 'drive_type',
      label: 'Drive type',
      description: 'Manual or powered drive.',
      group: 'design',
      type: 'enum',
      unit: null,
      options: ['hand', 'electric'],
      sortable: false,
    },
    {
      key: 'burr_diameter',
      label: 'Burr diameter',
      description: 'Diameter of the grinding burr.',
      group: 'design',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
    },
    {
      key: 'weight',
      label: 'Weight',
      description: 'Product weight.',
      group: 'design',
      type: 'number',
      unit: 'g',
      options: [],
      sortable: true,
    },
    {
      key: 'power',
      label: 'Power',
      description: 'Rated motor power.',
      group: 'performance',
      type: 'number',
      unit: 'W',
      options: [],
      sortable: true,
    },
    {
      key: 'rpm',
      label: 'Motor speed',
      description: 'Motor revolutions per minute.',
      group: 'performance',
      type: 'number',
      unit: 'rpm',
      options: [],
      sortable: true,
    },
    {
      key: 'release_year',
      label: 'Release year',
      description: 'Verified release year.',
      group: 'performance',
      type: 'number',
      unit: 'year',
      options: [],
      sortable: true,
    },
    {
      key: 'stepless',
      label: 'Stepless adjustment',
      description: 'Whether adjustment is stepless.',
      group: 'performance',
      type: 'boolean',
      unit: null,
      options: [],
      sortable: false,
    },
    {
      key: 'brew_methods',
      label: 'Brew methods',
      description: 'Supported brewing methods.',
      group: 'performance',
      type: 'multiselect',
      unit: null,
      options: ['espresso', 'filter'],
      sortable: false,
    },
  ],
  listFields: ['drive_type', 'burr_diameter', 'weight', 'release_year'],
  requiredFields: ['drive_type', 'burr_diameter', 'weight', 'power', 'rpm'],
  minimumFacts: 5,
};

export interface ProductFixtureOptions {
  readonly slug?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly availability?: ProductInput['availability'];
  readonly year?: number;
  readonly weight?: number;
  readonly burrDiameter?: number;
  readonly imagePath?: string;
  readonly officialUrl?: string;
}

export function source(
  url = 'https://maker.example/products/grinder/specifications',
  excerpt = 'Manufacturer specification verified for the US market.',
): SourceEvidence {
  return {
    url,
    title: 'Manufacturer specifications',
    retrievedAt: FIXED_DATE,
    excerpt,
  };
}

export function makeImage(path = 'images/grinder.png'): ImageInput {
  return {
    path,
    alt: 'Manufacturer photograph of the grinder',
    source: source('https://maker.example/products/grinder/image'),
  };
}

export function makeProduct(options: ProductFixtureOptions = {}): ProductInput {
  const evidence = source();
  const fact = (value: ProductFact['value'], unit: ProductFact['unit']): ProductFact => ({
    value,
    unit,
    sources: [evidence],
  });

  return {
    slug: options.slug ?? 'maker-model-one',
    brand: options.brand ?? 'Maker Works',
    model: options.model ?? 'Model One',
    aliases: ['M1', 'Model One'],
    officialUrl: options.officialUrl ?? 'https://maker.example/products/grinder',
    marketEvidence: source('https://maker.example/us/grinders'),
    availability: options.availability ?? 'available',
    availabilitySource: source('https://maker.example/products/grinder/status'),
    facts: {
      drive_type: fact('electric', null),
      burr_diameter: fact(options.burrDiameter ?? 64, 'mm'),
      weight: fact(options.weight ?? 720, 'g'),
      power: fact(250, 'W'),
      rpm: fact(1350, 'rpm'),
      release_year: fact(options.year ?? 2024, 'year'),
      stepless: fact(true, null),
      brew_methods: fact(['espresso', 'filter'], null),
    },
    unresolvedFacts: [],
    images: [makeImage(options.imagePath)],
  };
}

export function writeFixtureImage(baseDirectory: string, relativePath = 'images/grinder.png') {
  const imagePath = join(baseDirectory, relativePath);
  mkdirSync(dirname(imagePath), { recursive: true });
  writeFileSync(imagePath, PNG_BYTES);
  return imagePath;
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function expectDefined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected value to be defined');
  return value;
}

export async function withTempDirectory<T>(
  prefix: string,
  run: (directory: string) => Promise<T> | T,
): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  try {
    return await run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
