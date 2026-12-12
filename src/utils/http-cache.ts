interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Lightweight in-memory TTL + LRU cache with in-flight request coalescing.
 * Prevents duplicate HTTP requests to /robots.txt, /llms.txt, and og:image across
 * concurrent or back-to-back audits on the same origin.
 */
export class TtlLruCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(
    private readonly maxEntries = 100,
    private readonly defaultTtlMs = 60_000
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU recency
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  async getOrFetch(
    key: string,
    fetcher: () => Promise<T>,
    options: { ttlMs?: number; bypassCache?: boolean } = {}
  ): Promise<T> {
    if (!options.bypassCache) {
      const cached = this.get(key);
      if (cached !== undefined) return cached;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = fetcher()
      .then((val) => {
        if (!options.bypassCache) {
          this.set(key, val, options.ttlMs ?? this.defaultTtlMs);
        }
        return val;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

export interface CachedTextResponse {
  ok: boolean;
  status: number | null;
  contentType: string;
  body: string | null;
  error?: string;
}

export interface CachedImageCheck {
  ok: boolean;
  status: number | null;
  contentType: string;
  error?: string;
}

export const originTextCache = new TtlLruCache<CachedTextResponse>(100, 60_000);
export const imageReachabilityCache = new TtlLruCache<CachedImageCheck>(200, 120_000);

export function clearHttpCaches(): void {
  originTextCache.clear();
  imageReachabilityCache.clear();
}
