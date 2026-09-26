import Database from 'better-sqlite3';
import { basename, join } from 'node:path';
import { prepareSite } from '../../packages/build/src/index.js';
import { openCatalog } from '../../packages/storage/src/index.js';
import type {
  CategoryDefinition,
  NumericRange,
  ProductFact,
  ProductInput,
  PublicProduct,
  StoredProduct,
  Unit,
} from '../../packages/catalog/src/types.js';
import {
  makeProduct,
  source,
  TEST_CATEGORY,
  TEST_SITE,
  withTempDirectory,
  writeFixtureImage,
} from '../m1/helpers.js';

export const M2_CATEGORY: CategoryDefinition = {
  ...TEST_CATEGORY,
  parameters: TEST_CATEGORY.parameters.map((definition) =>
    definition.key === 'brew_methods'
      ? { ...definition, options: ['espresso', 'filter', 'pour_over'] }
      : definition,
  ),
};

export const COMPARE_CATEGORY: CategoryDefinition = {
  ...M2_CATEGORY,
  parameters: M2_CATEGORY.parameters.map((definition) => {
    if (definition.key === 'weight') return { ...definition, preferredDirection: 'lower' };
    if (definition.key === 'burr_diameter') return { ...definition, preferredDirection: 'higher' };
    return definition;
  }),
};

interface M2ProductOptions {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly year: number;
  readonly availability?: ProductInput['availability'];
  readonly burr: number | NumericRange;
  readonly weight: number | NumericRange;
  readonly driveType: 'hand' | 'electric';
  readonly brewMethods: readonly string[];
  readonly stepless?: boolean;
  readonly aliases?: readonly string[];
}

function fact(value: ProductFact['value'], unit: Unit, url: string): ProductFact {
  return {
    value,
    unit,
    sources: [source(url, 'Manufacturer specification from official.example.')],
  };
}

export function m2Product(options: M2ProductOptions): ProductInput {
  const product = makeProduct({
    slug: options.slug,
    brand: options.brand,
    model: options.model,
    year: options.year,
    availability: options.availability ?? 'available',
    officialUrl: `https://official.example/products/${options.slug}`,
    imagePath: 'images/pixel.png',
  });
  const evidenceUrl = `https://official.example/products/${options.slug}`;
  const facts: Record<string, ProductFact> = {
    drive_type: fact(options.driveType, null, `${evidenceUrl}/drive`),
    burr_diameter: fact(options.burr, 'mm', `${evidenceUrl}/burr`),
    weight: fact(options.weight, 'g', `${evidenceUrl}/weight`),
    power: fact(250, 'W', `${evidenceUrl}/power`),
    rpm: fact(1350, 'rpm', `${evidenceUrl}/rpm`),
    release_year: fact(options.year, 'year', `${evidenceUrl}/year`),
    brew_methods: fact(options.brewMethods, null, `${evidenceUrl}/methods`),
  };
  if (options.stepless !== undefined) {
    facts['stepless'] = fact(options.stepless, null, `${evidenceUrl}/stepless`);
  }

  return {
    ...product,
    aliases: options.aliases ?? [],
    officialUrl: `https://official.example/products/${options.slug}`,
    marketEvidence: source(`${evidenceUrl}/market`),
    availabilitySource: source(`${evidenceUrl}/availability`),
    facts,
    images: [
      {
        path: 'images/pixel.png',
        alt: `${options.model} product image`,
        source: source(`${evidenceUrl}/image`),
      },
    ],
  };
}

export const M2_PRODUCTS: readonly ProductInput[] = [
  m2Product({
    slug: 'cafe-burr-64',
    brand: 'Morrow',
    model: 'Café-Burr 64',
    aliases: ['Cafe Burr 64'],
    year: 2024,
    burr: 64,
    weight: 500,
    driveType: 'electric',
    brewMethods: ['espresso', 'filter'],
    stepless: true,
  }),
  m2Product({
    slug: 'range-60-70',
    brand: 'Aster',
    model: 'Range Duo',
    year: 2023,
    burr: { min: 60, max: 70 },
    weight: 700,
    driveType: 'electric',
    brewMethods: ['filter'],
    stepless: false,
  }),
  m2Product({
    slug: 'hand-75',
    brand: 'Aster',
    model: 'Hand One',
    year: 2022,
    burr: 75,
    weight: 900,
    driveType: 'hand',
    brewMethods: ['espresso'],
    stepless: false,
  }),
  m2Product({
    slug: 'missing-flag',
    brand: 'Beryl',
    model: 'Missing Flag',
    year: 2021,
    burr: { min: 80, max: 90 },
    weight: 650,
    driveType: 'hand',
    brewMethods: ['filter'],
  }),
  m2Product({
    slug: 'espresso-compact',
    brand: 'Morrow',
    model: 'Espresso Compact',
    year: 2020,
    burr: 55,
    weight: 400,
    driveType: 'electric',
    brewMethods: ['espresso'],
    stepless: true,
  }),
  m2Product({
    slug: 'pour-over-range',
    brand: 'Dover',
    model: 'Pour Over',
    year: 2019,
    burr: { min: 50, max: 60 },
    weight: { min: 850, max: 1000 },
    driveType: 'hand',
    brewMethods: ['pour_over'],
    stepless: false,
  }),
  m2Product({
    slug: 'discontinued-one',
    brand: 'Morrow',
    model: 'Old Model',
    year: 2018,
    availability: 'discontinued',
    burr: 68,
    weight: 600,
    driveType: 'electric',
    brewMethods: ['filter'],
    stepless: true,
  }),
  m2Product({
    slug: 'unknown-availability',
    brand: 'Dover',
    model: 'Unlisted Model',
    year: 2017,
    availability: 'unknown',
    burr: 72,
    weight: 800,
    driveType: 'hand',
    brewMethods: ['pour_over'],
    stepless: true,
  }),
];

export async function withPublicM2Catalog<T>(
  run: (database: Database.Database) => Promise<T> | T,
): Promise<T> {
  return withTempDirectory('wiki-forge-m2-', async (directory) => {
    writeFixtureImage(directory, 'images/pixel.png');
    const store = openCatalog(join(directory, 'input.sqlite'), TEST_SITE.id);
    let storedProducts: StoredProduct[];
    try {
      for (const product of M2_PRODUCTS) {
        await store.saveProduct(product, M2_CATEGORY, directory);
      }
      storedProducts = store.readProducts();
    } finally {
      store.close();
    }

    const outputDirectory = join(directory, 'prepared');
    const manifest = await prepareSite({
      site: TEST_SITE,
      category: M2_CATEGORY,
      products: storedProducts,
      outputDirectory,
    });
    const databasePath = join(outputDirectory, 'public', 'data', basename(manifest.databaseUrl));
    const database = new Database(databasePath, { readonly: true, fileMustExist: true });
    try {
      return await run(database);
    } finally {
      database.close();
    }
  });
}

export function publicProduct(
  input: ProductInput,
  facts: ProductInput['facts'] = input.facts,
): PublicProduct {
  const image = input.images[0];
  if (image === undefined) throw new Error('Comparison fixture requires an image');
  return {
    ...input,
    facts,
    images: [
      {
        url: `/media/${input.slug}-detail.webp`,
        thumbnailUrl: `/media/${input.slug}-thumb.webp`,
        width: 1,
        height: 1,
        alt: image.alt,
        source: image.source,
      },
    ],
  };
}
