#!/usr/bin/env python3
"""Run migrations and API integration suites against disposable local services."""

import argparse
import errno
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request


ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
SCRIPTS = BACKEND / "scripts"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def refuse(message):
    raise SystemExit(f"Refusing {message}")


def validate_targets(database_url, api_base_url):
    try:
        database = urllib.parse.urlsplit(database_url)
        api = urllib.parse.urlsplit(api_base_url)
        api_port = api.port
    except ValueError as error:
        refuse(f"invalid integration target: {error}")

    database_query = {key.lower() for key, _ in urllib.parse.parse_qsl(database.query, keep_blank_values=True)}
    unsafe_pg_env = any(os.environ.get(key) for key in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE"))
    if (
        database.scheme not in ("postgres", "postgresql")
        or database.hostname not in LOCAL_HOSTS
        or database.path in ("", "/")
        or database_query.intersection({"host", "hostaddr", "service", "servicefile"})
        or unsafe_pg_env
    ):
        refuse("a nonlocal PostgreSQL integration target")
    if (
        api.scheme != "http"
        or api.hostname not in LOCAL_HOSTS
        or api_port is None
        or api.username is not None
        or api.query
        or api.fragment
        or api.path.rstrip("/") != "/api"
    ):
        refuse("a nonlocal API integration target")
    return api, api_port


def wait_for_api(health_url, process):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"API exited before becoming ready with status {process.returncode}")
        try:
            with urllib.request.urlopen(health_url, timeout=1) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError):
            time.sleep(0.2)
    raise RuntimeError("API did not become ready within 20 seconds")


def ensure_api_is_free(host, port):
    try:
        connection = socket.create_connection((host, port), timeout=1)
    except OSError as error:
        if error.errno == errno.ECONNREFUSED:
            return
        refuse("because the integration API port could not be proven unused")
    connection.close()
    refuse("to replace an API process already listening on the integration URL")


def stop_api(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
    else:
        process.wait()


def run_suite(binary, command, environment, health_url, api_host, api_port):
    ensure_api_is_free(api_host, api_port)
    process = subprocess.Popen([str(binary)], cwd=BACKEND, env=environment)
    try:
        wait_for_api(health_url, process)
        subprocess.run(command, cwd=ROOT, env=environment, check=True)
    finally:
        stop_api(process)


def require_tools():
    missing = [name for name in ("bash", "curl", "go", "jq", "psql") if shutil.which(name) is None]
    if missing:
        raise SystemExit("Missing integration tools: " + ", ".join(missing))


def build_server(binary, environment):
    subprocess.run(
        ["go", "build", "-buildvcs=false", "-o", str(binary), "./cmd/server"],
        cwd=BACKEND,
        env=environment,
        check=True,
    )


def ensure_database_is_empty(environment):
    query = """
SELECT COUNT(*)
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public';
"""
    result = subprocess.run(
        ["psql", environment["DATABASE_URL"], "-XAt", "-v", "ON_ERROR_STOP=1", "-c", query],
        cwd=ROOT,
        env=environment,
        capture_output=True,
        text=True,
        check=True,
    )
    try:
        relation_count = int(result.stdout.strip())
    except ValueError:
        refuse("because the integration database contents could not be verified")
    if relation_count:
        refuse("a database with existing public relations")


def prepare_database(environment):
    migrate = ["bash", str(SCRIPTS / "migrate_psql.sh")]
    for attempt in ("initial", "replay"):
        print(f"running migrations ({attempt})", flush=True)
        subprocess.run(migrate, cwd=ROOT, env=environment, check=True)
    subprocess.run(["bash", str(SCRIPTS / "seed_dev.sh")], cwd=ROOT, env=environment, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()

    database_url = os.environ.get("DATABASE_URL", "").strip()
    api_base_url = os.environ.get("API_BASE_URL", "").strip().rstrip("/")
    if not database_url or not api_base_url:
        raise SystemExit("DATABASE_URL and API_BASE_URL are required")
    api, api_port = validate_targets(database_url, api_base_url)
    if args.validate_only:
        print("local integration targets validated")
        return

    require_tools()
    environment = dict(os.environ)
    environment.update({
        "API_BASE_URL": api_base_url,
        "CORS_ALLOW_ORIGINS": "http://localhost",
        "DATABASE_URL": database_url,
        "DEV_AUTH_ENABLED": "true",
        "ENV": "test",
        # A fresh token for every run: it enables the job endpoints on the API
        # process and is handed to the suites that call them.
        "JOBS_TOKEN": secrets.token_hex(16),
        "PORT": str(api_port),
        "PYTHONDONTWRITEBYTECODE": "1",
    })

    ensure_api_is_free(api.hostname, api_port)
    with tempfile.TemporaryDirectory(prefix="ecommerce-api-integration-") as temporary:
        binary = Path(temporary) / "server"
        build_server(binary, environment)
        ensure_database_is_empty(environment)
        prepare_database(environment)

        suites = [[sys.executable, str(path)] for path in sorted(SCRIPTS.glob("test_*_api.py"))]
        suites.append(["bash", str(SCRIPTS / "smoke_mvp_api.sh")])
        health_url = urllib.parse.urlunsplit((api.scheme, api.netloc, "/api/health", "", ""))
        for command in suites:
            print(f"running {Path(command[-1]).name}", flush=True)
            run_suite(binary, command, environment, health_url, api.hostname, api_port)


if __name__ == "__main__":
    main()
