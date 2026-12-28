// Made With Love Crochet — Cloudflare Pages Functions API (D1 + Razorpay)
// Secrets come from environment variables or write-only owner settings. Never commit real secrets.
const enc = new TextEncoder();

export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
};
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS },
  });
}
const err = (message, status = 400, code) => json({ error: message, ...(code ? { code } : {}) }, status);

function b64url(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function timingSafeEqual(a, b) {
  const x = enc.encode(String(a)); const y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${b64url(salt)}$${b64url(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const salt = b64urlDecode(parts[2]);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: Number(parts[1]) || 100000 }, key, 256);
  return timingSafeEqual(b64url(new Uint8Array(bits)), parts[3]);
}
async function signJwt(env, user) {
  if (!env.AUTH_SECRET) throw new Error('AUTH_SECRET is not configured');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({
    sub: user.id, email: user.email, name: user.name, role: user.role, iat: now, exp: now + 60 * 60 * 24 * 7,
  })));
  const key = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}
async function authUser(request, env) {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ') || !env.AUTH_SECRET) return null;
  const [h, p, s] = header.slice(7).split('.');
  if (!h || !p || !s) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64urlDecode(h)));
    if (head.alg !== 'HS256' || head.typ !== 'JWT') return null;
  } catch { return null; }
  const key = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', key, b64urlDecode(s), enc.encode(`${h}.${p}`)); } catch { return null; }
  if (!ok) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p))); } catch { return null; }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
  const user = await env.DB.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
    .bind(payload.sub).first();
  return user || null;
}
const adminEmails = (env) => [env.ADMIN_EMAIL, env.ADMIN_EMAILS]
  .filter(Boolean).join(',').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
const isOwner = (user, env) => !!user &&
  (user.role === 'owner' || adminEmails(env).includes(user.email.toLowerCase()));
const publicUser = (u, env) => ({ id: u.id, name: u.name, email: u.email, role: isOwner(u, env) ? 'owner' : u.role, is_owner: isOwner(u, env), created_at: u.created_at });

async function readJson(request, maxLength = 100000) {
  const text = await request.text();
  if (text.length > maxLength) {
    const e = new Error('Photos are too large together. Use fewer or smaller photos (max 8, each auto-resized).');
    e.status = 413; throw e;
  }
  if (!text) return {};
  return JSON.parse(text);
}
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// ---- Rate limiting (D1-backed, hashed identifiers, fail-open on DB error) ----
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function rateLimited(env, bucket, identifier, limit, windowSeconds) {
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS auth_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, bucket TEXT NOT NULL, ident TEXT NOT NULL,
      created_at INTEGER NOT NULL)`).run();
    const now = Math.floor(Date.now() / 1000);
    const ident = await sha256Hex(`${bucket}:${identifier}`);
    await env.DB.prepare('DELETE FROM auth_attempts WHERE created_at < ?').bind(now - 86400).run();
    const row = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM auth_attempts WHERE bucket = ? AND ident = ? AND created_at > ?')
      .bind(bucket, ident, now - windowSeconds).first();
    return row && row.n >= limit;
  } catch { return false; }
}
async function recordAttempt(env, bucket, identifier) {
  try {
    const ident = await sha256Hex(`${bucket}:${identifier}`);
    await env.DB.prepare('INSERT INTO auth_attempts(bucket, ident, created_at) VALUES (?, ?, ?)')
      .bind(bucket, ident, Math.floor(Date.now() / 1000)).run();
  } catch { /* fail open */ }
}
const clientIp = (request) => request.headers.get('cf-connecting-ip') ||
  (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';

async function getSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows.results || []) out[r.key] = r.value;
  return out;
}
async function razorpayConfig(env) {
  const settings = await getSettings(env);
  const keyId = env.RAZORPAY_KEY_ID || settings.razorpay_key_id || '';
  return {
    keyId,
    keySecret: env.RAZORPAY_KEY_SECRET || settings.razorpay_key_secret || '',
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || settings.razorpay_webhook_secret || '',
    settings,
  };
}
const SECRET_SETTING_KEYS = ['razorpay_key_secret', 'razorpay_webhook_secret', 'resend_api_key', 'email_from', 'resend_api_key'];
function publicSettings(settings) {
  const out = { ...(settings || {}) };
  for (const key of SECRET_SETTING_KEYS) delete out[key];
  return out;
}
function razorpaySettingsStatus(env, cfg) {
  return {
    razorpay_configured: !!(cfg.keyId && cfg.keySecret),
    razorpay_key_id: cfg.keyId || '',
    razorpay_key_id_source: env.RAZORPAY_KEY_ID ? 'environment' : (cfg.settings.razorpay_key_id ? 'settings' : 'not set'),
    has_key_secret: !!cfg.keySecret,
    has_webhook_secret: !!cfg.webhookSecret,
    razorpay_key_secret_source: env.RAZORPAY_KEY_SECRET ? 'environment' : (cfg.settings.razorpay_key_secret ? 'settings' : 'not set'),
    razorpay_webhook_secret_source: env.RAZORPAY_WEBHOOK_SECRET ? 'environment' : (cfg.settings.razorpay_webhook_secret ? 'settings' : 'not set'),
  };
}

// ---- Order email config (Resend; env first, else owner Settings) ----
const DEFAULT_EMAIL_FROM = 'orders@madewithlovecrochet.com';
function emailConfigFrom(env, settings = {}) {
  const apiKey = env.RESEND_API_KEY || settings.resend_api_key || '';
  const from = env.EMAIL_FROM || settings.email_from || DEFAULT_EMAIL_FROM;
  return { apiKey, from, configured: !!(apiKey && from) };
}
async function emailConfig(env, settings) {
  if (!settings) settings = await getSettings(env).catch(() => ({}));
  return emailConfigFrom(env, settings);
}
function emailSettingsStatus(env, settings = {}) {
  const cfg = emailConfigFrom(env, settings);
  return {
    email_configured: cfg.configured,
    email_from: cfg.from,
    has_resend_api_key: !!cfg.apiKey,
    resend_api_key_source: env.RESEND_API_KEY ? 'environment' : (settings.resend_api_key ? 'settings' : 'not set'),
    email_from_source: env.EMAIL_FROM ? 'environment' : (settings.email_from ? 'settings' : 'default'),
  };
}
function validEmailFrom(v) {
  const value = String(v || '').trim();
  if (!value) return DEFAULT_EMAIL_FROM;
  if (validEmail(value)) return value;
  const m = value.match(/^[^<>]{1,60}<([^<>\s]+@[^<>\s]+\.[^<>\s]+)>$/);
  return m && validEmail(m[1]) ? value : null;
}

// ---- Colour variants (products.colors JSON + order_items.variant) ----
// Self-created like categories so a deploy before migration 0007 is safe.
let variantColumnsReady = false;
async function ensureVariantColumns(env) {
  if (variantColumnsReady) return true;
  let ok = true;
  for (const sql of [
    "ALTER TABLE products ADD COLUMN colors TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE order_items ADD COLUMN variant TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE products ADD COLUMN make_days INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE products ADD COLUMN colors_enabled INTEGER NOT NULL DEFAULT 1',
  ]) {
    try { await env.DB.prepare(sql).run(); }
    catch (e) {
      if (!/duplicate column|already exists/i.test(String(e && e.message || e))) ok = false;
    }
  }
  if (ok) variantColumnsReady = true;
  return ok;
}
function normalizeHex(raw) {
  const v = String(raw || '').trim().toLowerCase();
  const m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return '';
  return m[1].length === 3 ? '#' + [...m[1]].map((c) => c + c).join('') : '#' + m[1];
}
function validColorImage(raw) {
  const u = String(raw || '').trim();
  if (!u) return '';
  if (/^https:\/\/\S+$/.test(u) && u.length <= 600) return u;
  const m = u.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (m && Math.floor(m[2].length * 3 / 4) <= 600 * 1024) return u;
  return null;
}
function parseColors(raw) {
  let list = raw;
  if (typeof raw === 'string') { try { list = JSON.parse(raw || '[]'); } catch { list = []; } }
  if (!Array.isArray(list)) return [];
  const out = []; const seen = new Set();
  for (const c of list.slice(0, 12)) {
    const name = clean(c && c.name, 40).replace(/\s+/g, ' ');
    const hex = normalizeHex(c && c.hex);
    if (!name || !hex || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase()); out.push({ name, hex, image: validColorImage(c && c.image) || '' });
  }
  return out;
}
function validateColors(raw) {
  if (raw === undefined || raw === null) return { colors: [] };
  if (!Array.isArray(raw)) return { error: 'Colours must be a list of {name, hex}.' };
  if (raw.length > 12) return { error: 'A product can have at most 12 colours.' };
  const out = []; const seen = new Set();
  for (const c of raw) {
    const name = clean(c && c.name, 40).replace(/\s+/g, ' ');
    const hex = normalizeHex(c && c.hex);
    if (!name) return { error: 'Every colour needs a name.' };
    if (/[<>{}]/.test(name)) return { error: 'Colour names cannot contain < > { } characters.' };
    if (!hex) return { error: `Colour “${name}” needs a valid hex like #f6a9bf.` };
    if (seen.has(name.toLowerCase())) return { error: `Colour “${name}” is added twice.` };
    const image = validColorImage(c && c.image);
    if (image === null) return { error: `Colour “${name}” photo must be an uploaded JPG/PNG/WebP (under 600 KB) or an https image link.` };
    seen.add(name.toLowerCase()); out.push({ name, hex, image });
  }
  return { colors: out };
}

