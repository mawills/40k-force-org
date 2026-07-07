import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import type { Category, ModelData, UnitChild } from "./types";
import { formatModelId } from "./format";

export interface CategoryNodeData {
  category: Category;
  onSelectModel: (model: ModelData) => void;
  onSelectUnit: (unit: UnitChild) => void;
  onResize?: (id: string, width: number, height: number) => void;
  // False in the read-only static build — no API to persist a new size to.
  resizable?: boolean;
  [key: string]: unknown;
}

// A clickable model cell: name + id (+ optional type). Opens the model modal.
function ModelCell({
  model,
  onSelect,
}: {
  model: ModelData;
  onSelect: (model: ModelData) => void;
}) {
  return (
    <div
      className="cell model-cell nodrag"
      onClick={(e) => {
        e.stopPropagation();
        onSelect(model);
      }}
    >
      <div className="cell-name">{model.name}</div>
      {model.type && <div className="cell-type">{model.type}</div>}
      <div className="cell-id">{formatModelId(model.id)}</div>
    </div>
  );
}

// A unit is a container, like a mini-category: a header (name + type) that opens
// the unit modal, with its member models laid out as cells inside it.
function UnitBox({
  unit,
  onSelectModel,
  onSelectUnit,
}: {
  unit: UnitChild;
  onSelectModel: (model: ModelData) => void;
  onSelectUnit: (unit: UnitChild) => void;
}) {
  return (
    // Grow in proportion to model count so a unit with many models claims more
    // of the row than a small one, instead of an even 50:50 split.
    <div className="unit-box" style={{ flexGrow: unit.models.length }}>
      <div
        className="unit-header nodrag"
        onClick={(e) => {
          e.stopPropagation();
          onSelectUnit(unit);
        }}
      >
        <span className="unit-name">{unit.name}</span>
        <span className="unit-type">{unit.type}</span>
      </div>
      <div className="unit-models">
        {unit.models.map((m) => (
          <ModelCell key={m.id} model={m} onSelect={onSelectModel} />
        ))}
      </div>
    </div>
  );
}

// A category box: header + body. The body holds either model cells (model
// container) or unit boxes (unit container) — never a mix.
export default function CategoryNode({ data, selected }: NodeProps) {
  const { category, onSelectModel, onSelectUnit, onResize, resizable } =
    data as CategoryNodeData;
  const isUnitContainer = category.child_type === "unit";

  return (
    <div className={`category-node ${category.child_type}`}>
      {resizable !== false && (
        <NodeResizer
          minWidth={200}
          minHeight={90}
          isVisible={selected}
          onResizeEnd={(_e, p) =>
            onResize?.(category.id, Math.round(p.width), Math.round(p.height))
          }
        />
      )}
      <Handle type="target" position={Position.Top} />
      <div className="category-header">{category.name}</div>
      <div className={`category-body ${isUnitContainer ? "units" : "models"}`}>
        {category.children.length === 0 && <div className="cell empty">— empty —</div>}
        {category.children.map((child) =>
          child.kind === "unit" ? (
            <UnitBox
              key={`u-${child.id}`}
              unit={child}
              onSelectModel={onSelectModel}
              onSelectUnit={onSelectUnit}
            />
          ) : (
            <ModelCell key={`m-${child.id}`} model={child} onSelect={onSelectModel} />
          )
        )}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
