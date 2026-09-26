import type {
  NumericRange,
  ParameterValue,
  ProductFact,
  PublicImage,
  PublicProduct,
  SourceEvidence,
  StoredProduct,
} from '@wiki-forge/catalog';

export function projectSource(source: SourceEvidence): SourceEvidence {
  return {
    url: source.url,
    title: source.title,
    retrievedAt: source.retrievedAt,
    excerpt: source.excerpt,
  };
}

export function projectFact(fact: ProductFact): ProductFact {
  return {
    value: cloneParameterValue(fact.value),
    unit: fact.unit,
    sources: fact.sources.map(projectSource),
  };
}

function cloneParameterValue(value: ParameterValue): ParameterValue {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (isNumericRange(value)) {
    return { min: value.min, max: value.max };
  }
  return Array.from(value);
}

function isNumericRange(value: NumericRange | readonly string[]): value is NumericRange {
  return !Array.isArray(value);
}

export function projectProduct(
  product: StoredProduct,
  images: readonly PublicImage[],
): PublicProduct {
  const facts = Object.fromEntries(
    Object.entries(product.facts).map(([key, fact]) => [key, projectFact(fact)]),
  );

  return {
    slug: product.slug,
    brand: product.brand,
    model: product.model,
    aliases: [...product.aliases],
    officialUrl: product.officialUrl,
    marketEvidence: projectSource(product.marketEvidence),
    availability: product.availability,
    availabilitySource: product.availabilitySource
      ? projectSource(product.availabilitySource)
      : null,
    ...(product.brandInfo === undefined
      ? {}
      : {
          brandInfo:
            product.brandInfo === null
              ? null
              : {
                  website: product.brandInfo.website,
                  country: product.brandInfo.country,
                  source: projectSource(product.brandInfo.source),
                },
        }),
    ...(product.relations === undefined
      ? {}
      : {
          relations:
            product.relations === null
              ? null
              : {
                  series: product.relations.series,
                  family: product.relations.family,
                  previousSlug: product.relations.previousSlug,
                  variantSlugs: [...product.relations.variantSlugs],
                  source: projectSource(product.relations.source),
                },
        }),
    facts,
    images: images.map((image) => ({
      url: image.url,
      thumbnailUrl: image.thumbnailUrl,
      width: image.width,
      height: image.height,
      alt: image.alt,
      source: projectSource(image.source),
    })),
  };
}

export function projectParameterValue(fact: ProductFact): {
  readonly numberValue: number | null;
  readonly rangeMin: number | null;
  readonly rangeMax: number | null;
  readonly textValue: string | null;
} {
  const value = fact.value;
  if (typeof value === 'number') {
    return { numberValue: value, rangeMin: null, rangeMax: null, textValue: null };
  }
  if (typeof value === 'string') {
    return { numberValue: null, rangeMin: null, rangeMax: null, textValue: value };
  }
  if (typeof value === 'boolean') {
    return {
      numberValue: null,
      rangeMin: null,
      rangeMax: null,
      textValue: JSON.stringify(value),
    };
  }
  if (isNumericRange(value)) {
    return {
      numberValue: null,
      rangeMin: value.min,
      rangeMax: value.max,
      textValue: null,
    };
  }
  return {
    numberValue: null,
    rangeMin: null,
    rangeMax: null,
    textValue: JSON.stringify(value),
  };
}
