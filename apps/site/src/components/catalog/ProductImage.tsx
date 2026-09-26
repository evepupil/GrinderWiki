import { useState } from 'react';
import type { PublicImage } from '@wiki-forge/catalog';

export interface ProductImageProps {
  image: PublicImage | undefined;
  size: 'thumbnail' | 'detail';
  eager?: boolean;
}

export function ProductImage({ image, size, eager = false }: ProductImageProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (image === undefined || failedUrl === image.url) return null;

  const src = size === 'thumbnail' ? image.thumbnailUrl : image.url;
  const className =
    size === 'thumbnail'
      ? 'catalog-product-image catalog-product-image--thumbnail'
      : 'catalog-product-image catalog-product-image--detail';

  return (
    <div
      className={className}
      style={
        size === 'detail'
          ? { aspectRatio: `${String(image.width)} / ${String(image.height)}` }
          : undefined
      }
    >
      <img
        alt={image.alt}
        decoding="async"
        fetchPriority={eager ? 'high' : 'auto'}
        height={image.height}
        loading={eager ? 'eager' : 'lazy'}
        onError={() => {
          setFailedUrl(image.url);
        }}
        src={src}
        width={image.width}
      />
    </div>
  );
}
