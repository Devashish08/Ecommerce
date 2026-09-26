"""Local regression checks for dependency and CI guardrails."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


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
        self.assertEqual(workflow.count("go-version-file: backend/go.mod"), 2)
        self.assertEqual(workflow.count("node-version-file: frontend/package.json"), 2)
        self.assertNotRegex(workflow, r"\b(?:go|node)-version:")
        toolchain = re.search(r"^toolchain go(\S+)$", (ROOT / "backend/go.mod").read_text(), re.M)[1]
        self.assertGreaterEqual(tuple(map(int, toolchain.split("."))), (1, 27, 1))
        self.assertIn(f"FROM golang:{toolchain}-bookworm AS build", (ROOT / "backend/Dockerfile").read_text())

    def test_manifest_guard_accepts_aligned_upgrade_and_rejects_drift(self):
        for name in ["scripts/check_deployment_manifests.sh", "railway.json", "frontend/vercel.json",
                     "frontend/next.config.ts", "backend/Dockerfile", "backend/go.mod", ".dockerignore"]:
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
