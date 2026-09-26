#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

if [[ -z "${FIREBASE_UID:-}" ]]; then
  echo "FIREBASE_UID is required" >&2
  echo "Usage: FIREBASE_UID=<uid> [EMAIL=<email>] [PHONE=<phone>] [NAME=<name>] backend/scripts/promote_super_admin.sh" >&2
  exit 1
fi

EMAIL="${EMAIL:-}"
PHONE="${PHONE:-}"
NAME="${NAME:-Super Admin}"

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 \
  -v firebase_uid="${FIREBASE_UID}" \
  -v email="${EMAIL}" \
  -v phone="${PHONE}" \
  -v name="${NAME}" <<'SQL'
INSERT INTO users (firebase_uid, email, phone, name, role)
VALUES (:'firebase_uid', NULLIF(:'email', ''), NULLIF(:'phone', ''), NULLIF(:'name', ''), 'super_admin')
ON CONFLICT (firebase_uid) DO UPDATE
SET
  email = COALESCE(EXCLUDED.email, users.email),
  phone = COALESCE(EXCLUDED.phone, users.phone),
  name = COALESCE(EXCLUDED.name, users.name),
  role = 'super_admin',
  updated_at = NOW()
RETURNING id, firebase_uid, email, phone, name, role;
SQL
