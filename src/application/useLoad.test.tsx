import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ResourceCache, ResourceCacheContext } from './resourceCache';
import { useLoad } from './useLoad';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('cached resources', () => {
  it('shows a cached list immediately on return, then replaces it with fresh data', async () => {
    const cache = new ResourceCache();
    const second = deferred<string[]>();
    const load = vi.fn().mockResolvedValueOnce(['First']).mockReturnValueOnce(second.promise);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResourceCacheContext.Provider value={cache}>{children}</ResourceCacheContext.Provider>
    );

    const first = renderHook(() => useLoad(load, 'list', 'assessment:list'), { wrapper });
    await waitFor(() =>
      expect(first.result.current.state).toEqual({ status: 'success', data: ['First'] }),
    );
    first.unmount();

    const returned = renderHook(() => useLoad(load, 'list', 'assessment:list'), { wrapper });
    expect(returned.result.current.state).toEqual({ status: 'success', data: ['First'] });
    await act(async () => second.resolve(['Updated']));
    await waitFor(() =>
      expect(returned.result.current.state).toEqual({ status: 'success', data: ['Updated'] }),
    );
  });

  it('discards cached data when revalidation fails', async () => {
    const cache = new ResourceCache();
    cache.write('assessment:list', ['Private'], cache.version());
    const load = () => Promise.reject(new Error('Access denied'));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResourceCacheContext.Provider value={cache}>{children}</ResourceCacheContext.Provider>
    );
    const { result } = renderHook(() => useLoad(load, 'list', 'assessment:list'), { wrapper });
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(cache.read('assessment:list')).toBeUndefined();
  });

  it('does not let an old request restore data after invalidation', () => {
    const cache = new ResourceCache();
    const beforeChange = cache.version();
    cache.clear();
    cache.write('assessment:list', ['Old'], beforeChange);
    expect(cache.read('assessment:list')).toBeUndefined();
  });

  it('shares an in-flight request for the same list', async () => {
    const cache = new ResourceCache();
    const pending = deferred<string[]>();
    const load = vi.fn(() => pending.promise);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResourceCacheContext.Provider value={cache}>{children}</ResourceCacheContext.Provider>
    );
    const first = renderHook(() => useLoad(load, 'list', 'assessment:list'), { wrapper });
    const second = renderHook(() => useLoad(load, 'list', 'assessment:list'), { wrapper });
    await act(async () => pending.resolve(['Shared']));
    expect(load).toHaveBeenCalledTimes(1);
    expect(first.result.current.state).toEqual({ status: 'success', data: ['Shared'] });
    expect(second.result.current.state).toEqual({ status: 'success', data: ['Shared'] });
  });

  it('does not reuse entries older than 30 seconds', () => {
    vi.useFakeTimers();
    try {
      const cache = new ResourceCache();
      cache.write('assessment:list', ['Old'], cache.version());
      vi.advanceTimersByTime(30_001);
      expect(cache.read('assessment:list')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
