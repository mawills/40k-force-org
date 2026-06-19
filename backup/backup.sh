#!/bin/sh
# Periodically snapshots the SQLite DB and uploads it to an rclone remote.
# Configured entirely via env vars (set in docker-compose). See ../BACKUP.md.
set -eu

DB="${DB_PATH:-/data/app.db}"
INTERVAL="${BACKUP_INTERVAL:-86400}"      # seconds between backups (default: daily)
RETENTION_DAYS="${RETENTION_DAYS:-30}"    # delete remote backups older than this
: "${RCLONE_REMOTE:?RCLONE_REMOTE must be set, e.g. gdrive:space-wolves-backups}"

backup_once() {
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  tmp="/tmp/app-${ts}.db"

  # `.backup` uses SQLite's online backup API: a consistent snapshot even while
  # the app is mid-write. (A plain file copy could capture a torn database.)
  echo "[backup] snapshotting ${DB}"
  sqlite3 "${DB}" ".backup '${tmp}'"

  # Don't ship a corrupt snapshot — verify before upload.
  if ! sqlite3 "${tmp}" 'PRAGMA integrity_check;' | grep -qx 'ok'; then
    echo "[backup] integrity_check FAILED; discarding ${tmp}"
    rm -f "${tmp}"
    return 1
  fi

  echo "[backup] uploading -> ${RCLONE_REMOTE}/app-${ts}.db"
  rclone copyto "${tmp}" "${RCLONE_REMOTE}/app-${ts}.db"
  rm -f "${tmp}"

  # Prune old snapshots so the remote doesn't grow without bound.
  echo "[backup] pruning remote backups older than ${RETENTION_DAYS}d"
  rclone delete --min-age "${RETENTION_DAYS}d" "${RCLONE_REMOTE}" || true

  echo "[backup] SUCCESS: app-${ts}.db backed up to ${RCLONE_REMOTE}"
}

echo "[backup] starting; interval=${INTERVAL}s remote=${RCLONE_REMOTE}"
while true; do
  backup_once || echo "[backup] cycle FAILED; will retry after ${INTERVAL}s"
  sleep "${INTERVAL}"
done
