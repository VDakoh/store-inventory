import { inventoryDb } from '../db/inventorydb';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'roses_store_jwt';
const TOKEN_EXPIRY_KEY = 'roses_store_jwt_exp';

const authListeners = new Set();

export function subscribeAuthChange(listener) {
  authListeners.add(listener);
  return () => authListeners.delete(listener);
}

function notifyAuthChange() {
  authListeners.forEach((fn) => fn(isAuthenticated()));
}

export function getAuthToken() {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const exp = localStorage.getItem(TOKEN_EXPIRY_KEY);
  if (!token) return null;
  if (exp && Date.now() >= Date.parse(exp)) {
    clearAuthSession();
    return null;
  }
  return token;
}

export function isAuthenticated() {
  return Boolean(getAuthToken());
}

export async function saveAuthSession(token, expiresAt) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(TOKEN_EXPIRY_KEY, expiresAt);
  await inventoryDb.meta.bulkPut([
    { key: 'authToken', value: token },
    { key: 'authExpiresAt', value: expiresAt },
  ]);
  notifyAuthChange();
}

export async function clearAuthSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_EXPIRY_KEY);
  await inventoryDb.meta.bulkDelete(['authToken', 'authExpiresAt']);
  notifyAuthChange();
}

export class ApiError extends Error {
  constructor(message, status, body = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export async function apiRequest(path, options = {}) {
  const { auth = true, headers = {}, ...rest } = options;
  const finalHeaders = { ...headers };

  if (auth) {
    const token = getAuthToken();
    if (!token) {
      throw new ApiError('Store is locked. Please enter your PIN.', 401);
    }
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: finalHeaders,
  });

  if (response.status === 401 && auth) {
    await clearAuthSession();
    throw new ApiError('Session expired. Please unlock with your PIN again.', 401);
  }

  if (!response.ok) {
    let errorBody = null;
    try {
      errorBody = await response.json();
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(
      errorBody?.message || `Request failed with status ${response.status}`,
      response.status,
      errorBody
    );
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return response.blob();
}

export async function unlockStoreWithPin(pin) {
  const data = await apiRequest('/api/auth/unlock', {
    method: 'POST',
    auth: false,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  await saveAuthSession(data.token, data.expiresAt);
  return data;
}