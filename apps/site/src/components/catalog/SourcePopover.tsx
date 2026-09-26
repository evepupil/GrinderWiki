import { Dialog, Popover } from 'radix-ui';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';

import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import type { SourceEvidence } from '@wiki-forge/catalog';
import { formatDate } from '@wiki-forge/catalog';

export interface SourcePopoverProps {
  sources: readonly SourceEvidence[];
  number: number;
  label: string;
}

const TOUCH_QUERY = '(hover: none), (pointer: coarse)';

function subscribeToTouchMode(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const mediaQuery = window.matchMedia(TOUCH_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => {
    mediaQuery.removeEventListener('change', onChange);
  };
}

function getTouchSnapshot(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(TOUCH_QUERY).matches;
}

function getServerTouchSnapshot(): boolean {
  return false;
}

function sourceDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function EvidenceList({ sources }: { sources: readonly SourceEvidence[] }) {
  return (
    <div className="catalog-source-list">
      {sources.map((source) => (
        <article className="catalog-source-entry" key={`${source.url}:${source.retrievedAt}`}>
          <h3 className="catalog-source-entry__title">{source.title}</h3>
          <p className="catalog-source-entry__metadata">
            <span>{sourceDomain(source.url)}</span>
            <time dateTime={source.retrievedAt}>{formatDate(source.retrievedAt)}</time>
          </p>
          <a className="catalog-source-entry__link" href={source.url}>
            Open source
          </a>
        </article>
      ))}
    </div>
  );
}

export function SourcePopover({ sources, number, label }: SourcePopoverProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const touchMode = useSyncExternalStore(
    subscribeToTouchMode,
    getTouchSnapshot,
    getServerTouchSnapshot,
  );
  const [presentation, setPresentation] = useState<'popover' | 'dialog' | null>(null);

  if (sources.length === 0) return null;

  const handleTriggerClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setPresentation((current) => (current === null ? (touchMode ? 'dialog' : 'popover') : null));
  };

  return (
    <>
      <Popover.Root
        open={presentation === 'popover'}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && presentation === 'popover') setPresentation(null);
        }}
      >
        <Popover.Trigger asChild>
          <button
            aria-expanded={presentation !== null}
            aria-haspopup="dialog"
            aria-label={label}
            className="catalog-source-trigger"
            data-source-trigger
            onClick={handleTriggerClick}
            ref={triggerRef}
            type="button"
          >
            <sup aria-hidden="true">{number}</sup>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label="Sources"
            className={cx('catalog-layer', 'catalog-source-popover')}
            collisionPadding={16}
            sideOffset={4}
          >
            <h2 className="catalog-layer__title">Sources</h2>
            <EvidenceList sources={sources} />
            <Popover.Arrow className="catalog-layer__arrow" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <Dialog.Root
        open={presentation === 'dialog'}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && presentation === 'dialog') setPresentation(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="catalog-dialog-overlay" />
          <Dialog.Content
            className={cx('catalog-layer', 'catalog-source-dialog')}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              triggerRef.current?.focus();
            }}
          >
            <div className="catalog-layer__header">
              <Dialog.Title className="catalog-layer__title">Sources</Dialog.Title>
              <Dialog.Close asChild>
                <Button className="catalog-source-dialog__close" size="compact" variant="ghost">
                  Close
                </Button>
              </Dialog.Close>
            </div>
            <div className="catalog-source-dialog__body">
              <EvidenceList sources={sources} />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
