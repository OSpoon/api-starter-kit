#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${BACKEND_ENV_FILE:-$ROOT_DIR/apps/backend/.env}"
AUTO_CONFIRM=false
BACKUP_FILE=""

for arg in "$@"; do
  case "$arg" in
    --yes|-y)
      AUTO_CONFIRM=true
      ;;
    *)
      if [[ -z "$BACKUP_FILE" ]]; then
        BACKUP_FILE="$arg"
      else
        echo "Usage: $0 [--yes] <path-to-backup.dump>" >&2
        exit 1
      fi
      ;;
  esac
done

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: $0 [--yes] <path-to-backup.dump>" >&2
  echo "Error: backup file not found: ${BACKUP_FILE:-<empty>}" >&2
  exit 1
fi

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

if [[ "$AUTO_CONFIRM" != "true" ]]; then
  echo "WARNING: This will overwrite database '$DB_DATABASE' with '$BACKUP_FILE'."
  read -r -p "Type the database name ('$DB_DATABASE') to continue: " confirm
  if [[ "$confirm" != "$DB_DATABASE" ]]; then
    echo "Aborted."
    exit 1
  fi
fi

echo "Restoring '$BACKUP_FILE' into database '$DB_DATABASE' ..."
docker compose --project-directory "$ROOT_DIR" -f "$ROOT_DIR/docker/docker-compose.yml" \
  exec -T postgres \
  pg_restore -U "$DB_USER" -d "$DB_DATABASE" --clean --if-exists --no-owner --no-privileges --exit-on-error \
  < "$BACKUP_FILE"

echo "Restore completed successfully."
