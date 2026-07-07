# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A web viewer for a Warhammer 40k army organization chart (Space Wolves). A
**Rust/Axum + SQLite** backend serves a nested org tree as JSON; a
**React + TypeScript + React Flow** frontend renders it as a node-graph.

**How it ships (important):** the public site is a **read-only static build**
hosted on **GitHub Pages** — no backend, no DB. It fetches a baked
`frontend/public/org.json` (a snapshot of `GET /api/org`) instead of the live
API. The **Rust/SQLite backend is a local-only authoring tool**: run it with
`docker compose up`, edit content + layout, then `make export` to refresh
`org.json` and push. See **Deploying** below.

The static build is gated by the **`VITE_STATIC`** env var. When set it: reads
`org.json` instead of `/api/org`, drops the `/edit` route + "Edit data →"
link, disables the Viewer's layout editing (drag/arrows), and uses the Pages
project-subpath base. When unset (dev) the full API-backed app runs.

**Scope:** content lives in the DB and is authored locally — via the `/edit`
CRUD editor (dev only) and the Viewer's **visual layout editing** (dragging
categories persists position; drawing/deleting arrows persists edges). Both
persist through the API, so they only work in the dev build, never on the shipped
static site.

## Commands

Everything runs in Docker — there is **no assumption of a local Rust/npm
toolchain** (the dev machine has `node` + `yarn` but no `cargo`/`npm`). Docker is
the build environment.

- **Dev stack:** `docker compose up --build`
  - Frontend (Vite HMR): http://localhost:5173 — proxies `/api` → backend
  - Backend API (cargo-watch hot-reload): http://localhost:8080/api
  - Source is bind-mounted; both sides reload on save. SQLite persists on the
    `db-data` named volume.
- **Type-check / build the frontend (authoritative compile check):**
  `docker compose exec -T frontend yarn build` (runs `tsc -b && vite build`).
  To exercise the shipped static build, add `-e VITE_STATIC=1`.
- **Check the backend:** `docker compose exec -T backend cargo check`
- **Export data for the static site:** `make export` — dumps the running
  backend's `GET /api/org` to `frontend/public/org.json` (pretty-printed).
- **Deploy:** push to `main`; the `Deploy to GitHub Pages` Action builds with
  `VITE_STATIC=1` and publishes. See **Deploying** below.

There is **no automated test suite.** Verification during the build was manual:
drive the API with `curl`/small Python scripts against the running dev stack, and
type-check the frontend with `yarn build`. Prefer running the real app over
writing throwaway unit tests.

### Inspecting / editing the SQLite data

The DB lives in a Docker named volume (not on the host filesystem under Docker
Desktop), and the backend image has no `sqlite3`. Use a one-off container:

```bash
# write SQL to a file (single-quote string literals — double quotes are
# treated as SQL identifiers and will error), then:
docker run --rm -v space-wolves-force-org_db-data:/data -v "$PWD/x.sql:/x.sql:ro" \
  alpine sh -c 'apk add --no-cache sqlite >/dev/null && sqlite3 /data/app.db < /x.sql'
```

## Deploying (static site → GitHub Pages)

The public site is a read-only static bundle; its data is committed as
`frontend/public/org.json`. The update loop:

1. `docker compose up` — the local backend + `/edit` editor + draggable Viewer.
2. Author content (via `/edit`) and layout (drag categories, draw/delete
   arrows). Everything persists to the local SQLite as normal.
3. `make export` — refreshes `frontend/public/org.json` from `GET /api/org`.
4. Commit (`org.json` included) and push to `main`. The GitHub Action
   (`.github/workflows/deploy.yml`) builds with `VITE_STATIC=1` and publishes to
   Pages at `https://<user>.github.io/space-wolves-force-org/`.

One-time setup: repo Settings → Pages → Source = "GitHub Actions". The Vite
`base` (`/space-wolves-force-org/`) and the router `basename` derive from that
subpath — change both if the repo is renamed or a custom domain is added.

**`org.json` is public** — anyone with the URL can read all names/lore/image
URLs. That's fine for this share-with-friends site (the images repo is already
public), but don't put anything private in the DB.

## Architecture

### Backend (`backend/`, Axum + sqlx + SQLite)

- `main.rs` — builds the SQLite pool (`create_if_missing`, `foreign_keys=ON`),
  runs `sqlx::migrate!`, mounts routes, holds `AppState { db }`.
- `migrations/0001_init.sql` — the schema and the invariants that are enforced
  *in the database* (see below).
- `org.rs` — `GET /api/org`: fetches the four tables flat, then assembles the
  nested tree (categories → units → models) + edges in memory. This is the only
  read endpoint the frontend uses; one call hydrates the whole view.
