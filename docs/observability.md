# Frontend telemetry and browser security

Use this guide to understand browser error reports, read the container logs, or check the browser
security policy. Run commands from the frontend repository root.

For dashboards, collector rules, retention, and alerts, use the
[GitOps observability guides](https://github.com/Disease-Prediction-ASET26/disease-prediction-gitops/tree/main/docs/observability).
The
[project architecture](https://github.com/Disease-Prediction-ASET26/disease-prediction-docs/blob/main/project/architecture.md)
explains how the services connect.

## Follow a failed request

1. Open **Application Logs and Errors** in Grafana and select the environment and frontend.
2. Find the fixed route template, response status, and request duration in the Nginx access record.
3. For an API request, use its validated `trace_id` to open the backend trace in Tempo.
4. Check backend and prediction spans. Nginx supplies timing and the trace link; it does not export
   a span.

A trace or log can be missing because of sampling, collection limits, or delivery failures. Use the
GitOps guide to check collection health before treating missing data as a successful request.

## Browser error reports

The app reports runtime errors only while `AuthContext` has an authenticated session. It sends
`POST /api/telemetry/client-errors` with the same Bearer-authenticated fetch wrapper as other API
calls. The request sends no cookies or referrer. No telemetry SDK is loaded.

| Field             | Meaning                                                                        |
| ----------------- | ------------------------------------------------------------------------------ |
| `kind`            | A fixed React root, browser, or API server error category.                     |
| `error_type`      | An approved error type. API response errors use `UNKNOWN`.                     |
| `route_group`     | `PUBLIC`, `ONBOARDING`, `ACCOUNT`, `PATIENT`, `DOCTOR`, `ADMIN`, or `UNKNOWN`. |
| `failed_trace_id` | Optional link to an API 5xx response's trace. Other reports omit it.           |

Reports never contain error messages, stacks, component stacks, raw URLs, query values, request
bodies, page content, or browser error text. Route groups do not include invitation tokens or IDs.
The fixed lists and report limits are defined in [the observability source](../src/observability/).

The client reports API responses only for HTTP 5xx. It excludes the telemetry endpoint to prevent a
report loop. A failed report is dropped without retry. Each loaded page attempts at most 20 reports
and suppresses repeated kind, type, route, and trace combinations for 60 seconds. The matching
backend endpoint must be deployed; a failed telemetry request does not interrupt the interface.

## Read Nginx access logs

Nginx writes a fixed method, route template, response status, and numeric timing fields.

| Field             | How to read it                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Route             | A reviewed page or API template. Dynamic IDs become placeholders, such as `/invite/:token`. Unknown paths become `/unmatched`. |
| `request_time_s`  | Seconds from Nginx receiving the first request byte to sending the last response byte.                                         |
| `upstream_time_s` | One numeric upstream response duration. Omitted when there is no upstream or Nginx reports multiple attempts.                  |
| Upstream status   | One numeric upstream status, when available.                                                                                   |
| Trace ID          | A validated backend trace ID for an API proxy request, when the backend returns one.                                           |

These durations exclude browser rendering and time before the request reaches Nginx. Request
duration includes sending the response to the client. The prediction dashboard uses these values to
show five-minute p95 frontend timing.

Known single-page application routes retain their route templates when Nginx serves `index.html`.
Both `/assessment/result` and `/assessment/emergency` are logged as `/assessment` because their page
names reveal an outcome. API status and timing remain available. Unknown methods become `OTHER`.
Successful Kubernetes probes keep a fixed `kube-probe` marker so the collector can discard them.

Logs omit client addresses, query strings, referrers, arbitrary user agents, headers, and request
bodies. The browser error endpoint keeps only its fixed route; its report body is never logged.

### Trace links

For `/api/` requests, Nginx removes caller-supplied `traceparent`, `tracestate`, and `baggage`
headers. The backend creates its server root span and the prediction service follows that context.
Incoming trace headers are never logged or forwarded.

Nginx accepts `X-Trace-Id` only when it is a nonzero, lowercase, 32-character hexadecimal ID. The
API response and access record use that same validated ID. An absent or invalid ID is omitted from
both. Other frontend requests have no trace ID. Browser 5xx reports can use this response header to
link to the original failed request.

The GitOps collector keeps route, trace ID, and timings as log fields or metadata. It must not turn
them into Loki index labels. Trace IDs must also stay out of metric labels.

### Check access-log privacy

Nginx's built-in HTTP error text can contain raw request URLs, so the image discards that text. Use
access status and upstream status to inspect HTTP failures. Process and startup configuration errors
still reach the container log. Check upstream proxies separately for token exposure.

Build the development image and run the local log checks:

```bash
docker build -f Dockerfile.dev -t pocket-doc-invitation-log-test .
python3 tests/nginx-invitation-logs.py
```

## Browser security policy

The development image enforces a Content Security Policy (CSP). Production uses report-only mode
until its sign-in and account flows have been checked through Cloudflare and Hanko.

| Setting              | Effect                                                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `CSP_HEADER_NAME`    | Runtime choice: `Content-Security-Policy` or `Content-Security-Policy-Report-Only`. Restart the container after changing it. |
| `VITE_HANKO_API_URL` | Build-time Hanko origin allowed by the policy and used by the app.                                                           |
| `CSP_HANKO_ORIGIN`   | Runtime override for the policy's Hanko origin. It does not change the app bundle.                                           |
| `VITE_API_BASE_URL`  | If this points to another origin, update the policy before enforcing it.                                                     |

Nginx generates a cryptographically random script nonce for each request and returns 503 if it
cannot create one. Cloudflare uses the nonce for its injected security script. HTML responses use
`no-store` to prevent nonce reuse from a cached response. Inline styles remain allowed for Hanko
Elements.

Build both images and check the response headers locally:

```bash
docker build -f Dockerfile.dev -t pocket-csp-frontend:dev .
docker build -f Dockerfile.prod -t pocket-csp-frontend:prod .
python3 tests/csp_headers.py
```

Then check registration, Google login, passkeys, profile settings, and logout through the deployed
Cloudflare and Hanko path. Report-only violations appear in the browser console; the app does not
collect CSP reports. The local header checks do not replace this browser check.
