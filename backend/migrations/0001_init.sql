-- Categories: top-level boxes on the grid. Children are homogeneous, gated by
-- child_type ('model' => holds Models directly, 'unit' => holds Units).
CREATE TABLE category (
    id         TEXT PRIMARY KEY,                                   -- UUID
    name       TEXT    NOT NULL,
    child_type TEXT    NOT NULL CHECK (child_type IN ('model', 'unit')),
    pos_x      INTEGER NOT NULL DEFAULT 0,                         -- grid coordinate
    pos_y      INTEGER NOT NULL DEFAULT 0
);

-- Units: a named group of Models, always inside a (unit-typed) Category.
CREATE TABLE unit (
    id          TEXT    PRIMARY KEY,                               -- UUID
    category_id TEXT    NOT NULL REFERENCES category(id) ON DELETE CASCADE,
    name        TEXT    NOT NULL,
    type        TEXT    NOT NULL,
    image_url   TEXT,
    lore        TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_unit_category ON unit(category_id);

-- Models: individual minis. Exactly one parent — either a (model-typed) Category
-- or a Unit — enforced by the CHECK. id is the user-assigned 4-digit number.
CREATE TABLE model (
    id          INTEGER PRIMARY KEY CHECK (id BETWEEN 1000 AND 9999),
    category_id TEXT    REFERENCES category(id) ON DELETE CASCADE,
    unit_id     TEXT    REFERENCES unit(id)     ON DELETE CASCADE,
    name        TEXT    NOT NULL,
    type        TEXT,
    lore        TEXT,
    image_url   TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    CHECK ((category_id IS NOT NULL) + (unit_id IS NOT NULL) = 1)
);
CREATE INDEX idx_model_category ON model(category_id);
CREATE INDEX idx_model_unit     ON model(unit_id);

-- Edges: directed arrows between categories. Self-loops blocked by CHECK,
-- duplicates blocked by the composite primary key. Reverse pairs are allowed.
CREATE TABLE edge (
    source_category_id TEXT NOT NULL REFERENCES category(id) ON DELETE CASCADE,
    target_category_id TEXT NOT NULL REFERENCES category(id) ON DELETE CASCADE,
    PRIMARY KEY (source_category_id, target_category_id),
    CHECK (source_category_id <> target_category_id)
);
CREATE INDEX idx_edge_target ON edge(target_category_id);
