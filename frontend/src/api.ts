import type { Org } from "./types";

async function jsonOrThrow(res: Response, what: string): Promise<unknown> {
  if (!res.ok) {
    let msg = `${what} failed (${res.status})`;
    try {
      const body = await res.json();
      if (body && typeof body.error === "string") msg = body.error;
    } catch {
      // non-JSON error body; keep the status message
    }
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

type Body = Record<string, unknown>;

async function send(method: string, path: string, body?: Body): Promise<unknown> {
  return jsonOrThrow(
    await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }),
    `${method} ${path}`
  );
}

// In the static build there is no API: the org tree is baked into a file that
// ships with the bundle (see `make export`). BASE_URL keeps it working under the
// GitHub Pages project subpath. Otherwise talk to the live backend.
export async function fetchOrg(): Promise<Org> {
  const url = import.meta.env.VITE_STATIC
    ? `${import.meta.env.BASE_URL}org.json`
    : "/api/org";
  return jsonOrThrow(await fetch(url), `GET ${url}`) as Promise<Org>;
}

// Categories
export const createCategory = (b: Body) => send("POST", "/api/categories", b);
export const updateCategory = (id: string, b: Body) =>
  send("PATCH", `/api/categories/${id}`, b);
export const deleteCategory = (id: string) => send("DELETE", `/api/categories/${id}`);

// Units
export const createUnit = (b: Body) => send("POST", "/api/units", b);
export const updateUnit = (id: string, b: Body) => send("PATCH", `/api/units/${id}`, b);
export const deleteUnit = (id: string) => send("DELETE", `/api/units/${id}`);

// Models
export const createModel = (b: Body) => send("POST", "/api/models", b);
export const updateModel = (id: number, b: Body) =>
  send("PATCH", `/api/models/${id}`, b);
export const deleteModel = (id: number) => send("DELETE", `/api/models/${id}`);

// Edges
export const createEdge = (source: string, target: string) =>
  send("POST", "/api/edges", { source, target });
export const deleteEdge = (source: string, target: string) => {
  const q = `source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`;
  return send("DELETE", `/api/edges?${q}`);
};

// Convenience used by the viewer's drag-to-reposition.
export const patchCategory = (
  id: string,
  body: { name?: string; pos_x?: number; pos_y?: number; width?: number; height?: number }
) => updateCategory(id, body);
