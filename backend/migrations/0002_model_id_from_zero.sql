-- Widen the model id range from 1000-9999 to 0000-9999. SQLite can't ALTER a
-- CHECK constraint, so recreate the table and copy the rows over.
CREATE TABLE model_new (
    id          INTEGER PRIMARY KEY CHECK (id BETWEEN 0 AND 9999),
    category_id TEXT    REFERENCES category(id) ON DELETE CASCADE,
    unit_id     TEXT    REFERENCES unit(id)     ON DELETE CASCADE,
    name        TEXT    NOT NULL,
    type        TEXT,
    lore        TEXT,
    image_url   TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    CHECK ((category_id IS NOT NULL) + (unit_id IS NOT NULL) = 1)
);
INSERT INTO model_new (id, category_id, unit_id, name, type, lore, image_url, sort_order)
    SELECT id, category_id, unit_id, name, type, lore, image_url, sort_order FROM model;
DROP TABLE model;
ALTER TABLE model_new RENAME TO model;
CREATE INDEX idx_model_category ON model(category_id);
CREATE INDEX idx_model_unit     ON model(unit_id);
