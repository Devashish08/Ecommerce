#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if ! command -v govulncheck >/dev/null 2>&1; then
  cat >&2 <<'EOF'
govulncheck is required for backend dependency vulnerability checks.

Install it with:
  go install golang.org/x/vuln/cmd/govulncheck@latest
EOF
  exit 1
fi

(
  cd "${ROOT_DIR}/backend"
  govulncheck ./...
)

(
  cd "${ROOT_DIR}/frontend"
  npm audit --omit=dev --audit-level=high --package-lock-only
)

printf '{"event":"dependency_vulnerability_checks_passed","frontend_audit_level":"high","backend_scanner":"govulncheck"}\n'
