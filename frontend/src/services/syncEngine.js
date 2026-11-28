import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { inventoryDb, buildSearchText } from '../db/inventoryDb';
import { ApiError, apiRequest, isAuthenticated, subscribeAuthChange } from './apiClient';
import { registerMutationListener } from './inventoryService';

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MUTATION_DEBOUNCE_MS = 1200;
const RETRY_DELAYS_MS = [3000, 8000, 20000];

const state = {
  status: navigator.onLine ? 'synced' : 'offline', // 'synced' | 'syncing' | 'offline' | 'error'
  lastError: null,
  isSyncing: false,
  retryAttempt: 0,
  started: false,
};

let inFlightPromise = null;
let retryTimer = null;
let debounceTimer = null;
let intervalTimer = null;
const listeners = new Set();

function emitState() {
  const snapshot = { status: state.status, error: state.lastError };
  listeners.forEach((fn) => fn(snapshot));
}

function setState(patch) {
  Object.assign(state, patch);
  emitState();
}

function toProductSyncDto(product) {
  return {
    id: product.id,
    brand: product.brand ?? null,
    name: product.name,
    category: product.category,
    perishable: Boolean(product.perishable),
    imageVersion: product.imageVersion ?? null,
    updatedAt: product.updatedAt,
    deletedAt: product.deletedAt ?? null,
    variants: (product.variants || []).map((v) => ({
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
}

function fromServerProduct(dto) {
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
      updatedAt: v.updatedAt,
      deletedAt: v.deletedAt ?? null,
    })),
  };
  record.searchText = buildSearchText(record);
  return record;
}

/**
 * Step 1 of sync pipeline: Push all queued local product creates/edits/deletes.
 */
async function pushQueuedProducts() {
  const queuedJobs = await inventoryDb.syncQueue.orderBy('queueId').toArray();
  if (queuedJobs.length === 0) return;

  // Map each productId to the highest queueId captured before the network call
  const capturedQueueIdByProduct = new Map();
  for (const job of queuedJobs) {
    capturedQueueIdByProduct.set(job.productId, job.queueId);
  }

  const productIds = Array.from(capturedQueueIdByProduct.keys());
  const localProducts = await inventoryDb.products.bulkGet(productIds);
  const payloadProducts = localProducts.filter(Boolean).map(toProductSyncDto);

  if (payloadProducts.length === 0) {
    await inventoryDb.syncQueue.bulkDelete(queuedJobs.map((j) => j.queueId));
    return;
  }

  const pushResponse = await apiRequest('/api/sync/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ products: payloadProducts }),
  });

  const serverById = new Map(
    (pushResponse.products || []).map((dto) => [dto.id, fromServerProduct(dto)])
  );

  // Race-safe commit: only clear queue jobs and overwrite IndexedDB for products
  // that did NOT receive a newer local edit while the HTTP request was in flight.
  await inventoryDb.transaction('rw', inventoryDb.products, inventoryDb.syncQueue, async () => {
    for (const [productId, capturedQueueId] of capturedQueueIdByProduct.entries()) {
      const newerJob = await inventoryDb.syncQueue
        .where('productId')
        .equals(productId)
        .filter((j) => j.queueId > capturedQueueId)
        .first();

      if (newerJob) {
        // Delete only the older pushed jobs; leave newerJob for the next sync cycle
        await inventoryDb.syncQueue
          .where('productId')
          .equals(productId)
          .filter((j) => j.queueId <= capturedQueueId)
          .delete();
        continue;
      }

      await inventoryDb.syncQueue.where('productId').equals(productId).delete();
      const authoritative = serverById.get(productId);
      if (authoritative) {
        await inventoryDb.products.put(authoritative);
      }
    }
  });
}

/**
 * Step 2 of sync pipeline: Push all queued compressed image uploads and deletes.
 */
