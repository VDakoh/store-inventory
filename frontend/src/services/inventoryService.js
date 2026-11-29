import imageCompression from 'browser-image-compression';
import { useLiveQuery } from 'dexie-react-hooks';
import { inventoryDb, buildSearchText } from '../db/inventoryDb';
import { apiRequest, isAuthenticated } from './apiClient';
import { formatDateDMY, getCategoryLabel } from '../utils/formatters';

const MAX_UPLOAD_BYTES = 150 * 1024;
const SKIP_COMPRESS_BYTES = 45 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);
let onLocalMutationCallback = null;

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

function mapServerProductToLocal(dto) {
  const record = {
    id: dto.id,
    brand: dto.brand ?? null,
    name: dto.name,
    category: dto.category,
    perishable: Boolean(dto.perishable),
    imageVersion: dto.imageVersion ?? null,
    updatedAt: dto.updatedAt,
    deletedAt: dto.deletedAt ?? null,
    variants: (dto.variants || []).map((v) => ({
      id: v.id,
      label: v.label,
      price: v.price,
      bulkLabel: v.bulkLabel ?? null,
      bulkPrice: v.bulkPrice ?? null,
      expiryDate: v.expiryDate ?? null,
      sortOrder: v.sortOrder ?? 0,
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: v.stockQuantity ?? null,
      updatedAt: v.updatedAt,
      deletedAt: v.deletedAt ?? null,
    })),
  };
  record.searchText = buildSearchText(record);
  return record;
}

async function enqueueProductJob(productId, action, timestamp) {
  await inventoryDb.syncQueue.where('productId').equals(productId).delete();
  await inventoryDb.syncQueue.add({
    productId,
    action,
    createdAt: timestamp,
  });
}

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
        stockQuantity:
          patch.stockQuantity !== undefined ? normalizePrice(patch.stockQuantity) : (v.stockQuantity ?? null),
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
          expiryDate:
            patch.expiryDate !== undefined && product.perishable
              ? normalizeOptionalString(patch.expiryDate)
              : v.expiryDate,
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
 * Desktop Bulk Price Editor commit handler:
 * 1. Writes all edits immediately to IndexedDB for instant UI feedback.
 * 2. When online and only price/bulkLabel/non-null bulkPrice fields changed,
 *    calls PATCH /api/products/bulk-prices directly.
 * 3. When offline, or when expiryDate / bulkPrice-clear edits are included,
 *    enqueues into syncQueue so POST /api/sync/push persists all fields atomically.
 */
