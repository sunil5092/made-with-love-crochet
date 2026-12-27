-- Colour variants for products + chosen variant on order items.
-- products.colors stores a JSON array: [{"name":"Blue daisy","hex":"#a8c8ec"}]
-- The API also self-creates these columns (ensureVariantColumns), so running
-- this migration is optional; if the API already created them, skip it
-- (SQLite has no ADD COLUMN IF NOT EXISTS).
ALTER TABLE products ADD COLUMN colors TEXT NOT NULL DEFAULT '[]';
ALTER TABLE order_items ADD COLUMN variant TEXT NOT NULL DEFAULT '';
