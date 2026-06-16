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

export async function fetchOrg(): Promise<Org> {
  return jsonOrThrow(await fetch("/api/org"), "GET /api/org") as Promise<Org>;
}

export async function patchCategory(
  id: string,
  body: { name?: string; pos_x?: number; pos_y?: number }
): Promise<unknown> {
  return jsonOrThrow(
    await fetch(`/api/categories/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    "update category"
  );
}

export async function createEdge(source: string, target: string): Promise<unknown> {
  return jsonOrThrow(
    await fetch("/api/edges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, target }),
    }),
    "create edge"
  );
}

export async function deleteEdge(source: string, target: string): Promise<unknown> {
  const q = `source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`;
  return jsonOrThrow(await fetch(`/api/edges?${q}`, { method: "DELETE" }), "delete edge");
}
