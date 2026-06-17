// Mirrors the JSON contract served by GET /api/org (see docs/PLAN.md).

export interface Position {
  x: number;
  y: number;
}

export interface ModelData {
  id: number;
  name: string;
  type: string | null;
  lore: string | null;
  image_url: string | null;
}

export interface ModelChild extends ModelData {
  kind: "model";
}

export interface UnitChild {
  kind: "unit";
  id: string;
  name: string;
  type: string;
  image_url: string | null;
  lore: string | null;
  models: ModelData[];
}

export type Child = ModelChild | UnitChild;

export interface Category {
  id: string;
  name: string;
  child_type: "model" | "unit";
  position: Position;
  width: number | null;
  height: number | null;
  children: Child[];
}

export interface OrgEdge {
  source: string;
  target: string;
}

export interface Org {
  categories: Category[];
  edges: OrgEdge[];
}
