/**
 * Bounded SWR client-side GET cache (max 100 entries, 60s default TTL) with
 * in-flight promise deduplication. Cleared immediately on logout, password reset,
 * and account deletion so signed-in user state never leaks across sessions.
 */

const MAX_CACHE_ENTRIES = 100;
const DEFAULT_TTL_MS = 60_000;

const dataCache = new Map<string, { value: unknown; expiresAt: number }>();
const inflightMap = new Map<string, Promise<unknown>>();
let authEpoch = 0;

export async function cachedFetchJson<T>(
  key: string,
  fetcher: () => Promise<T>,
  { ttlMs = DEFAULT_TTL_MS, force = false }: { ttlMs?: number; force?: boolean } = {}
): Promise<T> {
  const now = Date.now();
  if (!force) {
    const hit = dataCache.get(key);
    if (hit && hit.expiresAt > now) {
      return hit.value as T;
    }
    const existingInflight = inflightMap.get(key);
    if (existingInflight) {
      return existingInflight as Promise<T>;
    }
  }

  const requestEpoch = authEpoch;
  const promise = (async () => {
    try {
      const value = await fetcher();
      if (requestEpoch === authEpoch) {
        if (dataCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = dataCache.keys().next().value;
          if (oldestKey !== undefined) dataCache.delete(oldestKey);
        }
        dataCache.set(key, { value, expiresAt: Date.now() + Math.max(1000, ttlMs) });
      }
      return value;
    } finally {
      if (inflightMap.get(key) === promise) {
        inflightMap.delete(key);
      }
    }
  })();

  inflightMap.set(key, promise);
  return promise;
}

export function invalidateQueryCache(prefix = ""): void {
  if (!prefix) {
    dataCache.clear();
    return;
  }
  for (const key of dataCache.keys()) {
    if (key.startsWith(prefix)) {
      dataCache.delete(key);
    }
  }
}

export function clearClientQueryCache(): void {
  authEpoch += 1;
  dataCache.clear();
  inflightMap.clear();
}
