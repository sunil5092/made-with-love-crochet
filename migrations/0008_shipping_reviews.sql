-- State-wise shipping rates + customer reviews.
-- The API also self-creates/seeds these tables (ensureShipping/ensureReviews),
-- seeding fees from the current flat shipping_fee_paise setting, so running
-- this migration is optional. Defaults below mirror the previous flat fee.
CREATE TABLE IF NOT EXISTS shipping_rates (
  state TEXT PRIMARY KEY,
  fee_paise INTEGER NOT NULL DEFAULT 7900,
  days_min INTEGER NOT NULL DEFAULT 4,
  days_max INTEGER NOT NULL DEFAULT 7,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO shipping_rates(state, fee_paise, days_min, days_max, enabled) VALUES
('Andhra Pradesh',7900,4,7,1),('Arunachal Pradesh',7900,4,7,1),('Assam',7900,4,7,1),
('Bihar',7900,4,7,1),('Chhattisgarh',7900,4,7,1),('Goa',7900,4,7,1),
('Gujarat',7900,4,7,1),('Haryana',7900,4,7,1),('Himachal Pradesh',7900,4,7,1),
('Jharkhand',7900,4,7,1),('Karnataka',7900,4,7,1),('Kerala',7900,4,7,1),
('Madhya Pradesh',7900,4,7,1),('Maharashtra',7900,4,7,1),('Manipur',7900,4,7,1),
('Meghalaya',7900,4,7,1),('Mizoram',7900,4,7,1),('Nagaland',7900,4,7,1),
('Odisha',7900,4,7,1),('Punjab',7900,4,7,1),('Rajasthan',7900,4,7,1),
('Sikkim',7900,4,7,1),('Tamil Nadu',7900,4,7,1),('Telangana',7900,4,7,1),
('Tripura',7900,4,7,1),('Uttar Pradesh',7900,4,7,1),('Uttarakhand',7900,4,7,1),
('West Bengal',7900,4,7,1),('Andaman and Nicobar Islands',7900,4,7,1),
('Chandigarh',7900,4,7,1),('Dadra and Nagar Haveli and Daman and Diu',7900,4,7,1),
('Delhi',7900,4,7,1),('Jammu and Kashmir',7900,4,7,1),('Ladakh',7900,4,7,1),
('Lakshadweep',7900,4,7,1),('Puducherry',7900,4,7,1);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(product_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, created_at DESC);

INSERT OR IGNORE INTO settings(key, value) VALUES
  ('return_policy', 'This product is not eligible for return.'),
  ('shipping_days_min', '4'),
  ('shipping_days_max', '7');
