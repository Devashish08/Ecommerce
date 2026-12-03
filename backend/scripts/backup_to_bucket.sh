#!/usr/bin/env bash
# Takes one database copy with backup_postgres.sh and stores it in a Cloud
# Storage bucket. It is made for a Cloud Run job: the access token comes from
# the job's own service account, so no key file exists.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

if [[ -z "${BACKUP_BUCKET:-}" ]]; then
  echo "BACKUP_BUCKET is required" >&2
  exit 1
fi

if [[ ! "${BACKUP_BUCKET}" =~ ^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$ ]]; then
  echo "BACKUP_BUCKET must be a bucket name, without gs:// and without a path" >&2
  exit 1
fi

for binary in curl jq; do
  if ! command -v "$binary" >/dev/null 2>&1; then
    echo "${binary} is required" >&2
    exit 1
  fi
done

umask 077
work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

backup_result="$(BACKUP_DIR="${work_dir}/dump" "${SCRIPT_DIR}/backup_postgres.sh")"
backup_file="$(jq -er '.file' <<<"$backup_result")"
local_size="$(wc -c <"$backup_file" | tr -d '[:space:]')"

if [[ "$local_size" -eq 0 ]]; then
  echo "the database copy is empty" >&2
  exit 1
fi

token="$(
  curl --fail --silent --show-error --max-time 10 \
    --header 'Metadata-Flavor: Google' \
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token' \
    | jq -er '.access_token'
)"

# The token goes to curl in a file, so that it is in no command line.
header_file="${work_dir}/authorization"
printf 'Authorization: Bearer %s\n' "$token" >"$header_file"
unset token

object_name="ecommerce/$(basename "$backup_file")"
encoded_name="$(jq -rn --arg name "$object_name" '$name | @uri')"

upload_result="$(
  curl --fail --silent --show-error --max-time 600 \
    --request POST \
    --header "@${header_file}" \
    --header 'Content-Type: application/octet-stream' \
    --data-binary "@${backup_file}" \
    "https://storage.googleapis.com/upload/storage/v1/b/${BACKUP_BUCKET}/o?uploadType=media&name=${encoded_name}"
)"

stored_size="$(jq -er '.size' <<<"$upload_result")"
if [[ "$stored_size" != "$local_size" ]]; then
  echo "the bucket holds ${stored_size} bytes, the copy has ${local_size} bytes" >&2
  exit 1
fi

printf '{"event":"postgres_backup_stored","bucket":"%s","object":"%s","bytes":%s}\n' \
  "$BACKUP_BUCKET" "$object_name" "$local_size"
