-- Days needed to make a product before dispatch (0 = ready to ship).
-- Expected delivery = make_days + state delivery days (shipping_rates).
-- The API also self-creates this column (ensureVariantColumns), so running
-- this migration is optional; skip it if the column already exists.
ALTER TABLE products ADD COLUMN make_days INTEGER NOT NULL DEFAULT 0;
