# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A web viewer for a Warhammer 40k army organization chart (Space Wolves). A
**Rust/Axum + SQLite** backend serves a nested org tree as JSON; a
**React + TypeScript + React Flow** frontend renders it as a node-graph.

**Scope (important):** the frontend is a **read-only viewer for content**.
Names, types, lore, models, and images are edited **directly in the backend/DB**,
not through the UI. The UI only allows **visual layout editing** — dragging
categories (persists position) and drawing/deleting arrows (edges). The full
entity CRUD API is implemented but **not wired into the viewer**; it exists to
back a possible future dedicated editing UI. Do not add content-editing forms to
the frontend unless asked.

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
  `docker compose exec -T frontend yarn build` (runs `tsc -b && vite build`)
- **Check the backend:** `docker compose exec -T backend cargo check`
- **Production (single container, Axum serves the built React bundle + API on
  :8080):** `docker compose -f docker-compose.prod.yml up --build`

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

## Architecture

### Backend (`backend/`, Axum + sqlx + SQLite)

- `main.rs` — builds the SQLite pool (`create_if_missing`, `foreign_keys=ON`),
  runs `sqlx::migrate!`, runs the seed, mounts routes, holds `AppState { db }`.
- `migrations/0001_init.sql` — the schema and the invariants that are enforced
  *in the database* (see below).
- `org.rs` — `GET /api/org`: fetches the four tables flat, then assembles the
  nested tree (categories → units → models) + edges in memory. This is the only
  read endpoint the frontend uses; one call hydrates the whole view.
- `category.rs` / `unit.rs` / `model.rs` / `edge.rs` — granular CRUD with
  validation that the DB CHECKs can't express cross-table (e.g. a model's parent
  category must be `child_type='model'`). Friendly `{ "error": "..." }` JSON via
  `error.rs::AppError`.
- `seed.rs` — loads a small representative fixture **only when the DB is empty**
  (idempotent: skips if any category exists).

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

- `App.tsx` — fetches `/api/org`, maps categories → React Flow nodes and edges →
  arrowed connectors. Owns layout editing: `onNodeDragStop` → `PATCH` position;
  `onConnect`/`onEdgesDelete` → `POST`/`DELETE` edges. Errors surface as a toast.
- `CategoryNode.tsx` — custom node. A category renders its children as either
  model cells (model container) or **unit boxes** (unit container); a unit box is
  a mini-container with a clickable header (opens unit modal) and its model cells
  inside. Clicking a model cell opens the model modal.
- `Modal.tsx`, `types.ts`, `api.ts` — view modals, the TS mirror of the
  `/api/org` JSON contract, and the fetch client.

### Layout / coordinate model

`position` is stored as **pixel coordinates** and used directly (no scaling).
React Flow `snapToGrid` and the `<Background>` grid share the **same 20px
spacing** (`GRID` in `App.tsx`) so snapping lines up with the visible dots. Keep
seed/DB positions as multiples of 20.

### Images

`image_url` is a real `https://` URL (e.g. Google Drive), used directly as
`<img src>`. There is no upload/file-serving path.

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
  name); in prod Axum serves the static bundle itself, so there is no CORS.
