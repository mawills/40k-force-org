# Database backups

The SQLite database (`app.db`) lives in the `db-data` Docker volume. A small
**backup sidecar** (the `backup` service) takes a consistent snapshot on a
schedule and uploads it to **Google Drive** via [rclone](https://rclone.org/).

Google Drive's 15 GB free tier needs no credit card, and the snapshots are tiny.
(The S3-based continuous option, Litestream, was dropped because every free
object-storage provider — R2, B2 — now requires a card to activate.)

The sidecar is **opt-in** via the compose `backup` profile, so the normal
dev/prod stacks are unchanged until you enable it.

## How it works

Each cycle the sidecar:
1. runs `sqlite3 .backup` — SQLite's online backup API, a consistent snapshot
   even while the app is writing (a plain file copy could capture a torn DB);
2. runs `PRAGMA integrity_check` and refuses to upload a corrupt snapshot;
3. uploads it as `app-<UTC-timestamp>.db` to the Drive folder;
4. deletes remote backups older than `RETENTION_DAYS`.

## One-time setup

### 1. Create the rclone remote for Google Drive

rclone needs a one-time OAuth handshake (this is the fiddly part — it needs a
browser). Easiest on your Mac:

```bash
brew install rclone        # if you don't have it
rclone config
```

In the interactive prompts:
- `n` → new remote
- name it **`gdrive`** (must match `RCLONE_REMOTE` below)
- storage type: **`drive`** (Google Drive)
- leave `client_id` / `client_secret` blank (uses rclone's built-in)
- scope: `1` (full) or `3` (drive.file — only files rclone creates; sufficient)
- accept defaults; when asked to "use auto config", say **yes** — it opens a
  browser to authorize. Finish, then `q` to quit.

This writes `~/.config/rclone/rclone.conf`. Copy it into the repo (gitignored):

```bash
cp ~/.config/rclone/rclone.conf backup/rclone.conf
```

> `backup/rclone.conf` contains the OAuth token — it's gitignored, never commit it.

### 2. (Optional) tune settings

Defaults are daily backups, 30-day retention, folder `space-wolves-backups`. To
change any, `cp .env.example .env` and edit `RCLONE_REMOTE` / `BACKUP_INTERVAL` /
`RETENTION_DAYS`.

### 3. Start the backup sidecar

```bash
# dev stack
docker compose --profile backup up -d --build

# prod stack
docker compose -f docker-compose.prod.yml --profile backup up -d --build
```

Watch the first cycle land:

```bash
docker compose logs -f backup
# [backup] snapshotting /data/app.db
# [backup] uploading -> gdrive:space-wolves-backups/app-20260619T....db
```

## Verifying

Trigger an immediate backup (instead of waiting for the interval) and list what's
in Drive:

```bash
docker compose exec backup /usr/local/bin/backup.sh &   # or just check the folder:
docker compose exec backup rclone lsl gdrive:space-wolves-backups
```

You can also open the `space-wolves-backups` folder in Google Drive directly.

## Restoring

1. Pick a snapshot and pull it down:
   ```bash
   docker compose exec backup rclone lsl gdrive:space-wolves-backups
   docker compose exec backup rclone copyto \
     gdrive:space-wolves-backups/app-<timestamp>.db /tmp/restore.db
   ```
2. Stop the app so nothing writes during the swap:
   ```bash
   docker compose stop backend        # or `app` on the prod stack
   ```
3. Replace the live DB in the volume:
   ```bash
   docker compose run --rm backup sh -c \
     'rm -f /data/app.db /data/app.db-wal /data/app.db-shm && \
      rclone copyto gdrive:space-wolves-backups/app-<timestamp>.db /data/app.db'
   ```
4. Bring everything back up:
   ```bash
   docker compose --profile backup up -d
   ```

## Notes

- The sidecar mounts the DB volume to read it; it only ever reads `app.db` (the
  snapshot is written to `/tmp` inside the container).
- Backups are uploaded **only while the sidecar is running**. If you want them to
  continue when your machine is off, run the stack on an always-on host.
