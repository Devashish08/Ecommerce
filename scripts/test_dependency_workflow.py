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
                   "frontend/next-env.d.ts", "frontend/tsconfig.tsbuildinfo", "server.log"]
        for path in visible + private:
            with self.subTest(path=path):
                result = subprocess.run(["git", "check-ignore", "-q", path], cwd=self.root)
                self.assertEqual(result.returncode, 0 if path in private else 1, path)

    def test_build_runtimes_match_ci(self):
        package = json.loads((ROOT / "frontend/package.json").read_text())
        self.assertEqual(package.get("engines", {}).get("node"), "24.x")
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertEqual(workflow.count("go-version-file: backend/go.mod"), 3)
        self.assertEqual(workflow.count("node-version-file: frontend/package.json"), 2)
        self.assertNotRegex(workflow, r"\b(?:go|node)-version:")
        toolchain = re.search(r"^toolchain go(\S+)$", (ROOT / "backend/go.mod").read_text(), re.M)[1]
        self.assertGreaterEqual(tuple(map(int, toolchain.split("."))), (1, 27, 1))
        self.assertIn(f"FROM golang:{toolchain}-bookworm AS build", (ROOT / "backend/Dockerfile").read_text())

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
        for name in ["scripts/check_deployment_manifests.sh", "deploy/cloud-run.yaml", "deploy/cloud-run-web.yaml",
                     "frontend/next.config.ts", "frontend/Dockerfile", "frontend/package.json",
                     "deploy/backup/Dockerfile",
                     "backend/Dockerfile", "backend/go.mod", ".dockerignore"]:
            self.copy(name)
        mod = self.root / "backend/go.mod"
        docker = self.root / "backend/Dockerfile"
        version = re.search(r"^toolchain go(\S+)$", mod.read_text(), re.M)[1]
        major, minor, patch = map(int, version.split("."))
        upgraded = f"{major}.{minor}.{patch + 1}"
        mod.write_text(mod.read_text().replace(f"toolchain go{version}", f"toolchain go{upgraded}"))
        command = ["bash", str(self.root / "scripts/check_deployment_manifests.sh")]
        mismatch = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(mismatch.returncode, 0, "mismatched Go toolchains must fail")
        docker.write_text(docker.read_text().replace(f"golang:{version}", f"golang:{upgraded}"))
        aligned = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(aligned.returncode, 0, aligned.stderr)

        # The site image follows the Node version of frontend/package.json in the same way.
        package = self.root / "frontend/package.json"
        web_docker = self.root / "frontend/Dockerfile"
        node = re.search(r'"node": "(\d+)\.x"', package.read_text())[1]
        newer = str(int(node) + 2)
        package.write_text(package.read_text().replace(f'"node": "{node}.x"', f'"node": "{newer}.x"'))
        mismatch = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(mismatch.returncode, 0, "mismatched Node versions must fail")
        web_docker.write_text(
            web_docker.read_text()
            .replace(f"node:{node}-bookworm-slim", f"node:{newer}-bookworm-slim")
            .replace(f"nodejs{node}-debian12", f"nodejs{newer}-debian12")
        )
        aligned = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(aligned.returncode, 0, aligned.stderr)

        # A site image that builds without its public values must be refused.
        web_docker.write_text(web_docker.read_text().replace(
            "ARG REQUIRE_FRONTEND_HOSTED_ENV=true", "ARG REQUIRE_FRONTEND_HOSTED_ENV=false"))
        unguarded = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(unguarded.returncode, 0, "a site image without the value guard must fail")

    def test_selected_hosting_manifests_are_explicit_and_credential_free(self):
        cloud_run = (ROOT / "deploy/cloud-run.yaml").read_text()
        cloud_run_web = (ROOT / "deploy/cloud-run-web.yaml").read_text()
        web_docker = (ROOT / "frontend/Dockerfile").read_text()
        self.assertIn("ARG REQUIRE_FRONTEND_HOSTED_ENV=true", web_docker)
        self.assertIn("RUN npm ci", web_docker)
        self.assertIn("USER nonroot:nonroot", web_docker)
        self.assertNotRegex(web_docker, r"(?im)^(?:ARG|ENV)\s.*(?:SECRET|TOKEN|PASSWORD|DATABASE_URL)")
        self.assertIn('run.googleapis.com/minScale: "0"', cloud_run_web)
        self.assertIn('run.googleapis.com/maxScale: "1"', cloud_run_web)
        self.assertIn('run.googleapis.com/cpu-throttling: "true"', cloud_run_web)
        self.assertIn("REGION-docker.pkg.dev/PROJECT_ID/REPOSITORY/ecommerce-web:TAG", cloud_run_web)
        self.assertIn("path: /health", cloud_run_web)
        self.assertNotRegex(cloud_run_web, r"(?m)^\s*(?:env|- name):")
        self.assertIn('run.googleapis.com/minScale: "0"', cloud_run)
        self.assertIn('run.googleapis.com/maxScale: "1"', cloud_run)
        self.assertIn('run.googleapis.com/cpu-throttling: "true"', cloud_run)
        self.assertIn("REGION-docker.pkg.dev/PROJECT_ID/REPOSITORY/ecommerce-api:TAG", cloud_run)
        self.assertIn("startupProbe:", cloud_run)
        self.assertIn("path: /api/health", cloud_run)
        self.assertIn("port: 8080", cloud_run)
        self.assertNotIn("- name: PORT", cloud_run)
        self.assertNotRegex(cloud_run, r"(?im)^\s*(?:DATABASE_URL|GOOGLE_APPLICATION_CREDENTIALS|.*SECRET)\s*[:=]")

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
