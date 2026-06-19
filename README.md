# 40k Force Org Chart

A web viewer for a Warhammer 40k army organization chart. A
**Rust/Axum + SQLite** backend serves a nested org tree as JSON; a
**React + TypeScript + React Flow** frontend renders it as an interactive
node-graph.

The chart is built from three entity types plus the arrows between them:

- **Category** — a top-level box on the grid. Holds *either* models *or* units
  (homogeneous), and is connected to other categories by directed arrows.
- **Unit** — a named group of models inside a category.
- **Model** — the smallest element; an individual figure with a 4-digit id.

Clicking a model or unit opens a modal with its full details (lore, image,
type).

## Scope

The frontend is primarily a **read-only viewer for content**. Names, types,
lore, models, and images are edited **directly in the database**, not through
the UI. Layout editing — dragging/resizing category boxes and drawing or
deleting arrows — is done in the app and persisted via the API. A full entity
CRUD API exists on the backend to back a future dedicated editing UI.

The app exposes two routes:

- `/` — the viewer (read-only content, with layout editing).
- `/edit` — the editor surface.

## Prerequisites

- **[Docker](https://docs.docker.com/get-docker/)** with the Compose plugin
  (`docker compose`).

That's it. Everything builds and runs inside containers — there is **no need for
a local Rust or Node toolchain**. The Docker images supply `cargo`/`cargo-watch`
for the backend and `node`/`yarn` for the frontend.

## Getting started (development)

Bring up the hot-reloading dev stack:

```bash
docker compose up --build
```

This starts two services:

| Service  | URL                              | Notes                                    |
| -------- | -------------------------------- | ---------------------------------------- |
| Frontend | http://localhost:5173            | Vite dev server with HMR                 |
| Backend  | http://localhost:8080/api        | Axum API, hot-reloaded via `cargo-watch` |

Open **http://localhost:5173** in your browser. The Vite dev server proxies
`/api` to the backend, so the browser only ever talks to one origin (no CORS).

Source for both sides is bind-mounted, so saving a file reloads the relevant
service automatically. The SQLite database is created on first boot and persists
on the `db-data` named volume across restarts.

### Health check

```bash
curl http://localhost:8080/api/health
# {"status":"ok","db":true}
```

## Production

A single container where Axum serves both the JSON API and the pre-built React
bundle on port 8080:

```bash
docker compose -f docker-compose.prod.yml up --build
```

Then open **http://localhost:8080**.

## Common tasks

- **Type-check / build the frontend (authoritative compile check):**

  ```bash
  docker compose exec -T frontend yarn build
  ```

- **Check the backend compiles:**

  ```bash
  docker compose exec -T backend cargo check
  ```

There is no automated test suite; verification is manual — drive the API with
`curl` against the running dev stack and type-check the frontend with the build
command above.

## Inspecting / editing the SQLite data

All content is edited directly in the database. The DB lives in a Docker named
volume (not on the host filesystem under Docker Desktop), and the backend image
has no `sqlite3`, so use a one-off Alpine container. Write your SQL to a file
first (use single quotes for string literals — double quotes are SQL
identifiers and will error):

```bash
docker run --rm -v space-wolves-force-org_db-data:/data -v "$PWD/x.sql:/x.sql:ro" \
  alpine sh -c 'apk add --no-cache sqlite >/dev/null && sqlite3 /data/app.db < /x.sql'
```

## Backups

An **opt-in** `backup` sidecar periodically snapshots the SQLite database and
uploads it to **Google Drive** via [rclone](https://rclone.org/). Each cycle takes
a consistent online snapshot (`sqlite3 .backup`), verifies it with
`PRAGMA integrity_check`, uploads it as `app-<UTC-timestamp>.db`, prunes snapshots
older than the retention window, and logs a `SUCCESS` line. The sidecar lives
behind the compose `backup` profile, so the normal stacks are unchanged until you
enable it.

**One-time setup** (full details — including restore — in
**[BACKUP.md](BACKUP.md)**):

```bash
brew install rclone
rclone config                                   # new remote "gdrive", type "drive"
cp ~/.config/rclone/rclone.conf backup/rclone.conf   # gitignored; holds the OAuth token
```

**Run it** (add the profile to either stack):

```bash
docker compose --profile backup up -d --build               # dev
docker compose -f docker-compose.prod.yml --profile backup up -d --build   # prod
```

**Confirm it worked:**

```bash
docker compose logs backup        # look for: [backup] SUCCESS: app-...db backed up
docker compose exec backup rclone lsl gdrive:space-wolves-backups
```

Defaults are daily backups with 30-day retention; backups run only while the
sidecar is up (i.e. while the host is on).

## Configuration

Both stacks are configured via environment variables in the compose files:

| Variable           | Default                      | Purpose                                            |
| ------------------ | ---------------------------- | -------------------------------------------------- |
| `DATABASE_URL`     | `sqlite:///data/app.db?mode=rwc` | SQLite location; the file is created if missing.   |
| `RUST_LOG`         | `info`                       | Backend log level (tracing `EnvFilter`).           |
| `STATIC_DIR`       | `/app/static` (prod image)   | Directory of the built React bundle Axum serves.   |
| `VITE_API_TARGET`  | `http://backend:8080`        | Dev-only: where Vite proxies `/api`.               |
| `RCLONE_REMOTE`    | `gdrive:space-wolves-backups`| Backup sidecar: rclone `remote:path` destination.  |
| `BACKUP_INTERVAL`  | `86400`                      | Backup sidecar: seconds between backups.           |
| `RETENTION_DAYS`   | `30`                         | Backup sidecar: delete remote backups older than.  |

The `backup`-sidecar variables apply only when running with `--profile backup`;
override them via a `.env` file (see [`.env.example`](.env.example)).

## Project structure

```
backend/            Rust + Axum + sqlx API
  src/
    main.rs           pool setup, migrations, routes, AppState
    org.rs            GET /api/org — assembles the nested tree the frontend reads
    category.rs       \
    unit.rs            } granular CRUD with cross-table validation
    model.rs          /
    edge.rs           category→category arrows
    error.rs          friendly { "error": "..." } JSON
  migrations/         SQLite schema + DB-enforced invariants
frontend/           React + TypeScript + React Flow
  src/
    App.tsx           router: / (Viewer), /edit (Editor)
    Viewer.tsx        the read-only graph + layout editing
    Editor.tsx        editing surface
    CategoryNode.tsx  custom React Flow node
    Modal.tsx         model/unit detail modals
    api.ts            fetch client
    types.ts          TS mirror of the /api/org JSON contract
backup/             opt-in backup sidecar (sqlite + rclone)
  Dockerfile        Alpine image with sqlite3 + rclone
  backup.sh         snapshot -> integrity check -> upload -> prune loop
docker-compose.yml        dev stack (HMR + hot-reload)
docker-compose.prod.yml   single-container production stack
BACKUP.md                 backup setup + restore guide
```

## Data model & invariants

- **All ids are globally unique.** Model ids are user-assigned 4-digit integers
  (`0000`–`9999`), displayed zero-padded; category and unit ids are UUIDs (so
  they can never collide with model ids).
- **Categories are homogeneous** — a category holds *only* models or *only*
  units, gated by its `child_type` (`'model'` | `'unit'`).
- A **model has exactly one parent** — either a `'model'`-type category or a
  unit (enforced by a DB CHECK).
- **Edges** are directed category→category. Self-loops and duplicates are
  rejected; reverse pairs (A→B and B→A) are allowed; acyclicity is not enforced.
- Category `pos_x`/`pos_y` are pixel coordinates; the grid snaps to 20px.
  Optional `width`/`height` override auto-sizing once a box is drag-resized.

SQLite foreign keys are per-connection and off by default — they're enabled in
`main.rs` so the `ON DELETE CASCADE` wiring takes effect.

## API

One read endpoint hydrates the whole view; the rest are CRUD.

| Method   | Path                     | Purpose                                  |
| -------- | ------------------------ | ---------------------------------------- |
| `GET`    | `/api/health`            | Liveness + DB connectivity.              |
| `GET`    | `/api/org`               | The full nested tree + edges.            |
| `POST`   | `/api/categories`        | Create a category.                       |
| `PATCH`  | `/api/categories/:id`    | Update (incl. position/size).            |
| `DELETE` | `/api/categories/:id`    | Delete (cascades to children).           |
| `POST`   | `/api/units`             | Create a unit.                           |
| `PATCH`  | `/api/units/:id`         | Update a unit.                           |
| `DELETE` | `/api/units/:id`         | Delete a unit.                           |
| `POST`   | `/api/models`            | Create a model.                          |
| `PATCH`  | `/api/models/:id`        | Update a model.                          |
| `DELETE` | `/api/models/:id`        | Delete a model.                          |
| `POST`   | `/api/edges`             | Create a category→category arrow.        |
| `DELETE` | `/api/edges`             | Delete an arrow.                         |