async function pushQueuedImages() {
  const imageJobs = await inventoryDb.imageQueue.toArray();
  if (imageJobs.length === 0) return;

  for (const job of imageJobs) {
    if (job.action === 'UPLOAD' && job.blob) {
      const formData = new FormData();
      const ext = job.contentType === 'image/jpeg' ? 'jpg' : job.contentType === 'image/png' ? 'png' : 'webp';
      formData.append('file', job.blob, `${job.productId}.${ext}`);

      const uploadResp = await apiRequest(`/api/products/${job.productId}/image`, {
        method: 'PUT',
        body: formData,
      });

      await inventoryDb.transaction(
        'rw',
        inventoryDb.products,
        inventoryDb.localImages,
        inventoryDb.imageQueue,
        async () => {
          const currentJob = await inventoryDb.imageQueue.get(job.productId);
          // Only remove if user didn't replace the photo while uploading
          if (currentJob && currentJob.createdAt === job.createdAt) {
            await inventoryDb.imageQueue.delete(job.productId);
            await inventoryDb.localImages.put({
              productId: job.productId,
              imageVersion: uploadResp.imageVersion,
              blob: job.blob,
              updatedAt: uploadResp.updatedAt,
            });
          }

          const product = await inventoryDb.products.get(job.productId);
          if (product) {
            await inventoryDb.products.put({
              ...product,
              imageVersion: uploadResp.imageVersion,
              updatedAt: uploadResp.updatedAt,
            });
          }
        }
      );
    } else if (job.action === 'DELETE') {
      try {
        await apiRequest(`/api/products/${job.productId}/image`, { method: 'DELETE' });
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 404)) {
          throw err;
        }
      }

      await inventoryDb.transaction('rw', inventoryDb.imageQueue, inventoryDb.localImages, async () => {
        const currentJob = await inventoryDb.imageQueue.get(job.productId);
        if (currentJob && currentJob.createdAt === job.createdAt) {
          await inventoryDb.imageQueue.delete(job.productId);
          await inventoryDb.localImages.delete(job.productId);
        }
      });
    }
  }
}

/**
 * Step 3 & 4 of sync pipeline: Pull server deltas (?since=lastSyncedAt),
 * merge safely into IndexedDB, and persist the new serverTime cursor.
 */
async function pullServerDeltas() {
  const lastSyncMeta = await inventoryDb.meta.get('lastSyncedAt');
  const since = lastSyncMeta?.value || null;
  const query = since ? `?since=${encodeURIComponent(since)}` : '';

  const pullResponse = await apiRequest(`/api/sync${query}`, { method: 'GET' });
  const incomingProducts = (pullResponse.products || []).map(fromServerProduct);

  await inventoryDb.transaction(
    'rw',
    inventoryDb.products,
    inventoryDb.syncQueue,
    inventoryDb.localImages,
    inventoryDb.meta,
    async () => {
      const pendingProductIds = new Set(
        (await inventoryDb.syncQueue.toArray()).map((j) => j.productId)
      );

      for (const incoming of incomingProducts) {
        // Never clobber a product that still has an unpushed local change
        if (pendingProductIds.has(incoming.id)) {
          continue;
        }

        await inventoryDb.products.put(incoming);

        if (incoming.deletedAt || incoming.imageVersion == null) {
          await inventoryDb.localImages.delete(incoming.id);
        }
      }

      if (pullResponse.serverTime) {
        await inventoryDb.meta.put({
          key: 'lastSyncedAt',
          value: pullResponse.serverTime,
        });
      }
    }
  );
}

function isRetryableError(err) {
  if (!(err instanceof ApiError)) {
    // TypeError / network failure (server unreachable or cold-starting)
    return true;
  }
  return err.status === 408 || err.status === 429 || err.status >= 500;
}

function scheduleRetry() {
  if (state.retryAttempt >= RETRY_DELAYS_MS.length || !navigator.onLine) {
    return;
  }
  const delay = RETRY_DELAYS_MS[state.retryAttempt];
  state.retryAttempt += 1;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    runSync({ fromRetry: true });
  }, delay);
}