function shapeProduct(row, images) {
  return {
    id: row.id, slug: row.slug, name: row.name, category: row.category,
    description: row.description, price_paise: row.price_paise,
    compare_at_paise: row.compare_at_paise, stock: row.stock,
    active: !!row.active, featured: !!row.featured,
    colors: parseColors(row.colors),
    colors_enabled: row.colors_enabled === undefined || row.colors_enabled === null ? true : !!row.colors_enabled,
    make_days: Math.max(0, Math.floor(Number(row.make_days || 0)) || 0),
    images: images.filter((i) => i.product_id === row.id)
      .map((i) => ({ id: i.id, url: i.url, alt: i.alt, sort_order: i.sort_order })),
  };
}
async function listProducts(env, { admin = false, category = '', q = '' } = {}) {
  await ensureVariantColumns(env);
  let sql = 'SELECT * FROM products WHERE 1=1';
  const binds = [];
  if (!admin) sql += ' AND active = 1';
  if (category) { sql += ' AND category = ?'; binds.push(category); }
  if (q) { sql += " AND (name LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')"; const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`; binds.push(like, like, like); }
  sql += ' ORDER BY featured DESC, id ASC LIMIT 200';
  const products = (await env.DB.prepare(sql).bind(...binds).all()).results || [];
  const images = (await env.DB.prepare('SELECT * FROM product_images ORDER BY product_id, sort_order, id').all()).results || [];
  return products.map((p) => shapeProduct(p, images));
}
async function orderWithItems(env, order) {
  if (!order) return null;
  const hasVariant = await ensureVariantColumns(env);
  let items;
  try {
    items = (await env.DB.prepare(
      `SELECT product_id, product_name, unit_price_paise, quantity${hasVariant ? ', variant' : ''}
       FROM order_items WHERE order_id = ? ORDER BY id`)
      .bind(order.id).all()).results || [];
  } catch {
    items = (await env.DB.prepare(
      'SELECT product_id, product_name, unit_price_paise, quantity FROM order_items WHERE order_id = ? ORDER BY id')
      .bind(order.id).all()).results || [];
  }
  const shapedItems = items.map((i) => ({ ...i, variant: i.variant || '' }));
  // Expected delivery = longest making time in the order + state transit days.
  let expected = null;
  try {
    const ids = [...new Set(shapedItems.map((i) => i.product_id).filter(Boolean))];
    let makeDays = 0;
    if (ids.length && hasVariant) {
      const row = await env.DB.prepare(
        `SELECT COALESCE(MAX(make_days), 0) AS m FROM products WHERE id IN (${ids.map(() => '?').join(',')})`)
        .bind(...ids).first();
      makeDays = Math.max(0, Math.floor(Number(row?.m || 0)) || 0);
    }
    const rate = await shippingForState(env, order.state);
    expected = {
      make_days: makeDays,
      delivery_days_min: rate.days_min,
      delivery_days_max: rate.days_max,
      expected_days_min: makeDays + rate.days_min,
      expected_days_max: makeDays + rate.days_max,
    };
  } catch { expected = null; }
  return { ...order, items: shapedItems, expected_delivery: expected };
}
async function markPaid(env, order, paymentId) {
  if (order.payment_status === 'paid') return order;
  const res = await env.DB.prepare(
    `UPDATE orders SET payment_status='paid', status='confirmed', razorpay_payment_id=?,
     updated_at=datetime('now') WHERE id=? AND payment_status != 'paid'`)
    .bind(paymentId || order.razorpay_payment_id || null, order.id).run();
  if (res.meta && res.meta.changes > 0) {
    const items = (await env.DB.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
      .bind(order.id).all()).results || [];
    for (const item of items) {
      if (item.product_id) {
        await env.DB.prepare('UPDATE products SET stock = MAX(stock - ?, 0), updated_at=datetime(\'now\') WHERE id = ?')
          .bind(item.quantity, item.product_id).run();
      }
    }
  }
  return env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(order.id).first();
}


// ---- Order emails (Resend HTTP API, ready-to-connect) ----
// Ready when a Resend API key is set (env RESEND_API_KEY or owner
// Settings) with a From address (env EMAIL_FROM, Settings, or the
// orders@madewithlovecrochet.com default). If no key, sending is
// skipped silently — email must NEVER fail an order.
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (paise) => '₹' + (Number(paise || 0) / 100)
  .toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let emailColumnReady = false;
async function ensureEmailSentColumn(env) {
  if (emailColumnReady) return;
  try {
    await env.DB.prepare(
      'ALTER TABLE orders ADD COLUMN email_sent INTEGER NOT NULL DEFAULT 0').run();
  } catch { /* column already exists (migration 0004) */ }
  emailColumnReady = true;
}
function scheduleEmail(context, promise) {
  const p = Promise.resolve(promise).catch(() => {});
  try {
    if (context && typeof context.waitUntil === 'function') context.waitUntil(p);
  } catch { /* fire-and-forget fallback */ }
  return p;
}
function resendErrorDescription(data, status) {
  const raw = data && typeof data === 'object'
    ? (data.message || data.error?.message || data.error || data.name || '')
    : data;
  const description = clean(raw, 300).replace(/\s+/g, ' ');
  return description || `Resend responded ${status}`;
}
async function deliverEmail(env, { to, subject, html, text }, settings) {
  const recipients = (Array.isArray(to) ? to : [to]).filter((e) => validEmail(String(e || '')));
  if (!recipients.length) return null;
  const cfg = await emailConfig(env, settings);
  if (!cfg.configured) return null;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${cfg.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from: cfg.from, to: recipients, subject, html, text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const description = resendErrorDescription(data, res.status)
      .split(cfg.apiKey).join('[redacted]');
    throw new Error(`Resend responded ${res.status}: ${description}`);
  }
  return data && typeof data === 'object' ? data : {};
}
async function sendEmail(env, message, settings) {
  return !!(await deliverEmail(env, message, settings));
}

const STATUS_COPY = {
  confirmed: { subject: 'is confirmed', heading: 'Your order is confirmed',
    intro: 'Good news — your handmade piece is confirmed and will be made with love.' },
  shipped: { subject: 'has shipped', heading: 'Your order has shipped',
    intro: 'Your crochet piece is on its way to you.' },
  delivered: { subject: 'was delivered', heading: 'Your order was delivered',
    intro: 'Your order has been delivered. We hope you love it!' },
  cancelled: { subject: 'was cancelled', heading: 'Your order was cancelled',
    intro: 'Your order has been cancelled. If this was unexpected, please DM us on Instagram.' },
};
function orderEmail({ order, items, origin, instagramUrl, audience, kind }) {
  const isOwnerMail = audience === 'owner';
  const statusCopy = STATUS_COPY[order.status] || STATUS_COPY.confirmed;
  const subject = isOwnerMail
    ? `New order ${order.code} — ${inr(order.total_paise)}`
    : kind === 'status'
      ? `Your Made With Love Crochet order ${order.code} ${statusCopy.subject}`
      : `Your Made With Love Crochet order ${order.code} is confirmed`;
  const heading = isOwnerMail ? `New order ${order.code}`
    : kind === 'status' ? statusCopy.heading : 'Thank you — order confirmed';
  const intro = isOwnerMail
    ? `${order.customer_name} just placed a paid order. Details below — open the Owner Dashboard to start making it.`
    : kind === 'status' ? statusCopy.intro
      : `Hi ${order.customer_name}, payment received. Your handmade piece will be made to order with love.`;
  const insta = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9_./-]*$/.test(instagramUrl || '')
    ? instagramUrl : 'https://www.instagram.com/made_withlove_crochet/';
  const trackUrl = origin ? `${origin}/#track` : '#track';
  const addressLines = [order.customer_name, order.address_line,
    `${order.city}, ${order.state} ${order.pincode}`].filter(Boolean);
  const rowsHtml = items.map((i) => `<tr>
      <td style="padding:8px 10px;border-bottom:1px solid #f3d3db">${escHtml(i.product_name)}${i.variant ? `<br><small>Color: ${escHtml(i.variant)}</small>` : ''}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #f3d3db;text-align:center">${escHtml(i.quantity)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #f3d3db;text-align:right">${inr(i.unit_price_paise)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #f3d3db;text-align:right">${inr(i.unit_price_paise * i.quantity)}</td>
    </tr>`).join('');
  const totalRow = (label, value, bold) => `<tr>
      <td colspan="3" style="padding:6px 10px;text-align:right;${bold ? 'font-weight:700' : ''}">${label}</td>
      <td style="padding:6px 10px;text-align:right;${bold ? 'font-weight:700' : ''}">${value}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#fff6ec;font-family:Nunito,Arial,sans-serif;color:#3a2721">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 14px 36px rgba(143,61,80,.14)">
    <div style="background:linear-gradient(135deg,#ffe3ec 0%,#ffdfe6 35%,#ffe9dd 70%,#fff6ec 100%);padding:28px 28px 20px;text-align:center">
      <div style="font-size:26px;font-family:Georgia,serif">Made With <em style="color:#5d3327">Love</em> Crochet</div>
      <div style="color:#7d5a52;font-size:14px;margin-top:4px">Handmade crochet, made to order</div>
    </div>
    <div style="padding:24px 28px">
      <h1 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 8px">${escHtml(heading)}</h1>
      <p style="margin:0 0 6px;line-height:1.55">${escHtml(intro)}</p>
      <p style="margin:0 0 16px">Order code: <strong>${escHtml(order.code)}</strong></p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <thead><tr style="background:#fff0f4">
          <th style="padding:8px 10px;text-align:left">Item</th>
          <th style="padding:8px 10px">Qty</th>
          <th style="padding:8px 10px;text-align:right">Price</th>
          <th style="padding:8px 10px;text-align:right">Amount</th></tr></thead>
        <tbody>${rowsHtml}
        ${totalRow('Subtotal', inr(order.subtotal_paise))}
        ${totalRow('Shipping', order.shipping_paise ? inr(order.shipping_paise) : 'Free')}
        ${totalRow('Total paid', inr(order.total_paise), true)}
        </tbody>
      </table>
      <h2 style="font-family:Georgia,serif;font-weight:400;font-size:18px;margin:22px 0 6px">Delivery address</h2>
      <p style="margin:0;line-height:1.55">${addressLines.map(escHtml).join('<br>')}</p>
      ${isOwnerMail ? `<p style="margin:10px 0 0;line-height:1.55">Customer: ${escHtml(order.customer_name)} · ${escHtml(order.email)} · ${escHtml(order.phone)}${order.notes ? `<br>Note: ${escHtml(order.notes)}` : ''}</p>` : ''}
      <p style="text-align:center;margin:26px 0 8px">
        <a href="${escHtml(trackUrl)}" style="background:linear-gradient(135deg,#a44a5e,#c97b63);color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:700;display:inline-block">Track your order</a>
      </p>
      <p style="text-align:center;color:#7d5a52;font-size:13px;margin:0">Track anytime with your order code and email.<br>
      Questions? DM us on <a href="${escHtml(insta)}" style="color:#a44a5e">Instagram @made_withlove_crochet</a></p>
    </div>
  </div></body></html>`;
  const itemLines = items.map((i) =>
    `- ${i.product_name}${i.variant ? ` (Color: ${i.variant})` : ''} x ${i.quantity} @ ${inr(i.unit_price_paise)} = ${inr(i.unit_price_paise * i.quantity)}`);
  const text = [
    heading, '', intro, '', `Order code: ${order.code}`, '',
    ...itemLines,
    `Subtotal: ${inr(order.subtotal_paise)}`,
    `Shipping: ${order.shipping_paise ? inr(order.shipping_paise) : 'Free'}`,
    `Total paid: ${inr(order.total_paise)}`, '',
    'Delivery address:', ...addressLines,
    ...(isOwnerMail ? ['', `Customer: ${order.customer_name} · ${order.email} · ${order.phone}`,
      ...(order.notes ? [`Note: ${order.notes}`] : [])] : []),
    '', `Track your order: ${trackUrl}`,
    `Questions? DM us on Instagram: ${insta}`,
    '', 'Made With Love Crochet',
  ].join('\n');
  return { subject, html, text };
}

// Customer confirmation + owner alert, exactly once per paid order.
// The email_sent flag is claimed atomically before scheduling, so the
// verify call and the Razorpay webhook cannot both send. Returns true
// when the confirmation is sent/scheduled (or already was).
async function queueOrderConfirmation(context, order) {
  const { env, request } = context;
  if (!order || order.payment_status !== 'paid' || !(await emailConfig(env)).configured) return false;
  try {
    await ensureEmailSentColumn(env);
    const claim = await env.DB.prepare(
      'UPDATE orders SET email_sent = 1 WHERE id = ? AND COALESCE(email_sent, 0) = 0')
      .bind(order.id).run();
    if (!claim.meta || claim.meta.changes === 0) return true; // already sent/scheduled
  } catch { return false; }
  const task = (async () => {
    try {
      const full = await orderWithItems(env, order);
      const settings = await getSettings(env).catch(() => ({}));
      const origin = request ? new URL(request.url).origin : '';
      const common = {
        order: full, items: full.items || [], origin,
        instagramUrl: settings.instagram_url, kind: 'confirmation',
      };
      const sends = [];
      if (validEmail(full.email)) {
        sends.push(sendEmail(env, { to: [full.email], ...orderEmail({ ...common, audience: 'customer' }) }, settings));
      }
      const owners = adminEmails(env).filter(validEmail);
      if (owners.length) {
        sends.push(sendEmail(env, { to: owners, ...orderEmail({ ...common, audience: 'owner' }) }, settings));
      }
      const results = await Promise.allSettled(sends);
      if (results.some((r) => r.status === 'rejected')) throw new Error('email send failed');
    } catch {
      // Release the claim so a later verify/webhook retry can resend.
      try {
        await env.DB.prepare('UPDATE orders SET email_sent = 0 WHERE id = ?').bind(order.id).run();
      } catch { /* ignore */ }
    }
  })();
  scheduleEmail(context, task);
  return true;
}

// Customer email when the owner changes order status.
async function queueStatusEmail(context, order) {
  const { env, request } = context;
  if (!order || !(await emailConfig(env)).configured || !validEmail(order.email)) return false;
  if (!['confirmed', 'shipped', 'delivered', 'cancelled'].includes(order.status)) return false;
  const task = (async () => {
    const full = await orderWithItems(env, order);
    const settings = await getSettings(env).catch(() => ({}));
    const origin = request ? new URL(request.url).origin : '';
    await sendEmail(env, {
      to: [full.email],
      ...orderEmail({
        order: full, items: full.items || [], origin,
        instagramUrl: settings.instagram_url, audience: 'customer', kind: 'status',
      }),
    }, settings);
  })();
  scheduleEmail(context, task);
  return true;
}


// ---- Categories (owner-managed; products.category stores the name) ----
const DEFAULT_CATEGORIES = ['Amigurumi & Plushies', 'Bags & Totes', 'Flowers & Bouquets',
  'Wearables', 'Baby & Kids', 'Home Decor', 'Accessories'];
let categoriesReady = false;
async function ensureCategories(env) {
  if (categoriesReady) return true;
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await env.DB.prepare(
      'CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(sort_order, id)').run();
    // Seed once (marker in settings) so deleting every category later
    // does not resurrect the defaults on the next request.
    let seeded = null;
    try {
      seeded = await env.DB.prepare("SELECT value FROM settings WHERE key = 'categories_seeded'").first();
    } catch { /* settings table missing on very old DBs — fall through to count check */ }
    if (!seeded) {
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM categories').first();
      if (!row || row.n === 0) {
        for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
          await env.DB.prepare('INSERT OR IGNORE INTO categories(name, sort_order) VALUES (?, ?)')
            .bind(DEFAULT_CATEGORIES[i], i).run();
        }
        try {
          await env.DB.prepare(
            `INSERT OR IGNORE INTO categories(name, sort_order)
             SELECT DISTINCT category, 100 FROM products WHERE TRIM(category) <> ''`).run();
        } catch { /* products table shape differs — defaults are enough */ }
      }
      try {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO settings(key, value) VALUES ('categories_seeded', '1')").run();
      } catch { /* non-fatal */ }
    }
    categoriesReady = true;
    return true;
  } catch { return false; }
}
async function listCategories(env) {
  if (await ensureCategories(env)) {
    try {
      const rows = (await env.DB.prepare(
        `SELECT c.id, c.name, c.sort_order, c.created_at,
                COUNT(p.id) AS product_count
         FROM categories c LEFT JOIN products p ON p.category = c.name COLLATE NOCASE
         GROUP BY c.id ORDER BY c.sort_order ASC, c.id ASC`).all()).results || [];
      if (rows.length) return rows;
    } catch { /* fall through to product-derived list */ }
  }
  // Pre-migration / empty-table fallback: derive from products, else defaults.
  try {
    const rows = (await env.DB.prepare(
      `SELECT category AS name, COUNT(*) AS product_count FROM products
       WHERE TRIM(category) <> '' GROUP BY category COLLATE NOCASE`).all()).results || [];
    if (rows.length) {
      const order = (name) => {
        const i = DEFAULT_CATEGORIES.findIndex((c) => c.toLowerCase() === name.toLowerCase());
        return i === -1 ? 100 : i;
      };
      return rows
        .map((r, i) => ({ id: null, name: r.name, sort_order: order(r.name), product_count: r.product_count, _i: i }))
        .sort((a, b) => a.sort_order - b.sort_order || a._i - b._i)
        .map(({ _i, ...r }) => r);
    }
  } catch { /* ignore */ }
  return DEFAULT_CATEGORIES.map((name, i) => ({ id: null, name, sort_order: i, product_count: 0 }));
}
function validCategoryName(raw) {
  const name = clean(raw, 60).replace(/\s+/g, ' ');
  if (name.length < 2) return { error: 'Category name needs at least 2 characters.' };
  if (name.toLowerCase() === 'all') return { error: '“All” is reserved — pick another category name.' };
  if (/[<>{}]/.test(name)) return { error: 'Category name cannot contain < > { } characters.' };
  return { name };
}

