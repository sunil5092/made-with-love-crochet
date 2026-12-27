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

-- 15 sample products (sample crochet photos matching each product, placeholder prices)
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
(101,1,'https://www.chtatou.com/images/patterns/real/amigurumi-bunny.jpg','Sample crochet photo — Amigurumi Bunny',0),
(102,1,'https://i.etsystatic.com/19695218/r/il/5c57ae/6685994002/il_1080xN.6685994002_48xk.jpg','Sample crochet photo — Amigurumi Bunny detail',1),
(103,2,'https://i.pinimg.com/originals/93/af/85/93af851d8ba054a73fda3b6a45a2e465.png','Sample crochet photo — Crochet Teddy Bear',0),
(104,2,'https://i.etsystatic.com/8553011/r/il/1997ce/7953302756/il_fullxfull.7953302756_el92.jpg','Sample crochet photo — Crochet Teddy Bear detail',1),
(105,3,'https://i.etsystatic.com/61382104/r/il/cb5aa3/7830999598/il_600x600.7830999598_s50y.jpg','Sample crochet photo — Baby Octopus Plush',0),
(106,3,'https://i.pinimg.com/originals/4d/b8/f3/4db8f3cd352b1acf69166294ae23917d.jpg','Sample crochet photo — Baby Octopus Plush detail',1),
(107,4,'https://i2.wp.com/i.pinimg.com/originals/9d/97/87/9d97870f4860105aee9bdc6463ae050e.jpg','Sample crochet photo — Chunky Tote Bag',0),
(108,4,'https://i.etsystatic.com/13724171/r/il/097f69/1766585791/il_570xN.1766585791_qfyz.jpg','Sample crochet photo — Chunky Tote Bag detail',1),
(109,5,'https://i.etsystatic.com/9995168/c/2000/2000/0/500/il/439e66/7731635670/il_800x800.7731635670_ro6j.jpg','Sample crochet photo — Granny Square Shoulder Bag',0),
(110,5,'https://i.etsystatic.com/24606376/r/il/d58343/4240007839/il_1588xN.4240007839_7gun.jpg','Sample crochet photo — Granny Square Shoulder Bag detail',1),
(111,6,'https://kindstrings.com/cdn/shop/collections/Gemini_Generated_Image_qyjdwqqyjdwqqyjd.png?v=1780906580&width=1500','Sample crochet photo — Sunflower Bouquet',0),
(112,6,'https://i.etsystatic.com/63863207/r/il/a650be/8142620687/il_1588xN.8142620687_hop4.jpg','Sample crochet photo — Sunflower Bouquet detail',1),
(113,7,'https://i.etsystatic.com/63210991/r/il/cf5f46/7797787214/il_800x800.7797787214_tr45.jpg','Sample crochet photo — Rose Bouquet — 5 Stems',0),
(114,7,'https://i.etsystatic.com/65717072/r/il/5ae2c8/8070976679/il_800x800.8070976679_e5gs.jpg','Sample crochet photo — Rose Bouquet — 5 Stems detail',1),
(115,8,'https://down-kh.img.susercontent.com/file/vn-11134207-7r98o-ltvzn8ard5vxed','Sample crochet photo — Lavender Bunch',0),
(116,8,'https://croknitart.com/cdn/shop/files/image_918f8378-ce9e-4d5f-b7e7-2d42e1889e53.jpg?v=1683500878&width=1445','Sample crochet photo — Lavender Bunch detail',1),
(117,9,'https://i.etsystatic.com/10601821/c/2092/2092/78/633/il/9aa017/8130328825/il_800x800.8130328825_jkmj.jpg','Sample crochet photo — Cozy Cloud Cardigan',0),
(118,9,'https://i.etsystatic.com/13443953/r/il/07fd92/5808656736/il_1140xN.5808656736_60ji.jpg','Sample crochet photo — Cozy Cloud Cardigan detail',1),
(119,10,'https://jewelryblissful.com/wp-content/uploads/2026/11/crochet-designs-project-5.webp','Sample crochet photo — Crochet Bucket Hat',0),
(120,10,'https://cdn.chocowink.com/crochet-summer-bucket-hat-a-chic-and-timeless-staple-1-768x1152.webp','Sample crochet photo — Crochet Bucket Hat detail',1),
(121,11,'https://i.etsystatic.com/37713923/r/il/a2baae/4182176002/il_1080xN.4182176002_4dd2.jpg','Sample crochet photo — Baby Booties Set',0),
(122,11,'https://www.crochetbyafshan.shop/images/products/baby-booties.jpg','Sample crochet photo — Baby Booties Set detail',1),
(123,12,'https://trendycreations.pk/_next/image?url=https%3A%2F%2Fnew.trendycreations.pk%2Fwp-content%2Fuploads%2F2026%2F08%2FChatGPT-Image-Aug-3-2026-08_22_25-PM-600x480.png&w=3840&q=75','Sample crochet photo — Baby Blanket — Cloud',0),
(124,12,'https://pak-all-job.com/wp-content/uploads/2026/12/03-soft-baby-blanket.jpg','Sample crochet photo — Baby Blanket — Cloud detail',1),
(125,13,'https://i.etsystatic.com/65357396/r/il/d3cf48/7902301940/il_800x800.7902301940_kfkk.jpg','Sample crochet photo — Mandala Wall Hanging',0),
(126,13,'https://i.etsystatic.com/29255930/c/1977/1977/52/24/il/ddbb08/7847009324/il_600x600.7847009324_lnk7.jpg','Sample crochet photo — Mandala Wall Hanging detail',1),
(127,14,'https://www.jycreations.store/assets/dec2-DO8DVyeV.webp','Sample crochet photo — Coaster Set (Pack of 4)',0),
(128,14,'https://happyhookcrochet.com/cdn/shop/files/2_4e89f1d4-60d3-4ba9-a68d-9ad5db01f0e2.png?v=1791825762&width=3840','Sample crochet photo — Coaster Set (Pack of 4) detail',1),
(129,15,'https://calcoloopercentuale.it/media/crochet-scrunchies-patterns-free-01.jpg','Sample crochet photo — Scrunchie Set (Pack of 3)',0),
(130,15,'https://i.etsystatic.com/65760425/r/il/d58536/8218082077/il_1080xN.8218082077_g854.jpg','Sample crochet photo — Scrunchie Set (Pack of 3) detail',1);
