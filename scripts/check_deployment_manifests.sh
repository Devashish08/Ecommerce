#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for binary in grep; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

netlify_file="${ROOT_DIR}/netlify.toml"
cloud_run_file="${ROOT_DIR}/deploy/cloud-run.yaml"
next_config="${ROOT_DIR}/frontend/next.config.ts"
dockerfile="${ROOT_DIR}/backend/Dockerfile"
dockerignore="${ROOT_DIR}/.dockerignore"
go_mod="${ROOT_DIR}/backend/go.mod"

for file in "$netlify_file" "$cloud_run_file" "$next_config" "$dockerfile" "$dockerignore" "$go_mod"; do
  if [[ ! -f "$file" ]]; then
    echo "required deployment file is missing: ${file}" >&2
    exit 1
  fi
done

grep -Fxq '  base = "frontend"' "$netlify_file"
grep -Fxq '  command = "npm ci && npm run build"' "$netlify_file"
grep -Fxq '  publish = ".next"' "$netlify_file"
grep -Fxq '  NODE_VERSION = "24"' "$netlify_file"
grep -Fxq '  REQUIRE_FRONTEND_HOSTED_ENV = "true"' "$netlify_file"
if grep -Fq '@netlify/plugin-nextjs' "$netlify_file"; then
  echo "netlify.toml must use Netlify's native Next.js adapter, not a pinned plugin" >&2
  exit 1
fi

grep -Fxq 'apiVersion: serving.knative.dev/v1' "$cloud_run_file"
grep -Fxq 'kind: Service' "$cloud_run_file"
grep -Fxq '    run.googleapis.com/minScale: "0"' "$cloud_run_file"
grep -Fxq '    run.googleapis.com/maxScale: "1"' "$cloud_run_file"
grep -Fxq '        run.googleapis.com/cpu-throttling: "true"' "$cloud_run_file"
grep -Fxq '        - image: REGION-docker.pkg.dev/PROJECT_ID/REPOSITORY/ecommerce-api:TAG' "$cloud_run_file"
grep -Fxq '            - containerPort: 8080' "$cloud_run_file"
grep -Fxq '          startupProbe:' "$cloud_run_file"
grep -Fxq '              path: /api/health' "$cloud_run_file"
grep -Fxq '              port: 8080' "$cloud_run_file"
grep -Fxq '            initialDelaySeconds: 0' "$cloud_run_file"
grep -Fxq '            timeoutSeconds: 3' "$cloud_run_file"
grep -Fxq '            periodSeconds: 10' "$cloud_run_file"
grep -Fxq '            failureThreshold: 6' "$cloud_run_file"
if grep -Fq '            - name: PORT' "$cloud_run_file"; then
  echo "Cloud Run injects PORT; it must not be configured in deploy/cloud-run.yaml" >&2
  exit 1
fi
grep -Fxq '            - name: ENV' "$cloud_run_file"
grep -Fxq '              value: production' "$cloud_run_file"

toolchain="$(sed -nE 's/^toolchain go([0-9]+\.[0-9]+\.[0-9]+)$/\1/p' "$go_mod")"
if [[ -z "$toolchain" ]] || ! grep -Fxq "FROM golang:${toolchain}-bookworm AS build" "$dockerfile"; then
  echo "backend Docker builder must match the go.mod toolchain" >&2
  exit 1
fi
grep -Fxq 'RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/ecommerce-api ./cmd/server' "$dockerfile"
grep -Fxq 'FROM gcr.io/distroless/static-debian12:nonroot' "$dockerfile"
grep -Fxq 'USER nonroot:nonroot' "$dockerfile"
grep -Fxq 'ENTRYPOINT ["/ecommerce-api"]' "$dockerfile"

required_frontend_header_lines=(
  'key: "X-Content-Type-Options"'
  'value: "nosniff"'
  'key: "Strict-Transport-Security"'
  'value: "max-age=31536000; includeSubDomains"'
  'key: "X-Frame-Options"'
  'value: "DENY"'
  'key: "Referrer-Policy"'
  'value: "strict-origin-when-cross-origin"'
  'key: "Permissions-Policy"'
  'value: "camera=(), microphone=(), geolocation=()"'
)

for line in "${required_frontend_header_lines[@]}"; do
  if ! grep -Fq "$line" "$next_config"; then
    echo "frontend security header config is missing: ${line}" >&2
    exit 1
  fi
done

required_dockerignore_entries=(
  '.git'
  '.agents'
  '.cache'
  '.claude'
  '.playwright-mcp'
  '.env'
  '.env.*'
  'backend/.env'
  'backend/.env.*'
  'frontend/.env*'
  'backups'
  '*.dump'
  '*.dump.json'
  '*.pem'
  'frontend/.next'
  'frontend/node_modules'
  'node_modules'
  '**/*.log'
)

for entry in "${required_dockerignore_entries[@]}"; do
  if ! grep -Fxq "$entry" "$dockerignore"; then
    echo ".dockerignore is missing required deployment exclusion: ${entry}" >&2
    exit 1
  fi
done

printf '{"event":"deployment_manifests_verified"}\n'
