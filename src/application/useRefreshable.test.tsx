import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiProblemError } from '../api/errors';
import { ResourceCache, ResourceCacheContext } from './resourceCache';
import { useRefreshable } from './useRefreshable';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('useRefreshable', () => {
  it('ignores a late answer to an earlier question', async () => {
    const february = deferred<string>();
    const march = deferred<string>();
    const loadFebruary = () => february.promise;
    const loadMarch = () => march.promise;
    const { result, rerender } = renderHook(({ load }) => useRefreshable(load), {
      initialProps: { load: loadFebruary },
    });
    rerender({ load: loadMarch });
    await act(async () => march.resolve('March'));
    await act(async () => february.resolve('February'));
    expect(result.current.data).toBe('March');
  });

  it('keeps data on screen while it refreshes and when that fails', async () => {
    const answers = [Promise.resolve('first'), deferred<string>()] as const;
    let call = 0;
    const load = () => {
      const answer = answers[call++];
      return 'promise' in answer ? answer.promise : answer;
    };
    const { result } = renderHook(() => useRefreshable(load));
    await act(async () => {});
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(result.current).toMatchObject({ data: 'first', busy: true });
    await act(async () => answers[1].reject(new Error('Offline')));
    expect(result.current).toMatchObject({ data: 'first', error: 'Offline', busy: false });
  });

  it('lets an overtaken refresh resolve with the newer answer', async () => {
    const answers = [Promise.resolve('first'), deferred<string>(), deferred<string>()] as const;
    let call = 0;
    const load = () => {
      const answer = answers[call++];
      return 'promise' in answer ? answer.promise : answer;
    };
    const { result } = renderHook(() => useRefreshable(load));
    await act(async () => {});
    let outcome: Promise<string | null> = Promise.resolve(null);
    act(() => {
      outcome = result.current.refresh();
      void result.current.refresh();
    });
    await act(async () => {
      answers[1].resolve('old');
      answers[2].resolve('new');
    });
    await expect(outcome).resolves.toBe('new');
    expect(result.current.data).toBe('new');
  });

  it('removes cached calendar data if access is denied during refresh', async () => {
    const cache = new ResourceCache();
    cache.write('calendar', 'private visit', cache.version());
    const pending = deferred<string>();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResourceCacheContext.Provider value={cache}>{children}</ResourceCacheContext.Provider>
    );
    const load = () => pending.promise;
    const { result } = renderHook(() => useRefreshable(load, 'calendar'), {
      wrapper,
    });
    expect(result.current.data).toBe('private visit');
    await act(async () => pending.reject(new ApiProblemError('forbidden', 403, 'Access denied')));
    expect(result.current).toMatchObject({ data: undefined, error: 'Access denied', busy: false });
    expect(cache.read('calendar')).toBeUndefined();
  });
});
