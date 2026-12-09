#!/bin/sh
# Run from the repository root with GNU coreutils and Docker Compose v2.
set -eu
umask 077

if [ "$#" -ne 1 ] || [ ! -d "$1" ]; then
  echo "Usage: sh scripts/backup-production.sh /existing/private/backup-directory" >&2
  exit 2
fi

APP_ENV_FILE=${APP_ENV_FILE:-.env.production}
export APP_ENV_FILE
compose() {
  docker compose --env-file "$APP_ENV_FILE" -f docker-compose.yml -f docker-compose.production.yml "$@"
}

destination=$(cd "$1" && pwd)
exec 9>"$destination/.teamboard-backup.lock"
flock -n 9 || { echo "A TeamBoard backup is already running." >&2; exit 1; }
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
archive=$(mktemp -d "$destination/.teamboard-$timestamp.XXXXXX")
restart_services() {
  status=$?
  trap - EXIT
  if ! compose start backend worker beat frontend gateway; then status=1; fi
  exit "$status"
}

# Freeze uploads and DB writes together. Keep the data services online.
trap restart_services EXIT
compose stop gateway frontend beat worker backend
compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$archive/postgres.dump"
compose exec -T db pg_restore --list < "$archive/postgres.dump" > /dev/null
compose run --rm --no-deps -T --entrypoint tar backend -C /app -czf - \
  media private_attachments private_chat_attachments > "$archive/uploads.tar.gz"
tar -tzf "$archive/uploads.tar.gz" > /dev/null
(cd "$archive" && sha256sum postgres.dump uploads.tar.gz > SHA256SUMS)
mv "$archive" "$destination/teamboard-$timestamp"
printf '%s\n' "$destination/teamboard-$timestamp"
