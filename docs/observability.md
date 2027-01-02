# Frontend telemetry and browser security

## Client runtime error telemetry

When `AuthContext` reports an authenticated session, the app sends bounded React root, browser, and
API server errors to `POST /api/telemetry/client-errors` through the same Bearer-authenticated fetch
wrapper as other API calls. The JSON body contains `kind`, `error_type`, and `route_group`, plus
`failed_trace_id` only for an API 5xx response with a valid trace ID. Event kinds, error types, and
route groups come from fixed lists in [`clientErrorTelemetry.ts`](../src/observability/). The client
never sends an error message, stack or component stack, raw URL or query, request body, DOM content,
or browser error text. API errors are reported only for HTTP 5xx responses; the telemetry endpoint
is excluded to prevent recursion. The frontend accepts `X-Trace-Id` only when it is exactly 32
lowercase hex characters and not all zero. It sends no cookies or referrer. Error reports are best
effort: failed requests are dropped without retry, repeated kind/type/route/trace combinations are
deduplicated for 60 seconds, and at most 20 reports are attempted per loaded page session.
`route_group` is one of `PUBLIC`, `ONBOARDING`, `ACCOUNT`, `PATIENT`, `DOCTOR`, `ADMIN`, or
`UNKNOWN`; invite tokens and other path values are never sent. No telemetry SDK is loaded. The
paired backend route must be available before enabling this client in a deployment; until then the
app drops the failed report without affecting the user interface.

## Nginx logs and security headers

Nginx access logs keep a fixed method and route category, HTTP status, request duration in seconds,
and a single numeric upstream status when available. `request_time_s` covers Nginx from the first
request byte through the last response byte. `upstream_time_s` is included only when Nginx reports
one numeric upstream response duration; it is omitted for requests without an upstream and for
multi-attempt values. Neither duration includes browser rendering or time before the request reaches
the frontend. Both are log fields, not indexed labels. For `/api/` proxy requests, Nginx removes
caller-supplied W3C `traceparent`, `tracestate`, and `baggage` instead of creating a parent span
that it cannot export. The backend creates the server root span according to its configured sampler,
and the AI service follows the backend context. Nginx copies the backend's `X-Trace-Id` only when it
is a non-zero, lowercase, 32-character hexadecimal ID. The access record and API response use that
same validated ID; if the backend omits or returns an invalid ID, neither contains one. Nginx does
not export a span, so Tempo contains backend and AI spans while the Nginx access record provides
frontend route timing and the trace link. Browser 5xx telemetry can link to the same backend trace
using the response header. Trace IDs stay out of metric labels. Incoming trace headers are never
logged or forwarded. Other requests have no trace ID. Logs omit client addresses, query strings,
Referer, arbitrary user agents, and request bodies. Unknown methods become `OTHER`. Known SPA and
API routes keep fixed route templates; every dynamic invitation, assessment, report, and user ID is
replaced with a constant placeholder such as `/invite/:token` or `/api/assessments/:assessmentId`.
The `/assessment/result` and `/assessment/emergency` page paths are both recorded as `/assessment`
because those page names reveal outcome or urgency. Their API route, status, and timing remain
available for operations. Unknown paths become `/unmatched`. Successful Kubernetes probes retain
their bounded `kube-probe` identifier so log collection can discard them. Single-page app routes can
retain their route template even when Nginx serves `index.html`. Browser error reports retain the
fixed `/api/telemetry/client-errors` endpoint; their request bodies are never logged.

The matching GitOps pipeline must validate and retain the bounded trace ID and numeric timings as
log fields; it must not index paths, trace IDs, or timings as Loki labels. Validated trace IDs
connect frontend access records to backend spans. Backend root spans use the HTTP method and a fixed
route template, such as `GET /api/me`; dynamic IDs and query strings are omitted from span names.
The prediction telemetry dashboard shows five-minute p95 request and upstream timing for the
frontend.

Nginx cannot remove request URLs from its built-in HTTP error messages, so the image discards those
messages. Use access-log status and upstream status to identify failures; connection details and
other HTTP error text are unavailable. Process and startup configuration errors still reach the
container log. Check upstream proxies and external log systems separately for token exposure. To
check a locally built dev image, run from the frontend repository root:

```bash
docker build -f Dockerfile.dev -t pocket-doc-invitation-log-test .
python3 tests/nginx-invitation-logs.py
```

The development Nginx image enforces a Content Security Policy (CSP). The production image defaults
to report-only. To change the mode, set `CSP_HEADER_NAME` at runtime to either
`Content-Security-Policy` or `Content-Security-Policy-Report-Only` and restart the container. The
policy permits the Hanko origin set by `VITE_HANKO_API_URL` at build time. You can override that
origin with `CSP_HANKO_ORIGIN` at runtime; this does not change the frontend bundle. If
`VITE_API_BASE_URL` points to another origin, update the policy before enforcement.

Nginx generates a cryptographically random script nonce for each request. It returns HTTP 503 if
nonce generation fails. Cloudflare uses the nonce for its injected security script. HTML responses
use `no-store` so a cached response cannot reuse the nonce. The policy permits inline styles for
Hanko Elements. Production remains report-only until registration, Google login, passkeys, profile
settings and logout have been checked in that environment. Report-only violations appear in the
browser console; the app does not collect reports.

To check the policy headers locally, run from this repository root:

```bash
docker build -f Dockerfile.dev -t pocket-csp-frontend:dev .
docker build -f Dockerfile.prod -t pocket-csp-frontend:prod .
python3 tests/csp_headers.py
```

These checks do not replace a browser test through Cloudflare and Hanko.
