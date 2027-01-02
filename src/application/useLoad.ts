import { useCallback, useEffect, useState } from 'react';
import { useResourceCache } from './resourceCache';

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; notFound: boolean }
  | { status: 'success'; data: T };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';

/** Load a resource; selected lists can remain visible while they are refreshed on return. */
export function useLoad<T>(load: () => Promise<T>, key: string, cacheKey?: string) {
  const cache = useResourceCache();
  const cachedState = (): LoadState<T> => {
    const data = cache && cacheKey ? cache.read<T>(cacheKey) : undefined;
    return data === undefined ? { status: 'loading' } : { status: 'success', data };
  };
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    key: string;
    attempt: number;
    load: typeof load;
    cache: typeof cache;
    cacheKey: string | undefined;
    state: LoadState<T>;
  }>(() => ({ key, attempt, load, cache, cacheKey, state: cachedState() }));

  useEffect(() => {
    let active = true;
    const revision = cache?.version();
    const cached = cache && cacheKey ? cache.read<T>(cacheKey) : undefined;
    setSnapshot({
      key,
      attempt,
      load,
      cache,
      cacheKey,
      state: cached === undefined ? { status: 'loading' } : { status: 'success', data: cached },
    });
    const request =
      cache && cacheKey ? cache.request(cacheKey, load) : Promise.resolve().then(load);
    request.then(
      (data) => {
        if (!active) return;
        if (cache && cacheKey && revision !== undefined) cache.write(cacheKey, data, revision);
        setSnapshot({ key, attempt, load, cache, cacheKey, state: { status: 'success', data } });
      },
      (error: unknown) => {
        if (!active) return;
        cache?.clear();
        const notFound =
          typeof error === 'object' &&
          error !== null &&
          (error as { kind?: unknown }).kind === 'not-found';
        setSnapshot({
          key,
          attempt,
          load,
          cache,
          cacheKey,
          state: { status: 'error', message: messageOf(error), notFound },
        });
      },
    );
    return () => {
      active = false;
    };
  }, [key, attempt, load, cache, cacheKey]);

  const reload = useCallback(() => {
    cache?.clear();
    setAttempt((n) => n + 1);
  }, [cache]);
  const state =
    snapshot.key === key &&
    snapshot.attempt === attempt &&
    snapshot.load === load &&
    snapshot.cache === cache &&
    snapshot.cacheKey === cacheKey
      ? snapshot.state
      : cachedState();
  return { state, reload };
}
