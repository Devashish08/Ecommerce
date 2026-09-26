#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for binary in jq grep; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

railway_file="${ROOT_DIR}/railway.json"
vercel_file="${ROOT_DIR}/frontend/vercel.json"
next_config="${ROOT_DIR}/frontend/next.config.ts"
dockerfile="${ROOT_DIR}/backend/Dockerfile"
dockerignore="${ROOT_DIR}/.dockerignore"
go_mod="${ROOT_DIR}/backend/go.mod"

for file in "$railway_file" "$vercel_file" "$next_config" "$dockerfile" "$dockerignore" "$go_mod"; do
  if [[ ! -f "$file" ]]; then
    echo "required deployment file is missing: ${file}" >&2
    exit 1
  fi
done

jq -e '
  .build.builder == "DOCKERFILE"
  and .build.dockerfilePath == "backend/Dockerfile"
  and .deploy.startCommand == "/ecommerce-api"
  and .deploy.healthcheckPath == "/api/health"
  and (.deploy.healthcheckTimeout | tonumber) >= 60
  and .deploy.restartPolicyType == "ON_FAILURE"
' "$railway_file" >/dev/null

jq -e '
  .framework == "nextjs"
  and .installCommand == "npm ci"
  and .buildCommand == "npm run build"
  and .devCommand == "npm run dev"
' "$vercel_file" >/dev/null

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