// ---- State-wise shipping rates + delivery days (owner-managed) ----
const IN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry'];
const STATE_ALIASES = { orissa: 'Odisha', pondicherry: 'Puducherry', uttaranchal: 'Uttarakhand',
  'jammu & kashmir': 'Jammu and Kashmir', 'nct of delhi': 'Delhi', 'new delhi': 'Delhi' };
const canonicalState = (raw) => {
  const v = clean(raw, 80).replace(/\s+/g, ' ');
  return IN_STATES.find((x) => x.toLowerCase() === v.toLowerCase()) || STATE_ALIASES[v.toLowerCase()] || v;
};
const DEFAULT_RETURN_POLICY = 'This product is not eligible for return.';
const DEFAULT_ABOUT_TITLE = 'Meet the maker';
const DEFAULT_ABOUT_STORY = [
  'Made With Love Crochet began in Hyderabad with a ball of yarn, a crochet hook, and a love for making soft, beautiful things by hand.',
  'Every bag, flower, accessory and gift is crocheted to order, one loop at a time — so each piece carries a little of the patience and care that went into making it.',
  'Thank you for supporting handmade.',
].join('\n\n');
// About photo is an owner-uploaded data URL (same auto-resize as product
// photos: max 1000px JPEG, ~600KB decoded cap). Empty = logo fallback.
function validAboutPhoto(value) {
  if (!value) return '';
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m) return null;
  const decodedBytes = Math.floor(m[2].length * 3 / 4);
  return decodedBytes <= 600 * 1024 ? value : null;
}
let shippingReady = false;
async function ensureShipping(env) {
  if (shippingReady) return true;
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS shipping_rates (
      state TEXT PRIMARY KEY,
      fee_paise INTEGER NOT NULL DEFAULT 7900,
      days_min INTEGER NOT NULL DEFAULT 4,
      days_max INTEGER NOT NULL DEFAULT 7,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    const settings = await getSettings(env).catch(() => ({}));
    const fee = Number(settings.shipping_fee_paise || 7900);
    const dMin = Math.max(1, Math.floor(Number(settings.shipping_days_min || 4)) || 4);
    const dMax = Math.max(dMin, Math.floor(Number(settings.shipping_days_max || 7)) || 7);
    for (const state of IN_STATES) {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO shipping_rates(state, fee_paise, days_min, days_max, enabled) VALUES (?, ?, ?, ?, 1)')
        .bind(state, fee, dMin, dMax).run();
    }
    shippingReady = true;
    return true;
  } catch { return false; }
}
async function listShippingRates(env) {
  const settings = await getSettings(env).catch(() => ({}));
  const defaults = {
    fee_paise: Number(settings.shipping_fee_paise || 7900),
    days_min: Math.max(1, Math.floor(Number(settings.shipping_days_min || 4)) || 4),
    days_max: Math.max(1, Math.floor(Number(settings.shipping_days_max || 7)) || 7),
    free_shipping_threshold_paise: Number(settings.free_shipping_threshold_paise || 99900),
  };
  if (defaults.days_max < defaults.days_min) defaults.days_max = defaults.days_min;
  let rows = [];
  if (await ensureShipping(env)) {
    try {
      rows = (await env.DB.prepare('SELECT * FROM shipping_rates').all()).results || [];
    } catch { rows = []; }
  }
  const byState = new Map(rows.map((r) => [String(r.state).toLowerCase(), r]));
  const rates = IN_STATES.map((state) => {
    const r = byState.get(state.toLowerCase());
    return r
      ? { state, fee_paise: Number(r.fee_paise), days_min: Number(r.days_min), days_max: Number(r.days_max), enabled: !!r.enabled }
      : { state, fee_paise: defaults.fee_paise, days_min: defaults.days_min, days_max: defaults.days_max, enabled: true };
  });
  return { rates, defaults };
}
async function shippingForState(env, rawState) {
  const { rates, defaults } = await listShippingRates(env);
  const state = canonicalState(rawState);
  const rate = rates.find((r) => r.state.toLowerCase() === state.toLowerCase());
  if (rate) return { ...rate, free_shipping_threshold_paise: defaults.free_shipping_threshold_paise };
  return { state, fee_paise: defaults.fee_paise, days_min: defaults.days_min,
    days_max: defaults.days_max, enabled: true,
    free_shipping_threshold_paise: defaults.free_shipping_threshold_paise };
}
function validShippingRow(r) {
  const state = canonicalState(r && r.state);
  if (!IN_STATES.includes(state)) return { error: `Unknown state “${clean(r && r.state, 60)}”.` };
  const fee = Math.round(Number(r.fee_paise));
  const daysMin = Math.floor(Number(r.days_min));
  const daysMax = Math.floor(Number(r.days_max));
  if (!Number.isFinite(fee) || fee < 0 || fee > 10000000) return { error: `Shipping for ${state} must be a valid amount.` };
  if (!Number.isInteger(daysMin) || daysMin < 1 || daysMin > 60 ||
      !Number.isInteger(daysMax) || daysMax < daysMin || daysMax > 90) {
    return { error: `Delivery days for ${state} must be a valid range (min ≤ max).` };
  }
  return { row: { state, fee_paise: fee, days_min: daysMin, days_max: daysMax, enabled: r.enabled === false || r.enabled === 0 ? 0 : 1 } };
}

