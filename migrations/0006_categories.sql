-- Owner-managed product categories.
-- products.category stores the category name; renaming a category in the
-- owner dashboard updates products.category to match (API cascade).
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(sort_order, id);

INSERT OR IGNORE INTO categories(name, sort_order) VALUES
  ('Amigurumi & Plushies', 0),
  ('Bags & Totes', 1),
  ('Flowers & Bouquets', 2),
  ('Wearables', 3),
  ('Baby & Kids', 4),
  ('Home Decor', 5),
  ('Accessories', 6);

-- Pick up any category already used by a product but not seeded above.
INSERT OR IGNORE INTO categories(name, sort_order)
SELECT DISTINCT category, 100 FROM products WHERE TRIM(category) <> '';

INSERT OR IGNORE INTO settings(key, value) VALUES ('categories_seeded', '1');
