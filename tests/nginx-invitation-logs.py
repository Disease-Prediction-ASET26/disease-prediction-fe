#!/usr/bin/env python3
"""Check container output from a locally built frontend image with synthetic data."""

import atexit
import http.client
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time


def request(port, method, target, expected_status, headers=None, body=None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        connection.request(method, target, body=body, headers=headers or {})
        response = connection.getresponse()
        response.read()
        if response.status != expected_status:
            raise RuntimeError(f"Expected HTTP {expected_status}, got {response.status}")
        return {name.lower(): value for name, value in response.getheaders()}
    finally:
        connection.close()


def malformed_request(port, data):
    with socket.create_connection(("127.0.0.1", port), timeout=5) as connection:
        connection.sendall(data)
        response = connection.recv(1024)
    if not response.startswith(b"HTTP/1.1 400 "):
        raise RuntimeError("Malformed request did not return HTTP 400")


def assert_numeric_timings(line, *, upstream_expected):
    if not re.search(r"\brequest_time_s=[0-9]+(?:\.[0-9]+)?(?: |$)", line):
        raise RuntimeError("Access record is missing a numeric request duration")
    upstream = re.search(r"\bupstream_time_s=([^ ]+)", line)
    if upstream_expected and (
        upstream is None or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", upstream[1])
    ):
        raise RuntimeError("Proxied access record is missing a numeric upstream duration")
    if not upstream_expected and upstream is not None:
        raise RuntimeError("Non-proxied access record unexpectedly has an upstream duration")
    if not upstream_expected and "upstream_status=" in line:
        raise RuntimeError("Non-proxied access record unexpectedly has an upstream status")


class TraceCaptureUpstream:
    """Synthetic upstream that captures incoming trace headers and returns IDs."""

    def __init__(self, bind_address):
        self._socket = socket.socket()
        self._socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._socket.bind((bind_address, 0))
        self._socket.listen()
        self._socket.settimeout(0.5)
        self.port = self._socket.getsockname()[1]
        self.requests = []
        self._lock = threading.Lock()
        self._stopping = threading.Event()
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()

    def _serve(self):
        while not self._stopping.is_set():
            try:
                connection, _address = self._socket.accept()
            except TimeoutError:
                continue
            except OSError:
                return
            with connection:
                stream = connection.makefile("rb")
                request_line = stream.readline(8192).decode("latin-1").strip()
                headers = {}
                while True:
                    line = stream.readline(8192)
                    if not line or line in (b"\r\n", b"\n"):
                        break
                    name, _, value = line.decode("latin-1").partition(":")
                    headers[name.strip().lower()] = value.strip()
                try:
                    content_length = int(headers.get("content-length", "0"))
                except ValueError:
                    content_length = 0
                if content_length:
                    stream.read(content_length)
                stream.close()
                trace_headers = {
                    key: headers[key]
                    for key in ("traceparent", "tracestate", "baggage")
                    if key in headers
                }
                with self._lock:
                    if "trace-id-invalid-canary" in request_line:
                        trace_id = "not-a-valid-trace-id-canary"
                    elif "trace-id-zero-canary" in request_line:
                        trace_id = "0" * 32
                    elif "trace-id-uppercase-canary" in request_line:
                        trace_id = "A" * 32
                    elif "trace-id-missing-canary" in request_line:
                        trace_id = None
                    else:
                        trace_id = f"{len(self.requests) + 1:032x}"
                    self.requests.append((request_line, trace_headers, trace_id))
                response_headers = b"Content-Length: 0\r\nConnection: close\r\n"
                if trace_id is not None:
                    response_headers += f"X-Trace-Id: {trace_id}\r\n".encode("ascii")
                connection.sendall(
                    b"HTTP/1.1 502 Bad Gateway\r\n" + response_headers + b"\r\n"
                )

    def close(self):
        self._stopping.set()
        self._socket.close()
        self._thread.join(timeout=2)

    def captured_requests(self):
        with self._lock:
            return list(self.requests)


def main():
    image = sys.argv[1] if len(sys.argv) > 1 else "pocket-doc-invitation-log-test"
    bridge_gateway = subprocess.check_output(
        [
            "docker",
            "network",
            "inspect",
            "bridge",
            "--format",
            "{{(index .IPAM.Config 0).Gateway}}",
        ],
        text=True,
    ).strip()
    upstream = TraceCaptureUpstream(bridge_gateway)
    atexit.register(upstream.close)
    # A real directory without an index makes Nginx return 403 and normally log
    # the complete filesystem path in its error log.
    with tempfile.TemporaryDirectory(prefix="frontend-logs-") as directory:
        os.chmod(directory, 0o755)
        container = subprocess.check_output(
            [
                "docker", "run", "--detach", "--rm", "--publish", "127.0.0.1::8080",
                "--add-host", "host.docker.internal:host-gateway",
                "--env", f"API_UPSTREAM=http://host.docker.internal:{upstream.port}",
                "--mount", f"type=bind,src={directory},dst=/usr/share/nginx/html/private-directory-canary,readonly",
                image,
            ],
            text=True,
        ).strip()
        try:
            port_output = subprocess.check_output(
                ["docker", "port", container, "8080/tcp"], text=True
            ).strip()
            port = int(port_output.rsplit(":", 1)[1])
            for attempt in range(30):
                try:
                    request(port, "GET", "/", 200)
                    break
                except OSError:
                    time.sleep(0.2)
            else:
                raise RuntimeError("Frontend did not start")

            headers = {
                "Referer": "https://example.test/invite/referer-canary",
                "Authorization": "Bearer auth-canary",
                "User-Agent": "agent-canary",
                "traceparent": "00-11111111111111111111111111111111-2222222222222222-01",
                "tracestate": "private=trace-state-canary",
                "baggage": "private=baggage-canary",
            }
            response_trace_ids = []
            route_requests = [
                # SPA route templates preserve useful categories without values
                # from dynamic report or invitation path segments.
                ("GET", "/", 200, "/index.html", None),
                ("GET", "/index.html", 200, "/index.html", None),
                ("GET", "/login", 200, "/login", None),
                ("GET", "/onboarding", 200, "/onboarding", None),
                ("GET", "/account", 200, "/account", None),
                ("GET", "/assessment", 200, "/assessment", None),
                ("GET", "/assessment/result", 200, "/assessment", None),
                ("GET", "/assessment/emergency", 200, "/assessment", None),
                ("GET", "/reports", 200, "/reports", None),
                (
                    "GET",
                    "/reports/patient-name-canary?email=patient-email-canary%40example.test&note=medical-free-text-canary",
                    200,
                    "/reports/:assessmentId",
                    None,
                ),
                ("GET", "/appointments", 200, "/appointments", None),
                ("GET", "/doctor/assessments", 200, "/doctor/assessments", None),
                (
                    "GET",
                    "/doctor/assessments/report-id-canary",
                    200,
                    "/doctor/assessments/:reportId",
                    None,
                ),
                ("GET", "/doctor/schedule", 200, "/doctor/schedule", None),
                ("GET", "/doctor/profile", 200, "/doctor/profile", None),
                ("GET", "/admin/invitations", 200, "/admin/invitations", None),
                ("GET", "/admin/doctors", 200, "/admin/doctors", None),
                ("GET", "/admin/users", 200, "/admin/users", None),
                ("GET", "/admin/model", 200, "/admin/model", None),
                ("GET", "/admin/audit", 200, "/admin/audit", None),
                (
                    "GET",
                    "/invite/token-normal-canary?token=invitation-query-canary",
                    200,
                    "/invite/:token",
                    None,
                ),
                ("GET", "/INVITE/token-uppercase-canary", 200, "/unmatched", None),
                ("GET", "/inVite/token-mixedcase-canary", 200, "/unmatched", None),
                ("GET", "/%69nvite/token-encoded-canary", 200, "/unmatched", None),
                ("GET", "/invite/accept", 200, "/invite/accept", None),
                ("GET", "/invite/token-missing-canary.css", 404, "/invite/:token", None),
                ("GET", "/unknown-path-canary?unknown-query-canary", 200, "/unmatched", None),
                ("GET", "/private-directory-canary/?directory-query-canary", 403, "/unmatched", None),
                # API routes retain fixed endpoint categories. IDs, queries,
                # authorization headers, and request bodies stay out of logs.
                ("GET", "/api/assessments?email=patient-email-canary%40example.test", 502, "/api/assessments", None),
                (
                    "POST",
                    "/api/assessments/followup?note=medical-free-text-canary",
                    502,
                    "/api/assessments/followup",
                    b'{"symptoms":["medical-free-text-canary"],"name":"patient-name-canary"}',
                ),
                (
                    "GET",
                    "/api/assessments/assessment-id-canary?query=assessment-query-canary",
                    502,
                    "/api/assessments/:assessmentId",
                    None,
                ),
                (
                    "POST",
                    "/api/assessments/assessment-id-canary/report/send",
                    502,
                    "/api/assessments/:assessmentId/report/send",
                    None,
                ),
                ("GET", "/api/me", 502, "/api/me", None),
                ("POST", "/api/me/consents", 502, "/api/me/consents", None),
                ("POST", "/api/me/invitation", 502, "/api/me/invitation", b'{"token":"invitation-body-canary"}'),
                (
                    "POST",
                    "/api/telemetry/client-errors?email=telemetry-email-canary%40example.test&debug=telemetry-query-canary",
                    502,
                    "/api/telemetry/client-errors",
                    b'{"kind":"react_error","error_type":"ReferenceError","route_group":"assessment","message":"telemetry-error-canary","stack":"telemetry-stack-canary","name":"telemetry-name-canary","symptoms":["telemetry-medical-canary"]}',
                ),
                ("POST", "/api/invitations/lookup", 502, "/api/invitations/lookup", b'{"token":"invitation-body-canary"}'),
                ("GET", "/api/doctor/reports", 502, "/api/doctor/reports", None),
                (
                    "GET",
                    "/api/doctor/reports/report-id-canary",
                    502,
                    "/api/doctor/reports/:reportId",
                    None,
                ),
                (
                    "POST",
                    "/api/doctor/reports/report-id-canary/review",
                    502,
                    "/api/doctor/reports/:reportId/review",
                    b'{"clinicalNotes":"medical-free-text-canary"}',
                ),
                ("GET", "/api/admin/invitations?email=patient-email-canary%40example.test", 502, "/api/admin/invitations", None),
                (
                    "POST",
                    "/api/admin/invitations/invitation-id-canary/resend",
                    502,
                    "/api/admin/invitations/:invitationId/resend",
                    None,
                ),
                (
                    "POST",
                    "/api/admin/invitations/invitation-id-canary/revoke",
                    502,
                    "/api/admin/invitations/:invitationId/revoke",
                    None,
                ),
                ("GET", "/api/admin/users?q=patient-name-canary", 502, "/api/admin/users", None),
                (
                    "POST",
                    "/api/admin/users/user-id-canary/deactivate",
                    502,
                    "/api/admin/users/:userId/deactivate",
                    b'{"reason":"medical-free-text-canary"}',
                ),
                (
                    "POST",
                    "/api/admin/users/user-id-canary/reactivate",
                    502,
                    "/api/admin/users/:userId/reactivate",
                    None,
                ),
                ("GET", "/api/admin/doctors", 502, "/api/admin/doctors", None),
                (
                    "POST",
                    "/api/admin/doctors/user-id-canary/verify",
                    502,
                    "/api/admin/doctors/:userId/verify",
                    None,
                ),
                ("GET", "/api/admin/audit-events?actor=patient-email-canary%40example.test", 502, "/api/admin/audit-events", None),
                ("GET", "/api/admin/overview", 502, "/api/admin/overview", None),
                ("GET", "/api/unknown-path-canary?api-query-canary", 502, "/unmatched", None),
                ("GET", "/api/trace-id-invalid-canary", 502, "/unmatched", None),
                ("GET", "/api/trace-id-zero-canary", 502, "/unmatched", None),
                ("GET", "/api/trace-id-uppercase-canary", 502, "/unmatched", None),
                ("GET", "/api/trace-id-missing-canary", 502, "/unmatched", None),
                (
                    "CUSTOM-METHOD",
                    "/api/doctor/reports/report-id-canary/review?custom-query-canary",
                    502,
                    "/api/doctor/reports/:reportId/review",
                    None,
                ),
            ]
            for method, target, status, _route, body in route_requests:
                response_headers = request(port, method, target, status, headers, body)
                if target.startswith("/api/"):
                    response_trace_ids.append(response_headers.get("x-trace-id", ""))
                    security_headers = {
                        "x-content-type-options",
                        "x-frame-options",
                        "referrer-policy",
                    }
                    if not security_headers.issubset(response_headers):
                        raise RuntimeError("API response is missing an inherited security header")
                    if not {
                        "content-security-policy",
                        "content-security-policy-report-only",
                    }.intersection(response_headers):
                        raise RuntimeError("API response is missing its Content Security Policy")
                elif "x-trace-id" in response_headers:
                    raise RuntimeError("A non-API response unexpectedly exposed X-Trace-Id")

            # Probes still retain their bounded user agent, while malformed
            # requests exercise Nginx's parser without exposing raw error text.
            request(port, "GET", "/", 200, {"User-Agent": "kube-probe/1.33"})
            request(port, "GET", "/", 200, {"User-Agent": "kube-probe/123456789012345.1"})
            malformed_request(
                port,
                b"GET /malformed-path-canary?malformed-query-canary HTTP/1.1\r\n"
                b"Host: localhost\r\n"
                b"Invalid-Header : malformed-header-canary\r\n"
                b"Authorization: Bearer auth-canary\r\n\r\n",
            )
            malformed_request(
                port,
                b"BAD@method-canary /malformed-method-path-canary HTTP/1.1\r\n"
                b"Host: localhost\r\n\r\n",
            )

            logs = subprocess.check_output(
                ["docker", "logs", container], stderr=subprocess.STDOUT, text=True
            )
            markers = (
                "token-normal-canary", "token-uppercase-canary", "token-mixedcase-canary",
                "token-encoded-canary", "token-missing-canary", "invitation-query-canary",
                "referer-canary", "auth-canary", "agent-canary", "private-directory-canary",
                "directory-query-canary", "unknown-path-canary", "unknown-query-canary",
                "assessment-id-canary", "assessment-query-canary", "report-id-canary",
                "patient-name-canary", "patient-email-canary", "medical-free-text-canary",
                "invitation-id-canary", "invitation-body-canary", "user-id-canary",
                "api-query-canary", "custom-query-canary", "malformed-path-canary",
                "telemetry-email-canary", "telemetry-query-canary", "telemetry-error-canary",
                "telemetry-stack-canary", "telemetry-name-canary", "telemetry-medical-canary",
                "malformed-query-canary", "malformed-header-canary", "malformed-method-path-canary",
                "method-canary", "CUSTOM-METHOD", "123456789012345",
                "00-11111111111111111111111111111111-2222222222222222-01",
                "trace-state-canary", "baggage-canary",
                "not-a-valid-trace-id-canary",
                "A" * 32,
                "0" * 32,
            )
            if any(marker in logs for marker in markers):
                raise RuntimeError("Synthetic request data appeared in container output")

            for method, _target, status, route, _body in route_requests:
                logged_method = "OTHER" if method == "CUSTOM-METHOD" else method
                expected = f'"{logged_method} {route} HTTP/1.1" {status} '
                matching_lines = [line for line in logs.splitlines() if expected in line]
                if not matching_lines:
                    raise RuntimeError(f"Missing sanitized route record for {expected}")
                if status == 502 and "upstream_status=502" not in matching_lines[0]:
                    raise RuntimeError("Proxied failure is missing its numeric upstream status")
                assert_numeric_timings(matching_lines[0], upstream_expected=status == 502)
                api_request_count = sum(
                    target.startswith("/api/") for _, target, *_ in route_requests
                )
            captured = upstream.captured_requests()
            if len(captured) != api_request_count:
                raise RuntimeError(
                    f"Expected {api_request_count} proxied API requests at the synthetic upstream, "
                    f"got {len(captured)}"
                )
            captured_trace_ids = []
            for request_line, upstream_headers, upstream_trace_id in captured:
                if upstream_headers:
                    raise RuntimeError(
                        f"Nginx forwarded caller trace context for {request_line!r}"
                    )
                if upstream_trace_id and re.fullmatch(
                    r"(?!0{32})[0-9a-f]{32}", upstream_trace_id
                ):
                    captured_trace_ids.append(upstream_trace_id)
            logged_trace_ids = re.findall(r"\btrace_id=([0-9a-f]{32})\b", logs)
            if sorted(logged_trace_ids) != sorted(captured_trace_ids):
                raise RuntimeError(
                    "Nginx access records do not contain exactly the valid backend trace IDs"
                )
            expected_response_trace_ids = [
                trace_id
                if trace_id and re.fullmatch(r"(?!0{32})[0-9a-f]{32}", trace_id)
                else ""
                for _, _, trace_id in captured
            ]
            if response_trace_ids != expected_response_trace_ids:
                raise RuntimeError(
                    "API responses do not expose only validated upstream trace IDs"
                )
            if len(set(captured_trace_ids)) != len(captured_trace_ids):
                raise RuntimeError("Separate backend responses reused a trace ID")
            if "trace_sampled=" in logs:
                raise RuntimeError("Nginx access records claim a sampling decision")
            if "traceparent=" in logs or headers["traceparent"] in logs:
                raise RuntimeError("Raw traceparent appeared in Nginx container output")
            if not any('"GET / HTTP/1.1" 200 ' in line and
                       '"kube-probe/1.33"' in line for line in logs.splitlines()):
                raise RuntimeError("Expected successful probe log is missing")
            print("Synthetic request data is absent from Nginx container output")
            print(
                f"{len(route_requests)} fixed SPA/API route templates retain bounded "
                "method/status and numeric request/upstream timings"
            )
            print(
                f"{api_request_count} API requests passed no trace context; "
                "only validated backend trace IDs reached responses and access logs"
            )
            print("Static requests retain numeric request timing only")
        finally:
            subprocess.run(
                ["docker", "rm", "--force", container], stdout=subprocess.DEVNULL, check=False
            )

        # A bad Nginx configuration must still fail with a visible startup error.
        startup = subprocess.run(
            ["docker", "run", "--rm", "--env", "API_UPSTREAM=http://127.0.0.1:9",
             "--env", "CSP_HEADER_NAME=;", image],
            capture_output=True, text=True, timeout=15, check=False,
        )
        if startup.returncode == 0 or "[emerg]" not in startup.stdout + startup.stderr:
            raise RuntimeError("Invalid Nginx configuration did not report a startup error")
        print("Invalid startup configuration still emits an error")


if __name__ == "__main__":
    main()
