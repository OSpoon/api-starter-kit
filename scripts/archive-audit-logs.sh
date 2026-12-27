#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 1 || ! $1 =~ ^[1-9][0-9]{3}-(0[1-9]|1[0-2])$ ]]; then
  echo "Usage: $0 YYYY-MM" >&2
  exit 2
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
dir="$root/backups/audit"
mkdir -p "$dir"
output="$dir/$1.csv.gz"
tmp="$(mktemp "$dir/.archive.XXXXXXXX")"
trap 'rm -f "$tmp"' EXIT

docker compose --project-directory "$root" -f "$root/docker/docker-compose.yml" \
  exec -T postgres sh -c 'exec psql -X -q -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_DATABASE"' <<SQL | gzip -c > "$tmp"
SET TIME ZONE 'UTC';
COPY (
  SELECT * FROM audit_logs
  WHERE created_at >= DATE '$1-01'
    AND created_at < DATE '$1-01' + INTERVAL '1 month'
  ORDER BY created_at, id
) TO STDOUT WITH (FORMAT csv, HEADER true);
SQL

gzip -t "$tmp"
ln "$tmp" "$output"
echo "$output"
