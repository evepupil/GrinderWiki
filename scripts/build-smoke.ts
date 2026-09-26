/**
 * Reproducible smoke build for `pnpm check`.
 *
 * Generates a small, explicit set of synthetic products plus a 1x1 pixel valid
 * PNG under `artifacts/smoke-test/`, prepares the public artifacts through the
 * storage/build packages, and runs the same Astro build the CLI uses.
 *
 * It never touches the real `grinders` catalog: the synthetic database lives in
 * `artifacts/smoke-test/catalog.sqlite` and the output goes to
 * `artifacts/smoke-test/site`. This is a build smoke test, not business
 * acceptance; the real sample site is built separately with `pnpm wiki build`.
 */
import { existsSync, lstatSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CategoryDefinition,
  ProductFact,
  ProductInput,
  SiteConfig,
  SourceEvidence,
} from '../packages/catalog/src/index.js';
import { openCatalog } from '../packages/storage/src/index.js';
import { buildPreparedSite } from '../apps/cli/src/commands/build.js';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const SMOKE_ROOT = path.join(PROJECT_ROOT, 'artifacts', 'smoke-test');
const SITE_ID = 'smoke-test';

// A 1x1 transparent PNG that sharp can decode.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const RETRIEVED_AT = '2026-01-01';

const SMOKE_SITE: SiteConfig = {
  id: SITE_ID,
  name: 'Smoke Test Catalog',
  locale: 'en-US',
  origin: null,
  contactEmail: null,
  accentColor: '#2454B8',
  adsEnabled: false,
};

const SMOKE_CATEGORY: CategoryDefinition = {
  id: 'smoke-grinders',
  schemaVersion: 1,
  name: 'Smoke test grinders',
  groups: [{ key: 'basic', label: 'Basic' }],
  parameters: [
    {
      key: 'grinder_type',
      label: 'Grinder type',
      description: 'Drive type used to power the grinder.',
      group: 'basic',
      type: 'enum',
      unit: null,
      options: ['electric', 'manual'],
      sortable: false,
    },
    {
      key: 'burr_diameter',
      label: 'Burr diameter',
      description: 'Nominal burr diameter.',
      group: 'basic',
      type: 'number',
      unit: 'mm',
      options: [],
      sortable: true,
    },
    {
      key: 'weight',
      label: 'Weight',
      description: 'Product weight.',
      group: 'basic',
      type: 'number',
      unit: 'g',
      options: [],
      sortable: true,
    },
    {
      key: 'power',
      label: 'Power',
      description: 'Rated motor power.',
      group: 'basic',
      type: 'number',
      unit: 'W',
      options: [],
      sortable: true,
    },
    {
      key: 'rpm',
      label: 'Motor speed',
      description: 'Motor speed in revolutions per minute.',
      group: 'basic',
      type: 'number',
      unit: 'rpm',
      options: [],
      sortable: true,
    },
    {
      key: 'release_year',
      label: 'Release year',
      description: 'Verified release year.',
      group: 'basic',
      type: 'number',
      unit: 'year',
      options: [],
      sortable: true,
    },
  ],
  listFields: ['grinder_type', 'burr_diameter', 'weight', 'release_year'],
  requiredFields: ['grinder_type', 'burr_diameter', 'weight', 'power', 'rpm'],
  minimumFacts: 5,
};

function evidence(url: string, excerpt: string): SourceEvidence {
  return {
    url,
    title: 'Synthetic smoke-test evidence',
    retrievedAt: RETRIEVED_AT,
    excerpt,
  };
}

function smokeProduct(slug: string, model: string, brand: string, year: number): ProductInput {
  const source = evidence(
    'https://smoke.example/products/specifications',
    'Synthetic smoke-test value.',
  );
  const fact = (value: ProductFact['value'], unit: ProductFact['unit']): ProductFact => ({
    value,
    unit,
    sources: [source],
  });

  return {
    slug,
    brand,
    model,
    aliases: [],
    officialUrl: 'https://smoke.example/products',
    marketEvidence: evidence('https://smoke.example/us/market', 'Synthetic US market evidence.'),
    availability: 'available',
    availabilitySource: evidence(
      'https://smoke.example/products/status',
      'Synthetic status evidence.',
    ),
    facts: {
      grinder_type: fact('electric', null),
      burr_diameter: fact(48, 'mm'),
      weight: fact(2300, 'g'),
      power: fact(300, 'W'),
      rpm: fact(1400, 'rpm'),
      release_year: fact(year, 'year'),
    },
    unresolvedFacts: [],
    images: [
      {
        path: 'one-pixel.png',
        alt: 'Synthetic one pixel test image',
        source: evidence('https://smoke.example/products/image', 'Synthetic image evidence.'),
      },
    ],
  };
}

async function main(): Promise<void> {
  mkdirSync(path.dirname(SMOKE_ROOT), { recursive: true });
  const canonicalRoot = realpathSync(PROJECT_ROOT);
  const canonicalParent = realpathSync(path.dirname(SMOKE_ROOT));
  const relativeParent = path.relative(canonicalRoot, canonicalParent);
  if (
    relativeParent !== 'artifacts' ||
    (existsSync(SMOKE_ROOT) && lstatSync(SMOKE_ROOT).isSymbolicLink())
  ) {
    throw new Error('Smoke build directory must remain inside the project artifacts directory');
  }
  rmSync(SMOKE_ROOT, { recursive: true, force: true });
  mkdirSync(SMOKE_ROOT, { recursive: true });
  writeFileSync(path.join(SMOKE_ROOT, 'one-pixel.png'), ONE_PIXEL_PNG);

  const databasePath = path.join(SMOKE_ROOT, 'catalog.sqlite');
  const products = [
    smokeProduct('smoke-alpha-one', 'Alpha One', 'Smoke Works', 2024),
    smokeProduct('smoke-beta-two', 'Beta Two', 'Smoke Works', 2023),
  ];

  const store = openCatalog(databasePath, SITE_ID);
  try {
    for (const product of products) {
      await store.saveProduct(product, SMOKE_CATEGORY, SMOKE_ROOT);
    }
  } finally {
    store.close();
  }

  const reader = openCatalog(databasePath, SITE_ID, { readonly: true });
  let stored;
  try {
    stored = reader.readProducts();
  } finally {
    reader.close();
  }

  const report = await buildPreparedSite({
    projectRoot: PROJECT_ROOT,
    site: SMOKE_SITE,
    category: SMOKE_CATEGORY,
    products: stored,
    preparedDirectory: path.join(SMOKE_ROOT, 'prepared'),
    outputDirectory: path.join(SMOKE_ROOT, 'site'),
  });

  process.stdout.write(
    `Smoke build complete: ${String(report.productCount)} product(s), ` +
      `${String(report.htmlFiles)} HTML file(s) in ${report.outputDirectory}\n`,
  );
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    `Smoke build failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
