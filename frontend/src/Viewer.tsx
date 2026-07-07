import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { createEdge, deleteEdge, fetchOrg, patchCategory } from "./api";
import type { ModelData, Org, UnitChild } from "./types";
import CategoryNode from "./CategoryNode";
import Modal from "./Modal";
import { formatModelId } from "./format";

// Stored positions are pixel coordinates. The snap grid and the visual
// background grid share this spacing so snapping lines up with the dots.
const GRID = 20;

const nodeTypes = { category: CategoryNode };
// Brass connectors to match the gilt node frames (CSS can't reliably colour the
// SVG arrowhead marker, so set it here alongside the stroke).
const BRASS = "#b8924a";
const edgeOptions = {
  markerEnd: { type: MarkerType.ArrowClosed, color: BRASS },
  style: { stroke: BRASS, strokeWidth: 2 },
};

// Categories have a definite width so their children flow/wrap to fit the box
// (React Flow nodes otherwise shrink-to-fit, which lays children out in one row).
const DEFAULT_WIDTH = 240;

// The static build has no backend to persist to, so layout editing (drag to
// reposition, draw/delete arrows) and the link to the content editor are
// stripped: the public site is view-only.
const STATIC = import.meta.env.VITE_STATIC;

type Selection =
  | { kind: "model"; model: ModelData }
  | { kind: "unit"; unit: UnitChild };

type NodeHandlers = {
  onSelectModel: (model: ModelData) => void;
  onSelectUnit: (unit: UnitChild) => void;
  onResize: (id: string, width: number, height: number) => void;
};

function buildNodes(org: Org, handlers: NodeHandlers): Node[] {
  return org.categories.map((c) => ({
    id: c.id,
    type: "category",
    position: { x: c.position.x, y: c.position.y },
    // Resize handles persist via the API, so only offer them in the dev build.
    data: { category: c, ...handlers, resizable: !STATIC },
    // Definite width (default until drag-resized) so children flow to fit;
    // height stays auto until the box is resized.
    style: {
      width: c.width ?? DEFAULT_WIDTH,
      ...(c.height != null ? { height: c.height } : {}),
    },
  }));
}

function buildEdges(org: Org): Edge[] {
  return org.edges.map((e) => ({
    id: `${e.source}->${e.target}`,
    source: e.source,
    target: e.target,
    ...edgeOptions,
  }));
}

export default function Viewer() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSelectModel = useCallback(
    (model: ModelData) => setSelected({ kind: "model", model }),
    []
  );
  const onSelectUnit = useCallback(
    (unit: UnitChild) => setSelected({ kind: "unit", unit }),
    []
  );

  // Apply the new size locally and persist it.
  const onResize = useCallback(
    (id: string, width: number, height: number) => {
      setNodes((ns) =>
        ns.map((n) => (n.id === id ? { ...n, style: { ...n.style, width, height } } : n))
      );
      patchCategory(id, { width, height }).catch((e) => setError(String(e)));
    },
    [setNodes]
  );

  const loadOrg = useCallback(async () => {
    try {
      const org = await fetchOrg();
      setNodes(buildNodes(org, { onSelectModel, onSelectUnit, onResize }));
      setEdges(buildEdges(org));
    } catch (e) {
      setError(String(e));
    }
  }, [onSelectModel, onSelectUnit, onResize, setNodes, setEdges]);

  useEffect(() => {
    loadOrg();
  }, [loadOrg]);

  // snapToGrid keeps the node aligned to the grid during the drag; on drop we
  // just persist the final (already-snapped) pixel position.
  const onNodeDragStop = useCallback((_event: unknown, node: Node) => {
    patchCategory(node.id, {
      pos_x: Math.round(node.position.x),
      pos_y: Math.round(node.position.y),
    }).catch((e) => setError(String(e)));
  }, []);

  const onConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      createEdge(conn.source, conn.target)
        .then(() =>
          setEdges((es) =>
            addEdge(
              { ...conn, id: `${conn.source}->${conn.target}`, ...edgeOptions },
              es
            )
          )
        )
        .catch((e) => setError(String(e)));
    },
    [setEdges]
  );

  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    deleted.forEach((e) =>
      deleteEdge(e.source, e.target).catch((err) => setError(String(err)))
    );
  }, []);

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      {!STATIC && (
        <Link className="nav-link" to="/edit">
          Edit data →
        </Link>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={STATIC ? undefined : onNodeDragStop}
        onConnect={STATIC ? undefined : onConnect}
        onEdgesDelete={STATIC ? undefined : onEdgesDelete}
        nodesDraggable={!STATIC}
        nodesConnectable={!STATIC}
        // Nodes stay selectable even when static: React Flow gives a node
        // `pointer-events: none` when it is neither selectable nor draggable nor
        // connectable, which swallows the cells' click-to-open-modal (and leaves
        // the pane's grab cursor showing everywhere). The resize handles are
        // disabled per-node instead (see `resizable`).
        deleteKeyCode={STATIC ? null : undefined}
        nodeTypes={nodeTypes}
        fitView
        snapToGrid
        snapGrid={[GRID, GRID]}
        minZoom={0.2}
      >
        <Background gap={GRID} />
        <Controls />
      </ReactFlow>

      {error && (
        <div className="error-toast" onClick={() => setError(null)}>
          {error}
        </div>
      )}

      {selected?.kind === "model" && (
        <Modal
          title={selected.model.name}
          subtitle={`${formatModelId(selected.model.id)}${selected.model.type ? ` · ${selected.model.type}` : ""}`}
          onClose={() => setSelected(null)}
        >
          {selected.model.image_url ? (
            <img className="modal-image" src={selected.model.image_url} alt={selected.model.name} />
          ) : (
            <div className="modal-noimage">No image</div>
          )}
          <p className="modal-lore">{selected.model.lore ?? "No lore recorded."}</p>
        </Modal>
      )}

      {selected?.kind === "unit" && (
        <Modal
          title={selected.unit.name}
          subtitle={selected.unit.type}
          onClose={() => setSelected(null)}
        >
          {selected.unit.image_url ? (
            <img className="modal-image" src={selected.unit.image_url} alt={selected.unit.name} />
          ) : (
            <div className="modal-noimage">No image</div>
          )}
          <p className="modal-lore">{selected.unit.lore ?? "No lore recorded."}</p>
        </Modal>
      )}
    </div>
  );
}
