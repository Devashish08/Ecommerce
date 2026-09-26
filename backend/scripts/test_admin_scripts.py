import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


class AdminScriptsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ecommerce-admin-scripts-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.calls = self.root / "calls.json"
        psql = self.root / "psql"
        psql.write_text("""#!/usr/bin/env python3
import json, os, pathlib, sys
pathlib.Path(os.environ['TEST_PSQL_CALLS']).write_text(json.dumps(sys.argv[1:]))
sys.stdin.read()
sys.exit(3 if os.environ.get('TEST_SQL_FAIL') == '1' and 'ON_ERROR_STOP=1' in sys.argv else 0)
""")
        psql.chmod(0o755)
        self.env = dict(os.environ, PATH=f"{self.root}:{os.environ['PATH']}",
                        DATABASE_URL="postgres://postgres:postgres@localhost:55511/test?sslmode=disable",
                        ENV="development", FIREBASE_UID="synthetic-test-user",
                        TEST_PSQL_CALLS=str(self.calls), ALLOW_UNSAFE_DEV_SEED="0")
        for key in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "TEST_SQL_FAIL"):
            self.env.pop(key, None)

    def run_script(self, name, **env):
        return subprocess.run(["bash", str(Path(__file__).with_name(name))],
                              env=dict(self.env, **env), capture_output=True, text=True)

    def test_promotion_stops_on_sql_error(self):
        result = self.run_script("promote_super_admin.sh", TEST_SQL_FAIL="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ON_ERROR_STOP=1", json.loads(self.calls.read_text()))

    def test_seed_refuses_unsafe_targets_before_psql(self):
        for overrides in (
            {"ENV": "production"},
            {"ENV": "PRODUCTION"},
            {"DATABASE_URL": "postgres://db.example.test/test"},
            {"DATABASE_URL": "postgres://localhost.example.test/test"},
            {"DATABASE_URL": "postgres://localhost/test?host=db.example.test"},
            {"DATABASE_URL": "postgres://localhost/test?hostaddr=203.0.113.1"},
            {"DATABASE_URL": "postgres://localhost/test?service=remote"},
            {"DATABASE_URL": "postgres://localhost/test?host="},
            {"DATABASE_URL": "postgres://localhost/test?hostaddr="},
            {"DATABASE_URL": "postgres://localhost/test?service="},
            {"DATABASE_URL": "host=localhost dbname=test"},
            {"PGHOSTADDR": "203.0.113.1"},
            {"PGSERVICE": "remote"},
        ):
            with self.subTest(overrides=overrides):
                self.calls.unlink(missing_ok=True)
                result = self.run_script("seed_dev.sh", **overrides)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(self.calls.exists(), "psql ran before target validation")

    def test_seed_allows_local_and_explicit_override(self):
        for overrides in ({}, {"DATABASE_URL": "postgres://[::1]/test"},
                          {"DATABASE_URL": "postgres://127.0.0.1/test"},
                          {"ENV": "production", "DATABASE_URL": "postgres://db.example.test/test",
                           "ALLOW_UNSAFE_DEV_SEED": "1"}):
            with self.subTest(overrides=overrides):
                result = self.run_script("seed_dev.sh", **overrides)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(self.calls.exists())

    def test_seed_stops_on_sql_error(self):
        result = self.run_script("seed_dev.sh", TEST_SQL_FAIL="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("Seed complete.", result.stdout)


if __name__ == "__main__":
    unittest.main()
