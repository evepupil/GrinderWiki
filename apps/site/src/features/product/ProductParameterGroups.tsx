import { Accordion } from 'radix-ui';
import { useState, useSyncExternalStore } from 'react';
import type { CategoryDefinition, PublicProduct } from '@wiki-forge/catalog';

import { FactValue } from '../../components/catalog/FactValue';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import { ParameterMiniScale } from '../../components/catalog/ParameterMiniScale';

interface ProductParameterGroupsProps {
  product: PublicProduct;
  category: CategoryDefinition;
  sourceNumberByParameter: Readonly<Record<string, number>>;
}

const MOBILE_QUERY = '(max-width: 639px)';

function subscribeToViewport(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const mediaQuery = window.matchMedia(MOBILE_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => {
    mediaQuery.removeEventListener('change', onChange);
  };
}

function getMobileSnapshot(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
}

function getServerMobileSnapshot(): boolean {
  return false;
}

export default function ProductParameterGroups({
  product,
  category,
  sourceNumberByParameter,
}: ProductParameterGroupsProps) {
  const isMobile = useSyncExternalStore(
    subscribeToViewport,
    getMobileSnapshot,
    getServerMobileSnapshot,
  );
  const [userSelection, setUserSelection] = useState<string[] | null>(null);
  const groupKeys = category.groups.map((group) => group.key);
  const initialOpenGroups = isMobile ? groupKeys.slice(0, 1) : groupKeys;
  const openGroups = userSelection ?? initialOpenGroups;

  return (
    <section aria-labelledby="product-specifications-title" className="product-specifications">
      <h2 id="product-specifications-title">Specifications</h2>
      <Accordion.Root onValueChange={setUserSelection} type="multiple" value={openGroups}>
        {category.groups.map((group) => {
          const parameters = category.parameters.filter((item) => item.group === group.key);

          return (
            <Accordion.Item
              className="product-specifications__group"
              data-parameter-group={group.key}
              key={group.key}
              value={group.key}
            >
              <Accordion.Header className="product-specifications__group-heading">
                <Accordion.Trigger className="product-specifications__group-trigger">
                  <span>{group.label}</span>
                  <span aria-hidden="true" className="product-specifications__chevron" />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="product-specifications__group-content">
                <dl className="product-specifications__parameters">
                  {parameters.map((definition) => {
                    const sourceNumber = sourceNumberByParameter[definition.key];

                    return (
                      <div
                        className="product-specifications__parameter"
                        data-parameter-key={definition.key}
                        key={definition.key}
                      >
                        <dt className="product-specifications__parameter-label">
                          <a href={`/glossary/${encodeURIComponent(definition.key)}/`}>
                            {definition.label}
                          </a>
                          <ParameterHelp definition={definition} />
                        </dt>
                        <dd className="product-specifications__parameter-value">
                          <div className="catalog-fact-with-scale">
                            <FactValue
                              definition={definition}
                              fact={product.facts[definition.key]}
                              {...(sourceNumber === undefined ? {} : { sourceNumber })}
                            />
                            <ParameterMiniScale
                              definition={definition}
                              position={product.enrichment?.positions[definition.key]}
                              size="detail"
                            />
                          </div>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </Accordion.Content>
            </Accordion.Item>
          );
        })}
      </Accordion.Root>
    </section>
  );
}
