import { Popover } from 'radix-ui';
import type { ParameterDefinition } from '@wiki-forge/catalog';

export interface ParameterHelpProps {
  definition: ParameterDefinition;
}

export function ParameterHelp({ definition }: ParameterHelpProps) {
  const label = `About ${definition.label}`;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button aria-label={label} className="catalog-parameter-help" type="button">
          <span aria-hidden="true">?</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={label}
          className="catalog-layer catalog-help-popover"
          collisionPadding={16}
          sideOffset={4}
        >
          <h2 className="catalog-layer__title">{definition.label}</h2>
          <p className="catalog-help-popover__description">{definition.description}</p>
          <Popover.Arrow className="catalog-layer__arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
