import type { BrandInfo, BrandSummary } from '../content-types.js';
import type { PublicProduct, SourceEvidence } from '../types.js';
import { compareProducts, compareText } from './common.js';

export function brandId(name: string): string {
  const id = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (id.length === 0) throw new Error('Brand name must contain a letter or number');
  return id;
}

function httpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

function consistentOrigin(urls: readonly string[]): string | null {
  if (urls.length === 0) return null;
  const origins = urls.map(httpOrigin);
  const validOrigins = origins.filter((origin): origin is string => origin !== null);
  if (validOrigins.length !== urls.length) return null;
  const firstOrigin = validOrigins[0];
  if (firstOrigin === undefined || validOrigins.some((origin) => origin !== firstOrigin))
    return null;
  return firstOrigin;
}

function consistentCountry(infos: readonly BrandInfo[]): string | null {
  const countries = infos
    .map((info) => info.country?.trim() ?? '')
    .filter((country) => country.length > 0);
  const unique = new Set(countries);
  if (unique.size !== 1) return null;
  return countries[0] ?? null;
}

interface BrandProducts {
  readonly id: string;
  readonly products: PublicProduct[];
}

export function deriveBrands(products: readonly PublicProduct[]): readonly BrandSummary[] {
  const grouped = new Map<string, BrandProducts>();
  for (const product of products) {
    const id = brandId(product.brand);
    const group = grouped.get(id);
    if (group === undefined) grouped.set(id, { id, products: [product] });
    else group.products.push(product);
  }

  const brands = [...grouped.values()].map(({ id, products: brandProducts }): BrandSummary => {
    brandProducts.sort(compareProducts);
    const infos = brandProducts.flatMap((product) =>
      product.brandInfo ? [product.brandInfo] : [],
    );
    const website =
      infos.length > 0
        ? consistentOrigin(infos.map((info) => info.website))
        : consistentOrigin(brandProducts.map((product) => product.officialUrl));
    const source: SourceEvidence | null = infos[0]?.source ?? null;

    const firstProduct = brandProducts[0];
    if (firstProduct === undefined) throw new Error('Brand group cannot be empty');

    return {
      id,
      name: firstProduct.brand,
      count: brandProducts.length,
      website,
      country: infos.length > 0 ? consistentCountry(infos) : null,
      source,
      slugs: brandProducts.map((product) => product.slug),
    };
  });

  brands.sort(
    (left, right) => compareText(left.name, right.name) || compareText(left.id, right.id),
  );
  return brands;
}
