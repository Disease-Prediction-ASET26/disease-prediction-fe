import type { RootOptions } from 'react-dom/client';
import { resolveApiBaseUrl } from '../api/HttpAssessmentApiClient';

export const CLIENT_ERROR_TELEMETRY_PATH = '/api/telemetry/client-errors';

export const CLIENT_ERROR_KINDS = [
  'react_uncaught',
  'react_caught',
  'react_recoverable',
  'browser_error',
  'unhandled_rejection',
  'api_server_error',
] as const;

export type ClientErrorKind = (typeof CLIENT_ERROR_KINDS)[number];

export const CLIENT_ERROR_TYPES = [
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'URIError',
  'EvalError',
  'AggregateError',
  'DOMException',
  'UNKNOWN',
] as const;

export type ClientErrorType = (typeof CLIENT_ERROR_TYPES)[number];

export const CLIENT_ERROR_ROUTE_GROUPS = [
  'PUBLIC',
  'ONBOARDING',
  'ACCOUNT',
  'PATIENT',
  'DOCTOR',
  'ADMIN',
  'UNKNOWN',
] as const;

export type ClientErrorRouteGroup = (typeof CLIENT_ERROR_ROUTE_GROUPS)[number];

export interface ClientErrorPayload {
  kind: ClientErrorKind;
  error_type: ClientErrorType;
  route_group: ClientErrorRouteGroup;
  failed_trace_id?: string;
}

const MAX_EVENTS_PER_PAGE_SESSION = 20;
const DEDUPE_WINDOW_MS = 60_000;

/** Maps an in-memory pathname to a fixed group. The pathname itself is never returned or sent. */
export function routeGroupForPathname(pathname: string): ClientErrorRouteGroup {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/login') return 'PUBLIC';

  if (
    path === '/onboarding' ||
    path === '/invite/accept' ||
    (path.startsWith('/invite/') && !path.slice('/invite/'.length).includes('/'))
  ) {
    return 'ONBOARDING';
  }
  if (path === '/account' || path.startsWith('/account/')) return 'ACCOUNT';

  if (
    path === '/assessment' ||
    path.startsWith('/assessment/') ||
    path === '/reports' ||
    path.startsWith('/reports/') ||
    path === '/appointments'
  ) {
    return 'PATIENT';
  }
  if (path === '/doctor' || path.startsWith('/doctor/')) return 'DOCTOR';
  if (path === '/admin' || path.startsWith('/admin/')) return 'ADMIN';

  return 'UNKNOWN';
}

/** Only standard error classes cross the boundary; custom class names and messages are ignored. */
export function clientErrorType(error: unknown): ClientErrorType {
  try {
    if (typeof AggregateError !== 'undefined' && error instanceof AggregateError) {
      return 'AggregateError';
    }
    if (error instanceof TypeError) return 'TypeError';
    if (error instanceof RangeError) return 'RangeError';
    if (error instanceof ReferenceError) return 'ReferenceError';
    if (error instanceof SyntaxError) return 'SyntaxError';
    if (error instanceof URIError) return 'URIError';
    if (error instanceof EvalError) return 'EvalError';
    if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
      return 'DOMException';
    }
    if (error instanceof Error) return 'Error';
  } catch {
    // A thrown proxy or cross-realm value must not escape the reporter.
  }
  return 'UNKNOWN';
}

export interface ClientErrorTelemetry {
  readonly rootOptions: RootOptions;
  setAuthorizedFetch(fetchFn: typeof fetch | null, baseUrl?: string): void;
  report(kind: ClientErrorKind, error: unknown): void;
  reportApiServerError(traceId: string | null): void;
  installBrowserListeners(target?: Window): () => void;
}

/** W3C trace IDs are diagnostic context only; reject malformed and all-zero values. */
export function isValidTraceId(value: unknown): value is string {
  return typeof value === 'string' && /^(?!0{32})[0-9a-f]{32}$/.test(value);
}

/**
 * Creates a bounded, best-effort reporter. It stores only fixed enum combinations in memory and
 * never reads an error message, stack, component stack, DOM node, or current URL beyond pathname
 * classification.
 */
export function createClientErrorTelemetry(): ClientErrorTelemetry {
  let authorizedFetch: typeof fetch | null = null;
  let baseUrl = resolveApiBaseUrl();
  let attemptedEvents = 0;
  const recentEvents = new Map<string, number>();
  const reportedErrors = new WeakSet<object>();

  const send = (
    kind: ClientErrorKind,
    errorType: ClientErrorType,
    failedTraceId?: string,
    errorObject?: object,
  ): void => {
    if (!authorizedFetch || attemptedEvents >= MAX_EVENTS_PER_PAGE_SESSION) return;
    if (!(CLIENT_ERROR_KINDS as readonly string[]).includes(kind)) return;

    if (errorObject && reportedErrors.has(errorObject)) return;

    const route_group =
      typeof window === 'undefined' ? 'UNKNOWN' : routeGroupForPathname(window.location.pathname);
    const payload: ClientErrorPayload = { kind, error_type: errorType, route_group };
    if (failedTraceId) payload.failed_trace_id = failedTraceId;
    const fingerprint = `${payload.kind}:${payload.error_type}:${payload.route_group}:${failedTraceId ?? ''}`;
    const now = Date.now();
    const previous = recentEvents.get(fingerprint);
    if (previous !== undefined && now - previous < DEDUPE_WINDOW_MS) return;

    if (errorObject) reportedErrors.add(errorObject);
    recentEvents.set(fingerprint, now);
    attemptedEvents += 1;

    // Telemetry must not block rendering or turn a failed request into a second browser error.
    // The existing authorized fetch adds the Hanko Bearer token; credentials omit cookies.
    try {
      void authorizedFetch(`${baseUrl}${CLIENT_ERROR_TELEMETRY_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      }).catch(() => undefined);
    } catch {
      // Best effort only. Do not log request or exception details from the reporter itself.
    }
  };

  const report = (kind: ClientErrorKind, error: unknown): void => {
    if (!(CLIENT_ERROR_KINDS as readonly string[]).includes(kind)) return;
    const errorObject = typeof error === 'object' && error !== null ? error : undefined;
    send(kind, clientErrorType(error), undefined, errorObject);
  };

  const reportApiServerError = (traceId: string | null): void => {
    send('api_server_error', 'UNKNOWN', isValidTraceId(traceId) ? traceId : undefined);
  };

  const rootOptions: RootOptions = {
    onUncaughtError: (error) => report('react_uncaught', error),
    onCaughtError: (error) => report('react_caught', error),
    onRecoverableError: (error) => report('react_recoverable', error),
  };

  return {
    rootOptions,
    setAuthorizedFetch(fetchFn, configuredBaseUrl = resolveApiBaseUrl()) {
      authorizedFetch = fetchFn;
      baseUrl = configuredBaseUrl.replace(/\/+$/, '');
    },
    report,
    reportApiServerError,
    installBrowserListeners(target = window) {
      const onError = (event: Event) => {
        if (event instanceof ErrorEvent) report('browser_error', event.error);
      };
      const onUnhandledRejection = (event: PromiseRejectionEvent) => {
        report('unhandled_rejection', event.reason);
      };

      target.addEventListener('error', onError);
      target.addEventListener('unhandledrejection', onUnhandledRejection);

      return () => {
        target.removeEventListener('error', onError);
        target.removeEventListener('unhandledrejection', onUnhandledRejection);
      };
    },
  };
}

/** The app-wide instance is configured only while AuthContext reports an authenticated session. */
export const clientErrorTelemetry = createClientErrorTelemetry();
