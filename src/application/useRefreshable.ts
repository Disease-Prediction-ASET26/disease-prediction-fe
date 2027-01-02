import { useCallback, useEffect, useRef, useState } from 'react';
import { useResourceCache } from './resourceCache';
import type { ResourceCache } from './resourceCache';

interface Snapshot<T> {
  load: () => Promise<T>;
  cache: ResourceCache | null;
  cacheKey?: string;
  data?: T;
  error?: string;
  busy: boolean;
}

/**
 * Loads data again when `load` changes, on window focus and on request. A refresh keeps the
 * current data on screen; a new `load` drops it, and late responses to an older one are ignored.
 */
export function useRefreshable<T>(load: () => Promise<T>, cacheKey?: string) {
  const cache = useResourceCache();
  const cached = cache && cacheKey ? cache.read<T>(cacheKey) : undefined;
  const latest = useRef(0);
  const newest = useRef<Promise<T | null> | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>(() => ({
    load,
    cache,
    cacheKey,
    data: cached,
    busy: true,
  }));

  /** Resolves with the fresh data, or null on failure. An overtaken call waits for the newer one. */
  const refresh = useCallback((): Promise<T | null> => {
    const id = ++latest.current;
    const revision = cache?.version();
    const overtaken = () => (newest.current === request ? null : newest.current);
    const read = async () => {
      setSnapshot((old) =>
        old.load === load && old.cache === cache && old.cacheKey === cacheKey
          ? { ...old, busy: true }
          : {
              load,
              cache,
              cacheKey,
              data: cache && cacheKey ? cache.read<T>(cacheKey) : undefined,
              busy: true,
            },
      );
      try {
        const data = await load();
        if (id !== latest.current) return overtaken();
        if (cache && cacheKey && revision !== undefined) cache.write(cacheKey, data, revision);
        setSnapshot({ load, cache, cacheKey, data, busy: false });
        return data;
      } catch (cause) {
        if (id !== latest.current) return overtaken();
        const status =
          typeof cause === 'object' && cause !== null
            ? (cause as { status?: unknown }).status
            : undefined;
        const denied = status === 401 || status === 403;
        if (denied) cache?.clear();
        const error =
          cause instanceof Error ? cause.message : 'Something went wrong. Please retry.';
        setSnapshot((old) => ({
          load,
          cache,
          cacheKey,
          data:
            !denied && old.load === load && old.cache === cache && old.cacheKey === cacheKey
              ? old.data
              : undefined,
          error,
          busy: false,
        }));
        return null;
      }
    };
    const request: Promise<T | null> = read();
    newest.current = request;
    return request;
  }, [load, cache, cacheKey]);

  useEffect(() => {
    const requests = latest;
    const reload = () => void refresh();
    reload();
    window.addEventListener('focus', reload);
    return () => {
      requests.current++;
      window.removeEventListener('focus', reload);
    };
  }, [refresh]);

  const current: Snapshot<T> =
    snapshot.load === load && snapshot.cache === cache && snapshot.cacheKey === cacheKey
      ? snapshot
      : { load, cache, cacheKey, data: cached, busy: true };
  return { data: current.data, error: current.error, busy: current.busy, refresh };
}