// ---- Customer reviews (real, signed-in only; no seeded/fake reviews) ----
let reviewsReady = false;
async function ensureReviews(env) {
  if (reviewsReady) return true;
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(product_id, user_id))`).run();
    await env.DB.prepare(
      'CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, created_at DESC)').run();
    reviewsReady = true;
    return true;
  } catch { return false; }
}
async function productReviews(env, productId) {
  if (!(await ensureReviews(env))) return { summary: { count: 0, average: 0, bars: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }, reviews: [] };
  const reviews = (await env.DB.prepare(
    `SELECT id, product_id, user_name, rating, body, created_at FROM reviews
     WHERE product_id = ? ORDER BY created_at DESC, id DESC LIMIT 50`).bind(productId).all()).results || [];
  const agg = await env.DB.prepare(
    'SELECT COUNT(*) AS n, COALESCE(AVG(rating), 0) AS avg FROM reviews WHERE product_id = ?')
    .bind(productId).first();
  const barRows = (await env.DB.prepare(
    'SELECT rating, COUNT(*) AS n FROM reviews WHERE product_id = ? GROUP BY rating')
    .bind(productId).all()).results || [];
  const bars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of barRows) if (bars[r.rating] !== undefined) bars[r.rating] = Number(r.n);
  return {
    summary: { count: Number(agg?.n || 0), average: Math.round(Number(agg?.avg || 0) * 10) / 10, bars },
    reviews,
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const parts = (Array.isArray(params.path) ? params.path : [params.path]).filter(Boolean);
  const route = parts.join('/');
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: SECURITY_HEADERS });
  if (!env.DB) return err('Database binding DB is not configured yet.', 503, 'db_not_configured');

  try {
    // ---- Public ----
    if (method === 'GET' && route === 'health') return json({ ok: true, store: 'Made With Love Crochet' });

    if (method === 'GET' && route === 'config') {
      const cfg = await razorpayConfig(env);
      return json({
        store_name: cfg.settings.store_name || 'Made With Love Crochet',
        instagram_url: cfg.settings.instagram_url || 'https://www.instagram.com/made_withlove_crochet/',
        payments_configured: !!(cfg.keyId && cfg.keySecret),
        email_configured: emailConfigFrom(env, cfg.settings).configured,
        razorpay_key_id: cfg.keyId || '',
        free_shipping_threshold_paise: Number(cfg.settings.free_shipping_threshold_paise || 99900),
        shipping_fee_paise: Number(cfg.settings.shipping_fee_paise || 7900),
        shipping_days_min: Math.max(1, Math.floor(Number(cfg.settings.shipping_days_min || 4)) || 4),
        shipping_days_max: Math.max(1, Math.floor(Number(cfg.settings.shipping_days_max || 7)) || 7),
        return_policy: cfg.settings.return_policy || DEFAULT_RETURN_POLICY,
        whatsapp_number: /^\d{10,15}$/.test(String(cfg.settings.whatsapp_number || '').replace(/\D/g, ''))
          ? String(cfg.settings.whatsapp_number).replace(/\D/g, '') : '918985822432',
        about_photo: validAboutPhoto(cfg.settings.about_photo || '') || '',
        about_title: clean(cfg.settings.about_title, 80) || DEFAULT_ABOUT_TITLE,
        about_story: clean(cfg.settings.about_story, 3000) || DEFAULT_ABOUT_STORY,
      });
    }

    if (method === 'GET' && route === 'products') {
      const products = await listProducts(env, {
        category: clean(url.searchParams.get('category'), 80),
        q: clean(url.searchParams.get('q'), 80),
      });
      return json({ products });
    }

    if (method === 'GET' && route === 'categories') {
      return json({ categories: await listCategories(env) });
    }

    if (method === 'GET' && route === 'shipping') {
      const stateParam = clean(url.searchParams.get('state'), 80);
      if (stateParam) return json({ shipping: await shippingForState(env, stateParam) });
      return json(await listShippingRates(env));
    }

    if (method === 'GET' && parts[0] === 'products' && parts[1] && parts[2] === 'reviews') {
      const productId = Number(parts[1]);
      if (!Number.isInteger(productId)) return err('Product not found.', 404);
      const product = await env.DB.prepare('SELECT id FROM products WHERE id = ? AND active = 1').bind(productId).first();
      if (!product) return err('Product not found.', 404);
      return json(await productReviews(env, productId));
    }

    if (method === 'POST' && parts[0] === 'products' && parts[1] && parts[2] === 'reviews') {
      const user = await authUser(request, env);
      if (!user) return err('Please sign in to write a review.', 401);
      const productId = Number(parts[1]);
      if (!Number.isInteger(productId)) return err('Product not found.', 404);
      const product = await env.DB.prepare('SELECT id FROM products WHERE id = ? AND active = 1').bind(productId).first();
      if (!product) return err('Product not found.', 404);
      if (await rateLimited(env, 'review', `${clientIp(request)}:${user.id}`, 20, 3600)) {
        return err('Too many reviews. Please wait a while and try again.', 429, 'rate_limited');
      }
      await recordAttempt(env, 'review', `${clientIp(request)}:${user.id}`);
      const body = await readJson(request);
      const rating = Math.floor(Number(body.rating));
      const text = clean(body.body, 1000);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return err('Please pick a star rating (1–5).');
      if (text.length < 3) return err('Please write a few words about the product.');
      if (/[<>{}]/.test(text)) return err('Review cannot contain < > { } characters.');
      if (!(await ensureReviews(env))) return err('Reviews are not available yet. Please try again.', 503);
      await env.DB.prepare(
        `INSERT INTO reviews(product_id, user_id, user_name, rating, body) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(product_id, user_id) DO UPDATE SET
           user_name = excluded.user_name, rating = excluded.rating, body = excluded.body,
           updated_at = datetime('now')`)
        .bind(productId, user.id, clean(user.name, 80), rating, text).run();
      return json(await productReviews(env, productId), 201);
    }

    if (method === 'GET' && parts[0] === 'products' && parts[1]) {
      await ensureVariantColumns(env);
      const key = decodeURIComponent(parts[1]);
      const row = /^\d+$/.test(key)
        ? await env.DB.prepare('SELECT * FROM products WHERE id = ? AND active = 1').bind(Number(key)).first()
        : await env.DB.prepare('SELECT * FROM products WHERE slug = ? AND active = 1').bind(key).first();
      if (!row) return err('Product not found.', 404);
      const images = (await env.DB.prepare(
        'SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id').bind(row.id).all()).results || [];
      return json({ product: shapeProduct(row, images) });
    }

    if (method === 'POST' && route === 'orders/track') {
      if (await rateLimited(env, 'track', clientIp(request), 30, 900)) {
        return err('Too many attempts. Please wait a few minutes and try again.', 429, 'rate_limited');
      }
      await recordAttempt(env, 'track', clientIp(request));
      const body = await readJson(request);
      const code = clean(body.code, 40).toUpperCase();
      const email = clean(body.email, 160).toLowerCase();
      if (!code || !validEmail(email)) return err('Enter your order code and the email used at checkout.');
      const order = await env.DB.prepare('SELECT * FROM orders WHERE code = ? AND email = ?').bind(code, email).first();
      if (!order) return err('No order found for that code and email.', 404);
      return json({ order: await orderWithItems(env, order) });
    }

    // ---- Auth ----
    if (method === 'POST' && route === 'auth/register') {
      if (await rateLimited(env, 'register', clientIp(request), 10, 3600)) {
        return err('Too many attempts. Please wait a while and try again.', 429, 'rate_limited');
      }
      await recordAttempt(env, 'register', clientIp(request));
      const body = await readJson(request);
      const name = clean(body.name, 80);
      const email = clean(body.email, 160).toLowerCase();
      const password = String(body.password || '');
      if (name.length < 2) return err('Please enter your name.');
      if (!validEmail(email)) return err('Please enter a valid email.');
      if (password.length < 10) return err('Password must be at least 10 characters.');
      const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (existing) return err('Could not create an account with these details. If you already have an account, please sign in.', 409);
      const role = adminEmails(env).includes(email) ? 'owner' : 'customer';
      const passwordHash = await hashPassword(password);
      const res = await env.DB.prepare(
        'INSERT INTO users(name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .bind(name, email, passwordHash, role).run();
      const user = await env.DB.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
        .bind(res.meta.last_row_id).first();
      return json({ token: await signJwt(env, user), user: publicUser(user, env) }, 201);
    }

    if (method === 'POST' && route === 'auth/login') {
      const body = await readJson(request);
      const email = clean(body.email, 160).toLowerCase();
      const password = String(body.password || '');
      const bucketKey = `${clientIp(request)}:${email}`;
      if (await rateLimited(env, 'login', bucketKey, 10, 900)) {
        return err('Too many failed sign-in attempts. Please wait 15 minutes and try again.', 429, 'rate_limited');
      }
      const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
      // Verify against a dummy hash when the email is unknown so response
      // timing does not reveal whether an account exists.
      const stored = user ? user.password_hash
        : 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      const passwordOk = await verifyPassword(password, stored);
      if (!user || !passwordOk) {
        await recordAttempt(env, 'login', bucketKey);
        return err('Email or password is incorrect.', 401);
      }
      return json({ token: await signJwt(env, user), user: publicUser(user, env) });
    }

    if (method === 'GET' && route === 'auth/me') {
      const user = await authUser(request, env);
      if (!user) return err('Please sign in.', 401);
      return json({ user: publicUser(user, env) });
    }

    if (method === 'GET' && route === 'orders/mine') {
      const user = await authUser(request, env);
      if (!user) return err('Please sign in.', 401);
      const orders = (await env.DB.prepare(
        'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100')
        .bind(user.id).all()).results || [];
      const out = [];
      for (const o of orders) out.push(await orderWithItems(env, o));
      return json({ orders: out });
    }

    // ---- Razorpay payments (no COD) ----
    if (method === 'POST' && route === 'payments/razorpay/create-order') {
      if (await rateLimited(env, 'create_order', clientIp(request), 30, 3600)) {
        return err('Too many checkout attempts. Please wait a while and try again.', 429, 'rate_limited');
      }
      await recordAttempt(env, 'create_order', clientIp(request));
      const cfg = await razorpayConfig(env);
      if (!cfg.keyId || !cfg.keySecret) {
        return err('Online payments are being set up. Please check back shortly or DM us on Instagram.',
          503, 'payments_not_configured');
      }
      const body = await readJson(request);
      const customer = body.customer || {};
      const name = clean(customer.name, 80);
      const email = clean(customer.email, 160).toLowerCase();
      const phone = clean(customer.phone, 20).replace(/[^\d+]/g, '');
      const addressLine = clean(customer.address_line, 240);
      const city = clean(customer.city, 80);
      const state = clean(customer.state, 80);
      const pincode = clean(customer.pincode, 12);
      const notes = clean(customer.notes, 300);
      if (name.length < 2 || !validEmail(email) || phone.replace(/\D/g, '').length < 10 ||
          !addressLine || !city || !state || !/^\d{6}$/.test(pincode)) {
        return err('Please complete name, valid email, 10-digit phone, address, city, state and 6-digit PIN code.');
      }
      const cart = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
      if (!cart.length) return err('Your bag is empty.');

      const lines = [];
      let subtotal = 0;
      for (const item of cart) {
        const productId = Number(item.product_id);
        const quantity = Math.floor(Number(item.quantity));
        if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
          return err('One item in your bag is invalid.');
        }
        await ensureVariantColumns(env);
        const product = await env.DB.prepare('SELECT * FROM products WHERE id = ? AND active = 1').bind(productId).first();
        if (!product) return err('One product in your bag is no longer available.', 409);
        if (product.stock < quantity) return err(`Only ${product.stock} left of ${product.name}.`, 409);
        const colors = product.colors_enabled === 0 ? [] : parseColors(product.colors);
        let variant = '';
        if (colors.length) {
          const wanted = clean(item.variant || item.color, 40).toLowerCase();
          const match = wanted ? colors.find((c) => c.name.toLowerCase() === wanted) : colors[0];
          if (!match) return err(`Please choose a colour for ${product.name}.`, 409, 'invalid_variant');
          variant = match.name;
        }
        subtotal += product.price_paise * quantity;
        lines.push({ product, quantity, variant });
      }
      const freeThreshold = Number(cfg.settings.free_shipping_threshold_paise || 99900);
      const stateRate = await shippingForState(env, state);
      if (!stateRate.enabled) {
        return err(`Sorry, we do not deliver to ${stateRate.state} yet. Please DM us on Instagram.`, 409, 'delivery_unavailable');
      }
      const shipping = subtotal >= freeThreshold ? 0 : stateRate.fee_paise;
      const total = subtotal + shipping;
      const user = await authUser(request, env);
      const code = 'MWL-' + [...crypto.getRandomValues(new Uint8Array(6))]
        .map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

      const inserted = await env.DB.prepare(
        `INSERT INTO orders(code, user_id, customer_name, email, phone, address_line, city, state, pincode, notes,
          subtotal_paise, shipping_paise, total_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(code, user ? user.id : null, name, email, phone, addressLine, city, stateRate.state, pincode, notes,
          subtotal, shipping, total).run();
      const orderId = inserted.meta.last_row_id;
      const hasVariant = await ensureVariantColumns(env);
      for (const line of lines) {
        if (hasVariant) {
          await env.DB.prepare(
            'INSERT INTO order_items(order_id, product_id, product_name, unit_price_paise, quantity, variant) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(orderId, line.product.id, line.product.name, line.product.price_paise, line.quantity, line.variant || '').run();
        } else {
          await env.DB.prepare(
            'INSERT INTO order_items(order_id, product_id, product_name, unit_price_paise, quantity) VALUES (?, ?, ?, ?, ?)')
            .bind(orderId, line.product.id, line.product.name, line.product.price_paise, line.quantity).run();
        }
      }

      const razorpayRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Basic ' + btoa(`${cfg.keyId}:${cfg.keySecret}`),
        },
        body: JSON.stringify({ amount: total, currency: 'INR', receipt: code, notes: { order_code: code } }),
      });
      const razorpayOrder = await razorpayRes.json().catch(() => ({}));
      if (!razorpayRes.ok || !razorpayOrder.id) {
        await env.DB.prepare(
          "UPDATE orders SET status='payment_failed', payment_status='failed', updated_at=datetime('now') WHERE id=?")
          .bind(orderId).run();
        return err('Could not start Razorpay checkout: ' + clean(razorpayOrder.error?.description || ('HTTP '+razorpayRes.status), 200), 502, 'razorpay_error');
      }
      await env.DB.prepare('UPDATE orders SET razorpay_order_id = ? WHERE id = ?')
        .bind(razorpayOrder.id, orderId).run();
      return json({
        key_id: cfg.keyId, razorpay_order_id: razorpayOrder.id, amount_paise: total,
        currency: 'INR', order_code: code,
        customer: { name, email, phone },
      }, 201);
    }

    if (method === 'POST' && route === 'payments/razorpay/verify') {
      const cfg = await razorpayConfig(env);
      if (!cfg.keySecret) return err('Online payments are being set up.', 503, 'payments_not_configured');
      const body = await readJson(request);
      const razorpayOrderId = clean(body.razorpay_order_id, 80);
      const paymentId = clean(body.razorpay_payment_id, 80);
      const signature = clean(body.razorpay_signature, 200);
      if (!razorpayOrderId || !paymentId || !signature) return err('Missing payment details.');
      const order = await env.DB.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?')
        .bind(razorpayOrderId).first();
      if (!order) return err('Order not found.', 404);
      const expected = await hmacHex(cfg.keySecret, `${razorpayOrderId}|${paymentId}`);
      if (!timingSafeEqual(expected, signature)) {
        return err('Payment verification failed. If money was deducted, contact us with your order code.', 400);
      }
      const paid = await markPaid(env, order, paymentId);
      const emailSent = await queueOrderConfirmation(context, paid);
      return json({ order: await orderWithItems(env, paid), email_sent: emailSent });
    }

    if (method === 'POST' && route === 'payments/razorpay/webhook') {
      const cfg = await razorpayConfig(env);
      if (!cfg.webhookSecret) return err('Webhook not configured.', 503);
      const raw = await request.text();
      if (raw.length > 100000) return err('Payload too large.', 413);
      const signature = request.headers.get('x-razorpay-signature') || '';
      const expected = await hmacHex(cfg.webhookSecret, raw);
      if (!timingSafeEqual(expected, signature)) return err('Invalid webhook signature.', 400);
      let event;
      try { event = JSON.parse(raw); } catch { return err('Invalid webhook payload.'); }
      const entity = event?.payload?.payment?.entity || event?.payload?.order?.entity || {};
      const razorpayOrderId = entity.order_id || entity.id;
      if (razorpayOrderId) {
        const order = await env.DB.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?')
          .bind(razorpayOrderId).first();
        if (order) {
          if (['payment.captured', 'order.paid'].includes(event.event)) {
            const paid = await markPaid(env, order, entity.id && String(entity.id).startsWith('pay_') ? entity.id : order.razorpay_payment_id);
            await queueOrderConfirmation(context, paid);
          } else if (event.event === 'payment.failed' && order.payment_status !== 'paid') {
            await env.DB.prepare(
              "UPDATE orders SET status='payment_failed', payment_status='failed', updated_at=datetime('now') WHERE id=?")
              .bind(order.id).run();
          }
        }
      }
      return json({ ok: true });
    }

    // ---- Admin ----
    if (parts[0] === 'admin') {
      const user = await authUser(request, env);
      if (!user) return err('Please sign in.', 401);
      if (!isOwner(user, env)) return err('Owner access only.', 403);

      if (method === 'GET' && route === 'admin/categories') {
        return json({ categories: await listCategories(env) });
      }

      if (method === 'POST' && route === 'admin/categories') {
        const body = await readJson(request);
        const { name, error: nameError } = validCategoryName(body.name);
        if (nameError) return err(nameError);
        if (!(await ensureCategories(env))) return err('Categories are not available yet. Please try again.', 503);
        const dupe = await env.DB.prepare('SELECT id FROM categories WHERE name = ? COLLATE NOCASE')
          .bind(name).first();
        if (dupe) return err(`Category “${name}” already exists.`, 409, 'category_exists');
        let sortOrder = Math.floor(Number(body.sort_order));
        if (!Number.isFinite(sortOrder)) {
          const row = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM categories').first();
          sortOrder = (row ? row.m : -1) + 1;
        }
        const res = await env.DB.prepare('INSERT INTO categories(name, sort_order) VALUES (?, ?)')
          .bind(name, sortOrder).run();
        const category = await env.DB.prepare('SELECT * FROM categories WHERE id = ?')
          .bind(res.meta.last_row_id).first();
        return json({ category: { ...category, product_count: 0 }, categories: await listCategories(env) }, 201);
      }

      if (method === 'PUT' && parts[1] === 'categories' && parts[2]) {
        const id = Number(parts[2]);
        if (!Number.isInteger(id)) return err('Category not found.', 404);
        if (!(await ensureCategories(env))) return err('Categories are not available yet. Please try again.', 503);
        const existing = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
        if (!existing) return err('Category not found.', 404);
        const body = await readJson(request);

        // Reorder: swap sort_order with the neighbour in that direction.
        if (body.move === 'up' || body.move === 'down') {
          const all = (await env.DB.prepare(
            'SELECT * FROM categories ORDER BY sort_order ASC, id ASC').all()).results || [];
          const idx = all.findIndex((c) => c.id === id);
          const swapIdx = body.move === 'up' ? idx - 1 : idx + 1;
          if (idx === -1 || swapIdx < 0 || swapIdx >= all.length) {
            return json({ categories: await listCategories(env) });
          }
          // Normalise to dense sort orders, then swap — avoids ties.
          const reordered = [...all];
          [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
          for (let i = 0; i < reordered.length; i++) {
            if (reordered[i].sort_order !== i) {
              await env.DB.prepare('UPDATE categories SET sort_order = ? WHERE id = ?')
                .bind(i, reordered[i].id).run();
            }
          }
          return json({ categories: await listCategories(env) });
        }

        let name = existing.name;
        if (body.name !== undefined) {
          const checked = validCategoryName(body.name);
          if (checked.error) return err(checked.error);
          name = checked.name;
          const dupe = await env.DB.prepare(
            'SELECT id FROM categories WHERE name = ? COLLATE NOCASE AND id != ?').bind(name, id).first();
          if (dupe) return err(`Category “${name}” already exists.`, 409, 'category_exists');
        }
        let sortOrder = existing.sort_order;
        if (body.sort_order !== undefined) {
          sortOrder = Math.floor(Number(body.sort_order));
          if (!Number.isFinite(sortOrder)) return err('Sort order must be a number.');
        }
        await env.DB.prepare('UPDATE categories SET name = ?, sort_order = ? WHERE id = ?')
          .bind(name, sortOrder, id).run();
        // Rename cascade: products store the category name.
        let productsUpdated = 0;
        if (name !== existing.name) {
          const res = await env.DB.prepare(
            "UPDATE products SET category = ?, updated_at=datetime('now') WHERE category = ? COLLATE NOCASE")
            .bind(name, existing.name).run();
          productsUpdated = res.meta ? res.meta.changes : 0;
        }
        const category = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
        return json({ category, products_updated: productsUpdated, categories: await listCategories(env) });
      }

      if (method === 'DELETE' && parts[1] === 'categories' && parts[2]) {
        const id = Number(parts[2]);
        if (!Number.isInteger(id)) return err('Category not found.', 404);
        if (!(await ensureCategories(env))) return err('Categories are not available yet. Please try again.', 503);
        const existing = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
        if (!existing) return err('Category not found.', 404);
        const row = await env.DB.prepare(
          'SELECT COUNT(*) AS n FROM products WHERE category = ? COLLATE NOCASE').bind(existing.name).first();
        const productCount = row ? row.n : 0;
        if (productCount > 0) {
          return json({
            error: `“${existing.name}” still has ${productCount} product${productCount === 1 ? '' : 's'}. Move ${productCount === 1 ? 'it' : 'them'} to another category first, then delete.`,
            code: 'category_in_use', product_count: productCount,
          }, 409);
        }
        await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
        return json({ ok: true, categories: await listCategories(env) });
      }

      if (method === 'GET' && route === 'admin/shipping') {
        return json(await listShippingRates(env));
      }

      if (method === 'PUT' && route === 'admin/shipping') {
        const body = await readJson(request);
        if (!(await ensureShipping(env))) return err('Shipping settings are not available yet. Please try again.', 503);
        const rawRates = Array.isArray(body.rates) ? body.rates.slice(0, IN_STATES.length) : [];
        const rows = [];
        for (const r of rawRates) {
          const checked = validShippingRow(r);
          if (checked.error) return err(checked.error);
          rows.push(checked.row);
        }
        const settingUpdates = {};
        if (body.default_fee_paise !== undefined) {
          const fee = Math.round(Number(body.default_fee_paise));
          if (!Number.isFinite(fee) || fee < 0 || fee > 10000000) return err('Default shipping must be a valid amount.');
          settingUpdates.shipping_fee_paise = String(fee);
        }
        if (body.default_days_min !== undefined || body.default_days_max !== undefined) {
          const dMin = Math.floor(Number(body.default_days_min));
          const dMax = Math.floor(Number(body.default_days_max));
          if (!Number.isInteger(dMin) || dMin < 1 || dMin > 60 ||
              !Number.isInteger(dMax) || dMax < dMin || dMax > 90) {
            return err('Default delivery days must be a valid range (min ≤ max).');
          }
          settingUpdates.shipping_days_min = String(dMin);
          settingUpdates.shipping_days_max = String(dMax);
        }
        if (body.free_shipping_threshold_paise !== undefined) {
          const threshold = Math.round(Number(body.free_shipping_threshold_paise));
          if (!Number.isFinite(threshold) || threshold < 0 || threshold > 10000000) {
            return err('Free-shipping threshold must be a valid amount.');
          }
          settingUpdates.free_shipping_threshold_paise = String(threshold);
        }
        for (const row of rows) {
          await env.DB.prepare(
            `INSERT INTO shipping_rates(state, fee_paise, days_min, days_max, enabled, updated_at)
             VALUES (?, ?, ?, ?, ?, datetime('now'))
             ON CONFLICT(state) DO UPDATE SET fee_paise = excluded.fee_paise,
               days_min = excluded.days_min, days_max = excluded.days_max,
               enabled = excluded.enabled, updated_at = datetime('now')`)
            .bind(row.state, row.fee_paise, row.days_min, row.days_max, row.enabled).run();
        }
        for (const [key, value] of Object.entries(settingUpdates)) {
          await env.DB.prepare(
            `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`)
            .bind(key, value).run();
        }
        return json(await listShippingRates(env));
      }

      if (method === 'GET' && route === 'admin/reviews') {
        if (!(await ensureReviews(env))) return json({ reviews: [] });
        const reviews = (await env.DB.prepare(
          `SELECT r.id, r.product_id, r.user_name, r.rating, r.body, r.created_at,
                  p.name AS product_name
           FROM reviews r LEFT JOIN products p ON p.id = r.product_id
           ORDER BY r.created_at DESC, r.id DESC LIMIT 200`).all()).results || [];
        return json({ reviews });
      }

      if (method === 'DELETE' && parts[1] === 'reviews' && parts[2]) {
        if (!(await ensureReviews(env))) return err('Reviews are not available yet.', 503);
        await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(Number(parts[2])).run();
        return json({ ok: true });
      }

      if (method === 'GET' && route === 'admin/products') {
        return json({ products: await listProducts(env, { admin: true }) });
      }

      if ((method === 'POST' && route === 'admin/products') ||
          (method === 'PUT' && parts[1] === 'products' && parts[2])) {
        const body = await readJson(request, 6500000);
        const name = clean(body.name, 120);
        const category = clean(body.category, 80);
        const description = clean(body.description, 1200);
        const price = Math.round(Number(body.price_paise));
        const compare = body.compare_at_paise == null || body.compare_at_paise === ''
          ? null : Math.round(Number(body.compare_at_paise));
        const stock = Math.floor(Number(body.stock || 0));
        const rawImages = (Array.isArray(body.images) ? body.images : [])
          .map((i) => String(typeof i === 'string' ? i : (i && i.url) || '').trim())
          .filter(Boolean).slice(0, 8);
        const images = [];
        for (const u of rawImages) {
          if (/^https:\/\/\S+$/.test(u) && u.length <= 600) { images.push(u); continue; }
          const m = u.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
          if (m) {
            const decodedBytes = Math.floor(m[2].length * 3 / 4);
            if (decodedBytes > 600 * 1024) {
              return err('One photo is too large (over 600 KB after resizing). Please use a smaller photo.', 413, 'image_too_large');
            }
            images.push(u); continue;
          }
          return err('Photos must be uploaded images (JPG/PNG/WebP) or https image links.');
        }
        const makeDays = body.make_days === undefined || body.make_days === '' ? 0 : Math.floor(Number(body.make_days));
        if (!Number.isInteger(makeDays) || makeDays < 0 || makeDays > 60) {
          return err('Days to make must be a whole number between 0 and 60.');
        }
        const checkedColors = validateColors(body.colors);
        if (checkedColors.error) return err(checkedColors.error);
        const colorsJson = JSON.stringify(checkedColors.colors);
        const colorsEnabled = body.colors_enabled === undefined
          ? (checkedColors.colors.length ? 1 : 0) : (body.colors_enabled ? 1 : 0);
        if (colorsEnabled && !checkedColors.colors.length) {
          return err('Colour choice is on — add at least one colour, or turn colour choice off.');
        }
        const hasColorsColumn = await ensureVariantColumns(env);
        if (!name || !category || !Number.isFinite(price) || price < 0 || price > 100000000 ||
            (compare != null && (!Number.isFinite(compare) || compare < 0 || compare > 100000000)) ||
            !Number.isFinite(stock) || stock < 0 || stock > 100000 || !images.length) {
          return err('Name, category, valid price, stock and at least one photo are required.');
        }
        if (await ensureCategories(env)) {
          try {
            const row = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM categories').first();
            await env.DB.prepare('INSERT OR IGNORE INTO categories(name, sort_order) VALUES (?, ?)')
              .bind(category, (row ? row.m : -1) + 1).run();
          } catch { /* product save must not fail on category bookkeeping */ }
        }
        const slug = clean(body.slug, 120).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
          name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        let productId;
        if (method === 'POST') {
          const res = hasColorsColumn
            ? await env.DB.prepare(
              `INSERT INTO products(slug, name, category, description, price_paise, compare_at_paise, stock, active, featured, colors, colors_enabled, make_days)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
              .bind(slug, name, category, description, price, compare, stock,
                body.active === false ? 0 : 1, body.featured ? 1 : 0, colorsJson, colorsEnabled, makeDays).run()
            : await env.DB.prepare(
              `INSERT INTO products(slug, name, category, description, price_paise, compare_at_paise, stock, active, featured)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
              .bind(slug, name, category, description, price, compare, stock,
                body.active === false ? 0 : 1, body.featured ? 1 : 0).run();
          productId = res.meta.last_row_id;
        } else {
          productId = Number(parts[2]);
          const existing = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(productId).first();
          if (!existing) return err('Product not found.', 404);
          if (hasColorsColumn) {
            await env.DB.prepare(
              `UPDATE products SET slug=?, name=?, category=?, description=?, price_paise=?, compare_at_paise=?,
               stock=?, active=?, featured=?, colors=?, colors_enabled=?, make_days=?, updated_at=datetime('now') WHERE id=?`)
              .bind(slug, name, category, description, price, compare, stock,
                body.active === false ? 0 : 1, body.featured ? 1 : 0, colorsJson, colorsEnabled, makeDays, productId).run();
          } else {
            await env.DB.prepare(
              `UPDATE products SET slug=?, name=?, category=?, description=?, price_paise=?, compare_at_paise=?,
               stock=?, active=?, featured=?, updated_at=datetime('now') WHERE id=?`)
              .bind(slug, name, category, description, price, compare, stock,
                body.active === false ? 0 : 1, body.featured ? 1 : 0, productId).run();
          }
          await env.DB.prepare('DELETE FROM product_images WHERE product_id = ?').bind(productId).run();
        }
        for (let i = 0; i < images.length; i++) {
          await env.DB.prepare(
            'INSERT INTO product_images(product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)')
            .bind(productId, images[i], name, i).run();
        }
        const all = await listProducts(env, { admin: true });
        return json({ product: all.find((p) => p.id === productId) }, method === 'POST' ? 201 : 200);
      }

      if (method === 'DELETE' && parts[1] === 'products' && parts[2]) {
        await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(parts[2])).run();
        return json({ ok: true });
      }

      if (method === 'GET' && route === 'admin/orders') {
        const orders = (await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 200').all()).results || [];
        const out = [];
        for (const o of orders) out.push(await orderWithItems(env, o));
        return json({ orders: out });
      }

      if (method === 'PATCH' && parts[1] === 'orders' && parts[2]) {
        const body = await readJson(request);
        const status = clean(body.status, 40);
        if (!['pending_payment', 'confirmed', 'making', 'shipped', 'delivered', 'cancelled', 'payment_failed'].includes(status)) {
          return err('Invalid order status.');
        }
        const existing = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(Number(parts[2])).first();
        if (!existing) return err('Order not found.', 404);
        await env.DB.prepare("UPDATE orders SET status = ?, updated_at=datetime('now') WHERE id = ?")
          .bind(status, Number(parts[2])).run();
        const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(Number(parts[2])).first();
        const emailQueued = existing.status !== status
          ? await queueStatusEmail(context, order) : false;
        return json({ order: await orderWithItems(env, order), email_queued: emailQueued });
      }

      if (method === 'GET' && route === 'admin/customers') {
        const customers = (await env.DB.prepare(
          `SELECT u.id, u.name, u.email, u.role, u.created_at, COUNT(o.id) AS orders_count
           FROM users u LEFT JOIN orders o ON o.user_id = u.id OR o.email = u.email
           GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`).all()).results || [];
        return json({ customers });
      }

      if (method === 'GET' && route === 'admin/settings') {
        const cfg = await razorpayConfig(env);
        return json({
          settings: publicSettings(cfg.settings),
          ...razorpaySettingsStatus(env, cfg),
          owner_emails: adminEmails(env),
          ...emailSettingsStatus(env, cfg.settings),
        });
      }

      if (method === 'POST' && route === 'admin/test-email') {
        if (await rateLimited(env, 'test_email', `${user.id}:${clientIp(request)}`, 10, 3600)) {
          return json({
            ok: false,
            error: 'Too many test emails. Please wait a while and try again.',
            description: 'Too many test emails. Please wait a while and try again.',
            code: 'rate_limited',
          }, 429);
        }
        await recordAttempt(env, 'test_email', `${user.id}:${clientIp(request)}`);
        const settings = await getSettings(env).catch(() => ({}));
        const cfg = emailConfigFrom(env, settings);
        if (!cfg.configured) {
          const description = 'Order emails are not set up yet. Save a Resend API Key in Settings first.';
          return json({ ok: false, error: description, description, code: 'email_not_configured' }, 503);
        }
        const recipients = [...new Set([...adminEmails(env), user.email]
          .map((e) => String(e || '').trim().toLowerCase()).filter(validEmail))];
        if (!recipients.length) {
          const description = 'No owner email address is configured for the test email.';
          return json({ ok: false, error: description, description, code: 'owner_email_missing' }, 503);
        }
        try {
          const result = await deliverEmail(env, {
            to: recipients,
            subject: 'Test email — Made With Love Crochet',
            html: `<div style="font-family:Arial,sans-serif;color:#3d2430;line-height:1.6">
              <h1 style="color:#b92c5b">Made With Love Crochet</h1>
              <p>This is a test email from your store Owner Dashboard.</p>
              <p>If you received it, Resend is connected and order emails can be sent from <strong>${escHtml(cfg.from)}</strong>.</p>
            </div>`,
            text: `Made With Love Crochet\n\nThis is a test email from your store Owner Dashboard. If you received it, Resend is connected and order emails can be sent from ${cfg.from}.`,
          }, settings);
          if (!result) throw new Error('Resend is not configured.');
          const description = `Test email sent to ${recipients.join(', ')}.`;
          return json({
            ok: true,
            message: description,
            description,
            sent_to: recipients,
            from: cfg.from,
            email_id: result && result.id ? String(result.id) : null,
          });
        } catch (e) {
          const detail = clean(e && e.message || e, 300).split(cfg.apiKey).join('[redacted]');
          const description = `Could not send test email: ${detail}`;
          return json({ ok: false, error: description, description, code: 'resend_error' }, 502);
        }
      }

      if (method === 'PUT' && route === 'admin/settings') {
        const body = await readJson(request, 950000);
        const allowed = ['store_name', 'instagram_url', 'whatsapp_number', 'razorpay_key_id',
          'razorpay_key_secret', 'razorpay_webhook_secret', 'resend_api_key', 'email_from',
          'free_shipping_threshold_paise', 'shipping_fee_paise',
          'shipping_days_min', 'shipping_days_max', 'return_policy',
          'about_photo', 'about_title', 'about_story'];
        const updates = [];
        for (const key of allowed) {
          if (key in body) {
            const limit = key === 'about_photo' ? 850000
              : key === 'about_story' ? 3000
              : key === 'return_policy' ? 2000
              : key === 'about_title' ? 80 : 300;
            let value = clean(body[key], limit);
            if (key === 'about_photo') {
              const photo = validAboutPhoto(value);
              if (photo === null) {
                return err('About photo must be an uploaded JPG, PNG or WebP image (auto-resized, max ~600KB).');
              }
              value = photo;
            }
            if (key === 'instagram_url' && value && !/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9_./-]*$/.test(value)) {
              return err('Instagram link must be an https://instagram.com/… URL.');
            }
            if (key === 'whatsapp_number') {
              value = value.replace(/\D/g, '');
              if (value && !/^\d{10,15}$/.test(value)) {
                return err('WhatsApp number must be 10–15 digits including country code, e.g. +91 98765 43210.');
              }
            }
            if ((key === 'free_shipping_threshold_paise' || key === 'shipping_fee_paise') &&
                value && (!/^\d+$/.test(value) || Number(value) > 10000000)) {
              return err('Shipping amounts must be whole numbers (in paise).');
            }
            if ((key === 'shipping_days_min' || key === 'shipping_days_max') &&
                value && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 90)) {
              return err('Delivery days must be whole numbers between 1 and 90.');
            }
            if (key === 'razorpay_key_id' && value && !/^rzp_(test|live)_[A-Za-z0-9]{8,}$/.test(value)) {
              return err('Razorpay Key ID should look like rzp_test_… or rzp_live_…');
            }
            if (key === 'razorpay_key_secret') {
              if (!value) continue; // blank = keep existing saved secret
              if (value.length < 10 || value.length > 200 || /\s/.test(value)) {
                return err('Razorpay Key Secret looks too short — paste the full secret (no spaces).');
              }
            }
            if (key === 'razorpay_webhook_secret') {
              if (!value) continue; // blank = keep existing saved secret
              if (value.length < 8 || value.length > 200 || /\s/.test(value)) {
                return err('Razorpay Webhook Secret should be at least 8 characters with no spaces.');
              }
            }
            if (key === 'resend_api_key') {
              if (!value) continue; // blank = keep existing saved key
              if (!/^re_[A-Za-z0-9_-]{8,}$/.test(value) || value.length > 200) {
                return err('Resend API Key should look like re_… — paste the full key (no spaces).');
              }
            }
            if (key === 'email_from') {
              const from = validEmailFrom(value);
              if (from === null) {
                return err('From email must be an email address, e.g. orders@madewithlovecrochet.com');
              }
              value = from;
            }
            updates.push([key, value]);
          }
        }
        for (const [key, value] of updates) {
          await env.DB.prepare(
            `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`)
            .bind(key, value).run();
        }
        const cfg = await razorpayConfig(env);
        return json({ settings: publicSettings(cfg.settings), ...razorpaySettingsStatus(env, cfg), ...emailSettingsStatus(env, cfg.settings) });
      }
    }

    return err('Not found.', 404);
  } catch (e) {
    if (e instanceof SyntaxError) return err('Invalid JSON body.');
    if (e && e.status === 413) return err(e.message, 413, 'payload_too_large');
    return err('Something went wrong. Please try again.', 500);
  }
}
