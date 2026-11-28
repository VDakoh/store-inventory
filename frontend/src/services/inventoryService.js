import imageCompression from 'browser-image-compression';
import { useLiveQuery } from 'dexie-react-hooks';
import { inventoryDb, buildSearchText } from '../db/inventoryDb';
import { apiRequest } from './apiClient';

const MAX_UPLOAD_BYTES = 150 * 1024;
let onLocalMutationCallback = null;

/**
 * Allows syncEngine to register a debounced background sync trigger
 * whenever local data changes, without creating circular imports.
 */
export function registerMutationListener(callback) {
  onLocalMutationCallback = callback;
}

function notifyLocalMutation() {
  if (typeof onLocalMutationCallback === 'function') {
    onLocalMutationCallback();
  }
}

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 UUID
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
  );
}

function normalizeOptionalString(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePrice(value) {
  if (value === '' || value == null) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Deduplicates pending syncQueue entries for the same productId so rapid
 * offline edits collapse into one clean upsert/delete job.
 */
async function enqueueProductJob(productId, action, timestamp) {
  await inventoryDb.syncQueue.where('productId').equals(productId).delete();
  await inventoryDb.syncQueue.add({
    productId,
    action,
    createdAt: timestamp,
  });
}

/**
 * Creates or updates a product and its variants locally in IndexedDB,
 * then enqueues an UPSERT_PRODUCT sync job atomically.
 */
export async function saveProduct(input) {
  const now = new Date().toISOString();
  const productId = input.id || generateUuid();

  const existing = await inventoryDb.products.get(productId);
  const existingVariantsMap = new Map(
    (existing?.variants || []).map((v) => [v.id, v])
  );

  const incomingVariants = (input.variants || []).map((v, idx) => {
    const variantId = v.id || generateUuid();
    return {
      id: variantId,
      label: (v.label || 'Standard').trim(),
      price: normalizePrice(v.price) ?? 0,
      bulkLabel: normalizeOptionalString(v.bulkLabel),
      bulkPrice: normalizePrice(v.bulkPrice),
      expiryDate: input.perishable ? normalizeOptionalString(v.expiryDate) : null,
      sortOrder: v.sortOrder != null ? Number(v.sortOrder) : idx + 1,
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: normalizePrice(v.stockQuantity),
      updatedAt: now,
      deletedAt: v.deletedAt || null,
    };
  });

  // Preserve soft-deleted tombstones for any previously existing variants removed in the edit form
  const incomingIds = new Set(incomingVariants.map((v) => v.id));
  for (const [oldId, oldVariant] of existingVariantsMap.entries()) {
    if (!incomingIds.has(oldId)) {
      incomingVariants.push({
        ...oldVariant,
        updatedAt: oldVariant.deletedAt ? oldVariant.updatedAt : now,
        deletedAt: oldVariant.deletedAt || now,
      });
    }
  }

  const productRecord = {
    id: productId,
    brand: normalizeOptionalString(input.brand),
    name: input.name.trim(),
    category: input.category,
    perishable: Boolean(input.perishable),
    imageVersion: existing?.imageVersion ?? input.imageVersion ?? null,
    updatedAt: now,
    deletedAt: null,
    variants: incomingVariants,
  };
  productRecord.searchText = buildSearchText(productRecord);

  await inventoryDb.transaction('rw', inventoryDb.products, inventoryDb.syncQueue, async () => {
    await inventoryDb.products.put(productRecord);
    await enqueueProductJob(productId, 'UPSERT_PRODUCT', now);
  });

  notifyLocalMutation();
  return productRecord;
}

/**
 * Fast counter update: modifies single/bulk prices (and optional expiry)
 * for one or more variants of a single product.
 */
export async function quickUpdateProductVariants(productId, variantUpdates) {
  const now = new Date().toISOString();
  const updatesById = new Map(variantUpdates.map((u) => [u.id, u]));
  let updatedRecord = null;

  await inventoryDb.transaction('rw', inventoryDb.products, inventoryDb.syncQueue, async () => {
    const product = await inventoryDb.products.get(productId);
    if (!product) {
      throw new Error(`Product ${productId} not found locally`);
    }

    const updatedVariants = product.variants.map((v) => {
      const patch = updatesById.get(v.id);
      if (!patch) return v;
      return {
        ...v,
        price: patch.price !== undefined ? (normalizePrice(patch.price) ?? v.price) : v.price,
        bulkLabel: patch.bulkLabel !== undefined ? normalizeOptionalString(patch.bulkLabel) : v.bulkLabel,
        bulkPrice: patch.bulkPrice !== undefined ? normalizePrice(patch.bulkPrice) : v.bulkPrice,
        expiryDate: patch.expiryDate !== undefined ? normalizeOptionalString(patch.expiryDate) : v.expiryDate,
        outOfStock: patch.outOfStock !== undefined ? Boolean(patch.outOfStock) : Boolean(v.outOfStock),
        stockQuantity: patch.stockQuantity !== undefined ? normalizePrice(patch.stockQuantity) : (v.stockQuantity ?? null),
        updatedAt: now,
      };
    });

    updatedRecord = {
      ...product,
      updatedAt: now,
      variants: updatedVariants,
    };
    updatedRecord.searchText = buildSearchText(updatedRecord);

    await inventoryDb.products.put(updatedRecord);
    await enqueueProductJob(productId, 'UPSERT_PRODUCT', now);
  });

  notifyLocalMutation();
  return updatedRecord;
}

/**
 * Desktop Bulk Editor helper: updates multiple variants across any number
 * of products in a single offline-safe IndexedDB transaction.
 * Each update item: { productId, variantId, price?, bulkLabel?, bulkPrice? }
 */
export async function bulkUpdatePricesLocally(updates) {
  const now = new Date().toISOString();
  const groupedByProduct = new Map();

  for (const item of updates) {
    if (!groupedByProduct.has(item.productId)) {
      groupedByProduct.set(item.productId, new Map());
    }
    groupedByProduct.get(item.productId).set(item.variantId, item);
  }

  await inventoryDb.transaction('rw', inventoryDb.products, inventoryDb.syncQueue, async () => {
    for (const [productId, variantMap] of groupedByProduct.entries()) {
      const product = await inventoryDb.products.get(productId);
      if (!product) continue;

      const updatedVariants = product.variants.map((v) => {
        const patch = variantMap.get(v.id);
        if (!patch) return v;
        return {
          ...v,
          price: patch.price !== undefined ? (normalizePrice(patch.price) ?? v.price) : v.price,
          bulkLabel: patch.bulkLabel !== undefined ? normalizeOptionalString(patch.bulkLabel) : v.bulkLabel,
          bulkPrice: patch.bulkPrice !== undefined ? normalizePrice(patch.bulkPrice) : v.bulkPrice,
          updatedAt: now,
        };
      });

      const updatedProduct = {
        ...product,
        updatedAt: now,
        variants: updatedVariants,
      };
      updatedProduct.searchText = buildSearchText(updatedProduct);

      await inventoryDb.products.put(updatedProduct);
      await enqueueProductJob(productId, 'UPSERT_PRODUCT', now);
    }
  });

  notifyLocalMutation();
}

/**
 * Soft-deletes a product locally so offline phones know to remove it on delta sync.
 */
export async function softDeleteProduct(productId) {
  const now = new Date().toISOString();

  await inventoryDb.transaction(
    'rw',
    inventoryDb.products,
    inventoryDb.syncQueue,
    inventoryDb.imageQueue,
    inventoryDb.localImages,
    async () => {
      const product = await inventoryDb.products.get(productId);
      if (!product) return;

      const deletedProduct = {
        ...product,
        updatedAt: now,
        deletedAt: now,
        variants: product.variants.map((v) => ({
          ...v,
          updatedAt: now,
          deletedAt: v.deletedAt || now,
        })),
      };

      await inventoryDb.products.put(deletedProduct);
      await enqueueProductJob(productId, 'DELETE_PRODUCT', now);
      await inventoryDb.imageQueue.delete(productId);
      await inventoryDb.localImages.delete(productId);
    }
  );

  notifyLocalMutation();
}

/**
 * Compresses a picked photo to <= 50KB WebP (with JPEG fallback for Safari),
 * saves an immediate local preview Blob, and queues the upload for background sync.
 */
export async function queueProductImageUpload(productId, rawFile) {
  let compressed = await imageCompression(rawFile, {
    maxWidthOrHeight: 400,
    maxSizeMB: 0.05,
    fileType: 'image/webp',
    useWebWorker: true,
  });

  // Safari canvas fallback guard: if WebP encoding fell back to oversized PNG, compress as JPEG
  if (compressed.size > MAX_UPLOAD_BYTES || !['image/webp', 'image/jpeg', 'image/png'].includes(compressed.type)) {
    compressed = await imageCompression(rawFile, {
      maxWidthOrHeight: 400,
      maxSizeMB: 0.05,
      fileType: 'image/jpeg',
      useWebWorker: true,
    });
  }

  if (compressed.size > MAX_UPLOAD_BYTES) {
    throw new Error('Compressed image still exceeds 150 KB. Please pick a smaller image.');
  }

  const now = new Date().toISOString();

  await inventoryDb.transaction('rw', inventoryDb.localImages, inventoryDb.imageQueue, async () => {
    await inventoryDb.localImages.put({
      productId,
      imageVersion: -1, // -1 marks a local pre-upload preview
      blob: compressed,
      updatedAt: now,
    });
    await inventoryDb.imageQueue.put({
      productId,
      blob: compressed,
      contentType: compressed.type,
      action: 'UPLOAD',
      createdAt: now,
    });
  });

  notifyLocalMutation();
  return compressed;
}

/**
 * Removes a product image locally and queues a DELETE request for background sync.
 */
export async function queueProductImageDelete(productId) {
  const now = new Date().toISOString();

  await inventoryDb.transaction(
    'rw',
    inventoryDb.products,
    inventoryDb.localImages,
    inventoryDb.imageQueue,
    async () => {
      const product = await inventoryDb.products.get(productId);
      if (product) {
        await inventoryDb.products.put({
          ...product,
          imageVersion: null,
          updatedAt: now,
        });
      }
      await inventoryDb.localImages.delete(productId);
      await inventoryDb.imageQueue.put({
        productId,
        blob: null,
        contentType: null,
        action: 'DELETE',
        createdAt: now,
      });
    }
  );

  notifyLocalMutation();
}

/**
 * Resolves a product image Blob offline-first:
 * 1. Returns cached/preview Blob from IndexedDB immediately if version matches.
 * 2. Otherwise fetches lazily via authenticated request and caches for offline reuse.
 */
export async function getProductImageBlob(productId, imageVersion) {
  const cached = await inventoryDb.localImages.get(productId);
  if (cached && (cached.imageVersion === -1 || cached.imageVersion === imageVersion)) {
    return cached.blob;
  }

  if (!imageVersion || !navigator.onLine) {
    return cached?.blob || null;
  }

  try {
    const blob = await apiRequest(`/api/products/${productId}/image?v=${imageVersion}`);
    if (blob instanceof Blob) {
      await inventoryDb.localImages.put({
        productId,
        imageVersion,
        blob,
        updatedAt: new Date().toISOString(),
      });
      return blob;
    }
  } catch {
    // Graceful fallback: never crash UI or show broken images offline
  }

  return null;
}

/* ============================================================================
 * Reactive Dexie Hooks (Used directly by React components)
 * ============================================================================ */

export function useProducts({ search = '', category = 'ALL', brand = 'ALL' } = {}) {
  return useLiveQuery(async () => {
    const all = await inventoryDb.products.toArray();
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    return all
      .filter((p) => !p.deletedAt)
      .filter((p) => category === 'ALL' || p.category === category)
      .filter((p) => brand === 'ALL' || (p.brand || '') === brand)
      .filter((p) => terms.every((term) => (p.searchText || '').includes(term)))
      .map((p) => ({
        ...p,
        variants: (p.variants || [])
          .filter((v) => !v.deletedAt)
          .sort((a, b) => a.sortOrder - b.sortOrder),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [search, category, brand]);
}

export function useBrands() {
  return useLiveQuery(async () => {
    const all = await inventoryDb.products.toArray();
    const set = new Set();
    for (const p of all) {
      if (!p.deletedAt && p.brand) {
        set.add(p.brand);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, []);
}

export function useExpiringVariants(withinDays = 60) {
  return useLiveQuery(async () => {
    const all = await inventoryDb.products.toArray();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const results = [];
    for (const product of all) {
      if (product.deletedAt || !product.perishable) continue;
      for (const variant of product.variants || []) {
        if (variant.deletedAt || !variant.expiryDate) continue;

        const [y, m, d] = variant.expiryDate.split('-').map(Number);
        const expiry = new Date(y, m - 1, d);
        const daysLeft = Math.round((expiry - today) / (1000 * 60 * 60 * 24));

        if (daysLeft <= withinDays) {
          results.push({
            productId: product.id,
            productName: product.name,
            brand: product.brand,
            category: product.category,
            variantId: variant.id,
            variantLabel: variant.label,
            price: variant.price,
            bulkLabel: variant.bulkLabel,
            bulkPrice: variant.bulkPrice,
            expiryDate: variant.expiryDate,
            daysLeft,
          });
        }
      }
    }

    return results.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [withinDays]);
}

export function usePendingSyncCount() {
  return useLiveQuery(async () => {
    const [productJobs, imageJobs] = await Promise.all([
      inventoryDb.syncQueue.count(),
      inventoryDb.imageQueue.count(),
    ]);
    return productJobs + imageJobs;
  }, []);
}

/**
 * One-tap counter action: marks a variant out of stock or restocked
 * (optionally updating stockQuantity and/or expiryDate at the same time).
 */
export async function setVariantStockStatus(productId, variantId, { outOfStock, stockQuantity, expiryDate } = {}) {
  const patch = { id: variantId };
  if (outOfStock !== undefined) patch.outOfStock = Boolean(outOfStock);
  if (stockQuantity !== undefined) patch.stockQuantity = stockQuantity;
  if (expiryDate !== undefined) patch.expiryDate = expiryDate;
  return quickUpdateProductVariants(productId, [patch]);
}

/**
 * Reactive list of every variant currently marked out of stock,
 * sorted by category then product name for easy wholesale market runs.
 */
export function useOutOfStockVariants() {
  return useLiveQuery(async () => {
    const all = await inventoryDb.products.toArray();
    const results = [];

    for (const product of all) {
      if (product.deletedAt) continue;
      for (const variant of product.variants || []) {
        if (variant.deletedAt || !variant.outOfStock) continue;
        results.push({
          productId: product.id,
          productName: product.name,
          brand: product.brand,
          category: product.category,
          variantId: variant.id,
          variantLabel: variant.label,
          price: variant.price,
          bulkLabel: variant.bulkLabel,
          bulkPrice: variant.bulkPrice,
          stockQuantity: variant.stockQuantity ?? null,
          expiryDate: variant.expiryDate ?? null,
        });
      }
    }

    return results.sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        a.productName.localeCompare(b.productName) ||
        a.variantLabel.localeCompare(b.variantLabel)
    );
  }, []);
}

const CATEGORY_TITLES = {
  PROVISIONS: 'Provisions',
  SOFT_DRINKS: 'Soft Drinks',
  ALCOHOL: 'Alcohol',
  OTHER: 'Other',
};

/**
 * Formats out-of-stock variants into a clean, readable WhatsApp market list.
 */
export function formatWhatsAppRestockList(items, storeName = "Rose's Store") {
  if (!items || items.length === 0) return '';

  const dateStr = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const grouped = new Map();
  for (const item of items) {
    const key = item.category || 'OTHER';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }

  const lines = [`*${storeName} — Market Restock List (${dateStr})*`, ''];
  for (const [category, groupItems] of grouped.entries()) {
    lines.push(`*${CATEGORY_TITLES[category] || category}*`);
    for (const item of groupItems) {
      const variantPart = item.variantLabel && item.variantLabel !== 'Standard'
        ? ` (${item.variantLabel})`
        : '';
      const bulkPart = item.bulkLabel ? ` — ${item.bulkLabel}` : '';
      lines.push(`- ${item.productName}${variantPart}${bulkPart}`);
    }
    lines.push('');
  }

  lines.push(`Total items: ${items.length}`);
  return lines.join('\n').trim();
}

export function buildWhatsAppShareUrl(formattedText) {
  return `https://wa.me/?text=${encodeURIComponent(formattedText)}`;
}