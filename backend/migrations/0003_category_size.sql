-- Optional explicit size for a category node. NULL means auto-size to content;
-- a value is set once the user drag-resizes the box.
ALTER TABLE category ADD COLUMN width INTEGER;
ALTER TABLE category ADD COLUMN height INTEGER;