export async function submitBulkPriceUpdates(updates) {
  if (!updates || updates.length === 0) {
    return { mode: 'noop', updatedCount: 0 };
  }

  const now = new Date().toISOString();
  const groupedByProduct = new Map();
  let clearsExistingBulkPrice = false;
  let includesExpiryChanges = false;

  for (const item of updates) {
    if (!groupedByProduct.has(item.productId)) {
      groupedByProduct.set(item.productId, new Map());
    }
    groupedByProduct.get(item.productId).set(item.variantId, item);
  }

  const affectedProductIds = Array.from(groupedByProduct.keys());
  const pendingJobs = await inventoryDb.syncQueue
    .where('productId')
    .anyOf(affectedProductIds)
    .toArray();
  const hasPendingConflicts = pendingJobs.length > 0;

  await inventoryDb.transaction('rw', inventoryDb.products, async () => {
    for (const [productId, variantMap] of groupedByProduct.entries()) {
      const product = await inventoryDb.products.get(productId);
      if (!product) continue;

      const updatedVariants = product.variants.map((v) => {
        const patch = variantMap.get(v.id);
        if (!patch) return v;

        const nextBulkPrice =
          patch.bulkPrice !== undefined ? normalizePrice(patch.bulkPrice) : v.bulkPrice;
        if (v.bulkPrice != null && nextBulkPrice == null) {
          clearsExistingBulkPrice = true;
        }

        const nextExpiryDate =
          patch.expiryDate !== undefined && product.perishable
            ? normalizeOptionalString(patch.expiryDate)
            : v.expiryDate;
        if ((nextExpiryDate || null) !== (v.expiryDate || null)) {
          includesExpiryChanges = true;
        }

        return {
          ...v,
          price: patch.price !== undefined ? (normalizePrice(patch.price) ?? v.price) : v.price,
          bulkLabel:
            patch.bulkLabel !== undefined ? normalizeOptionalString(patch.bulkLabel) : v.bulkLabel,
          bulkPrice: nextBulkPrice,
          expiryDate: nextExpiryDate,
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
    }
  });

  if (
    navigator.onLine &&
    isAuthenticated() &&
    !hasPendingConflicts &&
    !clearsExistingBulkPrice &&
    !includesExpiryChanges
  ) {
    try {
      const apiPayload = {
        updates: updates.map((u) => ({
          variantId: u.variantId,
          price: u.price !== undefined ? normalizePrice(u.price) : null,
          bulkLabel: u.bulkLabel !== undefined ? (u.bulkLabel ?? '') : null,
          bulkPrice: u.bulkPrice !== undefined ? normalizePrice(u.bulkPrice) : null,
        })),
      };

      const response = await apiRequest('/api/products/bulk-prices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });

      const serverProducts = (response.products || []).map(mapServerProductToLocal);
      await inventoryDb.transaction('rw', inventoryDb.products, async () => {
        for (const serverProduct of serverProducts) {
          await inventoryDb.products.put(serverProduct);
        }
      });

      return {
        mode: 'synced',
        updatedCount: response.updatedVariants ?? updates.length,
      };
    } catch {
      // Network error or cold-start failure: enqueue locally so SyncEngine retries automatically
    }
  }

  await inventoryDb.transaction('rw', inventoryDb.syncQueue, async () => {
    for (const productId of affectedProductIds) {
      await enqueueProductJob(productId, 'UPSERT_PRODUCT', now);
    }
  });

  notifyLocalMutation();
  return {
    mode: navigator.onLine && isAuthenticated() ? 'syncing' : 'queued',
    updatedCount: updates.length,
  };
}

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

export async function prepareProductImage(rawFile) {
  const originalSize = rawFile.size;
  const originalType = (rawFile.type || '').toLowerCase();

  if (originalSize <= SKIP_COMPRESS_BYTES && ALLOWED_IMAGE_TYPES.has(originalType)) {
    return {
      bytes: await rawFile.arrayBuffer(),
      contentType: originalType,
      size: originalSize,
      originalSize,
      wasCompressed: false,
    };
  }

  const compressed = await imageCompression(rawFile, {
    maxWidthOrHeight: 400,
    maxSizeMB: 0.05,
    initialQuality: 0.78,
    fileType: 'image/jpeg',
    useWebWorker: true,
  });

  let chosen = compressed;
  if (
    compressed.size >= originalSize &&
    originalSize <= MAX_UPLOAD_BYTES &&
    ALLOWED_IMAGE_TYPES.has(originalType)
  ) {
    chosen = rawFile;
  }

  if (chosen.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image still exceeds 150 KB after compression. Please pick a smaller image.');
  }

  return {
    bytes: await chosen.arrayBuffer(),
    contentType: (chosen.type || 'image/jpeg').toLowerCase(),
    size: chosen.size,
    originalSize,
    wasCompressed: chosen !== rawFile && chosen.size < originalSize,
  };
}

export async function queueProductImageUpload(productId, preparedOrFile) {
  const prepared =
    preparedOrFile && preparedOrFile.bytes instanceof ArrayBuffer
      ? preparedOrFile
      : await prepareProductImage(preparedOrFile);

  const now = new Date().toISOString();

  await inventoryDb.transaction('rw', inventoryDb.localImages, inventoryDb.imageQueue, async () => {
    await inventoryDb.localImages.put({
      productId,
      imageVersion: -1,
      bytes: prepared.bytes,
      contentType: prepared.contentType,
      updatedAt: now,
    });
    await inventoryDb.imageQueue.put({
      productId,
      bytes: prepared.bytes,
      contentType: prepared.contentType,
      action: 'UPLOAD',
      createdAt: now,
    });
  });

  notifyLocalMutation();
  return prepared;
}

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
        bytes: null,
        contentType: null,
        action: 'DELETE',
        createdAt: now,
      });
    }
  );

  notifyLocalMutation();
}

function recordToBlob(record) {
  if (!record) return null;
  if (record.bytes) {
    return new Blob([record.bytes], { type: record.contentType || 'image/jpeg' });
  }
  if (record.blob instanceof Blob) {
    return record.blob;
  }
  return null;
}

export async function getProductImageBlob(productId, imageVersion) {
  const cached = await inventoryDb.localImages.get(productId);
  if (cached && (cached.imageVersion === -1 || cached.imageVersion === imageVersion)) {
    return recordToBlob(cached);
  }

  if (!imageVersion || !navigator.onLine) {
    return recordToBlob(cached);
  }

  try {
    const blob = await apiRequest(`/api/products/${productId}/image?v=${imageVersion}`);
    if (blob instanceof Blob) {
      const bytes = await blob.arrayBuffer();
      const contentType = blob.type || 'image/jpeg';
      await inventoryDb.localImages.put({
        productId,
        imageVersion,
        bytes,
        contentType,
        updatedAt: new Date().toISOString(),
      });
      return new Blob([bytes], { type: contentType });
    }
  } catch {
    // Graceful fallback: never show broken images offline
  }

  return null;
}

export async function setVariantStockStatus(productId, variantId, { outOfStock, stockQuantity, expiryDate } = {}) {
  const patch = { id: variantId };
  if (outOfStock !== undefined) patch.outOfStock = Boolean(outOfStock);
  if (stockQuantity !== undefined) patch.stockQuantity = stockQuantity;
  if (expiryDate !== undefined) patch.expiryDate = expiryDate;
  return quickUpdateProductVariants(productId, [patch]);
}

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

