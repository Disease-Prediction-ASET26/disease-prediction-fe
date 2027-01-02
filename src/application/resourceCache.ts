import { createContext, useCallback, useContext } from 'react';

const MAX_AGE_MS = 30_000;
const MAX_ENTRIES = 50;

/** Short-lived, memory-only data for one authenticated profile. */
export class ResourceCache {
  private readonly entries = new Map<string, { value: unknown; savedAt: number }>();
  private readonly pending = new Map<string, Promise<unknown>>();
  private revision = 0;

  read<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.savedAt > MAX_AGE_MS) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  version() {
    return this.revision;
  }

  request<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key);
    if (existing) return existing as Promise<T>;
    const request = Promise.resolve().then(load);
    this.pending.set(key, request);
    const finished = () => {
      if (this.pending.get(key) === request) this.pending.delete(key);
    };
    void request.then(finished, finished);
    return request;
  }

  write<T>(key: string, value: T, revision: number) {
    if (revision !== this.revision) return;
    this.entries.delete(key);
    this.entries.set(key, { value, savedAt: Date.now() });
    if (this.entries.size > MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  clear() {
    this.revision += 1;
    this.entries.clear();
    this.pending.clear();
  }
}

export const ResourceCacheContext = createContext<ResourceCache | null>(null);

export function useResourceCache() {
  return useContext(ResourceCacheContext);
}

/** Invalidate cached lists after a change; in-flight older responses cannot restore them. */
export function useInvalidateResources() {
  const cache = useResourceCache();
  return useCallback(() => cache?.clear(), [cache]);
}