/**
 * Runs one full offline-first sync cycle:
 * Push Products -> Push Images -> Pull Deltas -> Update lastSyncedAt.
 */
export function runSync({ fromRetry = false } = {}) {
  if (!navigator.onLine) {
    setState({ status: 'offline', lastError: null, isSyncing: false });
    return Promise.resolve(false);
  }

  if (!isAuthenticated()) {
    setState({ status: 'offline', lastError: null, isSyncing: false });
    return Promise.resolve(false);
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  if (!fromRetry) {
    clearTimeout(retryTimer);
    state.retryAttempt = 0;
  }

  setState({ status: 'syncing', lastError: null, isSyncing: true });

  inFlightPromise = (async () => {
    try {
      await pushQueuedProducts();
      await pushQueuedImages();
      await pullServerDeltas();

      state.retryAttempt = 0;
      setState({ status: 'synced', lastError: null, isSyncing: false });

      // If more local edits arrived mid-sync, run one quick follow-up pass
      const remaining = await inventoryDb.syncQueue.count();
      if (remaining > 0 && navigator.onLine) {
        scheduleDebouncedSync();
      }
      return true;
    } catch (err) {
      const offlineNow = !navigator.onLine;
      setState({
        status: offlineNow ? 'offline' : 'error',
        lastError: offlineNow ? null : err.message || 'Sync failed',
        isSyncing: false,
      });

      if (!offlineNow && isRetryableError(err)) {
        scheduleRetry();
      }
      return false;
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

function scheduleDebouncedSync() {
  clearTimeout(debounceTimer);
  if (!navigator.onLine || !isAuthenticated()) return;
  debounceTimer = setTimeout(() => {
    runSync();
  }, MUTATION_DEBOUNCE_MS);
}

function handleOnline() {
  state.retryAttempt = 0;
  runSync();
}

function handleOffline() {
  clearTimeout(retryTimer);
  setState({ status: 'offline', lastError: null, isSyncing: false });
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible' && navigator.onLine && isAuthenticated()) {
    runSync();
  }
}

/**
 * Starts all lifecycle sync listeners once at app boot.
 */
export function startSyncEngine() {
  if (state.started) return;
  state.started = true;

  registerMutationListener(scheduleDebouncedSync);

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  subscribeAuthChange((authed) => {
    if (authed) {
      runSync();
    }
  });

  intervalTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine && isAuthenticated()) {
      runSync();
    }
  }, FIVE_MINUTES_MS);

  // Trigger initial sync on launch
  if (isAuthenticated()) {
    runSync();
  }
}

export function stopSyncEngine() {
  if (!state.started) return;
  state.started = false;
  clearTimeout(retryTimer);
  clearTimeout(debounceTimer);
  clearInterval(intervalTimer);
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
}

/**
 * Clean React status hook exposing live sync status, pending count,
 * lastSyncedAt timestamp, error message, and manual triggerSync().
 */
export function useSyncStatus() {
  const [syncState, setSyncState] = useState({
    status: state.status,
    error: state.lastError,
  });

  useEffect(() => {
    const listener = (next) => setSyncState(next);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);

  const pendingCount =
    useLiveQuery(async () => {
      const [pCount, iCount] = await Promise.all([
        inventoryDb.syncQueue.count(),
        inventoryDb.imageQueue.count(),
      ]);
      return pCount + iCount;
    }, []) ?? 0;

  const lastSyncedAt =
    useLiveQuery(async () => {
      const row = await inventoryDb.meta.get('lastSyncedAt');
      return row?.value || null;
    }, []) ?? null;

  return {
    status: syncState.status,
    error: syncState.error,
    pendingCount,
    lastSyncedAt,
    triggerSync: () => runSync(),
  };
}