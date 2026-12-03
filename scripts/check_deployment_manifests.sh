#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for binary in grep; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

blueprint="${ROOT_DIR}/render.yaml"
next_config="${ROOT_DIR}/frontend/next.config.ts"
dockerfile="${ROOT_DIR}/Dockerfile"
start_file="${ROOT_DIR}/deploy/start.mjs"
web_package="${ROOT_DIR}/frontend/package.json"
dockerignore="${ROOT_DIR}/.dockerignore"
go_mod="${ROOT_DIR}/backend/go.mod"

for file in "$blueprint" "$next_config" "$dockerfile" "$start_file" "$web_package" "$dockerignore" "$go_mod"; do
  if [[ ! -f "$file" ]]; then
    echo "required deployment file is missing: ${file}" >&2
    exit 1
  fi
done

grep -Fxq '  - type: web' "$blueprint"
grep -Fxq '    runtime: docker' "$blueprint"
grep -Fxq '    dockerfilePath: ./Dockerfile' "$blueprint"
grep -Fxq '    dockerContext: .' "$blueprint"
# The check goes through the site to the API and its database.
grep -Fxq '    healthCheckPath: /api/health' "$blueprint"
grep -Fxq '      - key: ENV' "$blueprint"
grep -Fxq '        value: production' "$blueprint"
if [[ "$(grep -c '^  - type:' "$blueprint")" -ne 1 ]]; then
  echo "render.yaml must define one service: the free hours cover one service that is always awake" >&2
  exit 1
fi
if grep -Fq -- '- key: PORT' "$blueprint"; then
  echo "Render sets PORT; it must not be configured in render.yaml" >&2
  exit 1
fi
# A secret in this file would be public. Its value comes from the dashboard
# (sync: false) or from Render (generateValue: true).
secret_keys="$(sed -nE 's/^      - key: (.*(SECRET|TOKEN|PASSWORD|DATABASE_URL).*)$/\1/p' "$blueprint")"
for key in DATABASE_URL CLOUDINARY_API_SECRET JOBS_TOKEN; do
  if ! grep -Fxq "$key" <<<"$secret_keys"; then
    echo "render.yaml must declare ${key}" >&2
    exit 1
  fi
done
while IFS= read -r key; do
  next_line="$(grep -Fx -A1 "      - key: ${key}" "$blueprint" | tail -n 1)"
  if [[ "$next_line" != '        sync: false' && "$next_line" != '        generateValue: true' ]]; then
    echo "render.yaml must not hold a value for ${key}" >&2
    exit 1
  fi
done <<<"$secret_keys"

toolchain="$(sed -nE 's/^toolchain go([0-9]+\.[0-9]+\.[0-9]+)$/\1/p' "$go_mod")"
if [[ -z "$toolchain" ]] || ! grep -Fxq "FROM golang:${toolchain}-bookworm AS api-build" "$dockerfile"; then
  echo "the API build stage must match the go.mod toolchain" >&2
  exit 1
fi
grep -Fxq 'RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/ecommerce-api ./cmd/server' "$dockerfile"

node_major="$(sed -nE 's/^[[:space:]]*"node": "([0-9]+)\.x",?$/\1/p' "$web_package")"
if [[ -z "$node_major" ]] || ! grep -Fxq "FROM node:${node_major}-bookworm-slim AS site-build" "$dockerfile"; then
  echo "the site build stage must match the Node version in frontend/package.json" >&2
  exit 1
fi
if ! grep -Fxq "FROM gcr.io/distroless/nodejs${node_major}-debian12:nonroot" "$dockerfile"; then
  echo "the runtime stage must match the Node version in frontend/package.json" >&2
  exit 1
fi
grep -Fxq 'RUN npm ci' "$dockerfile"
grep -Fxq 'RUN npm run build' "$dockerfile"
# A build without its public values must stop, so the default stays true.
grep -Fxq 'ARG REQUIRE_FRONTEND_HOSTED_ENV=true' "$dockerfile"
grep -Fxq 'USER nonroot:nonroot' "$dockerfile"
grep -Fxq 'CMD ["start.mjs"]' "$dockerfile"
if grep -Eiq '^(ARG|ENV)[[:space:]].*(SECRET|TOKEN|PASSWORD|DATABASE_URL)' "$dockerfile"; then
  echo "Dockerfile must not take a secret: every build value ends in the pages" >&2
  exit 1
fi

# One port for the API in three places: where the site sends /api at build,
# where server pages call it, and where the API listens.
api_port="$(sed -nE 's/^[[:space:]]*API_PORT=([0-9]+) \\$/\1/p' "$dockerfile")"
if [[ -z "$api_port" ]]; then
  echo "Dockerfile must set API_PORT" >&2
  exit 1
fi
if ! grep -Eq "^ENV API_PROXY_TARGET=http://127\.0\.0\.1:${api_port} \\\\$" "$dockerfile" \
  || ! grep -Eq "^[[:space:]]*API_INTERNAL_URL=http://127\.0\.0\.1:${api_port}/api \\\\$" "$dockerfile"; then
  echo "API_PROXY_TARGET and API_INTERNAL_URL must use the port of API_PORT" >&2
  exit 1
fi
grep -Eq '^[[:space:]]*NEXT_PUBLIC_API_URL=/api \\$' "$dockerfile"
if grep -Fq 'NEXT_PUBLIC_DEV_AUTH' "$dockerfile" "$blueprint"; then
  echo "the deployed image must not know the development sign-in" >&2
  exit 1
fi
# The API sees every request come from the site, so it must trust that one address.
grep -Fxq '    TRUSTED_PROXIES=127.0.0.1/32' "$dockerfile"
grep -Fq "spawn('/app/ecommerce-api'" "$start_file"
grep -Fq 'output: "standalone"' "$next_config"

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
