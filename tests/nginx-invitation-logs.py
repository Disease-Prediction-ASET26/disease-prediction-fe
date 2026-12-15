#!/usr/bin/env python3
"""Check container output from a locally built frontend image with synthetic data."""

import http.client
import os
import re
import socket
import subprocess
import sys
import tempfile
import time


def request(port, method, target, expected_status, headers=None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        connection.request(method, target, headers=headers or {})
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


def main():
    image = sys.argv[1] if len(sys.argv) > 1 else "pocket-doc-invitation-log-test"
    # A real directory without an index makes Nginx return 403 and normally log
    # the complete filesystem path in its error log.
    with tempfile.TemporaryDirectory(prefix="frontend-logs-") as directory:
        os.chmod(directory, 0o755)
        container = subprocess.check_output(
            [
                "docker", "run", "--detach", "--rm", "--publish", "127.0.0.1::8080",
                "--env", "API_UPSTREAM=http://127.0.0.1:9",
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
            }
            for target, status in (
                ("/invite/token-normal-canary?query=invitation-query-canary", 200),
                ("/INVITE/token-uppercase-canary", 200),
                ("/inVite/token-mixedcase-canary", 200),
                ("/%69nvite/token-encoded-canary", 200),
                ("/invite/token-missing-canary.css", 404),
                ("/?query=invitation-query-canary", 200),
                ("/private-directory-canary/?directory-query-canary", 403),
            ):
                request(port, "GET", target, status, headers)

            # Port 9 has no listener. Both methods must produce useful bounded
            # diagnostics without Nginx's normal raw upstream error message.
            request(port, "GET", "/api/normal-path-canary?normal-query-canary", 502, headers)
            request(port, "CUSTOM-METHOD", "/api/custom-path-canary?custom-query-canary", 502, headers)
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
                "directory-query-canary", "normal-path-canary", "normal-query-canary",
                "custom-path-canary", "custom-query-canary", "malformed-path-canary",
                "malformed-query-canary", "malformed-header-canary", "malformed-method-path-canary",
                "method-canary", "CUSTOM-METHOD", "123456789012345",
            )
            if any(marker in logs for marker in markers):
                raise RuntimeError("Synthetic request data appeared in container output")

            for method in ("GET", "OTHER"):
                matching_lines = [
                    line
                    for line in logs.splitlines()
                    if f'"{method} /api/[redacted] HTTP/1.1" 502 ' in line
                    and "upstream_status=502" in line
                ]
                if not matching_lines:
                    raise RuntimeError(f"Missing sanitized {method} upstream failure log")
                assert_numeric_timings(matching_lines[0], upstream_expected=True)
            if '/invite/[redacted]' not in logs or '"GET /index.html HTTP/1.1"' not in logs:
                raise RuntimeError("Expected sanitized invitation and app logs are missing")
            document_lines = [
                line
                for line in logs.splitlines()
                if '"GET /index.html HTTP/1.1" 200 ' in line
            ]
            if not document_lines:
                raise RuntimeError("Expected sanitized document access log is missing")
            assert_numeric_timings(document_lines[0], upstream_expected=False)
            if not any('"GET /[redacted] HTTP/1.1" 403 ' in line for line in logs.splitlines()):
                raise RuntimeError("Expected sanitized static-file failure log is missing")
            if not any('"GET /index.html HTTP/1.1" 200 ' in line and
                       '"kube-probe/1.33"' in line for line in logs.splitlines()):
                raise RuntimeError("Expected successful probe log is missing")
            print("Synthetic request data is absent from Nginx container output")
            print(
                "Normal and custom-method 502s retain bounded method/status and numeric "
                "request/upstream timings"
            )
            print("Static document requests retain numeric request timing only")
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
