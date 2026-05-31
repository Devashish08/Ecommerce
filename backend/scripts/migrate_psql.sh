#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

echo "Applying migrations using psql..."
for file in $(ls -1 backend/migrations/*.sql | sort); do
  echo " - $file"
  psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "$file"
done

echo "Done."
