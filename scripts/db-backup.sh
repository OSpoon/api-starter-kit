#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${BACKEND_ENV_FILE:-$ROOT_DIR/apps/backend/.env}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups/postgres}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: backend env file not found at $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

: "${DB_USER:?DB_USER must be set in $ENV_FILE}"
: "${DB_DATABASE:?DB_DATABASE must be set in $ENV_FILE}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUTPUT_FILE="$BACKUP_DIR/${DB_DATABASE}_${TIMESTAMP}.dump"
TMP_FILE="${OUTPUT_FILE}.tmp"

trap 'rm -f "$TMP_FILE"' EXIT

echo "Backing up PostgreSQL database '$DB_DATABASE' to $OUTPUT_FILE ..."
docker compose --project-directory "$ROOT_DIR" -f "$ROOT_DIR/docker/docker-compose.yml" \
  exec -T postgres \
  pg_dump -U "$DB_USER" -d "$DB_DATABASE" --format=custom --compress=6 --no-owner --no-privileges \
  > "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  echo "Error: backup file is empty." >&2
  exit 1
fi

mv "$TMP_FILE" "$OUTPUT_FILE"
chmod 600 "$OUTPUT_FILE"
trap - EXIT

echo "Backup completed: $OUTPUT_FILE ($(du -h "$OUTPUT_FILE" | awk '{print $1}'))"

if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && [[ "$RETENTION_DAYS" -gt 0 ]]; then
  find "$BACKUP_DIR" -type f -name "${DB_DATABASE}_*.dump" -mtime "+$RETENTION_DAYS" -delete
  echo "Pruned backups older than ${RETENTION_DAYS} days in $BACKUP_DIR."
fi
