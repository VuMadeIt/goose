export interface CacheStore {
  get(key: string): Promise<{ value: unknown; fetchedAt: number } | null>;
  set(key: string, value: unknown, fetchedAt: number): Promise<void>;
  delete(key: string): Promise<void>;
}

/** In-memory `provider_cache` stand-in. Stores normalized records only, never raw media. */
export class MemoryCacheStore implements CacheStore {
  private map = new Map<string, { value: unknown; fetchedAt: number }>();
  async get(key: string) {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: unknown, fetchedAt: number) {
    this.map.set(key, { value: structuredClone(value), fetchedAt });
  }
  async delete(key: string) {
    this.map.delete(key);
  }
  get size() {
    return this.map.size;
  }
}

export const cacheKey = (platform: string, accountId: string, dataType: string, cursor: string | null = null) =>
  `${platform}:${accountId}:${dataType}:${cursor ?? ""}`;

/**
 * TTL cache with in-flight de-duplication, so concurrent workers asking for the same page
 * share one provider request.
 */
export class ProviderCache {
  private inflight = new Map<string, Promise<unknown>>();
  constructor(
    private readonly store: CacheStore,
    readonly ttlMs = 24 * 60 * 60 * 1000,
    private readonly clock: () => number = Date.now,
  ) {}

  async getFresh<T>(key: string): Promise<T | null> {
    const hit = await this.store.get(key);
    if (!hit || this.clock() - hit.fetchedAt > this.ttlMs) return null;
    return hit.value as T;
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.store.set(key, value, this.clock());
  }

  async delete(key: string): Promise<void> {
    this.inflight.delete(key);
    await this.store.delete(key);
  }

  /** `fetcher` runs at most once per key at a time. `onHit` fires when no fetch was needed. */
  async getOrFetch<T>(key: string, fetcher: () => Promise<T>, onHit?: () => void, shouldStore: (v: T) => boolean = () => true): Promise<T> {
    const fresh = await this.getFresh<T>(key);
    if (fresh !== null) {
      onHit?.();
      return fresh;
    }
    const pending = this.inflight.get(key);
    if (pending) {
      onHit?.();
      return pending as Promise<T>;
    }
    const p = (async () => {
      try {
        const value = await fetcher();
        if (shouldStore(value)) await this.store.set(key, value, this.clock());
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }
}
