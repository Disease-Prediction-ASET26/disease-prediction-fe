import { useCallback, useEffect, useRef, useState } from 'react';

interface Snapshot<T> {
  load: () => Promise<T>;
  data?: T;
  error?: string;
  busy: boolean;
}

/**
 * Loads data again when `load` changes, on window focus and on request. A refresh keeps the
 * current data on screen; a new `load` drops it, and late responses to an older one are ignored.
 */
export function useRefreshable<T>(load: () => Promise<T>) {
  const latest = useRef(0);
  const newest = useRef<Promise<T | null> | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ load, busy: true });

  /** Resolves with the fresh data, or null on failure. An overtaken call waits for the newer one. */
  const refresh = useCallback((): Promise<T | null> => {
    const id = ++latest.current;
    const overtaken = () => (newest.current === request ? null : newest.current);
    const read = async () => {
      setSnapshot((old) => (old.load === load ? { ...old, busy: true } : { load, busy: true }));
      try {
        const data = await load();
        if (id !== latest.current) return overtaken();
        setSnapshot({ load, data, busy: false });
        return data;
      } catch (cause) {
        if (id !== latest.current) return overtaken();
        const error =
          cause instanceof Error ? cause.message : 'Something went wrong. Please retry.';
        setSnapshot((old) => ({
          load,
          data: old.load === load ? old.data : undefined,
          error,
          busy: false,
        }));
        return null;
      }
    };
    const request: Promise<T | null> = read();
    newest.current = request;
    return request;
  }, [load]);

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

  const current: Snapshot<T> = snapshot.load === load ? snapshot : { load, busy: true };
  return { data: current.data, error: current.error, busy: current.busy, refresh };
}
