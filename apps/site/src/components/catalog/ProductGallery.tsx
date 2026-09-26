import { Dialog } from 'radix-ui';
import { useState } from 'react';
import type { PublicImage } from '@wiki-forge/catalog';
import { Button } from '../ui/Button';

export interface ProductGalleryProps {
  images: readonly PublicImage[];
  model: string;
}

export function ProductGallery({ images, model }: ProductGalleryProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [failedImageUrls, setFailedImageUrls] = useState<ReadonlySet<string>>(() => new Set());
  const [failedThumbnailUrls, setFailedThumbnailUrls] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [open, setOpen] = useState(false);
  const availableImages = images.filter((image) => !failedImageUrls.has(image.url));

  if (availableImages.length === 0) return null;

  const activeIndex = Math.min(currentIndex, availableImages.length - 1);
  const activeImage = availableImages[activeIndex];
  if (activeImage === undefined) return null;

  const markImageFailed = (url: string) => {
    setFailedImageUrls((current) => new Set(current).add(url));
  };

  const showPrevious = () => {
    setCurrentIndex((activeIndex - 1 + availableImages.length) % availableImages.length);
  };

  const showNext = () => {
    setCurrentIndex((activeIndex + 1) % availableImages.length);
  };

  return (
    <div className="catalog-product-gallery">
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <button
            aria-label="View larger image"
            className="catalog-product-gallery__preview"
            style={{ aspectRatio: `${String(activeImage.width)} / ${String(activeImage.height)}` }}
            type="button"
          >
            <img
              alt={activeImage.alt}
              decoding="async"
              height={activeImage.height}
              onError={() => {
                markImageFailed(activeImage.url);
              }}
              src={activeImage.url}
              width={activeImage.width}
            />
          </button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="catalog-dialog-overlay" />
          <Dialog.Content className="catalog-layer catalog-gallery-dialog">
            <div className="catalog-gallery-dialog__header">
              <Dialog.Title className="catalog-layer__title">{model}</Dialog.Title>
              <Dialog.Close asChild>
                <Button size="compact" variant="ghost">
                  Close
                </Button>
              </Dialog.Close>
            </div>
            <div
              className="catalog-gallery-dialog__image"
              style={{
                aspectRatio: `${String(activeImage.width)} / ${String(activeImage.height)}`,
              }}
            >
              <img
                alt={activeImage.alt}
                decoding="async"
                height={activeImage.height}
                onError={() => {
                  markImageFailed(activeImage.url);
                  setOpen(false);
                }}
                src={activeImage.url}
                width={activeImage.width}
              />
            </div>
            {availableImages.length > 1 && (
              <div className="catalog-gallery-dialog__controls">
                <Button onClick={showPrevious} size="compact" variant="secondary">
                  Previous
                </Button>
                <Button onClick={showNext} size="compact" variant="secondary">
                  Next
                </Button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {availableImages.length > 1 && (
        <div aria-label={`${model} images`} className="catalog-product-gallery__thumbnails">
          {availableImages.map((image, index) =>
            failedThumbnailUrls.has(image.thumbnailUrl) ? null : (
              <Button
                aria-label={`Show image ${String(index + 1)} of ${String(availableImages.length)}`}
                aria-pressed={index === activeIndex}
                className="catalog-product-gallery__thumbnail"
                key={image.url}
                onClick={() => {
                  setCurrentIndex(index);
                }}
                size="compact"
                variant="ghost"
              >
                <img
                  alt=""
                  decoding="async"
                  height={image.height}
                  onError={() => {
                    setFailedThumbnailUrls((current) => new Set(current).add(image.thumbnailUrl));
                  }}
                  src={image.thumbnailUrl}
                  width={image.width}
                />
              </Button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
