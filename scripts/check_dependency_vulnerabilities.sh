#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if command -v govulncheck >/dev/null 2>&1; then
  scanner=(govulncheck)
else
  scanner=(go run golang.org/x/vuln/cmd/govulncheck@v1.8.0)
fi

(
  cd "${ROOT_DIR}/backend"
  "${scanner[@]}" ./...
)

(
  cd "${ROOT_DIR}/frontend"
  npm audit --omit=dev --audit-level=high --package-lock-only
)

printf '{"event":"dependency_vulnerability_checks_passed","frontend_audit_level":"high","backend_scanner":"govulncheck"}\n'
