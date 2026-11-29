import { useEffect, useState } from 'react';
import { Coffee, Package, ShoppingBag, Wine } from 'lucide-react';
import { getProductImageBlob } from '../services/inventoryService';

const CATEGORY_ICONS = {
  PROVISIONS: ShoppingBag,
  SOFT_DRINKS: Coffee,
  ALCOHOL: Wine,
  OTHER: Package,
};

export default function ProductThumbnail({ productId, imageVersion, category, alt }) {
  const [resolved, setResolved] = useState({ key: null, url: null });
  const cacheKey = `${productId}:${imageVersion ?? 'local'}`;

  useEffect(() => {
    let active = true;
    let objectUrl = null;

    getProductImageBlob(productId, imageVersion).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setResolved({ key: cacheKey, url: objectUrl });
    });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [productId, imageVersion, cacheKey]);

  const imageUrl = resolved.key === cacheKey ? resolved.url : null;
  const FallbackIcon = CATEGORY_ICONS[category] || Package;
  const toneClass = category === 'ALCOHOL' ? 'thumb-lilac' : 'thumb-peach';

  return (
    <div className={`product-thumb ${toneClass}`}>
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={alt}
          loading="lazy"
          onError={() => setResolved({ key: cacheKey, url: null })}
        />
      ) : (
        <FallbackIcon size={22} strokeWidth={1.8} aria-hidden="true" />
      )}
    </div>
  );
}