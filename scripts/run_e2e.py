#!/usr/bin/env python3
"""Runs the browser tests of frontend/e2e against a local stack.

The stack is the one that is deployed: the site as a standalone production
build that passes /api to the API, and the API with a real PostgreSQL. The
database must be local and empty; this script migrates and seeds it.

    DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/ecommerce_e2e?sslmode=disable \\
        python3 scripts/run_e2e.py [arguments for "playwright test"]

With --serve as the only argument the stack stays up until Ctrl+C and no test
runs: start tests from frontend/ with the E2E_BASE_URL that this script prints.

E2E_API_PORT (18181) and E2E_SITE_PORT (13100) choose the two ports.
E2E_CHROMIUM_PATH names a Chromium to use in place of the one Playwright installs.
"""

import contextlib
import importlib.util
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
API_HOST = "127.0.0.1"
# Next writes 127.0.0.1 as "localhost" in the address of a request. A site that
# is started under the name 127.0.0.1 answers every shop page with a redirect to
# itself, so the site gets the name that Next uses.
SITE_HOST = "localhost"


def load_api_runner():
    # The API integration runner already owns the safety checks for a local
    # database and a free port; the browser tests need the same ones.
    path = BACKEND / "scripts" / "run_api_integration.py"
    spec = importlib.util.spec_from_file_location("run_api_integration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def read_port(name, default):
    raw = os.environ.get(name, "").strip() or str(default)
    if not raw.isdigit() or not 1024 <= int(raw) <= 65535:
        raise SystemExit(f"{name} must be a port number from 1024 to 65535")
    return int(raw)


def build_site(api_port):
    environment = dict(os.environ)
    for name in list(environment):
        if name.startswith("NEXT_PUBLIC_") or name in ("VERCEL_ENV", "REQUIRE_FRONTEND_HOSTED_ENV"):
            del environment[name]
    environment.update({
        # The same wiring as the deployed image: one address for the browser.
        "API_PROXY_TARGET": f"http://{API_HOST}:{api_port}",
        "NEXT_PUBLIC_API_URL": "/api",
        "NEXT_PUBLIC_DEV_AUTH": "true",
        "NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED": "false",
        # Explicit empties keep a developer's .env.local out of this build.
        "NEXT_PUBLIC_FIREBASE_API_KEY": "",
        "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN": "",
        "NEXT_PUBLIC_FIREBASE_PROJECT_ID": "",
        "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET": "",
        "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID": "",
        "NEXT_PUBLIC_FIREBASE_APP_ID": "",
        "NEXT_TELEMETRY_DISABLED": "1",
    })
    subprocess.run(["npm", "run", "build"], cwd=FRONTEND, env=environment, check=True)
    standalone = FRONTEND / ".next" / "standalone"
    # The standalone output leaves these two folders out, as in the Dockerfile.
    shutil.copytree(FRONTEND / ".next" / "static", standalone / ".next" / "static", dirs_exist_ok=True)
    shutil.copytree(FRONTEND / "public", standalone / "public", dirs_exist_ok=True)
    return standalone


def wait_for_site(url, process):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"the site exited before becoming ready with status {process.returncode}")
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(0.3)
    raise RuntimeError("the site did not become ready within 60 seconds")


@contextlib.contextmanager
def running_stack():
    """Builds and starts the API and the site; yields the address of the site."""
    runner = load_api_runner()
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        raise SystemExit("DATABASE_URL is required")
    api_port = read_port("E2E_API_PORT", 18181)
    site_port = read_port("E2E_SITE_PORT", 13100)
    if api_port == site_port:
        raise SystemExit("E2E_API_PORT and E2E_SITE_PORT must differ")
    api_base_url = f"http://{API_HOST}:{api_port}/api"
    site_url = f"http://{SITE_HOST}:{site_port}"
    runner.validate_targets(database_url, api_base_url)

    runner.require_tools()
    missing = [name for name in ("node", "npm", "npx") if shutil.which(name) is None]
    if missing:
        raise SystemExit("Missing browser test tools: " + ", ".join(missing))

    api_environment = dict(os.environ)
    api_environment.update({
        "API_BASE_URL": api_base_url,
        "CORS_ALLOW_ORIGINS": site_url,
        "DATABASE_URL": database_url,
        "DEV_AUTH_ENABLED": "true",
        "ENV": "test",
        "JOBS_TOKEN": secrets.token_hex(16),
        "PORT": str(api_port),
        # Every request comes from the site on this machine. The tests name
        # their visitor address in X-Real-IP, which the site passes on, so each
        # test has its own rate limits. A deployed API must never trust a
        # header that a visitor can set.
        "TRUSTED_PROXIES": "127.0.0.1/32,::1/128",
        "TRUSTED_PLATFORM": "X-Real-IP",
        "PYTHONDONTWRITEBYTECODE": "1",
    })

    runner.ensure_api_is_free(API_HOST, api_port)
    runner.ensure_api_is_free(SITE_HOST, site_port)
    with tempfile.TemporaryDirectory(prefix="ecommerce-e2e-") as temporary:
        binary = Path(temporary) / "server"
        runner.build_server(binary, api_environment)
        standalone = build_site(api_port)
        runner.ensure_database_is_empty(api_environment)
        runner.prepare_database(api_environment)

        processes = []
        try:
            api = subprocess.Popen([str(binary)], cwd=BACKEND, env=api_environment)
            processes.append(api)
            runner.wait_for_api(f"{api_base_url}/health", api)

            site_environment = dict(os.environ)
            site_environment.update({
                "API_INTERNAL_URL": api_base_url,
                "HOSTNAME": SITE_HOST,
                "NODE_ENV": "production",
                "PORT": str(site_port),
            })
            site = subprocess.Popen(["node", "server.js"], cwd=standalone, env=site_environment)
            processes.append(site)
            wait_for_site(f"{site_url}/api/health", site)
            yield site_url
        finally:
            for process in reversed(processes):
                runner.stop_api(process)


def main():
    arguments = sys.argv[1:]
    with running_stack() as site_url:
        if arguments == ["--serve"]:
            print(f"the stack is up: E2E_BASE_URL={site_url}  (Ctrl+C stops it)", flush=True)
            try:
                while True:
                    time.sleep(3600)
            except KeyboardInterrupt:
                return 0
        test_environment = dict(os.environ)
        test_environment["E2E_BASE_URL"] = site_url
        result = subprocess.run(["npx", "playwright", "test", *arguments], cwd=FRONTEND, env=test_environment)
        return result.returncode


if __name__ == "__main__":
    sys.exit(main())
