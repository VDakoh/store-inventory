import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { inventoryDb, buildSearchText } from '../db/inventoryDb';
import { ApiError, apiRequest, isAuthenticated, subscribeAuthChange } from './apiClient';
import { registerMutationListener } from './inventoryService';

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MUTATION_DEBOUNCE_MS = 1200;
const DELTA_OVERLAP_MS = 5000;
const COLD_IDLE_THRESHOLD_MS = 10 * 60 * 1000;
const RETRY_DELAYS_MS = [3000, 7000, 15000, 25000];
const CURRENT_SYNC_SCHEMA_VERSION = 2;

const state = {
  status: navigator.onLine ? 'synced' : 'offline',
  lastError: null,
  isSyncing: false,
  retryAttempt: 0,
  lastServerContactMs: 0,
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
      outOfStock: Boolean(v.outOfStock),
      stockQuantity: v.stockQuantity ?? null,
      updatedAt: v.updatedAt,
      deletedAt: v.deletedAt ?? null,
    })),
  };
  record.searchText = buildSearchText(record);
  return record;
}

/**
 * Gracefully wakes sleeping free-tier containers (e.g. Render/Koyeb)
 * via lightweight GET /api/health before sending authenticated sync payloads.
 */
async function wakeServerIfCold() {
  const idleMs = Date.now() - state.lastServerContactMs;
  if (state.lastServerContactMs > 0 && idleMs < COLD_IDLE_THRESHOLD_MS) {
    return;
  }
  await apiRequest('/api/health', { method: 'GET' });
  state.lastServerContactMs = Date.now();
}

async function pushQueuedProducts() {
  const queuedJobs = await inventoryDb.syncQueue.orderBy('queueId').toArray();
  if (queuedJobs.length === 0) return;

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

  await inventoryDb.transaction('rw', inventoryDb.products, inventoryDb.syncQueue, async () => {
    for (const [productId, capturedQueueId] of capturedQueueIdByProduct.entries()) {
      const newerJob = await inventoryDb.syncQueue
        .where('productId')
        .equals(productId)
        .filter((j) => j.queueId > capturedQueueId)
        .first();

      if (newerJob) {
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

async function pushQueuedImages() {
  const imageJobs = await inventoryDb.imageQueue.toArray();
  if (imageJobs.length === 0) return;

  for (const job of imageJobs) {
    if (job.action === 'UPLOAD' && (job.bytes || job.blob)) {
      const contentType = job.contentType || 'image/jpeg';
      const uploadBlob = job.bytes
        ? new Blob([job.bytes], { type: contentType })
        : job.blob;
      const ext = contentType === 'image/webp' ? 'webp' : contentType === 'image/png' ? 'png' : 'jpg';

      const formData = new FormData();
      formData.append('file', uploadBlob, `${job.productId}.${ext}`);

      const uploadResp = await apiRequest(`/api/products/${job.productId}/image`, {
        method: 'PUT',
        body: formData,
      });

      const storedBytes = job.bytes || (await uploadBlob.arrayBuffer());

      await inventoryDb.transaction(
        'rw',
        inventoryDb.products,
        inventoryDb.localImages,
        inventoryDb.imageQueue,
        async () => {
          const currentJob = await inventoryDb.imageQueue.get(job.productId);
          if (currentJob && currentJob.createdAt === job.createdAt) {
            await inventoryDb.imageQueue.delete(job.productId);
            await inventoryDb.localImages.put({
              productId: job.productId,
              imageVersion: uploadResp.imageVersion,
              bytes: storedBytes,
              contentType,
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

async function pullServerDeltas() {
  const [lastSyncMeta, schemaMeta] = await Promise.all([
    inventoryDb.meta.get('lastSyncedAt'),
    inventoryDb.meta.get('syncSchemaVersion'),
  ]);

  const needsFullRefresh = schemaMeta?.value !== CURRENT_SYNC_SCHEMA_VERSION;

  // Apply a 5-second safety overlap to prevent missing concurrent PostgreSQL commits
  let since = null;
  if (!needsFullRefresh && lastSyncMeta?.value) {
    const parsedMs = Date.parse(lastSyncMeta.value);
    since = Number.isFinite(parsedMs)
      ? new Date(Math.max(0, parsedMs - DELTA_OVERLAP_MS)).toISOString()
      : lastSyncMeta.value;
  }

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
        if (pendingProductIds.has(incoming.id)) {
          continue;
        }

        await inventoryDb.products.put(incoming);

        if (incoming.deletedAt || incoming.imageVersion == null) {
          await inventoryDb.localImages.delete(incoming.id);
        }
      }

      if (pullResponse.serverTime) {
        await inventoryDb.meta.bulkPut([
          { key: 'lastSyncedAt', value: pullResponse.serverTime },
          { key: 'syncSchemaVersion', value: CURRENT_SYNC_SCHEMA_VERSION },
        ]);
      }
    }
  );
}

function isRetryableError(err) {
  if (!(err instanceof ApiError)) {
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
      await wakeServerIfCold();
      await pushQueuedProducts();
      await pushQueuedImages();
      await pullServerDeltas();

      state.lastServerContactMs = Date.now();
      state.retryAttempt = 0;
      setState({ status: 'synced', lastError: null, isSyncing: false });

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
        state.lastServerContactMs = 0;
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