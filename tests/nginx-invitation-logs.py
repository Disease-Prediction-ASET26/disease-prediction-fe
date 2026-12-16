#!/usr/bin/env python3
"""Check container output from a locally built frontend image with synthetic data."""

import http.client
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def request(port, method, target, expected_status, headers=None, body=None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        connection.request(method, target, body=body, headers=headers or {})
        response = connection.getresponse()
        response.read()
        if response.status != expected_status:
            raise RuntimeError(f"Expected HTTP {expected_status}, got {response.status}")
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


def trace_id_from(line):
    match = re.search(r"\btrace_id=([0-9a-f]{32})(?: |$)", line)
    if match is None:
        raise RuntimeError("API access record is missing a safe W3C trace ID")
    return match.group(1)


def check_trace_context_config():
    config = (Path(__file__).resolve().parents[1] / "nginx/default.conf.template").read_text()
    if "error_log /dev/stderr emerg;" not in config:
        raise RuntimeError("Nginx must expose only emergency errors without request data")
    if "error_log /dev/null" in config:
        raise RuntimeError("Nginx emergency startup errors must reach container logs")
    for required in (
        'js_import trace_context from /etc/nginx/trace_context.js;',
        'js_set $generated_trace_ids trace_context.generate;',
        'split_clients "$generated_trace_ids" $trace_flags',
        '10% "01";',
        '* "00";',
        '"~^([0-9a-f]{32}):([0-9a-f]{16})$" "00-$1-$2-$trace_flags";',
        'proxy_set_header traceparent $safe_traceparent;',
        'proxy_set_header tracestate "";',
        'proxy_set_header baggage "";',
    ):
        if required not in config:
            raise RuntimeError(f"Nginx trace context config is missing {required}")
    trace_context = (Path(__file__).resolve().parents[1] / "nginx/trace_context.js").read_text()
    if "crypto.getRandomValues" not in trace_context or "^0{32}$" not in trace_context or "^0{16}$" not in trace_context:
        raise RuntimeError("Nginx trace IDs must be random and reject all-zero identifiers")


class TraceCaptureHandler(BaseHTTPRequestHandler):
    def _respond(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length:
            self.rfile.read(length)
        self.server.trace_contexts.append(
            {
                "traceparent": self.headers.get("traceparent"),
                "tracestate": self.headers.get("tracestate"),
                "baggage": self.headers.get("baggage"),
            }
        )
        self.send_response(502)
        self.end_headers()

    do_GET = _respond
    do_POST = _respond
    do_OPTIONS = _respond

    def log_message(self, _format, *_args):
        pass


setattr(TraceCaptureHandler, "do_CUSTOM-METHOD", TraceCaptureHandler._respond)


def main():
    image = sys.argv[1] if len(sys.argv) > 1 else "pocket-doc-invitation-log-test"
    check_trace_context_config()
    # A real directory without an index makes Nginx return 403 and normally log
    # the complete filesystem path in its error log.
    with tempfile.TemporaryDirectory(prefix="frontend-logs-") as directory:
        os.chmod(directory, 0o755)
        bridge_gateway = subprocess.check_output(
            ["docker", "network", "inspect", "bridge", "--format", "{{(index .IPAM.Config 0).Gateway}}"],
            text=True,
        ).strip()
        upstream = ThreadingHTTPServer((bridge_gateway, 0), TraceCaptureHandler)
        upstream.trace_contexts = []
        upstream_thread = threading.Thread(target=upstream.serve_forever, daemon=True)
        upstream_thread.start()
        container = None
        try:
            container = subprocess.check_output(
                [
                    "docker", "run", "--detach", "--rm", "--publish", "127.0.0.1::8080",
                    "--add-host", "host.docker.internal:host-gateway",
                    "--env", f"API_UPSTREAM=http://host.docker.internal:{upstream.server_port}",
                    "--mount", f"type=bind,src={directory},dst=/usr/share/nginx/html/private-directory-canary,readonly",
                    image,
                ],
                text=True,
            ).strip()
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
                "traceparent": "00-" + "0" * 32 + "-" + "0" * 16 + "-01",
                "tracestate": "private-tracestate-canary",
                "baggage": "email=patient-email-canary",
            }
            route_requests = [
                # SPA route templates preserve useful categories without values
                # from dynamic report or invitation path segments.
                ("GET", "/", 200, "/index.html", None),
                ("GET", "/index.html", 200, "/index.html", None),
                ("GET", "/login", 200, "/login", None),
                ("GET", "/onboarding", 200, "/onboarding", None),
                ("GET", "/account", 200, "/account", None),
                ("GET", "/assessment", 200, "/assessment", None),
                ("GET", "/assessment/result", 200, "/assessment/result", None),
                ("GET", "/assessment/emergency", 200, "/assessment/emergency", None),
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
                (
                    "CUSTOM-METHOD",
                    "/api/doctor/reports/report-id-canary/review?custom-query-canary",
                    502,
                    "/api/doctor/reports/:reportId/review",
                    None,
                ),
            ]
            for method, target, status, _route, body in route_requests:
                request(port, method, target, status, headers, body)

            # Ensure the sampled trace flag appears at the configured low rate,
            # while every proxied request replaces untrusted incoming context.
            for _ in range(300):
                request(port, "GET", "/api/me", 502, headers)

            # The synthetic upstream returns 502 so timing remains numeric without
            # exposing a real upstream error message or response body.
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
                "malformed-query-canary", "malformed-header-canary", "malformed-method-path-canary",
                "method-canary", "CUSTOM-METHOD", "123456789012345",
                "private-tracestate-canary", "private-baggage-canary",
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
                if route.startswith("/api/"):
                    trace_id_from(matching_lines[0])
            if not any('"GET / HTTP/1.1" 200 ' in line and
                       '"kube-probe/1.33"' in line for line in logs.splitlines()):
                raise RuntimeError("Expected successful probe log is missing")
            api_lines = [
                line
                for line in logs.splitlines()
                if re.search(r"\btrace_id=[0-9a-f]{32}(?: |$)", line)
            ]
            logged_trace_ids = [trace_id_from(line) for line in api_lines]
            captured_ids = set()
            sampled = 0
            for context in upstream.trace_contexts:
                match = re.fullmatch(
                    r"00-([0-9a-f]{32})-([0-9a-f]{16})-(00|01)",
                    context["traceparent"] or "",
                )
                if match is None:
                    raise RuntimeError("Proxy did not send a valid W3C traceparent")
                if match.group(1) == "0" * 32 or match.group(2) == "0" * 16:
                    raise RuntimeError("W3C traceparent contains an all-zero identifier")
                if context["tracestate"] or context["baggage"]:
                    raise RuntimeError("Untrusted trace state or baggage reached the API")
                captured_ids.add(match.group(1))
                sampled += match.group(3) == "01"
            if not sampled:
                raise RuntimeError("No request was sampled for trace verification")
            if len(upstream.trace_contexts) != len(api_lines):
                raise RuntimeError("API access logs do not match proxied requests")
            if len(captured_ids) != len(upstream.trace_contexts):
                raise RuntimeError("Nginx reused a trace ID for multiple API requests")
            if set(logged_trace_ids) != captured_ids:
                raise RuntimeError("Nginx logs and proxy headers use different trace IDs")
            print("Synthetic request data is absent from Nginx container output")
            print(
                f"{len(route_requests)} fixed SPA/API route templates retain bounded "
                "method/status and numeric request/upstream timings"
            )
            print("Static requests retain numeric request timing only")
        finally:
            if container is not None:
                subprocess.run(
                    ["docker", "rm", "--force", container],
                    stdout=subprocess.DEVNULL,
                    check=False,
                )
            upstream.shutdown()
            upstream.server_close()
            upstream_thread.join(timeout=2)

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
