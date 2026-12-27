-- Made With Love Crochet — Cloudflare D1 schema + sample seed
-- Sample products/photos/prices are placeholders; replace them in the Owner Dashboard.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','owner')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  compare_at_paise INTEGER CHECK (compare_at_paise IS NULL OR compare_at_paise >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id, sort_order);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT NOT NULL,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  shipping_paise INTEGER NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment','confirmed','making','shipped','delivered','cancelled','payment_failed')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid','paid','failed','refunded')),
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings(key, value) VALUES
  ('store_name', 'Made With Love Crochet'),
  ('instagram_url', 'https://www.instagram.com/made_withlove_crochet/'),
  ('razorpay_key_id', ''),
  ('free_shipping_threshold_paise', '99900'),
  ('shipping_fee_paise', '7900');

-- 15 sample products (placeholder photos from picsum.photos, placeholder prices)
INSERT OR IGNORE INTO products(id, slug, name, category, description, price_paise, compare_at_paise, stock, featured) VALUES
(1,'amigurumi-bunny','Amigurumi Bunny','Amigurumi & Plushies','Soft handmade crochet bunny. Sample product — replace photo, price and description with your real piece.',89900,109900,10,1),
(2,'crochet-teddy-bear','Crochet Teddy Bear','Amigurumi & Plushies','Cuddly handmade teddy. Sample product — replace with your real piece.',99900,NULL,8,1),
(3,'baby-octopus-plush','Baby Octopus Plush','Amigurumi & Plushies','Pocket-size octopus plush. Sample product.',49900,64900,15,0),
(4,'chunky-tote-bag','Chunky Tote Bag','Bags & Totes','Roomy everyday crochet tote. Sample product.',129900,159900,6,1),
(5,'granny-square-shoulder-bag','Granny Square Shoulder Bag','Bags & Totes','Colourful granny-square shoulder bag. Sample product.',119900,NULL,6,0),
(6,'sunflower-bouquet','Sunflower Bouquet','Flowers & Bouquets','Forever sunflower bouquet that never wilts. Sample product.',74900,89900,12,1),
(7,'rose-bouquet-5-stems','Rose Bouquet — 5 Stems','Flowers & Bouquets','Five handmade crochet roses. Sample product.',89900,NULL,10,0),
(8,'lavender-bunch','Lavender Bunch','Flowers & Bouquets','Calm lavender bunch for desks and gifts. Sample product.',54900,69900,14,0),
(9,'cozy-cloud-cardigan','Cozy Cloud Cardigan','Wearables','Soft oversized crochet cardigan. Sample product — confirm sizes before selling.',249900,299900,4,1),
(10,'crochet-bucket-hat','Crochet Bucket Hat','Wearables','Breezy handmade bucket hat. Sample product.',69900,NULL,9,0),
(11,'baby-booties-set','Baby Booties Set','Baby & Kids','Gentle baby booties set. Sample product.',44900,54900,12,0),
(12,'baby-blanket-cloud','Baby Blanket — Cloud','Baby & Kids','Soft cloud baby blanket. Sample product.',149900,NULL,5,1),
(13,'mandala-wall-hanging','Mandala Wall Hanging','Home Decor','Handmade mandala wall decor. Sample product.',99900,129900,7,0),
(14,'coaster-set-pack-4','Coaster Set (Pack of 4)','Home Decor','Four crochet coasters. Sample product.',39900,NULL,20,0),
(15,'scrunchie-set-pack-3','Scrunchie Set (Pack of 3)','Accessories','Three soft crochet scrunchies. Sample product.',29900,39900,25,0);

INSERT OR IGNORE INTO product_images(id, product_id, url, alt, sort_order) VALUES
(101,1,'https://picsum.photos/seed/mwl-bunny-1/900/900','Sample photo — Amigurumi Bunny',0),
(102,1,'https://picsum.photos/seed/mwl-bunny-2/900/900','Sample photo — Amigurumi Bunny detail',1),
(103,2,'https://picsum.photos/seed/mwl-teddy-1/900/900','Sample photo — Crochet Teddy Bear',0),
(104,2,'https://picsum.photos/seed/mwl-teddy-2/900/900','Sample photo — Crochet Teddy Bear detail',1),
(105,3,'https://picsum.photos/seed/mwl-octopus-1/900/900','Sample photo — Baby Octopus Plush',0),
(106,3,'https://picsum.photos/seed/mwl-octopus-2/900/900','Sample photo — Baby Octopus Plush detail',1),
(107,4,'https://picsum.photos/seed/mwl-tote-1/900/900','Sample photo — Chunky Tote Bag',0),
(108,4,'https://picsum.photos/seed/mwl-tote-2/900/900','Sample photo — Chunky Tote Bag detail',1),
(109,5,'https://picsum.photos/seed/mwl-granny-1/900/900','Sample photo — Granny Square Shoulder Bag',0),
(110,5,'https://picsum.photos/seed/mwl-granny-2/900/900','Sample photo — Granny Square Shoulder Bag detail',1),
(111,6,'https://picsum.photos/seed/mwl-sunflower-1/900/900','Sample photo — Sunflower Bouquet',0),
(112,6,'https://picsum.photos/seed/mwl-sunflower-2/900/900','Sample photo — Sunflower Bouquet detail',1),
(113,7,'https://picsum.photos/seed/mwl-rose-1/900/900','Sample photo — Rose Bouquet',0),
(114,7,'https://picsum.photos/seed/mwl-rose-2/900/900','Sample photo — Rose Bouquet detail',1),
(115,8,'https://picsum.photos/seed/mwl-lavender-1/900/900','Sample photo — Lavender Bunch',0),
(116,8,'https://picsum.photos/seed/mwl-lavender-2/900/900','Sample photo — Lavender Bunch detail',1),
(117,9,'https://picsum.photos/seed/mwl-cardigan-1/900/900','Sample photo — Cozy Cloud Cardigan',0),
(118,9,'https://picsum.photos/seed/mwl-cardigan-2/900/900','Sample photo — Cozy Cloud Cardigan detail',1),
(119,10,'https://picsum.photos/seed/mwl-hat-1/900/900','Sample photo — Crochet Bucket Hat',0),
(120,10,'https://picsum.photos/seed/mwl-hat-2/900/900','Sample photo — Crochet Bucket Hat detail',1),
(121,11,'https://picsum.photos/seed/mwl-booties-1/900/900','Sample photo — Baby Booties Set',0),
(122,11,'https://picsum.photos/seed/mwl-booties-2/900/900','Sample photo — Baby Booties Set detail',1),
(123,12,'https://picsum.photos/seed/mwl-blanket-1/900/900','Sample photo — Baby Blanket',0),
(124,12,'https://picsum.photos/seed/mwl-blanket-2/900/900','Sample photo — Baby Blanket detail',1),
(125,13,'https://picsum.photos/seed/mwl-mandala-1/900/900','Sample photo — Mandala Wall Hanging',0),
(126,13,'https://picsum.photos/seed/mwl-mandala-2/900/900','Sample photo — Mandala Wall Hanging detail',1),
(127,14,'https://picsum.photos/seed/mwl-coaster-1/900/900','Sample photo — Coaster Set',0),
(128,14,'https://picsum.photos/seed/mwl-coaster-2/900/900','Sample photo — Coaster Set detail',1),
(129,15,'https://picsum.photos/seed/mwl-scrunchie-1/900/900','Sample photo — Scrunchie Set',0),
(130,15,'https://picsum.photos/seed/mwl-scrunchie-2/900/900','Sample photo — Scrunchie Set detail',1);
