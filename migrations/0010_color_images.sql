-- Colour choice toggle + per-colour photo (image inside colors JSON {name,hex,image}).
-- API self-creates this column too; running twice will error on duplicate column.
ALTER TABLE products ADD COLUMN colors_enabled INTEGER NOT NULL DEFAULT 1;