- `category.rs` / `unit.rs` / `model.rs` / `edge.rs` — granular CRUD with
  validation that the DB CHECKs can't express cross-table (e.g. a model's parent
  category must be `child_type='model'`). Friendly `{ "error": "..." }` JSON via
  `error.rs::AppError`.

### Data model & invariants

Three entity types plus edges. **All ids are globally unique.** Model ids are
**user-assigned 4-digit integers (0000–9999)**, displayed zero-padded;
category/unit ids are **UUIDs** (so they can never collide with model ids).

- **category** (UUID): `child_type` is `'model'` or `'unit'` and is
  **homogeneous** — a category holds *only* models or *only* units, never both.
  `pos_x`/`pos_y` are **pixel coordinates** (see layout below).
- **unit** (UUID): belongs to a `'unit'`-type category. A unit is a *container*
  of models; business rule: a unit should always contain ≥1 model.
- **model** (4-digit int): has **exactly one** parent — either a `'model'`-type
  category *or* a unit (enforced by a DB CHECK).
- **edge**: directed category→category. Self-loops and duplicates are rejected;
  reverse pairs (A→B and B→A) are allowed; acyclicity is **not** enforced.
  `arrow_to`/`arrow_from` from the original spec are **derived** from this table,
  never stored.

### Frontend (`frontend/src/`, React + React Flow)

- `App.tsx` — router only: `/` → `Viewer`, `/edit` → `Editor` (the latter
  registered only in the non-static build). `basename` comes from `BASE_URL`.
- `Viewer.tsx` — fetches the org (`org.json` when static, else `/api/org`), maps
  categories → React Flow nodes and edges → arrowed connectors. Owns layout
  editing (dev only): `onNodeDragStop` → `PATCH` position; `onConnect`/
  `onEdgesDelete` → `POST`/`DELETE` edges. Under `VITE_STATIC` these handlers and
  dragging/connecting are disabled. Errors surface as a toast.
- `Editor.tsx` — the dev-only content CRUD UI at `/edit`.
- `CategoryNode.tsx` — custom node. A category renders its children as either
  model cells (model container) or **unit boxes** (unit container); a unit box is
  a mini-container with a clickable header (opens unit modal) and its model cells
  inside. Clicking a model cell opens the model modal.
- `Modal.tsx`, `types.ts`, `api.ts` — view modals, the TS mirror of the
  `/api/org` JSON contract, and the fetch client.

### Layout / coordinate model

`position` is stored as **pixel coordinates** and used directly (no scaling).
React Flow `snapToGrid` and the `<Background>` grid share the **same 20px
spacing** (`GRID` in `Viewer.tsx`) so snapping lines up with the visible dots. Keep
DB positions as multiples of 20.

### Images

`image_url` is a real `https://` URL, used directly as `<img src>`. There is no
upload/file-serving path in the app.

**Hosting convention:** images live in a **separate GitHub repo**
(`mawills/space-wolves-images`) and are served via the **jsDelivr CDN** (free,
no egress fees, no infra). Layout in that repo:

```
models/   # model photos, named by 4-digit model id, e.g. 0042.jpg
units/    # optional, for unit-level imagery
```

URL pattern to store in `image_url`:

```
https://cdn.jsdelivr.net/gh/mawills/space-wolves-images@main/models/0042.jpg
```

Notes:
- `@main` pins to the branch. jsDelivr caches branch URLs, so **treat filenames
  as immutable** — never overwrite an image in place; add a new file with a new
  name (or use a tag/commit ref) when you need a different picture. This avoids
  stale-cache surprises.
- The images repo is a complete, version-controlled backup of the imagery; the
  app's DB backup only stores the URLs, not the bytes.

## Gotchas

- **Rust base image must be recent.** Dependencies (`icu`/`idna`, and
  `cargo-watch`) require `rustc ≥ 1.86` / `edition2024`. The Dockerfiles pin
  `rust:slim-bookworm` (latest stable); `cargo install cargo-watch --locked`.
- **React Flow eats clicks on draggable nodes.** Interactive elements inside a
  node need the `nodrag` class, or the node-drag handler swallows the click (the
  symptom is a grab/hand cursor instead of a pointer). All clickable cells/headers
  carry `nodrag`.
- **SQLite foreign keys are per-connection** and off by default — enabled via the
  connect options in `main.rs`. Cascades (`ON DELETE CASCADE`) rely on this.
- The dev Vite proxy points `/api` at `http://backend:8080` (the compose service
  name), so the dev app is same-origin (no CORS). The shipped static build has no
  API at all — it reads the baked `org.json`.
- **`snapToGrid`/`GRID` live in `Viewer.tsx`, not `App.tsx`** (older docs said
  `App.tsx`). Keep DB positions as multiples of 20 to line up with the grid dots.
