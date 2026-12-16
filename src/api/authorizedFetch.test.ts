import { createAuthorizedFetch } from './authorizedFetch';

describe('createAuthorizedFetch', () => {
  const ok = () => Promise.resolve(new Response('{}', { status: 200 }));

  it('adds the session token as a Bearer header and keeps other headers', async () => {
    const fetchFn = vi.fn<typeof fetch>(ok);
    const authorizedFetch = createAuthorizedFetch(() => 'token-1', vi.fn(), fetchFn);

    await authorizedFetch('/api/me', { headers: { Accept: 'application/json' } });

    const headers = new Headers(fetchFn.mock.calls[0][1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer token-1');
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('sends no Authorization header without a session', async () => {
    const fetchFn = vi.fn<typeof fetch>(ok);
    await createAuthorizedFetch(() => null, vi.fn(), fetchFn)('/api/me');

    expect(new Headers(fetchFn.mock.calls[0][1]?.headers).has('Authorization')).toBe(false);
  });

  it('reports a 401 and still returns the response', async () => {
    const onUnauthorized = vi.fn();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));

    const response = await createAuthorizedFetch(() => 't', onUnauthorized, fetchFn)('/api/me');

    expect(response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it.each([200, 403, 404, 500])('does not report a %i as an ended session', async (status) => {
    const onUnauthorized = vi.fn();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status })));

    await createAuthorizedFetch(() => 't', onUnauthorized, fetchFn)('/api/me');

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('reports only 5xx API responses and excludes the client telemetry endpoint', async () => {
    let responseStatus = 500;
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: responseStatus })),
    );
    const onApiServerError = vi.fn();
    const authorizedFetch = createAuthorizedFetch(() => 't', vi.fn(), fetchFn, onApiServerError);

    await authorizedFetch('/api/assessments?private=value');
    expect(onApiServerError).toHaveBeenCalledTimes(1);

    await authorizedFetch(new URL('https://api.example.test/api/telemetry/client-errors?debug=1'));
    expect(onApiServerError).toHaveBeenCalledTimes(1);

    responseStatus = 404;
    await authorizedFetch('/api/me');
    responseStatus = 599;
    await authorizedFetch(new Request('https://api.example.test/api/me'));
    expect(onApiServerError).toHaveBeenCalledTimes(2);
  });

  it('awaits an async token getter before sending (fixes the post-login token race)', async () => {
    const fetchFn = vi.fn<typeof fetch>(ok);
    // The token is not ready synchronously; it resolves on the next tick.
    const getToken = () => Promise.resolve('late-token');

    await createAuthorizedFetch(getToken, vi.fn(), fetchFn)('/api/me');

    const headers = new Headers(fetchFn.mock.calls[0][1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer late-token');
  });

  it('sends no Authorization header when the async getter resolves null', async () => {
    const fetchFn = vi.fn<typeof fetch>(ok);
    await createAuthorizedFetch(() => Promise.resolve(null), vi.fn(), fetchFn)('/api/me');

    expect(new Headers(fetchFn.mock.calls[0][1]?.headers).has('Authorization')).toBe(false);
  });
});
