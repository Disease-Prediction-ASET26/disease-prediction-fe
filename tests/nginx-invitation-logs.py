#!/usr/bin/env python3
"""Check access logs in a locally built frontend image; no real token is used."""

import http.client
import subprocess
import sys
import time

image = sys.argv[1] if len(sys.argv) > 1 else "pocket-doc-invitation-log-test"
container = subprocess.check_output(
    [
        "docker", "run", "--detach", "--rm", "--publish", "127.0.0.1::8080",
        "--env", "API_UPSTREAM=http://127.0.0.1:9", image,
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
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
            connection.request("GET", "/")
            response = connection.getresponse()
            response.read()
            connection.close()
            if response.status == 200:
                break
        except OSError:
            pass
        time.sleep(0.2)
    else:
        raise RuntimeError("Frontend did not start")

    requests = [
        "/invite/test-token-normal?query=test-query-secret",
        "/INVITE/test-token-uppercase",
        "/inVite/test-token-mixedcase",
        "/%69nvite/test-token-encoded",
        "/invite/test-token-missing.css",
        "/?query=test-query-secret",
    ]
    for target in requests:
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        connection.request(
            "GET",
            target,
            headers={"Referer": "https://example.test/invite/test-referer-secret"},
        )
        response = connection.getresponse()
        response.read()
        if response.status not in (200, 404):
            raise RuntimeError(f"Unexpected HTTP status: {response.status}")
        connection.close()

    logs = subprocess.check_output(
        ["docker", "logs", container], stderr=subprocess.STDOUT, text=True
    )
    sensitive_markers = (
        "test-token-normal",
        "test-token-uppercase",
        "test-token-mixedcase",
        "test-token-encoded",
        "test-token-missing",
        "test-query-secret",
        "test-referer-secret",
    )
    for marker in sensitive_markers:
        if marker in logs:
            raise RuntimeError("Sensitive request data appeared in container logs")
    if '/invite/[redacted]' not in logs or '"GET /index.html HTTP/1.1"' not in logs:
        raise RuntimeError("Expected sanitized access log entries are missing")
    print("Invitation path, encoded path, query and Referer are absent from logs")
finally:
    subprocess.run(["docker", "rm", "--force", container], stdout=subprocess.DEVNULL, check=False)
