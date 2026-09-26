import { formatFact } from '@wiki-forge/catalog';
import type {
  CategoryDefinition,
  ParameterDefinition,
  PublicProduct,
  SiteConfig,
} from '@wiki-forge/catalog';
import type { BreadcrumbItem, StructuredDataObject } from './shared.js';
import { normalizeOrigin, publicPathToUrl } from './shared.js';

const JSON_LD_CONTEXT = 'https://schema.org';

export function buildProductStructuredData(
  product: PublicProduct,
  site: SiteConfig,
  category: CategoryDefinition,
): StructuredDataObject {
  const origin = normalizeOrigin(site.origin);
  const route = `/products/${encodeURIComponent(product.slug)}/`;
  const facts = orderedFacts(product, category);
  const productData: Record<string, unknown> = {
    '@type': 'Product',
    name: `${product.brand} ${product.model}`,
    brand: { '@type': 'Brand', name: product.brand },
    category: category.name,
    url: origin === null ? route : new URL(route, origin).href,
  };

  const images = product.images
    .map((image) => publicPathToUrl(image.url, origin))
    .filter((url): url is string => url !== null);
  if (images.length > 0) productData['image'] = images;

  if (facts.length > 0) {
    productData['additionalProperty'] = facts.map(({ definition, fact }) => ({
      '@type': 'PropertyValue',
      name: definition.label,
      value: formatFact(fact, definition).primary,
    }));
  }

  return { '@context': JSON_LD_CONTEXT, ...productData };
}

export function buildBreadcrumbStructuredData(
  items: readonly BreadcrumbItem[],
  originValue: string | null,
): StructuredDataObject {
  const origin = normalizeOrigin(originValue);
  return {
    '@context': JSON_LD_CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => {
      const route = normalizeBreadcrumbUrl(item.url, origin);
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        ...(route === null ? {} : { item: route }),
      };
    }),
  };
}

export function serializeJsonLd(data: StructuredDataObject): string {
  const serialized = JSON.stringify(data);
  return serialized.replace(/[<>&\u2028\u2029]/g, (character) => {
    switch (character) {
      case '<':
        return '\\u003c';
      case '>':
        return '\\u003e';
      case '&':
        return '\\u0026';
      case '\u2028':
        return '\\u2028';
      case '\u2029':
        return '\\u2029';
      default:
        return character;
    }
  });
}

function orderedFacts(product: PublicProduct, category: CategoryDefinition) {
  const definitions = new Map(
    category.parameters.map((definition) => [definition.key, definition]),
  );
  const keys = [...category.listFields, ...category.parameters.map(({ key }) => key)];
  const seen = new Set<string>();
  const result: { definition: ParameterDefinition; fact: PublicProduct['facts'][string] }[] = [];

  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const definition = definitions.get(key);
    const fact = product.facts[key];
    if (definition !== undefined && fact !== undefined && fact.sources.length > 0) {
      result.push({ definition, fact });
    }
  }
  return result;
}

function normalizeBreadcrumbUrl(value: string, origin: URL | null): string | null {
  if (origin === null) {
    return value.startsWith('/') && !value.startsWith('//') ? value : null;
  }
  try {
    const url = new URL(value, origin);
    return url.origin === origin.origin ? url.href : null;
  } catch {
    return null;
  }
}
