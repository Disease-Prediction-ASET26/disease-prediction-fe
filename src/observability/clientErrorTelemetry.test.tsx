import { act, render } from '@testing-library/react';
import { AppProviders } from '../AppProviders';
import { createAuthorizedFetch } from '../api/authorizedFetch';
import { FakeAuthClient } from '../test/FakeAuthClient';
import { patientProfile } from '../test/mocks/fixtures';
import {
  CLIENT_ERROR_KINDS,
  CLIENT_ERROR_TELEMETRY_PATH,
  CLIENT_ERROR_TYPES,
  clientErrorTelemetry,
  createClientErrorTelemetry,
  routeGroupForPathname,
} from './clientErrorTelemetry';

const accepted = () => Promise.resolve(new Response(null, { status: 202 }));

describe('client error telemetry', () => {
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
  });

  it('uses only fixed route groups and does not expose path identifiers', () => {
    expect(routeGroupForPathname('/')).toBe('PUBLIC');
    expect(routeGroupForPathname('/login')).toBe('PUBLIC');
    expect(routeGroupForPathname('/invite/random-secret')).toBe('ONBOARDING');
    expect(routeGroupForPathname('/invite/accept')).toBe('ONBOARDING');
    expect(routeGroupForPathname('/onboarding')).toBe('ONBOARDING');
    expect(routeGroupForPathname('/account')).toBe('ACCOUNT');
    expect(routeGroupForPathname('/account/security')).toBe('ACCOUNT');
    expect(routeGroupForPathname('/assessment/result')).toBe('PATIENT');
    expect(routeGroupForPathname('/reports/patient-and-assessment-id')).toBe('PATIENT');
    expect(routeGroupForPathname('/doctor/assessments/private-report')).toBe('DOCTOR');
    expect(routeGroupForPathname('/admin/users/private-user')).toBe('ADMIN');
    expect(routeGroupForPathname('/unexpected/private-value')).toBe('UNKNOWN');
    expect(routeGroupForPathname('/invite/random-secret/details')).toBe('UNKNOWN');
  });

  it('classifies standard error classes without reading their messages or names', async () => {
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const telemetry = createClientErrorTelemetry();
    telemetry.setAuthorizedFetch(fetchFn);

    class PersonalDetailsError extends Error {}
    telemetry.report('browser_error', new TypeError('Alice has a medical condition'));
    telemetry.report('browser_error', new PersonalDetailsError('private user details'));
    telemetry.report('browser_error', { name: 'TypeError', message: 'do not inspect this object' });

    expect(fetchFn).toHaveBeenCalledTimes(3);
    const payloads = fetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(payloads.map((payload) => payload.error_type)).toEqual([
      'TypeError',
      'Error',
      'UNKNOWN',
    ]);
    expect(CLIENT_ERROR_TYPES).toContain(payloads[0].error_type);
  });

  it('sends an authenticated fixed payload with no URL, referrer, cookie, message or stack', async () => {
    window.history.replaceState({}, '', '/reports/assessment-secret?patient=private-name');
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const authorizedFetch = createAuthorizedFetch(() => 'session-secret', vi.fn(), fetchFn);
    const telemetry = createClientErrorTelemetry();
    telemetry.setAuthorizedFetch(authorizedFetch, 'https://api.example.test/');

    telemetry.report('browser_error', new TypeError('private diagnosis and patient name'));

    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.example.test/api/telemetry/client-errors');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer session-secret');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    expect(init?.body).toBe(
      JSON.stringify({ kind: 'browser_error', error_type: 'TypeError', route_group: 'PATIENT' }),
    );
    expect(String(init?.body)).not.toContain('private');
    expect(String(init?.body)).not.toContain('assessment-secret');
    expect(new Headers(init?.headers).has('Cookie')).toBe(false);
    expect(Object.keys(JSON.parse(String(init?.body))).sort()).toEqual([
      'error_type',
      'kind',
      'route_group',
    ]);
  });

  it.each([
    [
      'valid lowercase trace ID',
      '0123456789abcdef0123456789abcdef',
      '0123456789abcdef0123456789abcdef',
    ],
    ['uppercase trace ID', '0123456789ABCDEF0123456789ABCDEF', undefined],
    ['short trace ID', '0123456789abcdef', undefined],
    ['all-zero trace ID', '00000000000000000000000000000000', undefined],
    ['missing trace ID', null, undefined],
  ])(
    'links a 5xx client error to a %s only when valid',
    async (_label, traceHeader, expectedTraceId) => {
      window.history.replaceState({}, '', '/assessment');
      const fetchFn = vi.fn<typeof fetch>((input) => {
        const path = new URL(String(input), 'http://localhost').pathname;
        if (path === CLIENT_ERROR_TELEMETRY_PATH) {
          return Promise.resolve(new Response(null, { status: 500 }));
        }
        return Promise.resolve(
          new Response(null, {
            status: 503,
            headers: traceHeader ? { 'X-Trace-Id': traceHeader } : undefined,
          }),
        );
      });
      const telemetry = createClientErrorTelemetry();
      const authorizedFetch = createAuthorizedFetch(
        () => 'session-secret',
        vi.fn(),
        fetchFn,
        (response) => telemetry.reportApiServerError(response.headers.get('X-Trace-Id')),
      );
      telemetry.setAuthorizedFetch(authorizedFetch);

      const response = await authorizedFetch('/api/assessments');
      expect(response.status).toBe(503);
      await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));

      const telemetryCall = fetchFn.mock.calls.find(([, init]) => init?.method === 'POST');
      expect(telemetryCall).toBeDefined();
      const payload = JSON.parse(String(telemetryCall?.[1]?.body));
      expect(payload).toEqual({
        kind: 'api_server_error',
        error_type: 'UNKNOWN',
        route_group: 'PATIENT',
        ...(expectedTraceId ? { failed_trace_id: expectedTraceId } : {}),
      });
      expect(Object.keys(payload)).not.toContain('status');
      expect(fetchFn).toHaveBeenCalledTimes(2);
    },
  );

  it('does not send unless an authenticated transport is configured', () => {
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const telemetry = createClientErrorTelemetry();

    telemetry.report('react_uncaught', new Error('private'));
    telemetry.setAuthorizedFetch(null);
    telemetry.report('react_uncaught', new Error('private'));

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('configures the app reporter only for authenticated sessions and uses its Bearer token', async () => {
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const anonymousAuth = new FakeAuthClient(false);
    const view = render(
      <AppProviders authClient={anonymousAuth} initialAuthStatus="anonymous" fetchFn={fetchFn}>
        <div />
      </AppProviders>,
    );
    await act(async () => {
      await Promise.resolve();
    });

    act(() =>
      clientErrorTelemetry.rootOptions.onUncaughtError?.(new TypeError('private user details'), {
        componentStack: 'private component information',
      }),
    );
    expect(fetchFn).not.toHaveBeenCalled();

    view.unmount();
    render(
      <AppProviders
        authClient={new FakeAuthClient(true)}
        initialAuthStatus="authenticated"
        initialProfile={{ ...patientProfile }}
        fetchFn={fetchFn}
      >
        <div />
      </AppProviders>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    act(() =>
      clientErrorTelemetry.rootOptions.onUncaughtError?.(new TypeError('private user details'), {
        componentStack: 'private component information',
      }),
    );

    await vi.waitFor(() =>
      expect(fetchFn.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
    );
    const telemetryCall = fetchFn.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(telemetryCall).toBeDefined();
    expect(new Headers(telemetryCall?.[1]?.headers).get('Authorization')).toBe(
      'Bearer test-session-token',
    );
    expect(JSON.parse(String(telemetryCall?.[1]?.body))).toEqual({
      kind: 'react_uncaught',
      error_type: 'TypeError',
      route_group: 'PUBLIC',
    });
  });

  it('deduplicates repeats for a minute and caps attempts at 20 per page session', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const telemetry = createClientErrorTelemetry();
    telemetry.setAuthorizedFetch(fetchFn);

    telemetry.report('browser_error', new TypeError('first occurrence'));
    telemetry.report('browser_error', new TypeError('same bounded category'));
    expect(fetchFn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    telemetry.report('browser_error', new TypeError('after dedupe window'));
    expect(fetchFn).toHaveBeenCalledTimes(2);

    const cases = [
      ['/', 'PUBLIC'],
      ['/login', 'PUBLIC'],
      ['/onboarding', 'ONBOARDING'],
      ['/account', 'ACCOUNT'],
      ['/assessment', 'PATIENT'],
      ['/doctor/assessments', 'DOCTOR'],
      ['/admin/users', 'ADMIN'],
      ['/not-a-route', 'UNKNOWN'],
    ] as const;
    let sent = 2;
    for (const [pathname] of cases) {
      window.history.replaceState({}, '', pathname);
      for (const kind of CLIENT_ERROR_KINDS) {
        telemetry.report(kind, new RangeError(`${pathname}-${kind}`));
        sent += 1;
      }
    }
    expect(fetchFn).toHaveBeenCalledTimes(20);
    expect(sent).toBeGreaterThan(20);
  });

  it('reports React root error categories and ignores component stack content', () => {
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const telemetry = createClientErrorTelemetry();
    telemetry.setAuthorizedFetch(fetchFn);

    telemetry.rootOptions.onUncaughtError?.(new TypeError('private symptom'), {
      componentStack: 'SensitiveComponent <patient name>',
    });
    telemetry.rootOptions.onCaughtError?.(new RangeError('private name'), {
      componentStack: 'Private component stack',
    });
    telemetry.rootOptions.onRecoverableError?.(new Error('private payload'), {
      componentStack: 'Private component stack',
    });

    expect(fetchFn).toHaveBeenCalledTimes(3);
    const payloads = fetchFn.mock.calls.map(([, init]) => String(init?.body));
    expect(payloads.map((body) => JSON.parse(body).kind)).toEqual([
      'react_uncaught',
      'react_caught',
      'react_recoverable',
    ]);
    expect(payloads.join(' ')).not.toContain('Private');
    expect(payloads.join(' ')).not.toContain('symptom');
  });

  it('reports browser errors and unhandled rejections without their text or source URLs', () => {
    const fetchFn = vi.fn<typeof fetch>(accepted);
    const telemetry = createClientErrorTelemetry();
    telemetry.setAuthorizedFetch(fetchFn);
    const removeListeners = telemetry.installBrowserListeners(window);

    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'patient name and diagnosis',
        filename: 'https://app.example.test/reports/private-id?secret=value',
        error: new SyntaxError('sensitive browser error'),
      }),
    );
    const rejection = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejection, 'reason', { value: 'private rejection text' });
    window.dispatchEvent(rejection);
    removeListeners();

    expect(fetchFn).toHaveBeenCalledTimes(2);
    const payloads = fetchFn.mock.calls.map(([, init]) => String(init?.body));
    expect(payloads.map((body) => JSON.parse(body))).toEqual([
      { kind: 'browser_error', error_type: 'SyntaxError', route_group: 'PUBLIC' },
      { kind: 'unhandled_rejection', error_type: 'UNKNOWN', route_group: 'PUBLIC' },
    ]);
    expect(payloads.join(' ')).not.toContain('private');
    expect(payloads.join(' ')).not.toContain('diagnosis');
  });
});