export function useAllActiveVariantRows({ category = 'ALL', brand = 'ALL', keyword = '' } = {}) {
  return useLiveQuery(async () => {
    const all = await inventoryDb.products.toArray();
    const terms = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = [];

    for (const product of all) {
      if (product.deletedAt) continue;
      if (category !== 'ALL' && product.category !== category) continue;
      if (brand !== 'ALL') {
        if (brand === '__NONE__' && product.brand) continue;
        if (brand !== '__NONE__' && (product.brand || '') !== brand) continue;
      }

      const activeVariants = (product.variants || [])
        .filter((v) => !v.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      for (const variant of activeVariants) {
        const haystack = `${product.brand || ''} ${product.name} ${variant.label} ${variant.bulkLabel || ''}`.toLowerCase();
        if (terms.length > 0 && !terms.every((t) => haystack.includes(t))) {
          continue;
        }

        rows.push({
          productId: product.id,
          variantId: variant.id,
          brand: product.brand || '',
          productName: product.name,
          category: product.category,
          perishable: Boolean(product.perishable),
          variantLabel: variant.label,
          price: variant.price,
          bulkLabel: variant.bulkLabel || '',
          bulkPrice: variant.bulkPrice,
          expiryDate: variant.expiryDate || '',
          outOfStock: Boolean(variant.outOfStock),
          stockQuantity: variant.stockQuantity ?? null,
          sortOrder: variant.sortOrder ?? 0,
        });
      }
    }

    return rows.sort(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        a.sortOrder - b.sortOrder ||
        a.variantLabel.localeCompare(b.variantLabel)
    );
  }, [category, brand, keyword]);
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

export function usePendingSyncCount() {
  return useLiveQuery(async () => {
    const [productJobs, imageJobs] = await Promise.all([
      inventoryDb.syncQueue.count(),
      inventoryDb.imageQueue.count(),
    ]);
    return productJobs + imageJobs;
  }, []);
}

function getTodayIsoStamp() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value) {
  if (value == null) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function getActiveCatalogSnapshot() {
  const all = await inventoryDb.products.toArray();
  return all
    .filter((p) => !p.deletedAt)
    .map((p) => ({
      id: p.id,
      brand: p.brand || null,
      name: p.name,
      category: p.category,
      perishable: Boolean(p.perishable),
      imageVersion: p.imageVersion ?? null,
      updatedAt: p.updatedAt,
      variants: (p.variants || [])
        .filter((v) => !v.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((v) => ({
          id: v.id,
          label: v.label,
          price: v.price,
          bulkLabel: v.bulkLabel || null,
          bulkPrice: v.bulkPrice ?? null,
          expiryDate: v.expiryDate || null,
          outOfStock: Boolean(v.outOfStock),
          stockQuantity: v.stockQuantity ?? null,
          sortOrder: v.sortOrder ?? 0,
          updatedAt: v.updatedAt,
        })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function exportCatalogAsJson() {
  const products = await getActiveCatalogSnapshot();
  const totalVariants = products.reduce((sum, p) => sum + p.variants.length, 0);

  const payload = {
    storeName: "Rose's Store",
    exportedAt: new Date().toISOString(),
    totalProducts: products.length,
    totalVariants,
    products,
  };

  const filename = `roses-store-backup-${getTodayIsoStamp()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerFileDownload(blob, filename);
  return { filename, totalProducts: products.length, totalVariants };
}

export async function exportCatalogAsCsv() {
  const products = await getActiveCatalogSnapshot();
  const header = [
    'Brand',
    'Product Name',
    'Category',
    'Perishable',
    'Size / Flavor',
    'Single Price (NGN)',
    'Bulk Label',
    'Bulk Price (NGN)',
    'Expiry Date (dd/mm/yyyy)',
    'Out of Stock',
    'Stock Quantity',
  ];

  const rows = [header.map(escapeCsvCell).join(',')];
  let totalVariants = 0;

  for (const product of products) {
    for (const variant of product.variants) {
      totalVariants += 1;
      const line = [
        product.brand || '',
        product.name,
        getCategoryLabel(product.category),
        product.perishable ? 'Yes' : 'No',
        variant.label,
        variant.price,
        variant.bulkLabel || '',
        variant.bulkPrice ?? '',
        variant.expiryDate ? formatDateDMY(variant.expiryDate) : '',
        variant.outOfStock ? 'Yes' : 'No',
        variant.stockQuantity ?? '',
      ];
      rows.push(line.map(escapeCsvCell).join(','));
    }
  }

  const filename = `roses-store-prices-${getTodayIsoStamp()}.csv`;
  const csvContent = `\uFEFF${rows.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerFileDownload(blob, filename);
  return { filename, totalProducts: products.length, totalVariants };
}

const CATEGORY_TITLES = {
  PROVISIONS: 'Provisions',
  SOFT_DRINKS: 'Soft Drinks',
  ALCOHOL: 'Alcohol',
  OTHER: 'Other',
};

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
      const variantPart =
        item.variantLabel && item.variantLabel !== 'Standard'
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