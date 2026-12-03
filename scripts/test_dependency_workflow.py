"""Local regression checks for dependency and CI guardrails."""

import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock


ROOT = Path(__file__).resolve().parent.parent


class DependencyWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="ecommerce-dependency-test-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def copy(self, name):
        target = self.root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, target)
        return target

    def load_integration_runner(self):
        path = ROOT / "backend/scripts/run_api_integration.py"
        spec = importlib.util.spec_from_file_location("run_api_integration", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_new_sources_visible_and_private_artifacts_ignored(self):
        self.copy(".gitignore")
        self.copy("frontend/.gitignore")
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        visible = ["docs/new-runbook.md", "scripts/new.sh", ".github/workflows/new.yml",
                   "backend/.env.example", "frontend/.env.production.example"]
        private = [".agents/handover-state.md", ".cache/probe", ".claude/probe",
                   ".playwright-mcp/probe", "backend/.env", "backend/.env.production",
                   "frontend/.env.local", "backups/local.dump", "database.dump",
                   "backend/bin/server", "frontend/node_modules/probe", "frontend/.next/probe",
                   "frontend/next-env.d.ts", "frontend/tsconfig.tsbuildinfo", "server.log",
                   "frontend/test-results/trace.zip", "frontend/playwright-report/index.html"]
        for path in visible + private:
            with self.subTest(path=path):
                result = subprocess.run(["git", "check-ignore", "-q", path], cwd=self.root)
                self.assertEqual(result.returncode, 0 if path in private else 1, path)

    def test_build_runtimes_match_ci(self):
        package = json.loads((ROOT / "frontend/package.json").read_text())
        self.assertEqual(package.get("engines", {}).get("node"), "24.x")
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        # One for each job that sets the tool up; the browser tests need both.
        self.assertEqual(workflow.count("go-version-file: backend/go.mod"), workflow.count("uses: actions/setup-go@"))
        self.assertEqual(workflow.count("node-version-file: frontend/package.json"), workflow.count("uses: actions/setup-node@"))
        self.assertEqual(workflow.count("uses: actions/setup-go@"), 4)
        self.assertEqual(workflow.count("uses: actions/setup-node@"), 3)
        self.assertNotRegex(workflow, r"\b(?:go|node)-version:")
        toolchain = re.search(r"^toolchain go(\S+)$", (ROOT / "backend/go.mod").read_text(), re.M)[1]
        self.assertGreaterEqual(tuple(map(int, toolchain.split("."))), (1, 27, 1))
        self.assertIn(f"FROM golang:{toolchain}-bookworm AS api-build", (ROOT / "Dockerfile").read_text())

    def test_real_postgres_api_integration_job(self):
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertIn("api-integration:", workflow)
        self.assertIn("image: postgres:16", workflow)
        self.assertIn("pg_isready -U ecommerce -d ecommerce_ci", workflow)
        self.assertIn("python3 backend/scripts/run_api_integration.py", workflow)
        self.assertIn("go vet ./...", workflow)
        self.assertIn("bash backend/scripts/test_admin_scripts.sh", workflow)

        runner = ROOT / "backend/scripts/run_api_integration.py"
        source = runner.read_text()
        self.assertIn('glob("test_*_api.py")', source)
        self.assertIn('"migrate_psql.sh"', source)
        self.assertIn('for attempt in ("initial", "replay")', source)
        self.assertIn('"seed_dev.sh"', source)
        self.assertIn('"smoke_mvp_api.sh"', source)
        self.assertIn("process.terminate()", source)
        self.assertIn("process.wait", source)

        for database_url, api_base_url in [
            ("postgres://user:pass@example.com/shop", "http://127.0.0.1:18080/api"),
            ("postgres://user:pass@127.0.0.1/shop", "https://shop.example.com/api"),
        ]:
            with self.subTest(database_url=database_url, api_base_url=api_base_url):
                result = subprocess.run(
                    ["python3", str(runner), "--validate-only"],
                    env=dict(os.environ, DATABASE_URL=database_url, API_BASE_URL=api_base_url),
                    capture_output=True,
                    text=True,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Refusing", result.stderr)

    def test_browser_tests_job_and_runner(self):
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertIn("browser-tests:", workflow)
        self.assertIn("pg_isready -U ecommerce -d ecommerce_e2e", workflow)
        self.assertIn("npx playwright install --with-deps chromium", workflow)
        self.assertIn("python3 scripts/run_e2e.py", workflow)

        runner = ROOT / "scripts/run_e2e.py"
        source = runner.read_text()
        # The same safety checks as the API suites, not a second copy of them.
        self.assertIn("runner.validate_targets(database_url, api_base_url)", source)
        self.assertIn("runner.ensure_database_is_empty(api_environment)", source)
        self.assertLess(source.index("runner.ensure_database_is_empty"), source.index("runner.prepare_database"))
        self.assertIn('"NEXT_PUBLIC_API_URL": "/api"', source)

        for label, environment in [
            ("a database on another host", {"DATABASE_URL": "postgres://user:pass@db.example.com/shop"}),
            ("no database", {"DATABASE_URL": ""}),
            ("one port for the site and the API",
             {"DATABASE_URL": "postgres://user:pass@127.0.0.1/shop", "E2E_API_PORT": "13100"}),
        ]:
            with self.subTest(refused=label):
                result = subprocess.run(
                    ["python3", str(runner)],
                    env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1", **environment),
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn("Traceback", result.stderr)
                self.assertNotIn("npm run build", result.stdout)

    def test_integration_runner_rejects_populated_database(self):
        runner = self.load_integration_runner()
        completed = subprocess.CompletedProcess([], 0, stdout="2\n")
        with mock.patch.object(runner.subprocess, "run", return_value=completed) as run:
            with self.assertRaisesRegex(SystemExit, "existing public relations"):
                runner.ensure_database_is_empty({
                    **os.environ,
                    "DATABASE_URL": "postgresql://integration:integration@127.0.0.1:5432/ecommerce_ci",
                })
        command = run.call_args.args[0]
        self.assertIn("pg_catalog.pg_class", command[-1])
        self.assertIn("namespace.nspname = 'public'", command[-1])
        self.assertNotIn("relkind", command[-1])

    def test_ci_runs_embedded_migration_lifecycle_on_postgres(self):
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertIn("MIGRATIONS_TEST_DATABASE_URL:", workflow)
        self.assertIn("go test -v ./migrations -run TestPostgresMigrationLifecycle -count=1", workflow)
        self.assertLess(workflow.index("go test -v ./migrations"),
                        workflow.index("python3 backend/scripts/run_api_integration.py"))

    def test_integration_runner_rejects_silent_listener(self):
        runner = self.load_integration_runner()
        connection = mock.MagicMock()
        with mock.patch.object(runner.socket, "create_connection", return_value=connection) as connect:
            with self.assertRaisesRegex(SystemExit, "already listening"):
                runner.ensure_api_is_free("127.0.0.1", 18080)
        connect.assert_called_once_with(("127.0.0.1", 18080), timeout=1)
        connection.close.assert_called_once()

    def test_integration_runner_preflights_before_database_mutations(self):
        runner = self.load_integration_runner()
        environment = {
            "DATABASE_URL": "postgresql://integration:integration@127.0.0.1:5432/ecommerce_ci",
            "API_BASE_URL": "http://127.0.0.1:18080/api",
        }

        for failure in ("occupied", "build", "database"):
            with self.subTest(failure=failure):
                events = []

                def preflight(*_args):
                    events.append("port")
                    if failure == "occupied":
                        raise SystemExit("Refusing occupied port")

                def build(*_args):
                    events.append("build")
                    if failure == "build":
                        raise subprocess.CalledProcessError(1, ["go", "build"])

                def inspect_database(*_args):
                    events.append("database")
                    if failure == "database":
                        raise SystemExit("Refusing existing public relations")

                with (
                    mock.patch.dict(os.environ, environment, clear=True),
                    mock.patch.object(runner.sys, "argv", ["run_api_integration.py"]),
                    mock.patch.object(runner, "require_tools"),
                    mock.patch.object(runner, "ensure_api_is_free", side_effect=preflight),
                    mock.patch.object(runner, "build_server", side_effect=build),
                    mock.patch.object(runner, "ensure_database_is_empty", side_effect=inspect_database),
                    mock.patch.object(runner, "prepare_database", side_effect=lambda *_: events.append("mutate")),
                ):
                    with self.assertRaises((SystemExit, subprocess.CalledProcessError)):
                        runner.main()

                expected = {
                    "occupied": ["port"],
                    "build": ["port", "build"],
                    "database": ["port", "build", "database"],
                }[failure]
                self.assertEqual(events, expected)

        self.assertIn("PYTHONDONTWRITEBYTECODE", (ROOT / "backend/scripts/run_api_integration.py").read_text())

    def test_manifest_guard_accepts_aligned_upgrade_and_rejects_drift(self):
        for name in ["scripts/check_deployment_manifests.sh", "render.yaml", "Dockerfile", "deploy/start.mjs",
                     "frontend/next.config.ts", "frontend/package.json", "backend/go.mod", ".dockerignore"]:
            self.copy(name)
        mod = self.root / "backend/go.mod"
        docker = self.root / "Dockerfile"
        blueprint = self.root / "render.yaml"
        command = ["bash", str(self.root / "scripts/check_deployment_manifests.sh")]

        def check():
            return subprocess.run(command, capture_output=True, text=True)

        self.assertEqual(check().returncode, 0, "the files as committed must pass")

        version = re.search(r"^toolchain go(\S+)$", mod.read_text(), re.M)[1]
        major, minor, patch = map(int, version.split("."))
        upgraded = f"{major}.{minor}.{patch + 1}"
        mod.write_text(mod.read_text().replace(f"toolchain go{version}", f"toolchain go{upgraded}"))
        self.assertNotEqual(check().returncode, 0, "mismatched Go toolchains must fail")
        docker.write_text(docker.read_text().replace(f"golang:{version}", f"golang:{upgraded}"))
        aligned = check()
        self.assertEqual(aligned.returncode, 0, aligned.stderr)

        # The image follows the Node version of frontend/package.json in the same way.
        package = self.root / "frontend/package.json"
        node = re.search(r'"node": "(\d+)\.x"', package.read_text())[1]
        newer = str(int(node) + 2)
        package.write_text(package.read_text().replace(f'"node": "{node}.x"', f'"node": "{newer}.x"'))
        self.assertNotEqual(check().returncode, 0, "mismatched Node versions must fail")
        docker.write_text(
            docker.read_text()
            .replace(f"node:{node}-bookworm-slim", f"node:{newer}-bookworm-slim")
            .replace(f"nodejs{node}-debian12", f"nodejs{newer}-debian12")
        )
        aligned = check()
        self.assertEqual(aligned.returncode, 0, aligned.stderr)

        good_docker = docker.read_text()
        good_blueprint = blueprint.read_text()
        drifts = [
            ("an image that builds without its public values", docker, good_docker,
             "ARG REQUIRE_FRONTEND_HOSTED_ENV=true", "ARG REQUIRE_FRONTEND_HOSTED_ENV=false"),
            ("a site that sends /api to another port than the API's", docker, good_docker,
             "ENV API_PROXY_TARGET=http://127.0.0.1:8081", "ENV API_PROXY_TARGET=http://127.0.0.1:9000"),
            ("server pages that call another port than the API's", docker, good_docker,
             "API_INTERNAL_URL=http://127.0.0.1:8081/api", "API_INTERNAL_URL=http://127.0.0.1:9000/api"),
            ("an API that does not trust the site in front of it", docker, good_docker,
             "    TRUSTED_PROXIES=127.0.0.1/32", "    TRUSTED_PROXIES="),
            ("an image that knows the development sign-in", docker, good_docker,
             "ARG NEXT_PUBLIC_FIREBASE_API_KEY", "ARG NEXT_PUBLIC_DEV_AUTH\nARG NEXT_PUBLIC_FIREBASE_API_KEY"),
            ("a service that turns the development sign-in on", blueprint, good_blueprint,
             "      - key: DATABASE_URL\n        sync: false",
             "      - key: NEXT_PUBLIC_DEV_AUTH\n        value: \"true\"\n      - key: DATABASE_URL\n        sync: false"),
            ("a secret build argument", docker, good_docker,
             "ARG NEXT_PUBLIC_FIREBASE_API_KEY", "ARG CLOUDINARY_API_SECRET\nARG NEXT_PUBLIC_FIREBASE_API_KEY"),
            ("a database address written into the service file", blueprint, good_blueprint,
             "      - key: DATABASE_URL\n        sync: false",
             "      - key: DATABASE_URL\n        value: postgresql://user:pass@db.invalid/postgres"),
            ("a health check that does not reach the API", blueprint, good_blueprint,
             "healthCheckPath: /api/health", "healthCheckPath: /health"),
            ("a second service", blueprint, good_blueprint,
             "services:\n", "services:\n  - type: worker\n    name: extra\n"),
        ]
        for label, path, good, old, new in drifts:
            with self.subTest(drift=label):
                self.assertIn(old, good)
                path.write_text(good.replace(old, new))
                self.assertNotEqual(check().returncode, 0, f"{label} must fail")
                path.write_text(good)
        restored = check()
        self.assertEqual(restored.returncode, 0, restored.stderr)

    def test_selected_hosting_manifests_are_explicit_and_credential_free(self):
        blueprint = (ROOT / "render.yaml").read_text()
        docker = (ROOT / "Dockerfile").read_text()
        self.assertIn("ARG REQUIRE_FRONTEND_HOSTED_ENV=true", docker)
        self.assertIn("RUN npm ci", docker)
        self.assertIn("USER nonroot:nonroot", docker)
        self.assertNotRegex(docker, r"(?im)^(?:ARG|ENV)\s.*(?:SECRET|TOKEN|PASSWORD|DATABASE_URL)")
        self.assertEqual(blueprint.count("  - type: "), 1)
        self.assertIn("runtime: docker", blueprint)
        self.assertIn("healthCheckPath: /api/health", blueprint)
        self.assertNotIn("- key: PORT", blueprint)
        # No value in the file for anything that is a credential.
        self.assertNotRegex(blueprint, r"(?im)^\s*- key: .*(?:SECRET|TOKEN|PASSWORD|DATABASE_URL).*\n\s*value:")
        self.assertNotRegex(blueprint, r"(?i)postgres(?:ql)?://")

    def test_scanner_fallback_and_failure_propagation(self):
        self.copy("scripts/check_dependency_vulnerabilities.sh")
        (self.root / "backend").mkdir()
        (self.root / "frontend").mkdir()
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        for binary in ["bash", "dirname", "cat"]:
            (bin_dir / binary).symlink_to(shutil.which(binary))
        log = self.root / "calls"
        for binary in ["go", "npm"]:
            path = bin_dir / binary
            path.write_text('#!/usr/bin/env bash\nprintf "%s|%s|%s\\n" "$0" "$PWD" "$*" >> "$CALL_LOG"\n'
                            'exit "${SCANNER_EXIT:-0}"\n' if binary == "go" else
                            '#!/usr/bin/env bash\nprintf "%s|%s|%s\\n" "$0" "$PWD" "$*" >> "$CALL_LOG"\n'
                            'exit "${AUDIT_EXIT:-0}"\n')
            path.chmod(0o755)
        env = dict(os.environ, PATH=str(bin_dir), CALL_LOG=str(log))
        command = [shutil.which("bash"), str(self.root / "scripts/check_dependency_vulnerabilities.sh")]
        success = subprocess.run(command, env=env, capture_output=True, text=True)
        self.assertEqual(success.returncode, 0, success.stderr)
        calls = log.read_text()
        self.assertRegex(calls, r"/backend\|run golang.org/x/vuln/cmd/govulncheck@v\d+\.\d+\.\d+ ./\.\.\.")
        self.assertIn("/frontend|audit --omit=dev --audit-level=high --package-lock-only", calls)
        for variable in ["SCANNER_EXIT", "AUDIT_EXIT"]:
            with self.subTest(variable=variable):
                failed = subprocess.run(command, env=dict(env, **{variable: "7"}), capture_output=True, text=True)
                self.assertEqual(failed.returncode, 7)
                self.assertNotIn("dependency_vulnerability_checks_passed", failed.stdout)
        (bin_dir / "govulncheck").symlink_to(bin_dir / "go")
        log.write_text("")
        installed = subprocess.run(command, env=env, capture_output=True, text=True)
        self.assertEqual(installed.returncode, 0, installed.stderr)
        self.assertIn("/govulncheck|", log.read_text())
        self.assertNotIn("|run ", log.read_text())

    def test_hosted_guard_with_and_without_local_env(self):
        for name in ["scripts/test_frontend_hosted_env_guard.sh", "frontend/next.config.ts", "frontend/package.json"]:
            self.copy(name)
        (self.root / "frontend/node_modules").symlink_to(ROOT / "frontend/node_modules")
        local_env = self.root / "frontend/.env.local"
        for present in [False, True]:
            with self.subTest(local_env_present=present):
                if present:
                    local_env.write_text("NEXT_PUBLIC_API_URL=http://localhost:8080/api\n")
                result = subprocess.run(["bash", str(self.root / "scripts/test_frontend_hosted_env_guard.sh")],
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
