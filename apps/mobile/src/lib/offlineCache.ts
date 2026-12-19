/**
 * Offline Cache — IndexedDB-backed cache for key app data.
 *
 * Stores machines, bookings, mandi prices, and the farmer's green-credit
 * balance in a local IndexedDB so the app works fully offline and syncs
 * when connectivity returns.
 *
 * Usage:
 *   import { cache, syncQueue } from '../lib/offlineCache'
 *   const machines = await cache.get('machines')
 *   await cache.set('machines', data, 5 * 60 * 1000)  // TTL 5 min
 *
 *   // Queue a mutation while offline:
 *   await syncQueue.enqueue({ url, method, body })
 *   // On reconnect: syncQueue.flush()
 */

const DB_NAME   = 'krishihub_offline';
const DB_VER    = 1;
const STORE_CACHE = 'cache';
const STORE_QUEUE = 'sync_queue';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess  = (e) => resolve((e.target as IDBOpenDBRequest).result);
    req.onerror    = () => reject(req.error);
  });
}

function txStore(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
): IDBObjectStore {
  return db.transaction(store, mode).objectStore(store);
}

export const cache = {
  async get<T = any>(key: string): Promise<T | null> {
    try {
      const db = await openDB();
      return new Promise((resolve) => {
        const req = txStore(db, STORE_CACHE, 'readonly').get(key);
        req.onsuccess = () => {
          const row = req.result;
          if (!row) return resolve(null);
          if (row.expiresAt && row.expiresAt < Date.now()) {
            // Stale but return stale value (caller decides)
            return resolve(row.value as T);
          }
          resolve(row.value as T);
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  },

  async set<T = any>(key: string, value: T, ttlMs = 10 * 60 * 1000): Promise<void> {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const req = txStore(db, STORE_CACHE, 'readwrite').put({
          key,
          value,
          savedAt: Date.now(),
          expiresAt: Date.now() + ttlMs,
        });
        req.onsuccess = () => resolve();
        req.onerror   = () => reject(req.error);
      });
    } catch (e) {
      console.warn('offlineCache.set failed:', e);
    }
  },

  async del(key: string): Promise<void> {
    try {
      const db = await openDB();
      await new Promise<void>((resolve) => {
        const req = txStore(db, STORE_CACHE, 'readwrite').delete(key);
        req.onsuccess = () => resolve();
        req.onerror   = () => resolve();
      });
    } catch { /* noop */ }
  },

  async isStale(key: string): Promise<boolean> {
    try {
      const db = await openDB();
      return new Promise((resolve) => {
        const req = txStore(db, STORE_CACHE, 'readonly').get(key);
        req.onsuccess = () => {
          const row = req.result;
          if (!row) return resolve(true);
          resolve(row.expiresAt < Date.now());
        };
        req.onerror = () => resolve(true);
      });
    } catch {
      return true;
    }
  },
};

export interface SyncItem {
  id?: number;
  url: string;
  method: string;
  body?: any;
  headers?: Record<string, string>;
  enqueuedAt: string;
}

export const syncQueue = {
  async enqueue(item: Omit<SyncItem, 'id' | 'enqueuedAt'>): Promise<void> {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const req = txStore(db, STORE_QUEUE, 'readwrite').add({
          ...item,
          enqueuedAt: new Date().toISOString(),
        });
        req.onsuccess = () => resolve();
        req.onerror   = () => reject(req.error);
      });
    } catch (e) {
      console.warn('syncQueue.enqueue failed:', e);
    }
  },

  async getAll(): Promise<SyncItem[]> {
    try {
      const db = await openDB();
      return new Promise((resolve) => {
        const req = txStore(db, STORE_QUEUE, 'readonly').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror   = () => resolve([]);
      });
    } catch {
      return [];
    }
  },

  async remove(id: number): Promise<void> {
    try {
      const db = await openDB();
      await new Promise<void>((resolve) => {
        const req = txStore(db, STORE_QUEUE, 'readwrite').delete(id);
        req.onsuccess = () => resolve();
        req.onerror   = () => resolve();
      });
    } catch { /* noop */ }
  },

  /**
   * Flush the queue: attempt each queued mutation in order.
   * On success, remove from queue. On failure, keep (retry next flush).
   */
  async flush(API_URL: string): Promise<{ sent: number; failed: number }> {
    if (!navigator.onLine) return { sent: 0, failed: 0 };
    const items = await this.getAll();
    let sent = 0, failed = 0;
    for (const item of items) {
      try {
        const res = await fetch(`${API_URL}${item.url}`, {
          method: item.method,
          headers: { 'Content-Type': 'application/json', ...(item.headers || {}) },
          body: item.body ? JSON.stringify(item.body) : undefined,
        });
        if (res.ok) {
          if (item.id) await this.remove(item.id);
          sent++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
    return { sent, failed };
  },
};

/** Convenience: fetch with offline fallback */
export async function fetchWithCache<T = any>(
  url: string,
  cacheKey: string,
  ttlMs = 5 * 60 * 1000,
  fetchOptions?: RequestInit,
): Promise<T> {
  if (navigator.onLine) {
    try {
      const res = await fetch(url, fetchOptions);
      if (res.ok) {
        const data = await res.json();
        await cache.set(cacheKey, data, ttlMs);
        return data;
      }
    } catch { /* fall through to cache */ }
  }
  const cached = await cache.get<T>(cacheKey);
  if (cached !== null) return cached;
  throw new Error('Offline and no cached data for ' + cacheKey);
}
