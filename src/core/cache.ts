import type { KeyValueStorage } from './settings';
import { getStorage } from './settings';
import type { LookupResult } from './types';

export const LOOKUP_CACHE_KEY = 'zili.lookup-cache.v1';
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 80;

interface CacheRecord {
  expiresAt: number;
  value: LookupResult;
}

export class LookupCache {
  private store = new Map<string, CacheRecord>();
  private loaded = false;

  constructor(
    private readonly storage?: KeyValueStorage,
    private readonly ttlMs = DEFAULT_TTL_MS,
    private readonly maxEntries = DEFAULT_MAX_ENTRIES,
  ) {}

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(LOOKUP_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, CacheRecord>;
      const now = Date.now();
      for (const [key, record] of Object.entries(parsed)) {
        if (record && typeof record.expiresAt === 'number' && record.expiresAt > now && record.value) {
          this.store.set(key, record);
        }
      }
    } catch {
      this.store.clear();
    }
  }

  get(key: string): LookupResult | undefined {
    this.ensureLoaded();
    const record = this.store.get(key);
    if (!record) return undefined;
    if (record.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.persist();
      return undefined;
    }
    // Refresh LRU order.
    this.store.delete(key);
    this.store.set(key, record);
    return { ...record.value, cached: true };
  }

  set(key: string, value: LookupResult): void {
    this.ensureLoaded();
    this.store.delete(key);
    this.store.set(key, { expiresAt: Date.now() + this.ttlMs, value: { ...value, cached: false } });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
    this.persist();
  }

  clear(): void {
    this.store.clear();
    this.loaded = true;
    this.persist();
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      const limited = [...this.store.entries()].slice(-this.maxEntries);
      this.storage.setItem(LOOKUP_CACHE_KEY, JSON.stringify(Object.fromEntries(limited)));
    } catch {
      // Storage quota is not fatal: memory cache still works.
    }
  }
}

export const defaultLookupCache = new LookupCache(getStorage());
