import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import * as api from "./api";
import type { Category, ModelChild, ModelData, Org, OrgEdge, UnitChild } from "./types";
import Modal from "./Modal";
import { formatModelId } from "./format";

// What the form modal is currently editing/creating.
type FormState =
  | { kind: "category-create" }
  | { kind: "category-edit"; category: Category }
  | { kind: "unit-create"; categoryId: string }
  | { kind: "unit-edit"; unit: UnitChild }
  | { kind: "model-create"; parent: { category_id: string } | { unit_id: string } }
  | { kind: "model-edit"; model: ModelData }
  | { kind: "edge-create" };

const TITLES: Record<FormState["kind"], string> = {
  "category-create": "New category",
  "category-edit": "Edit category",
  "unit-create": "New unit (with its first model)",
  "unit-edit": "Edit unit",
  "model-create": "New model",
  "model-edit": "Edit model",
  "edge-create": "New arrow",
};

export default function Editor() {
  const [org, setOrg] = useState<Org | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);

  const reload = async () => {
    try {
      setOrg(await api.fetchOrg());
    } catch (e) {
      setError(String(e));
    }
  };
  useEffect(() => {
    reload();
  }, []);

  // Run a mutation, then refresh; surface any error.
  const run = (fn: () => Promise<unknown>) =>
    fn()
      .then(reload)
      .catch((e) => setError(String(e)));

  const deleteCategory = (c: Category) => {
    if (confirm(`Delete category "${c.name}" and everything inside it?`))
      run(() => api.deleteCategory(c.id));
  };
  const deleteUnit = (u: UnitChild) => {
    if (confirm(`Delete unit "${u.name}" and its models?`)) run(() => api.deleteUnit(u.id));
  };
  const deleteModel = (m: ModelData, unit?: UnitChild) => {
    if (unit && unit.models.length <= 1) {
      setError(`A unit must keep at least one model — can't delete the last model of "${unit.name}".`);
      return;
    }
    if (confirm(`Delete model "${m.name}" (#${m.id})?`)) run(() => api.deleteModel(m.id));
  };
  const deleteEdge = (e: OrgEdge) => {
    if (confirm("Delete this arrow?")) run(() => api.deleteEdge(e.source, e.target));
  };

  // Persist a new model order within a container: sort_order = index.
  const reorderModels = (orderedIds: number[]) =>
    run(() => Promise.all(orderedIds.map((id, i) => api.updateModel(id, { sort_order: i }))));

  // Persist a new unit order within a category: sort_order = index.
  const reorderUnits = (orderedIds: string[]) =>
    run(() => Promise.all(orderedIds.map((id, i) => api.updateUnit(id, { sort_order: i }))));

  const addChild = (c: Category) =>
    setForm(
      c.child_type === "unit"
        ? { kind: "unit-create", categoryId: c.id }
        : { kind: "model-create", parent: { category_id: c.id } }
    );

  return (
    <div className="editor">
      <header className="editor-bar">
        <Link className="nav-link inline" to="/">
          ← Back to chart
        </Link>
        <h1>Edit army data</h1>
        <div className="bar-actions">
          <button onClick={() => setForm({ kind: "edge-create" })}>+ Arrow</button>
          <button onClick={() => setForm({ kind: "category-create" })}>+ Category</button>
        </div>
      </header>

      {error && (
        <div className="error-toast" onClick={() => setError(null)}>
          {error}
        </div>
      )}

      {!org ? (
        <p style={{ padding: 24 }}>Loading…</p>
      ) : (
        <div className="editor-body">
          {org.categories.map((c) => (
            <div className="card category-card" key={c.id}>
              <div className="card-head">
                <div>
                  <strong>{c.name}</strong>
                  <span className="tag">{c.child_type}</span>
                  <span className="muted">
                    {" "}
                    ({c.position.x}, {c.position.y})
                  </span>
                </div>
                <div className="actions">
                  <button onClick={() => setForm({ kind: "category-edit", category: c })}>
                    Edit
                  </button>
                  <button className="danger" onClick={() => deleteCategory(c)}>
                    Delete
                  </button>
                </div>
              </div>

              <div className="card-body">
                {c.child_type === "model" ? (
                  <>
                    <ModelList
                      models={c.children.filter(
                        (ch): ch is ModelChild => ch.kind === "model"
                      )}
                      onReorder={reorderModels}
                      onEdit={(m) => setForm({ kind: "model-edit", model: m })}
                      onDelete={(m) => deleteModel(m)}
                    />
                    <button className="add" onClick={() => addChild(c)}>
                      + Add model
                    </button>
                  </>
                ) : (
                  <>
                    <UnitList
                      units={c.children.filter(
                        (ch): ch is UnitChild => ch.kind === "unit"
                      )}
                      onReorder={reorderUnits}
                      onEditUnit={(u) => setForm({ kind: "unit-edit", unit: u })}
                      onDeleteUnit={deleteUnit}
                      onReorderModels={reorderModels}
                      onEditModel={(m) => setForm({ kind: "model-edit", model: m })}
                      onDeleteModel={deleteModel}
                      onAddModel={(u) =>
                        setForm({ kind: "model-create", parent: { unit_id: u.id } })
                      }
                    />
                    <button className="add" onClick={() => addChild(c)}>
                      + Add unit
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}

          <div className="card edge-card">
            <div className="card-head">
              <strong>Arrows</strong>
            </div>
            <div className="card-body">
              {org.edges.length === 0 && <div className="muted">No arrows.</div>}
              {org.edges.map((e) => {
                const name = (id: string) =>
                  org.categories.find((c) => c.id === id)?.name ?? id;
                return (
                  <div className="row" key={`${e.source}->${e.target}`}>
                    <span>
                      {name(e.source)} → {name(e.target)}
                    </span>
                    <button className="danger" onClick={() => deleteEdge(e)}>
                      Delete
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {form && org && (
        <EntityForm
          form={form}
          org={org}
          onClose={() => setForm(null)}
          onDone={async () => {
            setForm(null);
            await reload();
          }}
          onError={setError}
        />
      )}
    </div>
  );
}

// A draggable, reorderable list of unit cards within a unit-typed category.
// Mirrors ModelList; on drop it reports the new id order so sort_order persists.
function UnitList({
  units,
  onReorder,
  onEditUnit,
  onDeleteUnit,
  onReorderModels,
  onEditModel,
  onDeleteModel,
  onAddModel,
}: {
  units: UnitChild[];
  onReorder: (orderedIds: string[]) => void;
  onEditUnit: (u: UnitChild) => void;
  onDeleteUnit: (u: UnitChild) => void;
  onReorderModels: (orderedIds: number[]) => void;
  onEditModel: (m: ModelData) => void;
  onDeleteModel: (m: ModelData, unit: UnitChild) => void;
  onAddModel: (u: UnitChild) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Whether the drop would land *after* (vs before) the hovered card — decided by
  // which half of the card the pointer is in. Lets the last slot be reachable.
  const [after, setAfter] = useState(false);

  const reset = () => {
    setDragId(null);
    setOverId(null);
    setAfter(false);
  };

  const drop = (targetId: string) => {
    if (dragId !== null && dragId !== targetId) {
      const ids = units.map((u) => u.id).filter((id) => id !== dragId);
      const idx = ids.indexOf(targetId) + (after ? 1 : 0);
      ids.splice(idx, 0, dragId);
      onReorder(ids);
    }
    reset();
  };

  return (
    <>
      {units.map((u) => (
        <div
          key={u.id}
          className={`unit-card${dragId === u.id ? " dragging" : ""}${
            overId === u.id && dragId !== u.id ? (after ? " drag-over-after" : " drag-over") : ""
          }`}
          draggable
          onDragStart={() => setDragId(u.id)}
          onDragOver={(e) => {
            // Only react to a unit drag started in this list; ignore a model drag
            // (its rows handle their own reordering) so units aren't drop targets
            // for models.
            if (dragId === null) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            const isAfter = e.clientY > r.top + r.height / 2;
            if (overId !== u.id) setOverId(u.id);
            if (after !== isAfter) setAfter(isAfter);
          }}
          onDragLeave={() => setOverId((o) => (o === u.id ? null : o))}
          onDrop={(e) => {
            if (dragId === null) return;
            e.preventDefault();
            drop(u.id);
          }}
          onDragEnd={reset}
        >
          <div className="card-head">
            <div className="row-left">
              <span className="drag-handle" title="Drag to reorder">
                ⠿
              </span>
              <span>
                <strong>{u.name}</strong>
                <span className="muted"> {u.type}</span>
              </span>
            </div>
            <div className="actions">
              <button onClick={() => onEditUnit(u)}>Edit</button>
              <button className="danger" onClick={() => onDeleteUnit(u)}>
                Delete
              </button>
            </div>
          </div>
          <div className="unit-models-list">
            <ModelList
              models={u.models}
              onReorder={onReorderModels}
              onEdit={onEditModel}
              onDelete={(mm) => onDeleteModel(mm, u)}
            />
            <button className="add" onClick={() => onAddModel(u)}>
              + Add model
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

// A draggable, reorderable list of model rows. Reordering is within this
// container only; on drop it reports the new id order so sort_order can persist.
// Drag events are stopped from bubbling so a model drag inside a unit card does
// not also drive the enclosing unit's reorder handlers.
function ModelList({
  models,
  onReorder,
  onEdit,
  onDelete,
}: {
  models: ModelData[];
  onReorder: (orderedIds: number[]) => void;
  onEdit: (m: ModelData) => void;
  onDelete: (m: ModelData) => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  // Whether the drop would land *after* (vs before) the hovered row — decided by
  // which half of the row the pointer is in. Lets the last slot be reachable.
  const [after, setAfter] = useState(false);

  const reset = () => {
    setDragId(null);
    setOverId(null);
    setAfter(false);
  };

  const drop = (targetId: number) => {
    if (dragId !== null && dragId !== targetId) {
      const ids = models.map((m) => m.id).filter((id) => id !== dragId);
      const idx = ids.indexOf(targetId) + (after ? 1 : 0);
      ids.splice(idx, 0, dragId);
      onReorder(ids);
    }
    reset();
  };

  return (
    <div className="model-list">
      {models.map((m) => (
        <div
          key={m.id}
          className={`row model-row${dragId === m.id ? " dragging" : ""}${
            overId === m.id && dragId !== m.id ? (after ? " drag-over-after" : " drag-over") : ""
          }`}
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            setDragId(m.id);
          }}
          onDragOver={(e) => {
            // Only a model drag started in this list is a valid drop here. For any
            // other drag (e.g. a unit), let the event bubble to the unit card so
            // it — not these rows — becomes the drop target.
            if (dragId === null) return;
            e.preventDefault();
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            const isAfter = e.clientY > r.top + r.height / 2;
            if (overId !== m.id) setOverId(m.id);
            if (after !== isAfter) setAfter(isAfter);
          }}
          onDragLeave={() => setOverId((o) => (o === m.id ? null : o))}
          onDrop={(e) => {
            if (dragId === null) return;
            e.preventDefault();
            e.stopPropagation();
            drop(m.id);
          }}
          onDragEnd={(e) => {
            e.stopPropagation();
            reset();
          }}
        >
          <span className="row-left">
            <span className="drag-handle" title="Drag to reorder">
              ⠿
            </span>
            <span>
              <span className="muted">{formatModelId(m.id)}</span> <strong>{m.name}</strong>
              {m.type ? ` · ${m.type}` : ""}
            </span>
          </span>
          <span className="actions">
            <button onClick={() => onEdit(m)}>Edit</button>
            <button className="danger" onClick={() => onDelete(m)}>
              Delete
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function EntityForm({
  form,
  org,
  onClose,
  onDone,
  onError,
}: {
  form: FormState;
  org: Org;
  onClose: () => void;
  onDone: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(
    form.kind === "category-edit"
      ? form.category.name
      : form.kind === "unit-edit"
      ? form.unit.name
      : form.kind === "model-edit"
      ? form.model.name
      : ""
  );
  const [childType, setChildType] = useState<"model" | "unit">("model");
  const [posX, setPosX] = useState(form.kind === "category-edit" ? form.category.position.x : 0);
  const [posY, setPosY] = useState(form.kind === "category-edit" ? form.category.position.y : 0);
  const [type, setType] = useState(
    form.kind === "unit-edit"
      ? form.unit.type
      : form.kind === "model-edit"
      ? form.model.type ?? ""
      : ""
  );
  const [lore, setLore] = useState(
    form.kind === "unit-edit"
      ? form.unit.lore ?? ""
      : form.kind === "model-edit"
      ? form.model.lore ?? ""
      : ""
  );
  const [imageUrl, setImageUrl] = useState(
    form.kind === "unit-edit"
      ? form.unit.image_url ?? ""
      : form.kind === "model-edit"
      ? form.model.image_url ?? ""
      : ""
  );
  const [modelId, setModelId] = useState("");
  const [modelName, setModelName] = useState("");
  const [source, setSource] = useState(org.categories[0]?.id ?? "");
  const [target, setTarget] = useState(org.categories[1]?.id ?? org.categories[0]?.id ?? "");

  const opt = (s: string) => (s.trim() === "" ? null : s);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      switch (form.kind) {
        case "category-create":
          await api.createCategory({ name, child_type: childType, pos_x: posX, pos_y: posY });
          break;
        case "category-edit":
          await api.updateCategory(form.category.id, { name, pos_x: posX, pos_y: posY });
          break;
        case "unit-create": {
          const unit = (await api.createUnit({
            category_id: form.categoryId,
            name,
            type,
            lore: opt(lore),
            image_url: opt(imageUrl),
          })) as { id: string };
          try {
            await api.createModel({ id: Number(modelId), unit_id: unit.id, name: modelName });
          } catch (err) {
            // keep the invariant "a unit always has >=1 model": undo the empty unit
            await api.deleteUnit(unit.id).catch(() => {});
            throw err;
          }
          break;
        }
        case "unit-edit":
          await api.updateUnit(form.unit.id, {
            name,
            type,
            lore: opt(lore),
            image_url: opt(imageUrl),
          });
          break;
        case "model-create":
          await api.createModel({
            id: Number(modelId),
            name,
            type: opt(type),
            lore: opt(lore),
            image_url: opt(imageUrl),
            ...form.parent,
          });
          break;
        case "model-edit":
          await api.updateModel(form.model.id, {
            name,
            type: opt(type),
            lore: opt(lore),
            image_url: opt(imageUrl),
          });
          break;
        case "edge-create":
          await api.createEdge(source, target);
          break;
      }
      await onDone();
    } catch (err) {
      onError(String(err));
    }
  };

  const showName = form.kind !== "edge-create";
  const showType =
    form.kind === "unit-create" ||
    form.kind === "unit-edit" ||
    form.kind === "model-create" ||
    form.kind === "model-edit";
  const showLoreImage = showType; // units and models have lore + image
  const isCategory = form.kind === "category-create" || form.kind === "category-edit";
  const isModelCreate = form.kind === "model-create";
  const isUnitCreate = form.kind === "unit-create";

  return (
    <Modal title={TITLES[form.kind]} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {isModelCreate && (
          <Field label="Model id (4-digit, 0000–9999)">
            <input value={modelId} onChange={(e) => setModelId(e.target.value)} required />
          </Field>
        )}

        {showName && (
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
        )}

        {form.kind === "category-create" && (
          <Field label="Holds">
            <select
              value={childType}
              onChange={(e) => setChildType(e.target.value as "model" | "unit")}
            >
              <option value="model">Models</option>
              <option value="unit">Units</option>
            </select>
          </Field>
        )}
        {form.kind === "category-edit" && (
          <div className="muted">Type: {form.category.child_type} (not changeable)</div>
        )}

        {showType && (
          <Field label={form.kind.startsWith("unit") ? "Type (required)" : "Type"}>
            <input
              value={type}
              onChange={(e) => setType(e.target.value)}
              required={form.kind.startsWith("unit")}
            />
          </Field>
        )}

        {showLoreImage && (
          <>
            <Field label="Lore">
              <textarea value={lore} onChange={(e) => setLore(e.target.value)} rows={3} />
            </Field>
            <Field label="Image URL">
              <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
            </Field>
          </>
        )}

        {isUnitCreate && (
          <fieldset className="subform">
            <legend>First model (a unit must contain at least one)</legend>
            <Field label="Model id (4-digit, 0000–9999)">
              <input value={modelId} onChange={(e) => setModelId(e.target.value)} required />
            </Field>
            <Field label="Model name">
              <input value={modelName} onChange={(e) => setModelName(e.target.value)} required />
            </Field>
          </fieldset>
        )}

        {isCategory && (
          <div className="pos-row">
            <Field label="Pos X">
              <input
                type="number"
                step={20}
                value={posX}
                onChange={(e) => setPosX(Number(e.target.value))}
              />
            </Field>
            <Field label="Pos Y">
              <input
                type="number"
                step={20}
                value={posY}
                onChange={(e) => setPosY(Number(e.target.value))}
              />
            </Field>
          </div>
        )}

        {form.kind === "edge-create" && (
          <>
            <Field label="From">
              <select value={source} onChange={(e) => setSource(e.target.value)}>
                {org.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="To">
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                {org.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}

        <div className="form-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
