import Dexie from 'dexie';

export const inventoryDb = new Dexie('RosesStoreInventoryDB');

/**
 * Local IndexedDB tables:
 * - products: full product + nested variants array, plus precomputed lowercase searchText
 * - syncQueue: pending offline product mutations ('UPSERT_PRODUCT' | 'DELETE_PRODUCT')
 * - imageQueue: pending compressed image uploads or deletions keyed by productId
 * - localImages: cached image Blobs (both pre-upload previews and authenticated downloads)
 * - meta: key-value metadata ('lastSyncedAt', 'authToken', 'authExpiresAt')
 */
inventoryDb.version(1).stores({
  products: 'id, category, brand, updatedAt, deletedAt, searchText',
  syncQueue: '++queueId, productId, action, createdAt',
  imageQueue: 'productId, action, createdAt',
  localImages: 'productId, imageVersion, updatedAt',
  meta: 'key',
});

/**
 * Precomputes the lowercase searchable string across brand, product name,
 * and all active variant labels + bulk labels for <10ms instant counter lookup.
 */
export function buildSearchText(product) {
  const activeVariants = (product.variants || []).filter((v) => !v.deletedAt);
  const variantTerms = activeVariants
    .map((v) => `${v.label || ''} ${v.bulkLabel || ''}`)
    .join(' ');

  return `${product.brand || ''} ${product.name || ''} ${variantTerms}`
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}