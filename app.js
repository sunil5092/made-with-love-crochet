/* Made With Love Crochet — shared-backend storefront (Cloudflare Pages + D1 + Razorpay) */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const DEFAULT_CATEGORIES = ['Amigurumi & Plushies','Bags & Totes','Flowers & Bouquets','Wearables','Baby & Kids','Home Decor','Accessories'];
let CATEGORIES = [...DEFAULT_CATEGORIES]; // replaced by /api/categories on load
const state = {
  products: [], categories: [], config: { payments_configured: false, free_shipping_threshold_paise: 99900, shipping_fee_paise: 7900, whatsapp_number: '', about_photo: '', about_title: '', about_story: '' },
  category: 'All', query: '', sort: 'featured', wishlistOnly: false,
  filters: { priceMin: null, priceMax: null, categories: [], inStock: false, featured: false, discount: false },
  shippingRates: [], deliveryState: localStorage.getItem('mwl_delivery_state') || '',
  cart: JSON.parse(localStorage.getItem('mwl_cart') || '[]'),
  wishlist: JSON.parse(localStorage.getItem('mwl_wishlist') || '[]'),
  token: localStorage.getItem('mwl_token') || '', user: null, adminTab: 'products',
};
const money = (paise) => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: paise % 100 ? 2 : 0 });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* ===== SEO: canonical product share URLs (?product=slug) + meta ===== */
const SITE_URL = 'https://madewithlovecrochet.com';
const SEO_DEFAULTS = {
  title: 'Made With Love Crochet — Handmade Crochet Bags, Flowers & Gifts in Hyderabad',
  description: 'Handmade crochet in Hyderabad — bags, forever flower bouquets, plushies, wearables, baby gifts and home decor, crocheted to order with love. Custom orders welcome; delivery across India.',
  url: SITE_URL + '/',
  image: SITE_URL + '/logo-512.webp',
};
const productSlug = (p) => p.slug || String(p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const productUrl = (p) => `${SITE_URL}/?product=${encodeURIComponent(productSlug(p))}`;
function setMeta(selector, attr, value) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}
function applySeo({ title, description, url, image }) {
  document.title = title;
  setMeta('meta[name="description"]', 'content', description);
  setMeta('link[rel="canonical"]', 'href', url);
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', description);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[property="og:image"]', 'content', image);
  setMeta('meta[name="twitter:title"]', 'content', title);
  setMeta('meta[name="twitter:description"]', 'content', description);
  setMeta('meta[name="twitter:image"]', 'content', image);
}
function setJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!data) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json'; el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}
function productJsonLd(p) {
  return {
    '@context': 'https://schema.org', '@type': 'Product',
    name: p.name,
    description: cleanDescription(p.description) || `${p.name} — handmade crochet by Made With Love Crochet, Hyderabad.`,
    image: (p.images || []).map((i) => i.url).filter(Boolean),
    category: p.category, sku: productSlug(p),
    brand: { '@type': 'Brand', name: 'Made With Love Crochet' },
    offers: {
      '@type': 'Offer', url: productUrl(p), priceCurrency: 'INR',
      price: (Number(p.price_paise || 0) / 100).toFixed(2),
      availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };
}
function updateSeoForProduct(p) {
  const img = p.images?.[0]?.url;
  applySeo({
    title: `${p.name} — Handmade Crochet | Made With Love Crochet`,
    description: `${p.name} · ${money(p.price_paise)} · ${cleanDescription(p.description) || 'Handmade crochet, made to order in Hyderabad.'} Custom colours available; delivery across India.`,
    url: productUrl(p),
    image: img && /^https:\/\//.test(img) ? img : SEO_DEFAULTS.image,
  });
  setJsonLd('productJsonLd', productJsonLd(p));
  try { history.replaceState(null, '', `?product=${encodeURIComponent(productSlug(p))}`); } catch { /* file:// */ }
}
function resetSeo() {
  if (!new URLSearchParams(location.search).has('product')) return;
  applySeo(SEO_DEFAULTS);
  setJsonLd('productJsonLd', null);
  try { history.replaceState(null, '', location.pathname); } catch { /* file:// */ }
}
function renderProductListJsonLd() {
  if (!state.products.length) return;
  setJsonLd('productListJsonLd', {
    '@context': 'https://schema.org', '@type': 'ItemList',
    name: 'Made With Love Crochet — handmade crochet collection',
    numberOfItems: state.products.length,
    itemListElement: state.products.map((p, i) => ({
      '@type': 'ListItem', position: i + 1, url: productUrl(p),
      item: productJsonLd(p),
    })),
  });
}
const heartSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20.5C7 16.5 3.5 13.2 3.5 9.6 3.5 6.9 5.6 5 8 5c1.7 0 3.2.9 4 2.2C12.8 5.9 14.3 5 16 5c2.4 0 4.5 1.9 4.5 4.6 0 3.6-3.5 6.9-8.5 10.9Z"/></svg>';

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(state.token ? { authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { data, status: res.status });
  return data;
}
let toastTimer;
function toast(message) {
  const el = $('#toast'); el.textContent = message; el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
}
const INSTAGRAM_DM_URL = 'https://www.instagram.com/made_withlove_crochet/';
function stockCap(product) { return Math.max(0, Math.floor(Number(product?.stock) || 0)); }
function cartQtyForProduct(id) {
  return state.cart.filter((l) => l.product_id === id)
    .reduce((sum, l) => sum + Math.max(0, Math.floor(Number(l.quantity) || 0)), 0);
}
function stockLimitMessage(stock) {
  return `Only ${stock} available right now. Need more? DM us on Instagram for a custom order`;
}
function toastStockLimit(stock) {
  const el = $('#toast');
  el.innerHTML = `${esc(stockLimitMessage(stock))} <a href="${INSTAGRAM_DM_URL}" target="_blank" rel="noopener">DM us</a>`;
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6500);
}
function sanitizeCartStock() {
  if (!state.products.length) return false;
  const used = new Map(); let changed = false;
  state.cart = state.cart.filter((line) => {
    const product = productById(line.product_id);
    if (!product) return true;
    const cap = stockCap(product);
    const already = used.get(line.product_id) || 0;
    const allowed = Math.max(0, Math.min(20, cap - already));
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    if (qty > allowed) { line.quantity = allowed; changed = true; }
    used.set(line.product_id, already + line.quantity);
    if (line.quantity < 1) { changed = true; return false; }
    return true;
  });
  if (changed) localStorage.setItem('mwl_cart', JSON.stringify(state.cart));
  return changed;
}
function whatsappNumber() {
  const digits = String(state.config?.whatsapp_number || '').replace(/\D/g, '');
  return /^\d{10,15}$/.test(digits) ? digits : '';
}
function renderWhatsAppLinks() {
  const number = whatsappNumber();
  const href = number
    ? `https://wa.me/${number}?text=${encodeURIComponent("Hi Made With Love Crochet! I'd like to ask about a handmade piece.")}`
    : '#';
  $$('[data-whatsapp]').forEach((link) => { link.href = href; });
}
function renderFooterContact() {
  const el = $('#footerTalk'); if (!el) return;
  const number = whatsappNumber();
  if (number) {
    const pretty = number.length === 12 && number.startsWith('91')
      ? `+91 ${number.slice(2, 7)} ${number.slice(7)}` : `+${number}`;
    el.textContent = pretty;
    el.href = `https://wa.me/${number}?text=${encodeURIComponent("Hi Made With Love Crochet! I'd like to ask about a handmade piece.")}`;
  } else {
    el.textContent = 'DM us on Instagram';
    el.href = 'https://www.instagram.com/made_withlove_crochet/';
  }
}
function renderFooterCategories() {
  const box = $('#footerCats'); if (!box) return;
  box.innerHTML = CATEGORIES.map((cat) =>
    `<button type="button" class="footer-link" data-footer-cat="${esc(cat)}">${esc(cat)}</button>`).join('');
  $$('#footerCats [data-footer-cat]').forEach((btn) => btn.addEventListener('click', () => {
    setCategory(btn.dataset.footerCat);
    document.querySelector('#shop').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }));
}
const POLICY_TEXT = {
  store: { title: 'Store Policies', body: () => `
    <p>Every piece at Made With Love Crochet is handmade to order in Hyderabad, India. Because each item is crocheted by hand, small variations in colour and finish are part of its handmade character.</p>
    <p><strong>Making &amp; delivery:</strong> each product shows how many days it takes to make. Your expected delivery time adds the making days to the delivery days for your state, and shipping charges are shown at checkout before you pay.</p>
    <p><strong>Payments:</strong> payments are processed securely by Razorpay (UPI &amp; card). We do not offer cash on delivery.</p>
    <p><strong>Custom orders:</strong> message us on Instagram or WhatsApp for custom colours, sizes and designs.</p>` },
  return: { title: 'Return Policy', body: () => `<p>${esc(state.config.return_policy || 'This product is not eligible for return.')}</p>
    <p>If something arrives damaged or different from what you ordered, please contact us with your order code and a photo so we can help.</p>` },
  privacy: { title: 'Privacy Policy', body: () => `
    <p>We use the details you share at checkout — such as your name, address, phone and email — only to make, ship and support your order, and to let you track it.</p>
    <p>Payments are handled by Razorpay; we never see or store your card details. We do not sell your personal information.</p>
    <p>To ask about your details, contact us on Instagram or WhatsApp.</p>` },
};
function openPolicy(kind) {
  const policy = POLICY_TEXT[kind] || POLICY_TEXT.store;
  $('#policyBody').innerHTML = `<div class="policy-sheet"><h2>${esc(policy.title)}</h2>${policy.body()}</div>`;
  openLayer($('#policyModal'));
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-policy]');
  if (btn) openPolicy(btn.dataset.policy);
});
const ABOUT_DEFAULTS = {
  title: 'Meet the maker',
  story: 'Made With Love Crochet began in Hyderabad with a ball of yarn, a crochet hook, and a love for making soft, beautiful things by hand.\n\nEvery bag, flower, accessory and gift is crocheted to order, one loop at a time — so each piece carries a little of the patience and care that went into making it.\n\nThank you for supporting handmade.',
};
function aboutContent() {
  return {
    photo: state.config.about_photo || 'about-owner.webp',
    title: (state.config.about_title || '').trim() || ABOUT_DEFAULTS.title,
    story: (state.config.about_story || '').trim() || ABOUT_DEFAULTS.story,
  };
}
function openAbout() {
  const about = aboutContent();
  const photo = about.photo || 'logo.webp';
  const paragraphs = about.story.split(/\n\s*\n/).map((para) => para.trim()).filter(Boolean)
    .map((para) => `<p>${esc(para).replace(/\n/g, '<br>')}</p>`).join('');
  $('#aboutBody').innerHTML = `<div class="about-sheet">
    <p class="about-kicker">About Us</p>
    <figure class="about-photo${about.photo ? '' : ' about-photo-logo'}">
      <img src="${esc(photo)}" alt="${about.photo ? esc(about.title) : 'Made With Love Crochet logo'}" draggable="false">
    </figure>
    <h2>${esc(about.title)}</h2>
    <div class="about-story">${paragraphs}</div>
    <a class="btn primary about-cta" href="https://www.instagram.com/made_withlove_crochet/" target="_blank" rel="noopener">DM for custom orders</a>
  </div>`;
  openLayer($('#aboutModal'));
}
document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-about]')) openAbout();
});
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('[data-whatsapp]');
  if (!link || whatsappNumber()) return;
  e.preventDefault();
  toast('WhatsApp coming soon');
});
function saveCart() { localStorage.setItem('mwl_cart', JSON.stringify(state.cart)); renderCart(); }
function saveWishlist() { localStorage.setItem('mwl_wishlist', JSON.stringify(state.wishlist)); renderCounts(); }
function productById(id) { return state.products.find((p) => p.id === Number(id)); }
function productColors(p) {
  const list = Array.isArray(p?.colors) ? p.colors : [];
  return list.filter((c) => c && c.name && /^#[0-9a-f]{6}$/i.test(c.hex || ''))
    .map((c) => ({ name: String(c.name), hex: String(c.hex).toLowerCase(),
      image: /^(https:\/\/\S+|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/.test(String(c.image || '').trim())
        ? String(c.image).trim() : '' }));
}
const colorsEnabled = (p) => !!p && p.colors_enabled !== false && p.colors_enabled !== 0;
function variantSwatch(p, variant) {
  const c = productColors(p || {}).find((x) => x.name.toLowerCase() === String(variant || '').toLowerCase());
  return c ? `<span class="variant-dot" style="background:${esc(c.hex)}" aria-hidden="true"></span>` : '';
}
const variantText = (variant) => variant ? `Color: ${variant}` : '';
function expectedDelivery(makeDays, rate, from = new Date()) {
  const make = Math.max(0, Math.floor(Number(makeDays || 0)) || 0);
  const min = make + rate.days_min;
  const max = make + rate.days_max;
  const fmt = (days) => {
    const d = new Date(from); d.setDate(d.getDate() + days);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };
  return { make, min, max, dateRange: min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}` };
}
const cartMakeDays = () => Math.max(0, ...cartLines().map((l) => Math.floor(Number(l.product.make_days || 0)) || 0));
function cartLines() {
  return state.cart.map((line) => ({ ...line, product: productById(line.product_id) })).filter((l) => l.product);
}
function shippingRateFor(stateName) {
  const name = String(stateName || '').trim().toLowerCase();
  const rate = name ? state.shippingRates.find((r) => r.state.toLowerCase() === name) : null;
  if (rate) return rate;
  return { state: stateName || '', fee_paise: state.config.shipping_fee_paise,
    days_min: state.config.shipping_days_min || 4, days_max: state.config.shipping_days_max || 7, enabled: true };
}
function setDeliveryState(stateName) {
  if (!stateName) return;
  state.deliveryState = stateName;
  localStorage.setItem('mwl_delivery_state', stateName);
  renderCart();
}
function cartTotals(forState) {
  const lines = cartLines();
  const subtotal = lines.reduce((sum, l) => sum + l.product.price_paise * l.quantity, 0);
  const rate = shippingRateFor(forState !== undefined ? forState : state.deliveryState);
  const shipping = subtotal === 0 || subtotal >= state.config.free_shipping_threshold_paise ? 0 : rate.fee_paise;
  return { lines, subtotal, shipping, total: subtotal + shipping, rate,
    count: lines.reduce((s, l) => s + l.quantity, 0) };
}
function renderCounts() {
  const count = cartTotals().count;
  $('#cartCount').textContent = count;
  const m = $('#mobileCartCount'); if (m) { m.textContent = count; m.hidden = !count; }
  const wish = $('#wishlistCount');
  if (wish) { wish.textContent = state.wishlist.length; wish.hidden = !state.wishlist.length; }
  const menuWish = $('#menuWishCount');
  if (menuWish) { menuWish.textContent = state.wishlist.length; menuWish.hidden = !state.wishlist.length; }
}

/* Fixed chrome = ticker + header nav + search (all inside .site-header,
   position:fixed at the top; body padding-top reserves --chrome-h).
   Sheets/drawers/scrim start below it via --sheet-top, so the menu icon,
   logo, account and bag stay visible and clickable above a sheet.
   --chrome-h is the FULL chrome height (ticker + nav + search); it is not
   re-measured while the product sheet has the ticker/search collapsed or
   while they are animating back, so the background never jumps.
   --nav-h is the nav row alone: while a product is open the ticker and
   search collapse away and the sheet rises to just under the nav. */
let chromeTransitioning = false;
let chromeTransitionTimer = null;
let chromeMeasureRaf = null;
/* Re-measure the header bottom every frame while the ticker/search
   collapse or expand, so --product-close-top tracks the moving edge
   even where ResizeObserver is unreliable (iOS Safari). */
function measureChromeDuringTransition() {
  if (chromeMeasureRaf) cancelAnimationFrame(chromeMeasureRaf);
  const start = performance.now();
  const tick = (now) => {
    syncChromeHeight();
    chromeMeasureRaf = now - start < 480 ? requestAnimationFrame(tick) : null;
  };
  chromeMeasureRaf = requestAnimationFrame(tick);
}
let productChromeRaf = null;
let menuChromeRaf = null;
let bagChromeRaf = null;
/* Nav-only chrome reasons: product sheet and menu drawer both hide the
   ticker + search. Tracked separately so swapping product <-> menu keeps
   the chrome collapsed (no expand/collapse flicker), while closing the
   last one expands it back. */
let productChromeOpen = false;
let menuChromeOpen = false;
let bagChromeOpen = false;
let chromeCollapsed = false;
/* Expanded ticker/search heights, remembered so the FULL chrome height
   can be recomputed while they are collapsed (product/menu open) or
   animating: --chrome-h (and the body padding-top it drives) then stays
   at the full height through collapse/expand and resizes, so the page
   behind a sheet never jumps. */
let chromeParts = null;
function syncChromeHeight() {
  const header = $('.site-header');
  const nav = $('.site-header .nav');
  if (!header || !nav) return;
  const root = document.documentElement.style;
  /* --nav-h is the sheet top while product/menu is open, so it must be
     the collapsed header's actual bottom edge, not just the nav row:
     the header also has a 1px bottom border (and the search <form>
     used to add its UA margin). Once collapsed and settled, measure
     the real bottom; otherwise predict it as nav + border, since the
     ticker/search collapse to zero height/margin/padding in CSS. */
  /* Product close × sits 12px below the header's ACTUAL bottom edge.
     Measure the real rect every sync (open, collapse/expand, resize,
     orientation, font load) instead of trusting --nav-h: while the
     ticker/search are collapsing the bottom edge is moving, and a
     predicted nav height left the × floating far below the header. */
  root.setProperty('--product-close-top', `${header.getBoundingClientRect().bottom + 12}px`);
  const borderBottom = parseFloat(getComputedStyle(header).borderBottomWidth) || 0;
  const collapsedBottom = (chromeCollapsed && !chromeTransitioning)
    ? header.getBoundingClientRect().bottom
    : nav.offsetHeight + borderBottom;
  root.setProperty('--nav-h', `${collapsedBottom}px`);
  if (!chromeCollapsed && !chromeTransitioning) {
    const ticker = $('.site-header .topbar');
    const search = $('#headerSearch');
    chromeParts = {
      ticker: ticker ? ticker.offsetHeight : 0,
      search: search ? search.offsetHeight : 0,
      /* border etc.: whatever the parts do not account for */
      extra: header.offsetHeight - nav.offsetHeight
        - (ticker ? ticker.offsetHeight : 0) - (search ? search.offsetHeight : 0),
    };
    root.setProperty('--chrome-h', `${header.offsetHeight}px`);
  } else if (chromeParts) {
    root.setProperty('--chrome-h',
      `${nav.offsetHeight + chromeParts.ticker + chromeParts.search + chromeParts.extra}px`);
  }
}
/* Collapse/expand the ticker + search, smoothly. The sheet/drawer top
   (--sheet-top) animates in CSS over the same duration. */
function applyChromeCollapse() {
  document.body.classList.toggle('product-open', productChromeOpen);
  document.body.classList.toggle('menu-open', menuChromeOpen);
  document.body.classList.toggle('bag-open', bagChromeOpen);
  const open = productChromeOpen || menuChromeOpen || bagChromeOpen;
  if (open === chromeCollapsed) return;
  chromeCollapsed = open;
  const search = $('#headerSearch');
  const ticker = $('.site-header .topbar');
  if (open && search && search.contains(document.activeElement)) document.activeElement.blur();
  [search, ticker].forEach((el) => {
    if (!el) return;
    el.inert = open;
    if (open) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
  });
  chromeTransitioning = true;
  syncChromeHeight();
  measureChromeDuringTransition();
  clearTimeout(chromeTransitionTimer);
  chromeTransitionTimer = setTimeout(() => {
    chromeTransitioning = false;
    syncChromeHeight();
  }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 440);
}
function setProductChrome(open) {
  if (productChromeRaf) { cancelAnimationFrame(productChromeRaf); productChromeRaf = null; }
  productChromeOpen = open;
  applyChromeCollapse();
}
function setMenuChrome(open) {
  if (menuChromeRaf) { cancelAnimationFrame(menuChromeRaf); menuChromeRaf = null; }
  menuChromeOpen = open;
  applyChromeCollapse();
}
function setBagChrome(open) {
  if (bagChromeRaf) { cancelAnimationFrame(bagChromeRaf); bagChromeRaf = null; }
  bagChromeOpen = open;
  applyChromeCollapse();
}
syncChromeHeight();
window.addEventListener('resize', syncChromeHeight);
window.addEventListener('orientationchange', syncChromeHeight);
window.visualViewport?.addEventListener('resize', syncChromeHeight);
if ('ResizeObserver' in window) new ResizeObserver(syncChromeHeight).observe($('.site-header'));
document.fonts?.ready.then(syncChromeHeight).catch(() => {});

/* Robust background scroll lock (iOS Safari ignores body overflow:hidden).
   Owner-tracked so layer->layer swaps (menu->account, cart->checkout,
   product->menu) never unlock/restore mid-transition: the page is pinned
   with body position:fixed at top:-scrollY on first lock and the exact
   scroll position is restored only when the last owner releases.
   The header is position:fixed always, so it stays on screen above the
   sheet even though the body is pinned; body padding-top stays at the
   full --chrome-h, so the background does not jump. */
const scrollLockOwners = new Set();
let scrollLockY = null;
function lockScroll(owner) {
  scrollLockOwners.add(owner);
  if (scrollLockY !== null) return;
  syncChromeHeight();
  /* Freeze the body padding at the FULL chrome height: collapsing the
     search for the product sheet must not shift the locked background. */
  const fullChrome = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chrome-h'));
  if (fullChrome) document.documentElement.style.setProperty('--locked-chrome-h', `${fullChrome}px`);
  scrollLockY = window.scrollY || document.documentElement.scrollTop || 0;
  const body = document.body;
  body.style.position = 'fixed';
  body.style.top = `-${scrollLockY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  body.style.overflow = 'hidden';
  body.classList.add('scroll-locked');
}
function unlockScroll(owner) {
  scrollLockOwners.delete(owner);
  if (scrollLockOwners.size || scrollLockY === null) return;
  const y = scrollLockY;
  scrollLockY = null;
  const body = document.body;
  body.style.position = '';
  body.style.top = '';
  body.style.left = '';
  body.style.right = '';
  body.style.width = '';
  body.style.overflow = '';
  body.classList.remove('scroll-locked');
  window.scrollTo({ top: y, left: 0, behavior: 'instant' });
}
function unlockAllScroll() {
  scrollLockOwners.clear();
  unlockScroll('__all__');
}
/* iOS: stop touch drags on the scrim/backdrop and any non-scrollable area
   from chaining to the background (pull-to-refresh / rubber-banding).
   Drags inside a sheet's own scroll container are left alone. */
const SCROLLABLE_SELECTOR = '.modal-card, .drawer, .menu-links, .menu-cats-panel, .filter-body, .addr-list';
document.addEventListener('touchmove', (e) => {
  if (scrollLockY === null) return;
  if (e.target.closest && e.target.closest(SCROLLABLE_SELECTOR)) return;
  e.preventDefault();
}, { passive: false });

const LAYER_SELECTORS = ['#cartDrawer', '#productModal', '#authModal', '#checkoutModal', '#adminModal', '#policyModal', '#aboutModal'];
/* The product × is a body-level button (see index.html), so its
   visibility is synced with the product sheet explicitly. */
function syncProductClose() {
  const btn = $('#productClose');
  if (btn) btn.hidden = $('#productModal').hidden;
  syncChromeHeight(); /* fresh header-bottom measurement for its top */
}
function openLayer(el) {
  syncChromeHeight();
  lockScroll('layer'); /* before closeMenu so a menu->layer swap stays locked */
  const isProduct = el.id === 'productModal';
  const isBag = el.id === 'cartDrawer';
  /* Menu/product/bag swaps: claim the nav-only chrome for the incoming
     sheet before the outgoing one releases it, so the search never
     flashes back between the two. */
  if (isProduct && (menuChromeOpen || bagChromeOpen)) setProductChrome(true);
  if (isBag && (menuChromeOpen || productChromeOpen)) setBagChrome(true);
  closeMenu({ returnFocus: false });
  LAYER_SELECTORS.forEach((sel) => { const layer = $(sel); if (layer && layer !== el) layer.hidden = true; });
  if (!isProduct) setProductChrome(false);
  if (!isBag) setBagChrome(false); /* search/ticker return for other sheets */
  el.hidden = false; $('#scrim').hidden = false;
  document.body.classList.add('layer-open');
  syncProductClose();
  requestAnimationFrame(syncChromeHeight);
  if (isProduct && !document.body.classList.contains('product-open')) {
    /* Next frame, so the sheet top and the collapsing search animate
       together from the full chrome height up to the nav. */
    productChromeRaf = requestAnimationFrame(() => {
      productChromeRaf = null;
      if (!el.hidden) setProductChrome(true);
    });
  }
  if (isBag && !document.body.classList.contains('bag-open')) {
    bagChromeRaf = requestAnimationFrame(() => {
      bagChromeRaf = null;
      if (!el.hidden) setBagChrome(true);
    });
  }
}
function closeLayers() {
  clearInterval(window.__mwlGalleryTimer);
  resetSeo();
  setProductChrome(false);
  setBagChrome(false); /* search/ticker expand back (unless menu holds them) */

  closeFilterPanel({ returnFocus: false });
  closeMenu();
  LAYER_SELECTORS.forEach((s) => { $(s).hidden = true; });
  $('#scrim').hidden = true; document.body.classList.remove('layer-open');
  syncProductClose();
  unlockAllScroll();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeLayers(); });
$('#scrim').addEventListener('click', () => { if (document.body.classList.contains('menu-cats-open')) closeMenuCats(); else closeLayers(); });
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (document.body.classList.contains('menu-cats-open')) closeMenuCats(); else closeLayers(); });


const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealObserver = ('IntersectionObserver' in window && !reducedMotion)
  ? new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
    }), { threshold: 0, rootMargin: '0px 0px 35% 0px' })
  : null;
function observeReveals() {
  $$('.reveal:not(.in)').forEach((el) => {
    if (revealObserver) revealObserver.observe(el); else el.classList.add('in');
  });
}
function flyToBag(sourceBtn) {
  const bag = $('#cartBtn');
  bag.classList.remove('bounce'); void bag.offsetWidth; bag.classList.add('bounce');
  if (reducedMotion || !sourceBtn || !bag) return;
  const card = sourceBtn.closest('.product-card, .detail');
  const img = card ? card.querySelector('img') : null;
  if (!img) return;
  const from = img.getBoundingClientRect(); const to = bag.getBoundingClientRect();
  const ghost = img.cloneNode();
  ghost.className = 'fly-ghost';
  Object.assign(ghost.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
  document.body.appendChild(ghost);
  requestAnimationFrame(() => {
    Object.assign(ghost.style, {
      left: (to.left + to.width / 2 - 18) + 'px', top: (to.top + to.height / 2 - 18) + 'px',
      width: '36px', height: '36px', opacity: '0.25', borderRadius: '50%',
    });
  });
  setTimeout(() => ghost.remove(), 680);
}
// Yarn-thread scroll progress
(function yarnProgress() {
  const bar = $('#yarnProgress'); if (!bar) return;
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
})();
// Subtle hero pointer parallax (desktop, fine pointer only)
(function heroParallax() {
  if (reducedMotion || !matchMedia('(pointer:fine)').matches) return;
  const hero = document.querySelector('.hero'); const art = $('#heroArt');
  if (!hero || !art) return;
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    art.style.transform = `translate(${x * 10}px, ${y * 8}px)`;
  });
  hero.addEventListener('pointerleave', () => { art.style.transform = ''; });
})();

let heroCarouselCleanup = null;
function renderHero() {
  if (heroCarouselCleanup) { heroCarouselCleanup(); heroCarouselCleanup = null; }
  const art = $('#heroArt');
  const featured = state.products.filter((p) => p.featured);
  const rest = state.products.filter((p) => !p.featured);
  const items = [...featured, ...rest].slice(0, 5);
  if (!items.length) { art.innerHTML = ''; return; }
  art.innerHTML = `
    <div class="hero-arch" role="region" aria-roledescription="carousel" aria-label="Featured products">
      <div class="hero-arch-window">
        <div class="hero-arch-track">
          ${items.map((p, i) => `
            <button type="button" class="hero-arch-slide" data-hero-product="${p.id}" data-hero-index="${i}"
              aria-roledescription="slide" aria-label="${i + 1} of ${items.length}: ${esc(p.name)}, ${money(p.price_paise)} — tap to view and add to bag">
              <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.images[0]?.alt || `${p.name} — handmade crochet`)}" ${i ? 'loading="lazy"' : 'loading="eager" fetchpriority="high"'} decoding="async" draggable="false">
            </button>`).join('')}
        </div>
        ${items.length > 1 ? `
          <button type="button" class="hero-arch-arrow prev" data-hero-prev aria-label="Previous featured product"><span aria-hidden="true">‹</span></button>
          <button type="button" class="hero-arch-arrow next" data-hero-next aria-label="Next featured product"><span aria-hidden="true">›</span></button>` : ''}
      </div>
      ${items.length > 1 ? `<div class="hero-arch-dots" role="group" aria-label="Choose featured product">
        ${items.map((p, i) => `<button type="button" class="hero-arch-dot" data-hero-dot="${i}" aria-label="Show ${esc(p.name)}"></button>`).join('')}
      </div>` : ''}
      <p class="hero-arch-status" aria-live="polite"></p>
    </div>`;

  const root = $('.hero-arch', art);
  const track = $('.hero-arch-track', art);
  const slides = $$('.hero-arch-slide', art);
  const dots = $$('.hero-arch-dot', art);
  const status = $('.hero-arch-status', art);
  let index = 0, timer = null, paused = false, dragX = null, dragged = false;

  const show = (next, announce = true) => {
    index = ((next % items.length) + items.length) % items.length;
    track.style.transform = `translateX(-${index * 100}%)`;
    slides.forEach((slide, i) => {
      const active = i === index;
      slide.classList.toggle('active', active);
      slide.tabIndex = active ? 0 : -1;
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    dots.forEach((dot, i) => {
      dot.classList.toggle('active', i === index);
      if (i === index) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
    });
    if (announce) status.textContent = `${items[index].name}, ${money(items[index].price_paise)} — ${index + 1} of ${items.length}`;
  };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const start = () => {
    stop();
    if (reducedMotion || paused || items.length < 2 || document.hidden) return;
    timer = setInterval(() => show(index + 1, false), 4200);
  };
  const pause = () => { paused = true; stop(); };
  const resume = () => { paused = false; start(); };
  const go = (next) => { show(next); start(); };

  slides.forEach((slide) => slide.addEventListener('click', () => {
    if (dragged) return;
    openProduct(Number(slide.dataset.heroProduct));
  }));
  const prevBtn = $('[data-hero-prev]', art);
  const nextBtn = $('[data-hero-next]', art);
  if (prevBtn) prevBtn.addEventListener('click', () => go(index - 1));
  if (nextBtn) nextBtn.addEventListener('click', () => go(index + 1));
  dots.forEach((dot) => dot.addEventListener('click', () => go(Number(dot.dataset.heroDot))));
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
  });
  root.addEventListener('pointerenter', pause);
  root.addEventListener('pointerleave', resume);
  root.addEventListener('focusin', pause);
  root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) resume(); });

  const windowEl = $('.hero-arch-window', art);
  windowEl.addEventListener('pointerdown', (e) => { dragX = e.clientX; dragged = false; pause(); });
  windowEl.addEventListener('pointerup', (e) => {
    if (dragX === null) return;
    const dx = e.clientX - dragX;
    dragX = null;
    if (Math.abs(dx) > 42) { dragged = true; go(index + (dx < 0 ? 1 : -1)); setTimeout(() => { dragged = false; }, 80); }
    resume();
  });
  windowEl.addEventListener('pointercancel', () => { dragX = null; resume(); });

  const onVisibility = () => { if (document.hidden) stop(); else start(); };
  document.addEventListener('visibilitychange', onVisibility);
  heroCarouselCleanup = () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };

  show(0, false);
  start();
}
function renderCategories() {
  const grid = $('#categoryGrid');
  const picked = state.filters.categories;
  const allActive = !picked.length;
  const chip = (cat, label, active) => `<button class="category-chip small${active ? ' active' : ''}" data-category="${esc(cat)}" aria-pressed="${active}">${esc(label)}</button>`;
  grid.innerHTML = chip('All', 'All', allActive) + CATEGORIES.map((cat) => chip(cat, cat, picked.includes(cat))).join('');
  $$('#categoryGrid [data-category]').forEach((btn) => btn.addEventListener('click', () => {
    setCategory(btn.dataset.category);
    document.querySelector('#shop').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }));
  $('#categoryChips').innerHTML = ['All', ...CATEGORIES].map((cat) =>
    `<button class="chip ${(cat === 'All' ? allActive : picked.includes(cat)) ? 'active' : ''}" data-chip="${esc(cat)}">${esc(cat)}</button>`).join('');
  $$('#categoryChips [data-chip]').forEach((btn) => btn.addEventListener('click', () => setCategory(btn.dataset.chip)));
  renderFooterCategories();
}
function setCategory(cat) {
  state.category = cat; state.wishlistOnly = false;
  state.filters.categories = cat === 'All' ? [] : [cat];
  renderCategories(); renderProducts(); updateFilterBadge();
}

function visibleProducts(filters = state.filters) {
  let items = [...state.products];
  if (state.wishlistOnly) items = items.filter((p) => state.wishlist.includes(p.id));
  if (filters.categories.length) items = items.filter((p) => filters.categories.includes(p.category));
  if (filters.priceMin != null) items = items.filter((p) => p.price_paise >= filters.priceMin);
  if (filters.priceMax != null) items = items.filter((p) => p.price_paise <= filters.priceMax);
  if (filters.inStock) items = items.filter((p) => p.stock > 0);
  if (filters.featured) items = items.filter((p) => p.featured);
  if (filters.discount) items = items.filter((p) => p.compare_at_paise && p.compare_at_paise > p.price_paise);
  if (state.query) {
    const q = state.query.toLowerCase();
    items = items.filter((p) => `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q));
  }
  if (state.sort === 'price-low') items.sort((a, b) => a.price_paise - b.price_paise);
  if (state.sort === 'price-high') items.sort((a, b) => b.price_paise - a.price_paise);
  if (state.sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
  return items;
}
function showAllProducts() {
  state.wishlistOnly = false;
  state.filters = blankFilters();
  draftFilters = blankFilters();
  state.category = 'All';
  state.query = '';
  const search = $('#searchInput'); if (search) search.value = '';
  renderFilterPanel(); renderCategories(); renderProducts(); renderMenuCats(); updateFilterBadge();
}
function renderProducts() {
  renderProductListJsonLd();
  const items = visibleProducts();
  const emptyEl = $('#emptyState');
  emptyEl.hidden = items.length > 0;
  if (!items.length) {
    const filtered = state.wishlistOnly || activeFilterCount() > 0 || !!state.query;
    const message = state.wishlistOnly && !state.wishlist.length
      ? 'Your wishlist is empty — tap a heart on any piece to save it here.'
      : state.wishlistOnly
        ? 'No wishlist pieces match those filters yet.'
        : filtered
          ? 'No pieces match those filters yet. Try clearing a filter or another search word.'
          : 'No pieces here yet.';
    emptyEl.innerHTML = `<span class="empty-state-text">${esc(message)}</span>`
      + (filtered ? '<button type="button" class="btn primary empty-state-btn" id="emptyShowAll">Show all products</button>' : '');
    $('#emptyShowAll')?.addEventListener('click', showAllProducts);
  }
  $('#productGrid').innerHTML = items.map((p, pi) => {
    const discount = p.compare_at_paise && p.compare_at_paise > p.price_paise
      ? Math.round((1 - p.price_paise / p.compare_at_paise) * 100) : 0;
    const soldOut = p.stock <= 0;
    return `<article class="product-card${soldOut ? ' sold-out' : ''}">
      <div class="product-media-wrap">
        <button class="product-media" data-view="${p.id}" aria-label="View ${esc(p.name)}">
          <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.images[0]?.alt || `${p.name} — handmade crochet`)}" loading="lazy">
          ${p.images[1] ? `<img class="media-swap" src="${esc(p.images[1].url)}" alt="" aria-hidden="true" loading="lazy">` : ''}
          <span class="card-badges">
            ${discount ? `<span class="badge">${discount}% off</span>` : ''}
          </span>
        </button>
        <button class="wish ${state.wishlist.includes(p.id) ? 'active' : ''}" data-wish="${p.id}" aria-pressed="${state.wishlist.includes(p.id)}" aria-label="Toggle wishlist for ${esc(p.name)}">${heartSvg}</button>
      </div>
      <div class="product-body">
        <span class="product-cat">${esc(p.category)}</span>
        <button class="product-name" data-view="${p.id}">${esc(p.name)}</button>
        <span class="price-row"><span class="price">${money(p.price_paise)}</span>
        ${p.compare_at_paise && p.compare_at_paise > p.price_paise ? `<span class="compare">${money(p.compare_at_paise)}</span>` : ''}</span>
        ${soldOut || p.stock <= 5 ? `<span class="stock-note${soldOut ? ' out' : ' low'}">${soldOut ? 'Sold out' : `Only ${p.stock} ready`}</span>` : ''}
        <span class="tile-actions">
          <button class="btn-cart-outline" data-add="${p.id}" ${soldOut ? 'disabled' : ''} aria-label="${soldOut ? `Sold out: ${esc(p.name)}` : `Add ${esc(p.name)} to cart`}">${soldOut ? 'Sold out' : 'Add to Cart'}</button>
          <button class="btn-buy-now" data-buy="${p.id}" ${soldOut ? 'disabled' : ''} aria-label="${soldOut ? `Sold out: ${esc(p.name)}` : `Buy ${esc(p.name)} now`}">⚡ Buy Now</button>
        </span>
      </div></article>`;
  }).join('');
  observeReveals();
  $$('#productGrid [data-view]').forEach((b) => b.addEventListener('click', () => openProduct(Number(b.dataset.view))));
  $$('#productGrid [data-add]').forEach((b) => b.addEventListener('click', () => addToCart(Number(b.dataset.add), 1, b)));
  $$('#productGrid [data-buy]').forEach((b) => b.addEventListener('click', () => addToCart(Number(b.dataset.buy), 1, b, { buyNow: true })));
  $$('#productGrid [data-wish]').forEach((b) => b.addEventListener('click', () => toggleWishlist(Number(b.dataset.wish), b)));
}

/* ---- Shop filters (price / categories / availability) ---- */
const PRICE_PRESETS = [
  { label: 'All prices', min: null, max: null },
  { label: 'Under ₹500', min: null, max: 49900 },
  { label: '₹500–₹999', min: 50000, max: 99900 },
  { label: '₹1,000–₹1,499', min: 100000, max: 149900 },
  { label: '₹1,500+', min: 150000, max: null },
];
const blankFilters = () => ({ priceMin: null, priceMax: null, categories: [], inStock: false, featured: false, discount: false });
let draftFilters = blankFilters();
let filterCloseTimer = null;
function activeFilterCount(f = state.filters) {
  return (f.priceMin != null || f.priceMax != null ? 1 : 0) + f.categories.length
    + (f.inStock ? 1 : 0) + (f.featured ? 1 : 0) + (f.discount ? 1 : 0);
}
function updateFilterBadge() {
  const badge = $('#filterCount'); if (!badge) return;
  const n = activeFilterCount();
  badge.textContent = n; badge.hidden = !n;
  $('#filterBtn')?.classList.toggle('has-filters', !!n);
}
function normalizedDraft() {
  const f = { ...draftFilters, categories: [...draftFilters.categories] };
  if (f.priceMin != null && f.priceMax != null && f.priceMin > f.priceMax) [f.priceMin, f.priceMax] = [f.priceMax, f.priceMin];
  return f;
}
function updateFilterApplyLabel() {
  const n = visibleProducts(normalizedDraft()).length;
  $('#filterApply').textContent = `Show ${n} result${n === 1 ? '' : 's'}`;
  $$('#filterPricePresets [data-preset]').forEach((btn) => {
    const preset = PRICE_PRESETS[Number(btn.dataset.preset)];
    const on = preset.min === draftFilters.priceMin && preset.max === draftFilters.priceMax;
    btn.classList.toggle('active', on); btn.setAttribute('aria-pressed', on);
  });
}
function renderFilterPanel() {
  $('#filterPricePresets').innerHTML = PRICE_PRESETS.map((preset, i) =>
    `<button type="button" class="filter-preset" data-preset="${i}" aria-pressed="false">${esc(preset.label)}</button>`).join('');
  $$('#filterPricePresets [data-preset]').forEach((btn) => btn.addEventListener('click', () => {
    const preset = PRICE_PRESETS[Number(btn.dataset.preset)];
    draftFilters.priceMin = preset.min; draftFilters.priceMax = preset.max;
    $('#filterPriceMin').value = preset.min == null ? '' : preset.min / 100;
    $('#filterPriceMax').value = preset.max == null ? '' : preset.max / 100;
    updateFilterApplyLabel();
  }));
  $('#filterPriceMin').value = draftFilters.priceMin == null ? '' : draftFilters.priceMin / 100;
  $('#filterPriceMax').value = draftFilters.priceMax == null ? '' : draftFilters.priceMax / 100;
  const countFor = (cat) => state.products.filter((prod) => prod.category === cat).length;
  $('#filterCategories').innerHTML = CATEGORIES.map((cat) => `
    <label class="filter-check">
      <input type="checkbox" data-filter-cat="${esc(cat)}" ${draftFilters.categories.includes(cat) ? 'checked' : ''}>
      <span>${esc(cat)}</span><small>${countFor(cat)}</small>
    </label>`).join('') || '<p class="fine">No categories yet.</p>';
  $$('#filterCategories [data-filter-cat]').forEach((box) => box.addEventListener('change', () => {
    const cat = box.dataset.filterCat;
    draftFilters.categories = box.checked
      ? [...new Set([...draftFilters.categories, cat])]
      : draftFilters.categories.filter((c) => c !== cat);
    updateFilterApplyLabel();
  }));
  $('#filterInStock').checked = draftFilters.inStock;
  $('#filterFeatured').checked = draftFilters.featured;
  $('#filterDiscount').checked = draftFilters.discount;
  updateFilterApplyLabel();
}
function openFilterPanel() {
  draftFilters = { ...state.filters, categories: [...state.filters.categories] };
  renderFilterPanel();
  clearTimeout(filterCloseTimer);
  const panel = $('#filterPanel'); const backdrop = $('#filterBackdrop');
  panel.hidden = false; backdrop.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    panel.classList.add('open'); backdrop.classList.add('open');
  }));
  document.body.classList.add('filter-open');
  lockScroll('filter');
  $('#filterBtn').setAttribute('aria-expanded', 'true');
  $('#filterClose').focus();
}
function closeFilterPanel({ returnFocus = true } = {}) {
  const panel = $('#filterPanel'); if (!panel || panel.hidden) return;
  panel.classList.remove('open');
  $('#filterBackdrop')?.classList.remove('open');
  document.body.classList.remove('filter-open');
  unlockScroll('filter');
  $('#filterBtn')?.setAttribute('aria-expanded', 'false');
  clearTimeout(filterCloseTimer);
  filterCloseTimer = setTimeout(() => { panel.hidden = true; $('#filterBackdrop').hidden = true; }, reducedMotion ? 0 : 320);
  if (returnFocus) $('#filterBtn')?.focus();
}
function initFilters() {
  const btn = $('#filterBtn'); if (!btn) return;
  btn.addEventListener('click', () => ($('#filterPanel').hidden ? openFilterPanel() : closeFilterPanel()));
  $('#filterClose').addEventListener('click', () => closeFilterPanel());
  $('#filterBackdrop').addEventListener('click', () => closeFilterPanel());
  const priceInput = (id, key) => $(id).addEventListener('input', (e) => {
    const v = e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) * 100));
    draftFilters[key] = Number.isFinite(v) ? v : null;
    updateFilterApplyLabel();
  });
  priceInput('#filterPriceMin', 'priceMin');
  priceInput('#filterPriceMax', 'priceMax');
  [['#filterInStock', 'inStock'], ['#filterFeatured', 'featured'], ['#filterDiscount', 'discount']]
    .forEach(([id, key]) => $(id).addEventListener('change', (e) => { draftFilters[key] = e.target.checked; updateFilterApplyLabel(); }));
  $('#filterClear').addEventListener('click', () => {
    draftFilters = blankFilters();
    state.filters = blankFilters();
    state.category = 'All';
    renderFilterPanel(); renderCategories(); renderProducts(); updateFilterBadge();
  });
  $('#filterApply').addEventListener('click', () => {
    state.filters = normalizedDraft();
    state.category = state.filters.categories.length === 1 ? state.filters.categories[0] : 'All';
    state.wishlistOnly = false;
    renderCategories(); renderProducts(); updateFilterBadge();
    closeFilterPanel();
  });
  updateFilterBadge();
}

function toggleWishlist(id, btn) {
  if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  state.wishlist = state.wishlist.includes(id) ? state.wishlist.filter((x) => x !== id) : [...state.wishlist, id];
  saveWishlist(); renderProducts();
  toast(state.wishlist.includes(id) ? 'Saved to wishlist' : 'Removed from wishlist');
}
function addToCart(id, quantity = 1, sourceBtn, opts = {}) {
  const product = productById(id);
  const colors = colorsEnabled(product) ? productColors(product || {}) : [];
  let variant = opts.variant || '';
  if (colors.length) {
    const match = colors.find((c) => c.name.toLowerCase() === String(variant).toLowerCase());
    variant = match ? match.name : colors[0].name;
  } else variant = '';
  const cap = stockCap(product);
  if (!product || cap <= 0) { toastStockLimit(0); return false; }
  const requested = Math.max(1, Math.floor(Number(quantity) || 1));
  const inCart = cartQtyForProduct(id);
  const line = state.cart.find((l) => l.product_id === id && (l.variant || '') === variant);
  const lineRoom = 20 - (line ? line.quantity : 0);
  const allowed = Math.max(0, Math.min(requested, cap - inCart, lineRoom));
  if (allowed <= 0) { toastStockLimit(cap); return false; }
  if (line) line.quantity += allowed;
  else state.cart.push({ product_id: id, quantity: allowed, ...(variant ? { variant } : {}) });
  saveCart();
  if (allowed < requested) toastStockLimit(cap);
  if (opts.buyNow) { openCheckout(); return true; }
  if (allowed >= requested) toast('Added to your bag');
  flyToBag(sourceBtn);
  setTimeout(() => openLayer($('#cartDrawer')), reducedMotion ? 0 : 480);
  return true;
}
function cleanDescription(text) {
  return String(text || '').replace(/\s*Sample product[^.]*\./gi, '').trim();
}
function renderCart() {
  sanitizeCartStock();
  renderCounts();
  const { lines, subtotal, shipping, total } = cartTotals();
  const threshold = state.config.free_shipping_threshold_paise;
  $('#shipFill').style.width = `${Math.min(100, threshold ? (subtotal / threshold) * 100 : 100)}%`;
  $('#shipText').textContent = subtotal >= threshold
    ? 'You have free shipping.' : `Add ${money(threshold - subtotal)} more for free shipping.`;
  $('#cartItems').innerHTML = lines.length ? lines.map(({ product: p, quantity, variant }, li) => `
    <div class="cart-item">
      <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.name)}">
      <div><strong>${esc(p.name)}</strong>${variant ? `<br><span class="cart-variant">${variantSwatch(p, variant)}${esc(variantText(variant))}</span>` : ''}<br><span class="price">${money(p.price_paise * quantity)}</span>
        <div class="qty"><button data-qty="${li}|-1" aria-label="Decrease quantity">−</button><span>${quantity}</span>
        <button data-qty="${li}|1" aria-label="Increase quantity">+</button></div></div>
      <button class="small-btn danger" data-remove="${li}">Remove</button>
    </div>`).join('') : '<p class="empty">Your bag is empty. Add something soft.</p>';
  const cartRate = shippingRateFor(state.deliveryState);
  $('#cartSummary').innerHTML = `
    <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
    <div><span>Shipping${state.deliveryState ? ` (${esc(state.deliveryState)})` : ' (estimate)'}</span><span>${shipping ? money(shipping) : 'Free'}</span></div>
    ${state.deliveryState && cartRate.enabled ? `<div class="cart-delivery-days"><span>Delivery in ${cartRate.days_min}–${cartRate.days_max} days</span><span></span></div>` : ''}
    <div class="total"><span>Total</span><span>${money(total)}</span></div>`;
  $('#checkoutBtn').disabled = !lines.length;
  // Cart lines are index-addressed: the same product can appear once per colour.
  const cartIndexOf = (li) => {
    const line = lines[li];
    return line ? state.cart.findIndex((l) => l.product_id === line.product_id && (l.variant || '') === (line.variant || '')) : -1;
  };
  $$('#cartItems [data-qty]').forEach((b) => b.addEventListener('click', () => {
    const [li, delta] = b.dataset.qty.split('|').map(Number);
    const idx = cartIndexOf(li);
    if (idx >= 0) {
      const line = state.cart[idx];
      const product = productById(line.product_id);
      const cap = stockCap(product);
      if (delta > 0 && (cartQtyForProduct(line.product_id) >= cap || line.quantity >= 20)) {
        toastStockLimit(cap); return;
      }
      line.quantity += delta;
      if (line.quantity < 1) state.cart.splice(idx, 1);
    }
    saveCart();
  }));
  $$('#cartItems [data-remove]').forEach((b) => b.addEventListener('click', () => {
    const idx = cartIndexOf(Number(b.dataset.remove));
    if (idx >= 0) state.cart.splice(idx, 1);
    saveCart();
  }));
}

function openProduct(id) {
  const p = productById(id);
  if (!p) return;
  updateSeoForProduct(p);
  clearInterval(window.__mwlGalleryTimer);
  const soldOut = p.stock <= 0;
  const colors = colorsEnabled(p) ? productColors(p) : [];
  let selectedColor = colors.length ? colors[0].name : '';
  // Gallery = product photos + any per-colour photos not already in the list.
  const galleryImages = [...(p.images || [])];
  colors.forEach((c) => {
    if (c.image && !galleryImages.some((i) => i.url === c.image)) {
      galleryImages.push({ url: c.image, alt: `${p.name} in ${c.name}` });
    }
  });
  let index = colors.length && colors[0].image
    ? Math.max(0, galleryImages.findIndex((i) => i.url === colors[0].image)) : 0;
  const discount = p.compare_at_paise && p.compare_at_paise > p.price_paise
    ? Math.round((1 - p.price_paise / p.compare_at_paise) * 100) : 0;
  const related = state.products
    .filter((x) => x.id !== p.id)
    .sort((a, b) => (b.category === p.category) - (a.category === p.category))
    .slice(0, 6);
  let galleryPaused = false;
  const stopAuto = () => clearInterval(window.__mwlGalleryTimer);
  const startAuto = () => {
    stopAuto();
    if (galleryImages.length < 2 || reducedMotion) return;
    window.__mwlGalleryTimer = setInterval(() => {
      if ($('#productModal')?.hidden) { stopAuto(); return; }
      if (galleryPaused || document.hidden) return;
      go(index + 1);
    }, 3000);
  };
  const go = (i) => {
    if (!galleryImages.length) return;
    index = ((i % galleryImages.length) + galleryImages.length) % galleryImages.length;
    const track = $('#galleryTrack');
    if (track) track.style.transform = `translate3d(${-index * 100}%,0,0)`;
    $$('#productDetail [data-dot], #productDetail [data-thumb]').forEach((b) => {
      const n = Number(b.dataset.dot ?? b.dataset.thumb);
      b.classList.toggle('active', n === index);
      if (b.dataset.dot !== undefined) b.setAttribute('aria-current', String(n === index));
    });
    $$('#productDetail .gallery-slide').forEach((sl, n) => sl.setAttribute('aria-hidden', String(n !== index)));
  };
  const draw = () => {
    const qtyNow = Math.max(1, Math.min(20, Math.max(1, stockCap(p)), Math.floor(Number($('#detailQty')?.value)) || 1));
    $('#productDetail').innerHTML = `<div class="detail ref-detail">
      <div class="detail-gallery">
        <div class="gallery-main-wrap" id="galleryWrap" ${galleryImages.length > 1 ? 'role="region" aria-roledescription="carousel" aria-label="Product photos"' : ''}>
          <div class="gallery-track" id="galleryTrack">
            ${(galleryImages.length ? galleryImages : [{url:'',alt:p.name}]).map((img,i)=>`<div class="gallery-slide" aria-hidden="${i!==index}"><img class="gallery-main" draggable="false" src="${esc(img.url||'')}" alt="${esc(img.alt||`${p.name} — handmade crochet`)}" draggable="false"></div>`).join('')}
          </div>
          ${galleryImages.length > 1 ? `<span class="gallery-dots">${galleryImages.map((img, i) =>
            `<button data-dot="${i}" class="${i === index ? 'active' : ''}" aria-label="Photo ${i + 1} of ${galleryImages.length}" aria-current="${i === index}"></button>`).join('')}</span>` : ''}
        </div>
        ${galleryImages.length > 1 ? `<div class="thumbs">${galleryImages.map((img, i) =>
          `<button data-thumb="${i}" class="${i === index ? 'active' : ''}" aria-label="Photo ${i + 1}"><img src="${esc(img.url)}" alt=""></button>`).join('')}</div>` : ''}
      </div>
      <div class="detail-info"><span class="product-cat">${esc(p.category)}</span>
        <div class="detail-title-row"><h2>${esc(p.name)}</h2>
          <button type="button" class="detail-share" id="detailShare" aria-label="Share ${esc(p.name)}" title="Share">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 13v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6"/></svg>
          </button></div>
        <p class="price-row detail-price-row"><span class="price detail-price">${money(p.price_paise)}</span>
        ${discount ? `<span class="compare detail-mrp">M.R.P.: ${money(p.compare_at_paise)}</span><span class="detail-off">${discount}% Off</span>` : ''}</p>
        <p class="detail-taxes">Incl. of all taxes</p>
        <p class="detail-desc">${esc(cleanDescription(p.description))}</p>
        ${soldOut || p.stock <= 5 ? `<p class="stock-note${soldOut ? ' out' : ' low'}">${soldOut ? 'Sold out' : `Only ${p.stock} ready`}</p>` : ''}
        ${colors.length ? `<div class="detail-colors">
          <p class="detail-color-label">Color: <strong id="detailColorName">${esc(selectedColor)}</strong></p>
          <div class="color-swatches" role="radiogroup" aria-label="Choose a colour">
            ${colors.map((c) => `<button type="button" class="color-swatch${c.name === selectedColor ? ' selected' : ''}"
              data-color="${esc(c.name)}" style="background:${esc(c.hex)}" role="radio"
              aria-checked="${c.name === selectedColor}" aria-label="Color ${esc(c.name)}" title="${esc(c.name)}"></button>`).join('')}
          </div></div>` : ''}
        <div class="detail-qty-row"><span id="detailQtyLabel">Quantity</span>
          <span class="qty detail-qty">
            <button type="button" id="detailQtyMinus" aria-label="Decrease quantity" ${soldOut ? 'disabled' : ''}>−</button>
            <input id="detailQty" type="text" inputmode="numeric" value="${qtyNow}" aria-labelledby="detailQtyLabel" ${soldOut ? 'disabled' : ''}>
            <button type="button" id="detailQtyPlus" aria-label="Increase quantity" ${soldOut ? 'disabled' : ''}>+</button>
          </span>
        </div>
        <p class="stock-limit-note" id="detailStockLimit" hidden>Only ${stockCap(p)} available right now. Need more? <a href="${INSTAGRAM_DM_URL}" target="_blank" rel="noopener">DM us on Instagram for a custom order</a></p>
        <div class="trust-badges" aria-label="Why shop with us">
          <div class="trust-badge"><span class="trust-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="17.5" cy="5" r="2.6" fill="currentColor" stroke="none"/><path d="m16.4 5 .8.8 1.5-1.6" stroke="#fff" stroke-width="1.4"/></svg></span><span>Secure<br>Payments</span></div>
          <div class="trust-badge"><span class="trust-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10" r="5.5"/><path d="m9.6 10 1.8 1.8 3.2-3.4"/><path d="m8.8 14.8-1.6 5.7 4.8-2.4 4.8 2.4-1.6-5.7"/></svg></span><span>Assured<br>Quality</span></div>
          <div class="trust-badge"><span class="trust-icon made-in-india"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="16.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.4 2.4"/><text x="24" y="21" text-anchor="middle" font-size="8.5" font-weight="800" fill="currentColor" letter-spacing=".6">MADE</text><text x="24" y="29.5" text-anchor="middle" font-size="6.5" font-weight="700" fill="currentColor" letter-spacing="1.2">IN</text><text x="24" y="38" text-anchor="middle" font-size="8.5" font-weight="800" fill="currentColor" letter-spacing=".6">INDIA</text></svg></span><span>Made In<br>India</span></div>
          <div class="trust-badge"><span class="trust-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5h11v8H3zM14 11h3.6l3 3.2v2.3h-6.6"/><circle cx="7" cy="18.2" r="1.9"/><circle cx="17" cy="18.2" r="1.9"/><path d="M8.9 18.2h6.2"/></svg></span><span>Timely<br>Delivery</span></div>
        </div>
        <div class="detail-delivery">
          <p class="detail-delivery-label">Delivery for</p>
          ${p.make_days ? `<p class="fine detail-make-days">Made to order in ${p.make_days} day${p.make_days === 1 ? '' : 's'}, then dispatched.</p>` : ''}
          <form class="pincode-row" id="pincodeForm" novalidate>
            <input id="detailPincode" inputmode="numeric" autocomplete="postal-code" maxlength="6"
              placeholder="Enter pincode to check delivery" aria-label="Enter pincode to check delivery">
            <button type="submit" class="pincode-check" id="pincodeCheck">CHECK</button>
          </form>
          <p class="pincode-msg" id="pincodeMsg" aria-live="polite"></p>
        </div>
        <button type="button" class="detail-wish${state.wishlist.includes(p.id) ? ' active' : ''}" id="detailWish" aria-pressed="${state.wishlist.includes(p.id)}" aria-label="${state.wishlist.includes(p.id) ? 'Saved in wishlist' : 'Save to wishlist'}" title="${state.wishlist.includes(p.id) ? 'Saved in wishlist' : 'Save to wishlist'}">${heartSvg}</button>
        <p class="fine">Free shipping over ${money(state.config.free_shipping_threshold_paise)}</p>
      </div>
      <div class="detail-return">
        <details class="return-accordion">
          <summary>Return Policy</summary>
          <p>${esc(state.config.return_policy || 'This product is not eligible for return.')}</p>
        </details>
      </div>
      <div class="detail-reviews" id="detailReviews">
        <h3>Customer Reviews</h3>
        <p class="fine">Loading reviews…</p>
      </div>
      ${related.length ? `<div class="detail-related">
        <h3>Related products</h3>
        <div class="related-grid">${related.map((r) => `
          <article class="related-card${r.stock <= 0 ? ' sold-out' : ''}">
            <button class="related-media" data-related-view="${r.id}" aria-label="View ${esc(r.name)}">
              <img src="${esc(r.images[0]?.url || '')}" alt="${esc(r.images[0]?.alt || r.name)}" loading="lazy">
            </button>
            <button class="related-name" data-related-view="${r.id}">${esc(r.name)}</button>
            <span class="price related-price">${money(r.price_paise)}</span>
            <button class="btn-cart-outline related-add" data-related-add="${r.id}" ${r.stock <= 0 ? 'disabled' : ''} aria-label="${r.stock <= 0 ? `Sold out: ${esc(r.name)}` : `Add ${esc(r.name)} to cart`}">${r.stock <= 0 ? 'Sold out' : 'Add to Cart'}</button>
          </article>`).join('')}
        </div>
      </div>` : ''}
      <div class="detail-buybar">
        <button class="btn-cart-outline detail-action" id="detailAdd" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Sold out' : 'Add to Cart'}</button>
        <button class="btn-buy-now detail-action" id="detailBuy" ${soldOut ? 'disabled' : ''}>⚡ Buy Now</button>
      </div></div>`;
    $$('#productDetail [data-thumb], #productDetail [data-dot]').forEach((b) => b.addEventListener('click', () => { go(Number(b.dataset.thumb ?? b.dataset.dot)); startAuto(); }));
    go(index);
    const wrap = $('#galleryWrap'), track = $('#galleryTrack');
    if (wrap && track && galleryImages.length > 1) {
      let startX = null, dx = 0;
      wrap.addEventListener('pointerenter', () => { galleryPaused = true; });
      wrap.addEventListener('pointerleave', () => { galleryPaused = false; });
      wrap.addEventListener('focusin', () => { galleryPaused = true; });
      wrap.addEventListener('focusout', () => { galleryPaused = false; });
      wrap.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; startX = e.clientX; dx = 0; galleryPaused = true; track.classList.add('dragging'); wrap.setPointerCapture?.(e.pointerId); });
      wrap.addEventListener('pointermove', (e) => {
        if (startX === null) return;
        dx = e.clientX - startX;
        const w = wrap.clientWidth || 1;
        track.style.transform = `translate3d(calc(${-index * 100}% + ${dx}px),0,0)`;
      });
      const endDrag = () => {
        if (startX === null) return;
        track.classList.remove('dragging');
        if (Math.abs(dx) > 42) go(index + (dx < 0 ? 1 : -1)); else go(index);
        startX = null; dx = 0; galleryPaused = false; startAuto();
      };
      wrap.addEventListener('pointerup', endDrag);
      wrap.addEventListener('pointercancel', endDrag);
    }
    const qtyInput = $('#detailQty');
    const maxDetailQty = Math.max(1, Math.min(20, stockCap(p)));
    const showStockLimit = () => {
      const note = $('#detailStockLimit'); if (note) note.hidden = false;
      toastStockLimit(stockCap(p));
    };
    const setQty = (v) => {
      const wanted = Math.floor(v) || 1;
      qtyInput.value = Math.max(1, Math.min(maxDetailQty, wanted));
      if (wanted > maxDetailQty) showStockLimit();
    };
    $('#detailQtyMinus')?.addEventListener('click', () => setQty(Number(qtyInput.value) - 1));
    $('#detailQtyPlus')?.addEventListener('click', () => setQty(Number(qtyInput.value) + 1));
    qtyInput?.addEventListener('change', () => setQty(Number(qtyInput.value)));
    $$('#productDetail [data-color]').forEach((b) => b.addEventListener('click', () => {
      selectedColor = b.dataset.color;
      $$('#productDetail [data-color]').forEach((x) => {
        const on = x.dataset.color === selectedColor;
        x.classList.toggle('selected', on); x.setAttribute('aria-checked', String(on));
      });
      const label = $('#detailColorName'); if (label) label.textContent = selectedColor;
      const chosen = colors.find((c) => c.name === selectedColor);
      if (chosen && chosen.image) {
        const i = galleryImages.findIndex((img) => img.url === chosen.image);
        if (i >= 0) { go(i); startAuto(); }
      }
    }));
    $('#detailShare')?.addEventListener('click', async () => {
      const url = productUrl(p);
      const shareData = { title: `${p.name} — Made With Love Crochet`, text: `${p.name} · ${money(p.price_paise)} · handmade crochet`, url };
      try {
        if (navigator.share) { await navigator.share(shareData); return; }
        throw new Error('share unavailable');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        try { await navigator.clipboard.writeText(url); toast('Link copied — share it anywhere'); }
        catch { toast('Copy this link: ' + url); }
      }
    });
    $('#pincodeForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#detailPincode'); const msg = $('#pincodeMsg'); const btn = $('#pincodeCheck');
      const code = String(input.value || '').replace(/\D/g, '').slice(0, 6);
      input.value = code;
      const show = (text, kind) => { msg.textContent = text; msg.className = 'pincode-msg' + (kind ? ' ' + kind : ''); };
      if (!/^\d{6}$/.test(code)) { show('Please enter a 6-digit pincode.', 'error'); input.focus(); return; }
      btn.disabled = true; btn.textContent = 'CHECKING…'; show('Checking delivery…', '');
      try {
        let data = pinCache.get(code);
        if (!data) { data = parsePostalPin(await fetchJsonTimeout(`https://api.postalpincode.in/pincode/${code}`)); pinCache.set(code, data); }
        if (!data.ok) { show('We could not find that pincode — please check the digits and try again.', 'error'); return; }
        const place = [data.city, data.state].filter(Boolean).join(', ');
        let rate = shippingRateFor(data.state);
        try {
          const res = await api(`/api/shipping?state=${encodeURIComponent(data.state)}`);
          if (res.shipping) {
            rate = res.shipping;
            const i = state.shippingRates.findIndex((r) => r.state.toLowerCase() === rate.state.toLowerCase());
            if (i >= 0) state.shippingRates[i] = rate; else state.shippingRates.push(rate);
          }
        } catch { /* fall back to loaded/default rate */ }
        if (!rate.enabled) {
          msg.innerHTML = `<span class="delivery-line">Sorry, we do not deliver to ${esc(place)} (${esc(code)}) yet — DM us on Instagram.</span>`;
          msg.className = 'pincode-msg error';
          return;
        }
        setDeliveryState(rate.state || data.state);
        const threshold = rate.free_shipping_threshold_paise ?? state.config.free_shipping_threshold_paise;
        msg.innerHTML = `
          <span class="delivery-line"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5h11v8H3zM14 11h3.6l3 3.2v2.3h-6.6"/><circle cx="7" cy="18.2" r="1.9"/><circle cx="17" cy="18.2" r="1.9"/><path d="M8.9 18.2h6.2"/></svg>
            <span>Expected delivery in ${expectedDelivery(p.make_days, rate).min}–${expectedDelivery(p.make_days, rate).max} days (${expectedDelivery(p.make_days, rate).dateRange}) to ${esc(place)} (${esc(code)})${p.make_days ? ` · Made in ${p.make_days} day${p.make_days === 1 ? '' : 's'} + delivery ${rate.days_min}–${rate.days_max} days` : ''} · Shipping ${money(rate.fee_paise)}</span></span>
          <span class="delivery-line"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h2l2.4 11h9.8l2-8H7"/><circle cx="9.5" cy="20" r="1.4"/><circle cx="17.5" cy="20" r="1.4"/></svg>
            <span>Free Delivery above ${money(threshold)}</span></span>`;
        msg.className = 'pincode-msg ok';
      } catch {
        show('Could not check right now — please try again in a moment, or DM us on Instagram.', 'error');
      } finally { btn.disabled = false; btn.textContent = 'CHECK'; }
    });
    $('#detailAdd')?.addEventListener('click', (e) => {
      if (soldOut) return;
      const qty = Math.max(1, Math.min(maxDetailQty, Math.floor(Number(qtyInput.value)) || 1));
      closeLayers(); addToCart(p.id, qty, e.currentTarget, { variant: selectedColor });
    });
    $('#detailBuy')?.addEventListener('click', () => {
      if (soldOut) return;
      const qty = Math.max(1, Math.min(maxDetailQty, Math.floor(Number(qtyInput.value)) || 1));
      addToCart(p.id, qty, null, { buyNow: true, variant: selectedColor });
    });
    $('#detailWish').addEventListener('click', () => { const card=$('#productModal .modal-card'); const st=card?.scrollTop||0; toggleWishlist(p.id); draw(); if(card) card.scrollTop=st; });
    $$('#productDetail [data-related-view]').forEach((b) => b.addEventListener('click', () => openProduct(Number(b.dataset.relatedView))));
    $$('#productDetail [data-related-add]').forEach((b) => b.addEventListener('click', () => { closeLayers(); addToCart(Number(b.dataset.relatedAdd), 1, b); }));
    loadReviews();
  };
  const starRow = (rating) => '★★★★★'.slice(0, rating) + '☆☆☆☆☆'.slice(0, 5 - rating);
  async function loadReviews() {
    const box = $('#detailReviews');
    if (!box) return;
    let data;
    try { data = await api(`/api/products/${p.id}/reviews`); }
    catch { box.innerHTML = '<h3>Customer Reviews</h3><p class="fine">Reviews could not load right now.</p>'; return; }
    if (!document.body.contains(box)) return;
    const { summary, reviews } = data;
    const pct = (n) => summary.count ? Math.round((n / summary.count) * 100) : 0;
    box.innerHTML = `<h3>Customer Reviews</h3>
      ${summary.count ? `<div class="reviews-summary">
          <div class="reviews-average"><strong>${summary.average.toFixed(1)}</strong>
            <span class="review-stars" aria-label="${summary.average} out of 5 stars">${starRow(Math.round(summary.average))}</span>
            <small>${summary.count} review${summary.count === 1 ? '' : 's'}</small></div>
          <div class="reviews-bars">${[5, 4, 3, 2, 1].map((star) => `
            <div class="review-bar-row"><span>${star}★</span>
              <span class="review-bar"><span style="width:${pct(summary.bars[star] || 0)}%"></span></span>
              <span>${pct(summary.bars[star] || 0)}%</span></div>`).join('')}
          </div></div>
        <div class="review-list">${reviews.map((r) => `
          <article class="review-item">
            <div class="review-head"><strong>${esc(r.user_name || 'Customer')}</strong>
              <span class="review-stars" aria-label="${r.rating} out of 5 stars">${starRow(r.rating)}</span></div>
            <p>${esc(r.body)}</p>
            <small>${new Date(r.created_at + 'Z').toLocaleDateString('en-IN')}</small>
          </article>`).join('')}</div>`
      : '<p class="fine">No reviews yet — be the first to review this piece.</p>'}
      ${state.user ? `<form id="reviewForm" class="review-form">
          <p class="review-form-title">Write a Review</p>
          <div class="review-star-input" role="radiogroup" aria-label="Your rating">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-review-star="${n}" aria-label="${n} star${n === 1 ? '' : 's'}" aria-pressed="false">☆</button>`).join('')}
          </div>
          <textarea id="reviewBody" maxlength="1000" placeholder="How was the quality, size, colours…?" aria-label="Your review"></textarea>
          <div id="reviewError"></div>
          <button class="btn primary" type="submit" id="reviewSubmit">Submit review</button>
        </form>`
      : `<div class="review-signin"><p class="fine">Sign in to write a review.</p>
          <button type="button" class="btn ghost" id="reviewSignIn">Sign in</button></div>`}`;
    let chosenRating = 0;
    $$('#detailReviews [data-review-star]').forEach((b) => b.addEventListener('click', () => {
      chosenRating = Number(b.dataset.reviewStar);
      $$('#detailReviews [data-review-star]').forEach((x) => {
        const on = Number(x.dataset.reviewStar) <= chosenRating;
        x.textContent = on ? '★' : '☆';
        x.setAttribute('aria-pressed', String(Number(x.dataset.reviewStar) === chosenRating));
        x.classList.toggle('on', on);
      });
    }));
    $('#reviewSignIn')?.addEventListener('click', () => { closeLayers(); renderAuth('login'); openLayer($('#authModal')); });
    $('#reviewForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fail = (m) => { $('#reviewError').innerHTML = `<p class="form-error">${esc(m)}</p>`; };
      const text = $('#reviewBody').value.trim();
      if (!chosenRating) return fail('Please pick a star rating.');
      if (text.length < 3) return fail('Please write a few words about the product.');
      const btn = $('#reviewSubmit'); btn.disabled = true; btn.textContent = 'Posting…';
      try {
        await api(`/api/products/${p.id}/reviews`, { method: 'POST', body: JSON.stringify({ rating: chosenRating, body: text }) });
        toast('Thank you for your review!');
        loadReviews();
      } catch (err) { btn.disabled = false; btn.textContent = 'Submit review'; fail(err.message); }
    });
  }
  draw(); openLayer($('#productModal')); startAuto();
  const card = $('#productModal .modal-card'); if (card) card.scrollTop = 0;
}

/* ---- Auth ---- */
function isOwnerUser() { return !!(state.user && (state.user.is_owner || state.user.role === 'owner')); }
function syncOwnerLinks() {
  const show = isOwnerUser();
  ['#ownerLink', '#menuOwner'].forEach((sel) => { const el = $(sel); if (el) el.hidden = !show; });
}
function renderAuth(mode = 'login') {
  if (state.user) {
    $('#authBody').innerHTML = `<h2>Hello, ${esc(state.user.name.split(' ')[0])}</h2>
      <p class="fine">${esc(state.user.email)} · ${esc(state.user.role)}</p>
      <div id="myOrders"><p>Loading your orders…</p></div>
      ${isOwnerUser() ? '<p><button class="btn primary wide" id="openAdmin">Open owner dashboard</button></p>' : ''}
      <button class="btn ghost wide" id="signOut">Sign out</button>`;
    $('#signOut').addEventListener('click', () => {
      state.token = ''; state.user = null; adminCache = null; localStorage.removeItem('mwl_token');
      $('#admin').hidden = true; syncOwnerLinks(); closeLayers(); toast('Signed out');
    });
    const adminBtn = $('#openAdmin');
    if (adminBtn) adminBtn.addEventListener('click', () => { closeLayers(); showAdmin(); });
    api('/api/orders/mine').then(({ orders }) => {
      $('#myOrders').innerHTML = orders.length
        ? orders.map(orderCard).join('') : '<p class="fine">No orders yet. Your handmade pieces will appear here.</p>';
    }).catch((e) => { $('#myOrders').innerHTML = `<p class="form-error">${esc(e.message)}</p>`; });
    return;
  }
  const isRegister = mode === 'register';
  $('#authBody').innerHTML = `<h2>${isRegister ? 'Create your account' : 'Welcome back'}</h2>
    <p class="fine">Track orders and check out faster.</p>
    <form id="authForm" class="form-grid">
      ${isRegister ? '<label class="field full">Name<input name="name" required autocomplete="name"></label>' : ''}
      <label class="field full">Email<input name="email" type="email" required autocomplete="email"></label>
      <label class="field full">Password<input name="password" type="password" required ${isRegister ? 'minlength="10"' : ''} autocomplete="${isRegister ? 'new-password' : 'current-password'}"></label>
      <div class="full" id="authError"></div>
      <button class="btn primary wide full" type="submit">${isRegister ? 'Create account' : 'Sign in'}</button>
    </form>
    <p class="auth-switch">${isRegister ? 'Already have an account?' : 'New here?'}
      <button id="authSwitch">${isRegister ? 'Sign in' : 'Create account'}</button></p>`;
  $('#authSwitch').addEventListener('click', () => renderAuth(isRegister ? 'login' : 'register'));
  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const payload = Object.fromEntries(form.entries());
    try {
      const data = await api(`/api/auth/${isRegister ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(payload) });
      state.token = data.token; state.user = data.user; localStorage.setItem('mwl_token', data.token); syncOwnerLinks();
      toast(isRegister ? 'Account created — welcome!' : 'Signed in');
      renderAuth();
    } catch (err) { $('#authError').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
  });
}
function orderCard(order) {
  const paid = order.payment_status === 'paid';
  return `<div class="order-card">
    <strong>${esc(order.code)}</strong> <span class="status ${paid ? 'paid' : ''}">${esc(order.status.replaceAll('_', ' '))}</span>
    <span class="status ${paid ? 'paid' : ''}">${paid ? 'paid' : esc(order.payment_status)}</span>
    <p class="fine">${new Date(order.created_at + 'Z').toLocaleString('en-IN')} · ${money(order.total_paise)}</p>
    ${order.expected_delivery ? `<p class="fine">Expected delivery in ${order.expected_delivery.expected_days_min}–${order.expected_delivery.expected_days_max} days (${expectedDelivery(order.expected_delivery.make_days, { days_min: order.expected_delivery.delivery_days_min, days_max: order.expected_delivery.delivery_days_max }, new Date(order.created_at + 'Z')).dateRange})${order.expected_delivery.make_days ? ` · Made in ${order.expected_delivery.make_days} day${order.expected_delivery.make_days === 1 ? '' : 's'} + delivery ${order.expected_delivery.delivery_days_min}–${order.expected_delivery.delivery_days_max} days` : ''}</p>` : ''}
    <ul>${(order.items || []).map((i) => `<li>${esc(i.product_name)}${i.variant ? ` (${esc(variantText(i.variant))})` : ''} × ${i.quantity} — ${money(i.unit_price_paise * i.quantity)}</li>`).join('')}</ul>
  </div>`;
}


/* ---- India address assist: PIN auto-fill + address suggestions (free, no key) ---- */
const IN_STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'];
const STATE_ALIASES = { orissa: 'Odisha', pondicherry: 'Puducherry', uttaranchal: 'Uttarakhand', 'jammu & kashmir': 'Jammu and Kashmir', 'nct of delhi': 'Delhi', 'new delhi': 'Delhi', 'dadra & nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu', 'daman & diu': 'Dadra and Nagar Haveli and Daman and Diu', 'andaman & nicobar islands': 'Andaman and Nicobar Islands' };
function matchStateName(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return '';
  return IN_STATES.find((x) => x.toLowerCase() === s) || STATE_ALIASES[s] || '';
}
function normalizePhoneIN(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  const ok = /^[6-9]\d{9}$/.test(d);
  return { ok, digits: d, normalized: ok ? '+91' + d : '' };
}
function parsePostalPin(json) {
  const row = Array.isArray(json) ? json[0] : null;
  const offices = row && Array.isArray(row.PostOffice) ? row.PostOffice.filter(Boolean) : [];
  if (!row || row.Status !== 'Success' || !offices.length) return { ok: false, offices: [] };
  const clean = offices.map((o) => ({
    name: String(o.Name || '').trim(),
    district: String(o.District || '').trim(),
    state: matchStateName(o.State) || String(o.State || '').trim(),
  })).filter((o) => o.name || o.district);
  if (!clean.length) return { ok: false, offices: [] };
  return { ok: true, offices: clean, city: clean[0].district, state: clean[0].state };
}
function parseNominatim(list) {
  if (!Array.isArray(list)) return [];
  return list.map((r) => {
    const a = r.address || {};
    const city = a.city || a.town || a.village || a.county || a.state_district || '';
    const locality = [a.house_number, a.road, a.suburb || a.neighbourhood || a.quarter, a.city_district].filter(Boolean).join(', ');
    return {
      label: String(r.display_name || '').trim(),
      address: locality || String(r.display_name || '').split(',').slice(0, 3).join(',').trim(),
      city: String(city || '').trim(),
      state: matchStateName(a.state),
      pincode: /^\d{6}$/.test(String(a.postcode || '').trim()) ? String(a.postcode).trim() : '',
    };
  }).filter((s) => s.label);
}
const pinCache = new Map();
const addrCache = new Map();
function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; }
async function fetchJsonTimeout(url, ms = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
function initAddressAssist(form) {
  if (!form) return;
  const f = (n) => form.elements[n];
  const phone = f('phone'), pin = f('pincode'), addr = f('address_line'), city = f('city'), stateSel = f('state');
  const pinList = $('#pinLocalities', form), addrList = $('#addrSuggestions', form), cityHints = $('#cityHints', form);
  const msg = (name, text, kind) => {
    const el = form.querySelector(`[data-msg-for="${name}"]`);
    if (el) { el.textContent = text || ''; el.className = 'field-msg' + (kind ? ' ' + kind : ''); }
  };
  const setInvalid = (input, bad) => { input.classList.toggle('invalid', !!bad); input.setAttribute('aria-invalid', bad ? 'true' : 'false'); };

  /* Generic dropdown (listbox) for PIN localities + address suggestions */
  function makeDropdown(input, list, onPick) {
    let items = [], active = -1;
    const hide = () => { list.hidden = true; list.innerHTML = ''; items = []; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const highlight = () => [...list.children].forEach((li, i) => {
      li.classList.toggle('active', i === active);
      li.setAttribute('aria-selected', i === active ? 'true' : 'false');
      if (i === active) input.setAttribute('aria-activedescendant', li.id);
    });
    const show = (next) => {
      items = next; active = -1;
      if (!items.length) return hide();
      list.innerHTML = items.map((it, i) =>
        `<li id="${list.id}-opt-${i}" role="option" aria-selected="false" data-i="${i}"><span>${esc(it.title)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</li>`).join('');
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
    };
    list.addEventListener('mousedown', (e) => {
      const li = e.target.closest('li[data-i]'); if (!li) return;
      e.preventDefault(); const item = items[Number(li.dataset.i)]; hide(); if (item) onPick(item.value);
    });
    input.addEventListener('keydown', (e) => {
      if (list.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = e.key === 'ArrowDown' ? Math.min(active + 1, items.length - 1) : Math.max(active - 1, 0);
        highlight();
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault(); const item = items[active]; hide(); onPick(item.value);
      } else if (e.key === 'Escape') { e.stopPropagation(); hide(); }
    });
    input.addEventListener('blur', () => setTimeout(hide, 150));
    return { show, hide };
  }

  const fillCityState = (cityVal, stateVal) => {
    if (cityVal && (!city.value.trim() || city.dataset.auto === '1')) { city.value = cityVal; city.dataset.auto = '1'; setInvalid(city, false); msg('city', ''); }
    const st = matchStateName(stateVal);
    if (st) { stateSel.value = st; setInvalid(stateSel, false); msg('state', ''); }
  };
  city.addEventListener('input', () => { city.dataset.auto = ''; setInvalid(city, false); msg('city', ''); });

  const pinDrop = makeDropdown(pin, pinList, (office) => {
    fillCityState(office.district, office.state);
    if (office.name && !addr.value.toLowerCase().includes(office.name.toLowerCase())) {
      addr.value = addr.value.trim() ? `${addr.value.trim()}, ${office.name}` : office.name;
      setInvalid(addr, false); msg('address_line', '');
    }
    msg('pincode', `✓ ${office.name}, ${office.district}, ${office.state}`, 'ok');
  });

  const lookupPin = debounce(async (code) => {
    if (pin.value !== code) return;
    msg('pincode', 'Checking PIN…', '');
    try {
      let data = pinCache.get(code);
      if (!data) { data = parsePostalPin(await fetchJsonTimeout(`https://api.postalpincode.in/pincode/${code}`)); pinCache.set(code, data); }
      if (pin.value !== code) return;
      if (!data.ok) { pinDrop.hide(); msg('pincode', 'PIN not found — check the digits, or fill city/state manually.', 'warn'); return; }
      setInvalid(pin, false);
      fillCityState(data.city, data.state);
      const areas = [...new Map(data.offices.map((o) => [o.name.toLowerCase(), o])).values()];
      if (cityHints) cityHints.innerHTML = [...new Set([data.city, ...areas.map((o) => o.name)])].filter(Boolean)
        .map((c) => `<option value="${esc(c)}">`).join('');
      msg('pincode', `✓ ${areas[0].name}, ${data.city}, ${data.state}${areas.length > 1 ? ' — pick your area below' : ''}`, 'ok');
      if (areas.length > 1) pinDrop.show(areas.slice(0, 8).map((o) => ({ title: o.name, sub: `${o.district}, ${o.state}`, value: o })));
      else pinDrop.hide();
    } catch {
      if (pin.value === code) { pinDrop.hide(); msg('pincode', 'Could not check PIN right now — fill city/state manually.', 'warn'); }
    }
  }, 350);

  pin.addEventListener('input', () => {
    pin.value = pin.value.replace(/\D/g, '').slice(0, 6);
    setInvalid(pin, false);
    if (pin.value.length === 6) lookupPin(pin.value);
    else { pinDrop.hide(); msg('pincode', pin.value.length ? 'PIN codes are 6 digits.' : '', ''); }
  });

  let suppressAddrSearch = false;
  const addrDrop = makeDropdown(addr, addrList, (s) => {
    suppressAddrSearch = true;
    addr.value = s.address || addr.value;
    setInvalid(addr, false); msg('address_line', '');
    if (s.city) { city.value = s.city; city.dataset.auto = '1'; setInvalid(city, false); msg('city', ''); }
    fillCityState('', s.state);
    if (s.pincode && pin.value !== s.pincode) { pin.value = s.pincode; lookupPin(s.pincode); }
    addr.focus();
  });
  const searchAddr = debounce(async (q) => {
    try {
      let items = addrCache.get(q.toLowerCase());
      if (!items) {
        const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=5&q=' + encodeURIComponent(q);
        items = parseNominatim(await fetchJsonTimeout(url));
        addrCache.set(q.toLowerCase(), items);
      }
      if (addr.value.trim() !== q) return;
      addrDrop.show(items.map((s) => ({
        title: s.label.split(',').slice(0, 3).join(','),
        sub: [s.city, s.state, s.pincode].filter(Boolean).join(' · '),
        value: s,
      })));
    } catch { addrDrop.hide(); } // offline / rate-limited: manual entry always works
  }, 450);
  addr.addEventListener('input', () => {
    setInvalid(addr, false); msg('address_line', '');
    if (suppressAddrSearch) { suppressAddrSearch = false; return; }
    const q = addr.value.trim();
    if (q.length >= 4) searchAddr(q); else addrDrop.hide();
  });

  phone.addEventListener('blur', () => {
    if (!phone.value.trim()) return;
    const p = normalizePhoneIN(phone.value);
    if (p.ok) { phone.value = '+91 ' + p.digits; setInvalid(phone, false); msg('phone', ''); }
  });
  phone.addEventListener('input', () => { setInvalid(phone, false); msg('phone', ''); });
  [f('name'), f('email')].forEach((input) => input && input.addEventListener('input', () => {
    setInvalid(input, false); msg(input.name, '');
  }));
  stateSel.addEventListener('change', () => { setInvalid(stateSel, false); msg('state', ''); });
}
function validateCheckout(form) {
  const f = (n) => form.elements[n];
  const checks = [
    ['name', f('name').value.trim().length >= 2, 'Please enter your full name.'],
    ['email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f('email').value.trim()), 'Enter a valid email for your order confirmation.'],
    ['phone', normalizePhoneIN(f('phone').value).ok, 'Enter a 10-digit Indian mobile number (starting 6–9).'],
    ['pincode', /^\d{6}$/.test(f('pincode').value.trim()), 'PIN code must be 6 digits.'],
    ['address_line', f('address_line').value.trim().length >= 8, 'Add house/flat, street and area so delivery is easy.'],
    ['city', f('city').value.trim().length >= 2, 'Please enter your city.'],
    ['state', !!f('state').value, 'Please select your state.'],
  ];
  let firstBad = null;
  checks.forEach(([name, ok, text]) => {
    const input = f(name);
    input.classList.toggle('invalid', !ok);
    input.setAttribute('aria-invalid', ok ? 'false' : 'true');
    const el = form.querySelector(`[data-msg-for="${name}"]`);
    if (el && !ok) { el.textContent = text; el.className = 'field-msg error'; }
    if (!ok && !firstBad) firstBad = input;
  });
  if (firstBad) { firstBad.focus(); firstBad.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' }); }
  return !firstBad;
}

/* ---- Checkout (Razorpay only, no COD) ---- */
function openCheckout() {
  const { lines, subtotal, shipping, total } = cartTotals();
  if (!lines.length) return;
  closeLayers();
  const u = state.user || {};
  $('#checkoutBody').innerHTML = `<h2>Checkout</h2>
    ${state.config.payments_configured
      ? '<p class="pay-note">Pay securely with UPI or card via Razorpay. No cash on delivery.</p>'
      : '<p class="pay-note">Online payments are being set up. You can review your order below — payment will open once Razorpay is connected. For now, DM us on Instagram to order.</p>'}
    <form id="checkoutForm" class="form-grid">
      <label class="field">Full name<input name="name" required value="${esc(u.name || '')}" autocomplete="name"><small class="field-msg" data-msg-for="name"></small></label>
      <label class="field">Email<input name="email" type="email" required value="${esc(u.email || '')}" autocomplete="email"><small class="field-msg" data-msg-for="email"></small></label>
      <label class="field">Phone<input name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="10-digit mobile"><small class="field-msg" data-msg-for="phone"></small></label>
      <label class="field">PIN code<span class="addr-wrap"><input name="pincode" required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="postal-code" placeholder="e.g. 500001" role="combobox" aria-expanded="false" aria-controls="pinLocalities" aria-autocomplete="list"><ul class="addr-list" id="pinLocalities" role="listbox" aria-label="Areas for this PIN code" hidden></ul></span><small class="field-msg" data-msg-for="pincode"></small></label>
      <label class="field full">Address<span class="addr-wrap"><input name="address_line" required autocomplete="off" placeholder="House / flat, street, area — start typing for suggestions" role="combobox" aria-expanded="false" aria-controls="addrSuggestions" aria-autocomplete="list"><ul class="addr-list" id="addrSuggestions" role="listbox" aria-label="Address suggestions" hidden></ul></span><small class="field-msg" data-msg-for="address_line"></small><small class="addr-attr">Address suggestions © OpenStreetMap contributors</small></label>
      <label class="field">City<input name="city" required autocomplete="address-level2" list="cityHints"><datalist id="cityHints"></datalist><small class="field-msg" data-msg-for="city"></small></label>
      <label class="field">State<select name="state" required autocomplete="address-level1"><option value="">Select state</option>${IN_STATES.map((st) => `<option value="${esc(st)}" ${st === state.deliveryState ? 'selected' : ''}>${esc(st)}</option>`).join('')}</select><small class="field-msg" data-msg-for="state"></small></label>
      <label class="field full">Notes (colour / size / gift message)<textarea name="notes"></textarea></label>
      <div class="full cart-summary">
        ${lines.map(({ product: p, quantity, variant }) => `<div><span>${esc(p.name)}${variant ? ` (${esc(variantText(variant))})` : ''} × ${quantity}</span><span>${money(p.price_paise * quantity)}</span></div>`).join('')}
        <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
        <div><span id="checkoutShippingLabel">Shipping${state.deliveryState ? ` (${esc(state.deliveryState)})` : ''}</span><span id="checkoutShipping">${shipping ? money(shipping) : 'Free'}</span></div>
        <div class="cart-delivery-days"><span id="checkoutDeliveryDays"></span><span></span></div>
        <div class="total"><span>Total</span><span id="checkoutTotal">${money(total)}</span></div>
      </div>
      <div class="full" id="checkoutError"></div>
      <button class="btn primary wide full" type="submit" id="checkoutPayBtn" ${state.config.payments_configured ? '' : 'disabled'}>
        ${state.config.payments_configured ? `Pay ${money(total)} with Razorpay` : 'Payments being set up'}</button>
    </form>`;
  openLayer($('#checkoutModal'));
  initAddressAssist($('#checkoutForm'));
  const stateSelect = $('#checkoutForm [name="state"]');
  const updateCheckoutShipping = () => {
    const chosen = stateSelect.value;
    const t = cartTotals(chosen || state.deliveryState);
    const rate = t.rate;
    $('#checkoutShippingLabel').textContent = `Shipping${chosen ? ` (${chosen})` : ''}`;
    $('#checkoutShipping').textContent = !rate.enabled ? 'Not available' : (t.shipping ? money(t.shipping) : 'Free');
    const exp = expectedDelivery(cartMakeDays(), rate);
    $('#checkoutDeliveryDays').textContent = chosen
      ? (rate.enabled ? `Expected delivery in ${exp.min}–${exp.max} days (${exp.dateRange})${exp.make ? ` · Made in ${exp.make} day${exp.make === 1 ? '' : 's'} + delivery ${rate.days_min}–${rate.days_max} days` : ''} · Free above ${money(state.config.free_shipping_threshold_paise)}`
        : `Sorry, we do not deliver to ${chosen} yet.`)
      : 'Select your state to see delivery time and shipping.';
    $('#checkoutTotal').textContent = money(t.total);
    const payBtn = $('#checkoutPayBtn');
    if (payBtn && state.config.payments_configured) {
      payBtn.disabled = !!chosen && !rate.enabled;
      payBtn.textContent = chosen && !rate.enabled ? 'Delivery not available to this state' : `Pay ${money(t.total)} with Razorpay`;
    }
    if (chosen) setDeliveryState(chosen);
  };
  stateSelect.addEventListener('change', updateCheckoutShipping);
  // PIN auto-fill sets state programmatically — poll briefly via change on city too.
  $('#checkoutForm [name="pincode"]').addEventListener('change', () => setTimeout(updateCheckoutShipping, 900));
  updateCheckoutShipping();
  $('#checkoutForm').addEventListener('submit', submitCheckout);
}
async function submitCheckout(e) {
  e.preventDefault();
  if (!validateCheckout(e.target)) { toast('Please fix the highlighted fields.'); return; }
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Starting secure payment…';
  const customer = Object.fromEntries(new FormData(e.target).entries());
  customer.phone = normalizePhoneIN(customer.phone).normalized || customer.phone;
  customer.pincode = String(customer.pincode || '').replace(/\D/g, '').slice(0, 6);
  try {
    const created = await api('/api/payments/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify({ customer, items: state.cart }),
    });
    if (typeof Razorpay === 'undefined') throw new Error('Razorpay checkout could not load. Check your connection and try again.');
    const rzp = new Razorpay({
      key: created.key_id,
      amount: created.amount_paise,
      currency: created.currency,
      name: 'Made With Love Crochet',
      description: `Order ${created.order_code}`,
      order_id: created.razorpay_order_id,
      prefill: { name: created.customer.name, email: created.customer.email, contact: created.customer.phone },
      theme: { color: '#a44a5e' },
      handler: async (response) => {
        try {
          const verified = await api('/api/payments/razorpay/verify', {
            method: 'POST', body: JSON.stringify(response),
          });
          state.cart = []; saveCart();
          $('#checkoutBody').innerHTML = `<h2>Thank you — order confirmed</h2>
            <p class="form-ok">Payment verified. Your order code is <strong>${esc(verified.order.code)}</strong>.</p>
            ${verified.email_sent ? '<p class="form-ok">Confirmation sent to your email.</p>' : ''}
            ${orderCard(verified.order)}
            <p class="fine">Save your order code — track it anytime with your order code and email.</p>
            <button class="btn primary wide" data-close>Continue shopping</button>`;
        } catch (err) {
          $('#checkoutBody').innerHTML = `<h2>Payment received, verification pending</h2>
            <p class="form-error">${esc(err.message)}</p>
            <p>Your order code is <strong>${esc(created.order_code)}</strong>. Please DM us on Instagram with this code so we can confirm manually.</p>`;
        }
      },
      modal: { ondismiss: () => { btn.disabled = false; btn.textContent = 'Pay with Razorpay'; toast('Payment cancelled — your bag is saved.'); } },
    });
    rzp.on('payment.failed', (response) => {
      btn.disabled = false; btn.textContent = 'Try payment again';
      $('#checkoutError').innerHTML = `<p class="form-error">Payment failed: ${esc(response.error?.description || 'please try again')}.</p>`;
    });
    rzp.open();
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Pay with Razorpay';
    $('#checkoutError').innerHTML = `<p class="form-error">${esc(err.message)}</p>`;
  }
}

/* ---- Admin (owner dashboard) ---- */
const adminIcons = {
  products: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5.5 8.5h13l-1.1 11a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8l-1.1-11Z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/></svg>',
  orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3.5h12V21l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4Z"/><path d="M9 8h6M9 12h6"/></svg>',
  customers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="8.2" r="3.4"/><path d="M3.5 19.5c1.2-2.9 3.2-4.3 5.5-4.3s4.3 1.4 5.5 4.3"/><path d="M15.5 5.4a3.4 3.4 0 0 1 0 5.9M17.8 15.4c1.4.7 2.4 2 3 4.1"/></svg>',
  categories: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18"/></svg>',
  shipping: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8.5h11v8H3zM14 11h3.6l3 3.2v2.3h-6.6"/><circle cx="7" cy="18.2" r="1.9"/><circle cx="17" cy="18.2" r="1.9"/></svg>',
  reviews: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m12 4 2.3 4.9 5.4.7-4 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3-4-3.7 5.4-.7Z"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.6-2.5h5.8L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="13" r="3.6"/></svg>',
};
let adminCache = null; // {products, orders, customers, settings}
let draftImages = [];  // urls (data: or https:) for the product being edited
let adminProductQuery = '';

async function showAdmin() {
  if (!state.user) { renderAuth('login'); openLayer($('#authModal')); toast('Sign in as the owner first.'); return; }
  if (!isOwnerUser()) { toast('Owner access only.'); return; }
  $('#admin').hidden = false;
  document.querySelector('#admin').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  renderAdmin();
}
async function loadAdminData(force = false) {
  if (adminCache && !force) return adminCache;
  const [p, o, c, s, cats, ship, revs] = await Promise.all([
    api('/api/admin/products'), api('/api/admin/orders'),
    api('/api/admin/customers'), api('/api/admin/settings'),
    api('/api/admin/categories').catch(() => api('/api/categories').catch(() => ({ categories: [] }))),
    api('/api/admin/shipping').catch(() => api('/api/shipping').catch(() => ({ rates: [], defaults: null }))),
    api('/api/admin/reviews').catch(() => ({ reviews: [] })),
  ]);
  adminCache = { products: p.products, orders: o.orders, customers: c.customers, settingsData: s,
    categories: (cats.categories || []).filter((x) => x && x.name),
    shipping: ship, reviews: revs.reviews || [] };
  return adminCache;
}
async function renderAdmin() {
  const body = $('#adminBody');
  if (!adminCache) body.innerHTML = '<div class="admin-panel"><p>Loading your dashboard…</p></div>';
  let data;
  try { data = await loadAdminData(); }
  catch (e) { body.innerHTML = `<div class="admin-panel"><p class="form-error">${esc(e.message)}</p></div>`; return; }
  const revenue = data.orders.filter((o) => o.payment_status === 'paid')
    .reduce((sum, o) => sum + o.total_paise, 0);
  const newOrders = data.orders.filter((o) => ['confirmed', 'making'].includes(o.status)).length;
  const lowStock = data.products.filter((p) => p.stock <= 3).length;
  const tabs = [['products', 'Products'], ['categories', 'Categories'], ['orders', 'Orders'], ['customers', 'Customers'], ['shipping', 'Shipping'], ['reviews', 'Reviews'], ['settings', 'Settings']];
  body.innerHTML = `
    <div class="admin-head">
      <div class="admin-hello">
        <span class="admin-avatar" aria-hidden="true">${heartSvg}</span>
        <div><h2>Owner dashboard</h2>
        <p>${esc(data.settingsData.settings.store_name || 'Made With Love Crochet')} · signed in as ${esc(state.user.email)}</p></div>
      </div>
      <button class="btn primary" id="adminAddProduct">+ Add product</button>
    </div>
    <div class="stat-grid">
      <button class="stat-card" data-goto-tab="products"><span class="stat-icon">${adminIcons.products}</span>
        <strong>${data.products.length}</strong><small>Products${lowStock ? ` · ${lowStock} low stock` : ''}</small></button>
      <button class="stat-card" data-goto-tab="orders"><span class="stat-icon">${adminIcons.orders}</span>
        <strong>${data.orders.length}</strong><small>Orders${newOrders ? ` · ${newOrders} to make` : ''}</small></button>
      <button class="stat-card" data-goto-tab="customers"><span class="stat-icon">${adminIcons.customers}</span>
        <strong>${data.customers.length}</strong><small>Customers</small></button>
      <div class="stat-card"><span class="stat-icon">${heartSvg}</span>
        <strong>${money(revenue)}</strong><small>Revenue (paid orders)</small></div>
    </div>
    <nav class="admin-tabs" aria-label="Dashboard sections">
      ${tabs.map(([key, label]) => `<button data-admin-tab="${key}" class="${state.adminTab === key ? 'active' : ''}"
        aria-current="${state.adminTab === key}">${adminIcons[key]}<span>${label}</span></button>`).join('')}
    </nav>
    <div id="adminTabBody"></div>`;
  $$('#adminBody [data-admin-tab], #adminBody [data-goto-tab]').forEach((b) => b.addEventListener('click', () => {
    state.adminTab = b.dataset.adminTab || b.dataset.gotoTab; renderAdmin();
  }));
  $('#adminAddProduct').addEventListener('click', () => openProductEditor(null));
  if (state.adminTab === 'products') renderAdminProducts(data);
  else if (state.adminTab === 'categories') renderAdminCategories(data);
  else if (state.adminTab === 'orders') renderAdminOrders(data);
  else if (state.adminTab === 'customers') renderAdminCustomers(data);
  else if (state.adminTab === 'shipping') renderAdminShipping(data);
  else if (state.adminTab === 'reviews') renderAdminReviews(data);
  else renderAdminSettings(data);
}
function stockBadge(p) {
  if (!p.active) return '<span class="pill muted">Hidden</span>';
  if (p.stock <= 0) return '<span class="pill danger">Sold out</span>';
  if (p.stock <= 3) return `<span class="pill warn">Only ${p.stock} left</span>`;
  return `<span class="pill ok">${p.stock} in stock</span>`;
}
function renderAdminProducts(data) {
  const el = $('#adminTabBody');
  const q = adminProductQuery.toLowerCase();
  const items = data.products.filter((p) => !q || `${p.name} ${p.category}`.toLowerCase().includes(q));
  el.innerHTML = `<div class="admin-panel">
    <div class="admin-toolbar">
      <label class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
      <input id="adminProductSearch" type="search" placeholder="Search your products…" value="${esc(adminProductQuery)}" aria-label="Search products"></label>
      <button class="btn primary" id="adminAddProduct2">+ Add product</button>
    </div>
    ${items.length ? `<div class="admin-product-grid">${items.map((p) => `
      <article class="admin-product">
        <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.name)}" loading="lazy">
        <div class="admin-product-body">
          <strong>${esc(p.name)}</strong>
          <small>${esc(p.category)} · ${p.images.length} photo${p.images.length === 1 ? '' : 's'}${p.featured ? ' · ★ featured' : ''}</small>
          <div class="admin-product-meta"><span class="price">${money(p.price_paise)}</span>${stockBadge(p)}</div>
          <div class="admin-product-actions">
            <button class="small-btn" data-edit="${p.id}">✎ Edit</button>
            <button class="small-btn danger" data-delete="${p.id}">Delete</button>
          </div>
        </div>
      </article>`).join('')}</div>`
    : `<div class="admin-empty"><span class="admin-empty-icon">${adminIcons.camera}</span>
        <h3>${data.products.length ? 'No products match that search' : 'No products yet'}</h3>
        <p>${data.products.length ? 'Try another name or category.' : 'Add your first crochet piece — photo, price, done. It appears in the shop instantly.'}</p>
        ${data.products.length ? '' : '<button class="btn primary" id="adminAddProduct3">+ Add your first product</button>'}</div>`}
  </div>`;
  $('#adminProductSearch').addEventListener('input', (e) => {
    adminProductQuery = e.target.value;
    const pos = e.target.selectionStart;
    renderAdminProducts(data);
    const input = $('#adminProductSearch'); input.focus(); input.setSelectionRange(pos, pos);
  });
  ['#adminAddProduct2', '#adminAddProduct3'].forEach((s) => { const b = $(s); if (b) b.addEventListener('click', () => openProductEditor(null)); });
  $$('#adminTabBody [data-edit]').forEach((b) => b.addEventListener('click', () =>
    openProductEditor(data.products.find((x) => x.id === Number(b.dataset.edit)))));
  $$('#adminTabBody [data-delete]').forEach((b) => b.addEventListener('click', async () => {
    const p = data.products.find((x) => x.id === Number(b.dataset.delete));
    if (!confirm(`Delete “${p.name}”? Customers will no longer see it.`)) return;
    try {
      await api(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      toast('Product deleted'); adminCache = null; await loadProducts(); renderAdmin();
    } catch (err) { toast(err.message); }
  }));
}

function renderAdminCategories(data) {
  const el = $('#adminTabBody');
  const countFor = (cat) => cat.product_count != null
    ? cat.product_count
    : data.products.filter((p) => p.category.toLowerCase() === cat.name.toLowerCase()).length;
  const cats = data.categories.length
    ? data.categories
    : CATEGORIES.map((name) => ({ id: null, name, product_count: null }));
  el.innerHTML = `<div class="admin-panel">
    <div class="admin-cat-head">
      <div><h3>Categories</h3>
      <p class="fine">These appear as shop pills and in the menu. Renaming a category also updates its products. A category with products cannot be deleted.</p></div>
    </div>
    <form id="addCategoryForm" class="admin-cat-add">
      <label class="field">New category
        <input name="name" maxlength="60" placeholder="e.g. Keychains" autocomplete="off" required></label>
      <button class="btn primary" type="submit" id="addCategoryBtn">+ Add category</button>
    </form>
    <div id="categoryError" aria-live="polite"></div>
    <div class="admin-cat-list">
      ${cats.map((cat, i) => {
        const n = countFor(cat);
        return `<div class="admin-cat-row" data-cat-row="${cat.id ?? ''}">
          <span class="admin-cat-order">
            <button type="button" class="small-btn" data-cat-move="${cat.id}|up" ${i === 0 || cat.id == null ? 'disabled' : ''} aria-label="Move ${esc(cat.name)} up">↑</button>
            <button type="button" class="small-btn" data-cat-move="${cat.id}|down" ${i === cats.length - 1 || cat.id == null ? 'disabled' : ''} aria-label="Move ${esc(cat.name)} down">↓</button>
          </span>
          <label class="field admin-cat-name"><span class="sr-only">Category name</span>
            <input data-cat-name="${cat.id ?? ''}" value="${esc(cat.name)}" maxlength="60" ${cat.id == null ? 'disabled' : ''}></label>
          <span class="pill ${n ? 'ok' : 'muted'}">${n} product${n === 1 ? '' : 's'}</span>
          <span class="admin-cat-actions">
            <button type="button" class="small-btn" data-cat-rename="${cat.id ?? ''}" ${cat.id == null ? 'disabled' : ''}>Save name</button>
            <button type="button" class="small-btn danger" data-cat-delete="${cat.id ?? ''}" ${cat.id == null ? 'disabled' : ''}>Delete</button>
          </span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
  const fail = (msg) => { $('#categoryError').innerHTML = `<p class="form-error">${esc(msg)}</p>`; };
  const refresh = async (msg) => {
    toast(msg); adminCache = null; await loadProducts(); renderAdmin();
  };
  $('#addCategoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = new FormData(e.target).get('name').trim();
    if (name.length < 2) return fail('Category name needs at least 2 characters.');
    const btn = $('#addCategoryBtn'); btn.disabled = true; btn.textContent = 'Adding…';
    try {
      await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name }) });
      await refresh(`Category “${name}” added`);
    } catch (err) { btn.disabled = false; btn.textContent = '+ Add category'; fail(err.message); }
  });
  $$('#adminTabBody [data-cat-rename]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.catRename);
    const input = $(`#adminTabBody [data-cat-name="${id}"]`);
    const name = input.value.trim();
    if (name.length < 2) return fail('Category name needs at least 2 characters.');
    b.disabled = true;
    try {
      const res = await api(`/api/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) });
      await refresh(res.products_updated
        ? `Renamed — ${res.products_updated} product${res.products_updated === 1 ? '' : 's'} updated`
        : 'Category renamed');
    } catch (err) { b.disabled = false; fail(err.message); }
  }));
  $$('#adminTabBody [data-cat-delete]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.catDelete);
    const cat = cats.find((c) => c.id === id);
    if (!confirm(`Delete category “${cat.name}”?`)) return;
    b.disabled = true;
    try {
      await api(`/api/admin/categories/${id}`, { method: 'DELETE' });
      await refresh(`Category “${cat.name}” deleted`);
    } catch (err) { b.disabled = false; fail(err.message); }
  }));
  $$('#adminTabBody [data-cat-move]').forEach((b) => b.addEventListener('click', async () => {
    const [id, move] = b.dataset.catMove.split('|');
    b.disabled = true;
    try {
      await api(`/api/admin/categories/${Number(id)}`, { method: 'PUT', body: JSON.stringify({ move }) });
      adminCache = null; await loadProducts(); renderAdmin();
    } catch (err) { b.disabled = false; fail(err.message); }
  }));
}

/* ---- Product editor with photo upload ---- */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let quality = 0.82;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > 780000 && quality > 0.45) { // ~585KB decoded cap
        quality -= 0.1; dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('could not read that image')); };
    img.src = url;
  });
}
function renderDraftPhotos() {
  const wrap = $('#photoGrid');
  if (!wrap) return;
  wrap.innerHTML = draftImages.map((url, i) => `
    <figure class="photo-thumb" draggable="true" data-photo-index="${i}">
      <img src="${esc(url)}" alt="Product photo ${i + 1}">
      ${i === 0 ? '<span class="cover-badge">Cover</span>' : ''}
      <button type="button" class="photo-remove" data-photo-remove="${i}" aria-label="Remove photo ${i + 1}">×</button>
      <figcaption>
        <button type="button" data-photo-move="${i}|-1" ${i === 0 ? 'disabled' : ''} aria-label="Move photo ${i + 1} earlier">←</button>
        ${i === 0 ? '<span>Cover photo</span>' : `<button type="button" data-photo-cover="${i}">Make cover</button>`}
        <button type="button" data-photo-move="${i}|1" ${i === draftImages.length - 1 ? 'disabled' : ''} aria-label="Move photo ${i + 1} later">→</button>
      </figcaption>
    </figure>`).join('');
  $('#photoCount').textContent = `${draftImages.length} of 8 photos · first photo is the cover customers see`;
  if (window.__renderColorRows) window.__renderColorRows();
  $$('#photoGrid [data-photo-remove]').forEach((b) => b.addEventListener('click', () => {
    draftImages.splice(Number(b.dataset.photoRemove), 1); renderDraftPhotos();
  }));
  $$('#photoGrid [data-photo-move]').forEach((b) => b.addEventListener('click', () => {
    const [i, d] = b.dataset.photoMove.split('|').map(Number);
    [draftImages[i], draftImages[i + d]] = [draftImages[i + d], draftImages[i]];
    renderDraftPhotos();
  }));
  $$('#photoGrid [data-photo-cover]').forEach((b) => b.addEventListener('click', () => {
    const [img] = draftImages.splice(Number(b.dataset.photoCover), 1);
    draftImages.unshift(img); renderDraftPhotos();
  }));
  $$('#photoGrid .photo-thumb').forEach((thumb) => {
    thumb.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', thumb.dataset.photoIndex));
    thumb.addEventListener('dragover', (e) => e.preventDefault());
    thumb.addEventListener('drop', (e) => {
      e.preventDefault();
      const from = Number(e.dataTransfer.getData('text/plain'));
      const to = Number(thumb.dataset.photoIndex);
      if (Number.isInteger(from) && from !== to) {
        const [img] = draftImages.splice(from, 1);
        draftImages.splice(to, 0, img); renderDraftPhotos();
      }
    });
  });
}
async function addPhotoFiles(files) {
  const status = $('#photoStatus');
  const list = [...files];
  if (!list.length) return;
  let added = 0;
  for (const file of list) {
    if (draftImages.length >= 8) { status.innerHTML = '<p class="form-error">Maximum 8 photos per product — extra photos were skipped.</p>'; break; }
    if (!file.type.startsWith('image/')) {
      status.innerHTML = `<p class="form-error">“${esc(file.name)}” is not an image — skipped. Use JPG, PNG or WebP photos.</p>`; continue;
    }
    if (file.size > 15 * 1024 * 1024) {
      status.innerHTML = `<p class="form-error">“${esc(file.name)}” is over 15 MB — please use a smaller photo.</p>`; continue;
    }
    status.innerHTML = `<p class="form-ok">Preparing photo ${added + 1} of ${list.length}…</p>`;
    try {
      draftImages.push(await compressImage(file)); added++;
      renderDraftPhotos();
    } catch {
      status.innerHTML = `<p class="form-error">Could not read “${esc(file.name)}” — try a JPG or PNG.</p>`;
    }
  }
  if (added) status.innerHTML = `<p class="form-ok">${added} photo${added === 1 ? '' : 's'} added — resized automatically for fast loading.</p>`;
}
function openProductEditor(product) {
  const p = product || { name: '', category: CATEGORIES[0] || DEFAULT_CATEGORIES[0], price_paise: '', compare_at_paise: null,
    stock: 10, featured: false, active: true, description: '', images: [], colors: [], colors_enabled: false, make_days: 0 };
  draftImages = (p.images || []).map((i) => i.url);
  let draftColors = productColors(p);
  $('#adminEditorBody').innerHTML = `
    <h2>${product ? 'Edit product' : 'Add a new product'}</h2>
    <p class="fine">Photos upload straight from your phone or computer — no links needed.</p>
    <form id="productForm" class="form-grid" novalidate>
      <label class="field full">Product name<input name="name" required value="${esc(p.name)}" placeholder="e.g. Amigurumi Bunny"></label>
      <label class="field">Category<select name="category">${[...new Set([p.category, ...CATEGORIES].filter(Boolean))].map((c) =>
        `<option ${c === p.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <small class="fine">Add or rename categories in the Categories tab.</small></label>
      <label class="field">Price (₹)<input name="price" type="text" inputmode="decimal" required
        value="${p.price_paise === '' ? '' : p.price_paise / 100}" placeholder="899"></label>
      <label class="field">Old price (₹, optional)<input name="compare" type="text" inputmode="decimal"
        value="${p.compare_at_paise ? p.compare_at_paise / 100 : ''}" placeholder="1099"></label>
      <label class="field">Stock ready<input name="stock" type="text" inputmode="numeric" value="${p.stock}"></label>
      <label class="field">Days to make<input name="make_days" type="text" inputmode="numeric" value="${p.make_days || 0}">
        <small class="fine">Making time before dispatch. 0 = ready to ship. Added to delivery days for expected delivery.</small></label>
      <label class="field">Show on home page (featured)<select name="featured">
        <option value="">No</option><option value="1" ${p.featured ? 'selected' : ''}>Yes</option></select></label>
      <label class="field">Visible in shop<select name="active">
        <option value="1" ${p.active ? 'selected' : ''}>Yes, visible</option>
        <option value="" ${p.active ? '' : 'selected'}>Hidden for now</option></select></label>
      <label class="field full">Product description<textarea name="description" rows="7" maxlength="2000"
        placeholder="Write about this product: size, yarn/material, colours, making time, custom options, care instructions…">${esc(p.description)}</textarea><small class="fine">Shown on the product page under the price. Press Enter for new lines.</small></label>
      <div class="field full" id="colorsField">
        <label class="colors-toggle-row">
          <span>Let customers choose a colour
            <small class="fine">On: customers pick a yarn colour before adding to bag, and the product photo changes to that colour's photo. Off: no colour selector is shown.</small>
          </span>
          <input type="checkbox" name="colors_enabled" id="colorsEnabled" class="switch-input" ${colorsEnabled(p) && (p.colors || []).length ? 'checked' : ''}>
          <span class="switch" aria-hidden="true"></span>
        </label>
        <div id="colorsBody">
          <div id="colorRows"></div>
          <button type="button" class="small-btn" id="colorAdd">+ Add colour</button>
          <small class="fine">For each colour you can pick one of the product photos below, or upload a photo of that colour.</small>
        </div>
      </div>
      <div class="field full">
        <span>Product photos</span>
        <div class="photo-drop" id="photoDrop" tabindex="0" role="button"
             aria-label="Upload product photos">
          <span class="photo-drop-icon">${adminIcons.camera}</span>
          <strong>Tap to upload photos</strong>
          <small>or drag &amp; drop here · up to 8 · resized automatically</small>
          <input type="file" id="photoInput" accept="image/*" multiple hidden>
        </div>
        <p class="fine" id="photoCount"></p>
        <div class="photo-grid" id="photoGrid"></div>
        <div id="photoStatus" aria-live="polite"></div>
        <div class="photo-url-row">
          <input id="photoUrlInput" type="url" placeholder="…or paste an image link (https://)" aria-label="Paste image URL">
          <button type="button" class="small-btn" id="photoUrlAdd">Add link</button>
        </div>
      </div>
      <div class="full" id="productFormError"></div>
      <div class="full editor-actions">
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button class="btn primary" type="submit" id="productSaveBtn">${product ? 'Save changes' : 'Add product to shop'}</button>
      </div>
    </form>`;
  renderDraftPhotos();
  const renderColorRows = () => {
    const body = $('#colorsBody');
    const on = $('#colorsEnabled')?.checked;
    if (body) body.classList.toggle('colors-off', !on);
    const addBtn = $('#colorAdd'); if (addBtn) addBtn.disabled = !on;
    $('#colorRows').innerHTML = draftColors.map((c, i) => {
      const photoIdx = c.image ? draftImages.indexOf(c.image) : -1;
      const isCustom = !!c.image && photoIdx < 0;
      return `
      <div class="color-row" data-color-row="${i}">
        <input type="color" value="${esc(c.hex)}" data-color-hex aria-label="Colour ${i + 1} shade" ${on ? '' : 'disabled'}>
        <input type="text" value="${esc(c.name)}" data-color-name placeholder="Colour name, e.g. Blue daisy" aria-label="Colour ${i + 1} name" maxlength="40" ${on ? '' : 'disabled'}>
        <input type="text" value="${esc(c.hex)}" data-color-hextext aria-label="Colour ${i + 1} hex code" maxlength="7" spellcheck="false" ${on ? '' : 'disabled'}>
        <button type="button" class="small-btn danger" data-color-remove="${i}" aria-label="Remove colour ${esc(c.name || i + 1)}" ${on ? '' : 'disabled'}>Remove</button>
        <div class="color-photo-row">
          ${c.image ? `<img class="color-photo-preview" src="${esc(c.image)}" alt="${esc(c.name || 'Colour')} photo">` : '<span class="color-photo-preview empty" aria-hidden="true"></span>'}
          <select data-color-photo aria-label="Photo for colour ${esc(c.name || i + 1)}" ${on ? '' : 'disabled'}>
            <option value="" ${!c.image ? 'selected' : ''}>No photo for this colour</option>
            ${draftImages.map((u, n) => `<option value="photo:${n}" ${photoIdx === n ? 'selected' : ''}>Product photo ${n + 1}${n === 0 ? ' (cover)' : ''}</option>`).join('')}
            ${isCustom ? '<option value="custom" selected>Uploaded colour photo</option>' : ''}
          </select>
          <button type="button" class="small-btn" data-color-upload="${i}" ${on ? '' : 'disabled'}>Upload photo</button>
          <input type="file" accept="image/*" hidden data-color-file="${i}">
          ${c.image ? `<button type="button" class="small-btn" data-color-photo-remove="${i}" ${on ? '' : 'disabled'}>Remove photo</button>` : ''}
        </div>
      </div>`;
    }).join('') || '<p class="fine">No colours yet — tap “+ Add colour”.</p>';
    $$('#colorRows [data-color-row]').forEach((row) => {
      const i = Number(row.dataset.colorRow);
      const picker = row.querySelector('[data-color-hex]');
      const nameInput = row.querySelector('[data-color-name]');
      const hexText = row.querySelector('[data-color-hextext]');
      picker.addEventListener('input', () => { draftColors[i].hex = picker.value; hexText.value = picker.value; });
      hexText.addEventListener('change', () => {
        const v = hexText.value.trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(v)) { draftColors[i].hex = v; picker.value = v; }
        else hexText.value = draftColors[i].hex;
      });
      nameInput.addEventListener('input', () => { draftColors[i].name = nameInput.value; });
      row.querySelector('[data-color-photo]').addEventListener('change', (e) => {
        const v = e.target.value;
        if (v.startsWith('photo:')) draftColors[i].image = draftImages[Number(v.slice(6))] || '';
        else if (v === '') draftColors[i].image = '';
        renderColorRows();
      });
      const fileInput = row.querySelector('[data-color-file]');
      row.querySelector('[data-color-upload]').addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) { toast('That is not an image — use JPG, PNG or WebP.'); return; }
        if (file.size > 15 * 1024 * 1024) { toast('That photo is over 15 MB — please use a smaller photo.'); return; }
        try { draftColors[i].image = await compressImage(file); renderColorRows(); toast('Colour photo added'); }
        catch { toast('Could not read that photo — try a JPG or PNG.'); }
      });
      row.querySelector('[data-color-photo-remove]')?.addEventListener('click', () => {
        draftColors[i].image = ''; renderColorRows();
      });
    });
    $$('#colorRows [data-color-remove]').forEach((b) => b.addEventListener('click', () => {
      draftColors.splice(Number(b.dataset.colorRemove), 1); renderColorRows();
    }));
  };
  window.__renderColorRows = renderColorRows;
  $('#colorsEnabled').addEventListener('change', renderColorRows);
  renderColorRows();
  $('#colorAdd').addEventListener('click', () => {
    if (draftColors.length >= 12) { toast('Maximum 12 colours per product.'); return; }
    draftColors.push({ name: '', hex: '#f6a9bf', image: '' }); renderColorRows();
    const rows = $$('#colorRows [data-color-name]'); rows[rows.length - 1]?.focus();
  });
  const drop = $('#photoDrop'); const input = $('#photoInput');
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { addPhotoFiles(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dragging'); }));
  drop.addEventListener('drop', (e) => addPhotoFiles(e.dataTransfer.files));
  $('#photoUrlAdd').addEventListener('click', () => {
    const url = $('#photoUrlInput').value.trim();
    if (!/^https:\/\//.test(url)) { $('#photoStatus').innerHTML = '<p class="form-error">Paste a full https:// image link.</p>'; return; }
    if (draftImages.length >= 8) { $('#photoStatus').innerHTML = '<p class="form-error">Maximum 8 photos per product.</p>'; return; }
    draftImages.push(url); $('#photoUrlInput').value = ''; renderDraftPhotos();
    $('#photoStatus').innerHTML = '<p class="form-ok">Photo link added.</p>';
  });
  $('#productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    const fail = (msg) => { $('#productFormError').innerHTML = `<p class="form-error">${esc(msg)}</p>`; };
    if (!f.name.trim()) return fail('Give the product a name.');
    const price = Math.round(Number(f.price) * 100);
    if (!Number.isFinite(price) || price <= 0) return fail('Enter a price in ₹, like 899.');
    if (!draftImages.length) return fail('Add at least one photo — tap the upload box above.');
    const makeDays = Math.floor(Number(f.make_days || 0));
    if (!Number.isInteger(makeDays) || makeDays < 0 || makeDays > 60) return fail('Days to make must be a whole number between 0 and 60.');
    const colors = draftColors.map((c) => ({ name: String(c.name || '').trim(), hex: String(c.hex || '').toLowerCase(), image: c.image || '' }))
      .filter((c) => c.name || c.hex !== '#f6a9bf' || c.image);
    if (colors.some((c) => !c.name)) return fail('Give every colour a name, or remove that colour row.');
    if (new Set(colors.map((c) => c.name.toLowerCase())).size !== colors.length) return fail('Each colour name can be used only once.');
    const colorsOn = !!$('#colorsEnabled')?.checked;
    if (colorsOn && !colors.length) return fail('Colour choice is on — add at least one colour, or turn it off.');
    const btn = $('#productSaveBtn');
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api(product ? `/api/admin/products/${product.id}` : '/api/admin/products', {
        method: product ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: f.name.trim(), category: f.category, description: f.description,
          price_paise: price,
          compare_at_paise: f.compare ? Math.round(Number(f.compare) * 100) : null,
          stock: Math.max(0, Math.floor(Number(f.stock) || 0)),
          featured: !!f.featured, active: !!f.active, images: draftImages, colors, colors_enabled: colorsOn, make_days: makeDays,
        }),
      });
      toast(product ? 'Product saved' : 'Product added to your shop');
      closeLayers(); adminCache = null; await loadProducts(); renderAdmin();
    } catch (err) { btn.disabled = false; btn.textContent = 'Save product'; fail(err.message); }
  });
  openLayer($('#adminModal'));
  $('#productForm [name="name"]').focus();
}

function renderAdminOrders(data) {
  const el = $('#adminTabBody');
  el.innerHTML = `<div class="admin-panel">
    ${data.orders.length ? data.orders.map((o) => `<article class="admin-order">
      <div class="admin-order-head">
        <div><strong>${esc(o.code)}</strong> <span class="pill ${o.payment_status === 'paid' ? 'ok' : 'warn'}">${o.payment_status === 'paid' ? 'Paid' : esc(o.payment_status.replaceAll('_', ' '))}</span>
        <br><small>${new Date(o.created_at + 'Z').toLocaleString('en-IN')}</small></div>
        <strong class="price">${money(o.total_paise)}</strong>
      </div>
      <p class="admin-order-customer">${esc(o.customer_name)} · ${esc(o.email)} · ${esc(o.phone)}<br>
      <span class="fine">${esc(o.address_line)}, ${esc(o.city)}, ${esc(o.state)} ${esc(o.pincode)}${o.notes ? ` · Note: ${esc(o.notes)}` : ''}</span></p>
      <ul class="admin-order-items">${(o.items || []).map((i) =>
        `<li>${esc(i.product_name)}${i.variant ? ` (${esc(variantText(i.variant))})` : ''} × ${i.quantity} — ${money(i.unit_price_paise * i.quantity)}</li>`).join('')}</ul>
      <label class="field admin-status">Order status<select data-order-status="${o.id}">
        ${['pending_payment', 'confirmed', 'making', 'shipped', 'delivered', 'cancelled', 'payment_failed']
          .map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s.replaceAll('_', ' ')}</option>`).join('')}
      </select></label>
    </article>`).join('')
    : `<div class="admin-empty"><span class="admin-empty-icon">${adminIcons.orders}</span>
        <h3>No orders yet</h3><p>When a customer pays with UPI or card, their order appears here with address and items.</p></div>`}
  </div>`;
  $$('#adminTabBody [data-order-status]').forEach((sel) => sel.addEventListener('change', async () => {
    try {
      await api(`/api/admin/orders/${sel.dataset.orderStatus}`,
        { method: 'PATCH', body: JSON.stringify({ status: sel.value }) });
      const order = data.orders.find((o) => o.id === Number(sel.dataset.orderStatus));
      if (order) order.status = sel.value;
      toast('Order status updated');
    } catch (err) { toast(err.message); renderAdmin(); }
  }));
}
function renderAdminCustomers(data) {
  $('#adminTabBody').innerHTML = `<div class="admin-panel">
    ${data.customers.length ? `<div class="admin-customer-list">${data.customers.map((c) => `
      <article class="admin-customer">
        <span class="admin-avatar small" aria-hidden="true">${esc(c.name.trim().charAt(0).toUpperCase() || '?')}</span>
        <div><strong>${esc(c.name)}</strong> ${c.role === 'owner' ? '<span class="pill ok">Owner</span>' : ''}
        <br><small>${esc(c.email)}</small></div>
        <div class="admin-customer-meta"><strong>${c.orders_count ?? 0}</strong><small>order${c.orders_count === 1 ? '' : 's'}</small>
        <small>joined ${new Date(c.created_at + 'Z').toLocaleDateString('en-IN')}</small></div>
      </article>`).join('')}</div>`
    : `<div class="admin-empty"><span class="admin-empty-icon">${adminIcons.customers}</span>
        <h3>No customers yet</h3><p>People who create an account in your shop will appear here.</p></div>`}
  </div>`;
}
function renderAdminShipping(data) {
  const ship = data.shipping || { rates: [], defaults: null };
  const defaults = ship.defaults || { fee_paise: state.config.shipping_fee_paise, days_min: 4, days_max: 7,
    free_shipping_threshold_paise: state.config.free_shipping_threshold_paise };
  const rates = IN_STATES.map((st) => (ship.rates || []).find((r) => r.state === st) ||
    { state: st, fee_paise: defaults.fee_paise, days_min: defaults.days_min, days_max: defaults.days_max, enabled: true });
  $('#adminTabBody').innerHTML = `<div class="admin-panel">
    <div class="admin-cat-head"><h3>Shipping by state</h3>
      <p class="fine">Charge and delivery days for every state/UT. Checkout and the product pincode check use these.
      Turn a state off to stop delivering there. Free delivery still applies above the threshold.</p></div>
    <form id="shippingForm">
      <div class="form-grid">
        <label class="field">Default shipping (₹)<input name="default_fee" inputmode="decimal" value="${defaults.fee_paise / 100}"></label>
        <label class="field">Free delivery above (₹)<input name="free_threshold" inputmode="decimal" value="${defaults.free_shipping_threshold_paise / 100}"></label>
        <label class="field">Default delivery days (min)<input name="default_days_min" inputmode="numeric" value="${defaults.days_min}"></label>
        <label class="field">Default delivery days (max)<input name="default_days_max" inputmode="numeric" value="${defaults.days_max}"></label>
      </div>
      <div class="shipping-table" role="table" aria-label="Shipping charges by state">
        <div class="shipping-row shipping-head" role="row"><span>State / UT</span><span>Shipping ₹</span><span>Days min</span><span>Days max</span><span>Deliver?</span></div>
        ${rates.map((r) => `<div class="shipping-row" role="row" data-ship-state="${esc(r.state)}">
          <span class="shipping-state">${esc(r.state)}</span>
          <input data-ship-fee inputmode="decimal" value="${r.fee_paise / 100}" aria-label="Shipping charge for ${esc(r.state)} in rupees">
          <input data-ship-min inputmode="numeric" value="${r.days_min}" aria-label="Minimum delivery days for ${esc(r.state)}">
          <input data-ship-max inputmode="numeric" value="${r.days_max}" aria-label="Maximum delivery days for ${esc(r.state)}">
          <label class="shipping-enabled"><input type="checkbox" data-ship-enabled ${r.enabled ? 'checked' : ''} aria-label="Deliver to ${esc(r.state)}"><span>${r.enabled ? 'Yes' : 'No'}</span></label>
        </div>`).join('')}
      </div>
      <div id="shippingError"></div>
      <button class="btn primary wide" type="submit" id="shippingSave">Save shipping rates</button>
    </form></div>`;
  $$('#shippingForm [data-ship-enabled]').forEach((box) => box.addEventListener('change', () => {
    box.nextElementSibling.textContent = box.checked ? 'Yes' : 'No';
  }));
  $('#shippingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    const fail = (m) => { $('#shippingError').innerHTML = `<p class="form-error">${esc(m)}</p>`; };
    const payloadRates = [];
    for (const row of $$('#shippingForm [data-ship-state]')) {
      const fee = Math.round(Number(row.querySelector('[data-ship-fee]').value) * 100);
      const daysMin = Math.floor(Number(row.querySelector('[data-ship-min]').value));
      const daysMax = Math.floor(Number(row.querySelector('[data-ship-max]').value));
      if (!Number.isFinite(fee) || fee < 0) return fail(`Enter a valid shipping charge for ${row.dataset.shipState}.`);
      if (!Number.isInteger(daysMin) || daysMin < 1 || !Number.isInteger(daysMax) || daysMax < daysMin) {
        return fail(`Delivery days for ${row.dataset.shipState} must be a valid range (min ≤ max).`);
      }
      payloadRates.push({ state: row.dataset.shipState, fee_paise: fee, days_min: daysMin, days_max: daysMax,
        enabled: row.querySelector('[data-ship-enabled]').checked });
    }
    const btn = $('#shippingSave'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api('/api/admin/shipping', { method: 'PUT', body: JSON.stringify({
        rates: payloadRates,
        default_fee_paise: Math.round(Number(f.default_fee) * 100),
        default_days_min: Math.floor(Number(f.default_days_min)),
        default_days_max: Math.floor(Number(f.default_days_max)),
        free_shipping_threshold_paise: Math.round(Number(f.free_threshold) * 100),
      }) });
      toast('Shipping rates saved');
      adminCache = null; await loadConfig(); renderAdmin();
    } catch (err) { btn.disabled = false; btn.textContent = 'Save shipping rates'; fail(err.message); }
  });
}
function renderAdminReviews(data) {
  const reviews = data.reviews || [];
  $('#adminTabBody').innerHTML = `<div class="admin-panel">
    <div class="admin-cat-head"><h3>Customer reviews</h3>
      <p class="fine">Real reviews from signed-in customers. Delete any that are spam or abusive.</p></div>
    ${reviews.length ? `<div class="admin-review-list">${reviews.map((r) => `
      <article class="admin-review">
        <div><strong>${esc(r.product_name || 'Product')}</strong>
          <span class="review-stars" aria-label="${r.rating} out of 5 stars">${'★★★★★'.slice(0, r.rating)}${'☆☆☆☆☆'.slice(0, 5 - r.rating)}</span>
          <br><small>${esc(r.user_name || 'Customer')} · ${new Date(r.created_at + 'Z').toLocaleDateString('en-IN')}</small>
          <p>${esc(r.body)}</p></div>
        <button class="small-btn danger" data-review-delete="${r.id}">Delete</button>
      </article>`).join('')}</div>`
    : `<div class="admin-empty"><span class="admin-empty-icon">${adminIcons.reviews}</span>
        <h3>No reviews yet</h3><p>When customers review a product, it appears here and on the product page.</p></div>`}
  </div>`;
  $$('#adminTabBody [data-review-delete]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this review?')) return;
    try {
      await api(`/api/admin/reviews/${b.dataset.reviewDelete}`, { method: 'DELETE' });
      toast('Review deleted'); adminCache = null; renderAdmin();
    } catch (err) { toast(err.message); }
  }));
}
function renderAdminSettings(data) {
  const { settings: s, razorpay_configured, razorpay_key_id, razorpay_key_id_source,
    has_key_secret, has_webhook_secret, razorpay_key_secret_source, razorpay_webhook_secret_source,
    owner_emails, email_configured, email_from, has_resend_api_key, resend_api_key_source, email_from_source } = data.settingsData;
  $('#adminTabBody').innerHTML = `<div class="admin-panel">
    <div class="settings-card ${razorpay_configured ? 'ok' : 'warn'}">
      <strong>${razorpay_configured ? '✓ Payments connected' : 'Payments not connected yet'}</strong>
      <p>Key ID: ${esc(razorpay_key_id_source)} · Key Secret: ${has_key_secret ? `saved (${esc(razorpay_key_secret_source)})` : 'not saved'} · Webhook Secret: ${has_webhook_secret ? `saved (${esc(razorpay_webhook_secret_source)})` : 'not saved'}. UPI &amp; card only — no COD.
      Secrets are write-only here: paste to save, they are never shown again.</p>
    </div>
    <div class="settings-card ${email_configured ? 'ok' : 'warn'}">
      <strong>${email_configured ? '✓ Order emails connected' : 'Order emails not set up yet'}</strong>
      <p>${email_configured
        ? `Sending from ${esc(email_from)} · API key saved (${esc(resend_api_key_source || 'settings')}). Customers get an order confirmation and status emails; owners get a new-order alert.`
        : 'Paste your Resend API Key below (Resend free tier + verified madewithlovecrochet.com domain). Until then no emails are sent; customers see the on-screen confirmation and tracking code.'}
      The API key is write-only here: paste to save, it is never shown again.</p>
      <div style="margin-top:.8rem;display:flex;flex-wrap:wrap;gap:.6rem;align-items:center">
        <button type="button" class="small-btn" id="testEmailBtn" ${email_configured ? '' : 'disabled title="Save a Resend API Key first"'}>Send test email</button>
        <span class="fine">Sends to the owner email${owner_emails && owner_emails.length > 1 ? 's' : ''}.</span>
      </div>
      <div id="testEmailStatus" aria-live="polite" style="margin-top:.7rem"></div>
    </div>
    <form id="settingsForm" class="form-grid">
      <label class="field">Store name<input name="store_name" value="${esc(s.store_name || '')}"></label>
      <label class="field">Instagram URL<input name="instagram_url" value="${esc(s.instagram_url || '')}"></label>
      <label class="field">WhatsApp number<input name="whatsapp_number" type="tel" inputmode="tel" autocomplete="tel" value="${esc(s.whatsapp_number || '')}" placeholder="+91 98765 43210">
        <small class="fine">With country code. Customers tap the WhatsApp icon to DM you. Leave blank to hide the link (icon shows “coming soon”).</small></label>
      <label class="field full">Razorpay Key ID (rzp_test_… / rzp_live_…)
        <input name="razorpay_key_id" autocomplete="off" spellcheck="false" value="${esc(s.razorpay_key_id || razorpay_key_id || '')}" placeholder="rzp_test_… or rzp_live_…">
        <small class="fine">From Razorpay Dashboard → Settings → API Keys. Use test keys first, then live keys after a successful test payment.</small></label>
      <label class="field full">Razorpay Key Secret
        <input name="razorpay_key_secret" type="password" autocomplete="new-password" spellcheck="false" value="" placeholder="${has_key_secret ? 'Saved •••• — leave blank to keep' : 'Paste Key Secret'}">
        <small class="fine">${has_key_secret ? 'A secret is saved. Leave blank to keep it, or paste a new one to replace it.' : 'Paste the Key Secret shown with your Key ID. It is saved securely and never shown again.'}</small></label>
      <label class="field full">Razorpay Webhook Secret (optional)
        <input name="razorpay_webhook_secret" type="password" autocomplete="new-password" spellcheck="false" value="" placeholder="${has_webhook_secret ? 'Saved •••• — leave blank to keep' : 'Paste Webhook Secret (optional)'}">
        <small class="fine">Only if you set up a Razorpay webhook. Leave blank to keep the saved one.</small></label>
      <label class="field full">Resend API Key (order emails)
        <input name="resend_api_key" type="password" autocomplete="new-password" spellcheck="false" value="" placeholder="${has_resend_api_key ? 'Saved •••• — leave blank to keep' : 'Paste Resend API Key (re_…)'}">
        <small class="fine">${has_resend_api_key ? 'A key is saved. Leave blank to keep it, or paste a new one to replace it.' : 'From resend.com → API Keys → Create API key, after verifying madewithlovecrochet.com in Resend → Domains. Saved securely and never shown again.'}</small></label>
      <label class="field full">From email (order emails)
        <input name="email_from" type="text" autocomplete="off" spellcheck="false" value="${esc(s.email_from || 'orders@madewithlovecrochet.com')}" placeholder="orders@madewithlovecrochet.com">
        <small class="fine">Customers see this sender. The domain must be verified in Resend.${email_from_source === 'environment' ? ' Currently overridden by a Cloudflare EMAIL_FROM secret.' : ''}</small></label>
      <label class="field">Free shipping over (₹)<input name="free_shipping" inputmode="decimal" value="${Number(s.free_shipping_threshold_paise || 99900) / 100}"></label>
      <label class="field">Shipping fee (₹)<input name="shipping_fee" inputmode="decimal" value="${Number(s.shipping_fee_paise || 7900) / 100}"></label>
      <label class="field full">Return policy (shown on every product)
        <textarea name="return_policy" maxlength="2000" placeholder="This product is not eligible for return.">${esc(s.return_policy || 'This product is not eligible for return.')}</textarea></label>
      <div class="field full about-settings">
        <span>About Us — your photo &amp; story</span>
        <small class="fine">Shown when customers tap About Us in the menu or footer. Upload your picture and write a short story about you.</small>
        <div class="about-photo-row">
          <figure class="about-photo-preview" id="aboutPhotoPreview">
            <img src="${esc(s.about_photo || 'logo.webp')}" alt="About Us photo preview">
          </figure>
          <div class="about-photo-actions">
            <button type="button" class="small-btn" id="aboutPhotoBtn">Upload your photo</button>
            <button type="button" class="small-btn danger" id="aboutPhotoRemove" ${s.about_photo ? '' : 'hidden'}>Remove photo</button>
            <small class="fine">Resized automatically. Without a photo, the store logo is shown.</small>
            <div id="aboutPhotoStatus" aria-live="polite"></div>
          </div>
        </div>
        <input type="file" id="aboutPhotoInput" accept="image/*" hidden>
      </div>
      <label class="field full">About heading<input name="about_title" maxlength="80"
        value="${esc(s.about_title || '')}" placeholder="Meet the maker"></label>
      <label class="field full">Your story
        <textarea name="about_story" rows="7" maxlength="3000"
          placeholder="Write a short story about you and your crochet — how you started, what you love making…">${esc(s.about_story || '')}</textarea>
        <small class="fine">Press Enter twice for a new paragraph. Leave blank to use the default story.</small></label>
      <div class="field full"><span>Owner emails (dashboard access)</span>
        <p class="fine">${(owner_emails && owner_emails.length ? owner_emails : [state.user.email]).map(esc).join(' · ')}<br>
        Managed by Muse in Cloudflare — ask to add or remove an owner.</p></div>
      <div class="full" id="settingsError"></div>
      <button class="btn primary full" type="submit">Save settings</button>
    </form></div>`;
  const testEmailBtn = $('#testEmailBtn');
  const testEmailStatus = $('#testEmailStatus');
  testEmailBtn?.addEventListener('click', async () => {
    testEmailBtn.disabled = true;
    const originalText = testEmailBtn.textContent;
    testEmailBtn.textContent = 'Sending…';
    testEmailStatus.innerHTML = '<p class="form-ok">Sending test email…</p>';
    try {
      const result = await api('/api/admin/test-email', { method: 'POST', body: '{}' });
      const message = result.description || result.message || 'Test email sent.';
      testEmailStatus.innerHTML = `<p class="form-ok">✓ ${esc(message)} Check the inbox (and spam folder).</p>`;
      toast('Test email sent');
    } catch (err) {
      const message = err.data?.description || err.message || 'Could not send test email.';
      testEmailStatus.innerHTML = `<p class="form-error">${esc(message)}</p>`;
    } finally {
      testEmailBtn.disabled = false;
      testEmailBtn.textContent = originalText;
    }
  });
  let aboutPhotoDraft = s.about_photo || '';
  const aboutPreviewImg = $('#aboutPhotoPreview img');
  const aboutRemoveBtn = $('#aboutPhotoRemove');
  const aboutStatus = $('#aboutPhotoStatus');
  const showAboutPhoto = () => {
    aboutPreviewImg.src = aboutPhotoDraft || 'logo.webp';
    aboutRemoveBtn.hidden = !aboutPhotoDraft;
  };
  $('#aboutPhotoBtn').addEventListener('click', () => $('#aboutPhotoInput').click());
  aboutRemoveBtn.addEventListener('click', () => {
    aboutPhotoDraft = ''; showAboutPhoto();
    aboutStatus.innerHTML = '<p class="form-ok">Photo removed — the store logo will be shown. Save settings to apply.</p>';
  });
  $('#aboutPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      aboutStatus.innerHTML = `<p class="form-error">“${esc(file.name)}” is not an image — use a JPG, PNG or WebP photo.</p>`; return;
    }
    if (file.size > 15 * 1024 * 1024) {
      aboutStatus.innerHTML = `<p class="form-error">“${esc(file.name)}” is over 15 MB — please use a smaller photo.</p>`; return;
    }
    aboutStatus.innerHTML = '<p class="form-ok">Preparing your photo…</p>';
    try {
      aboutPhotoDraft = await compressImage(file);
      showAboutPhoto();
      aboutStatus.innerHTML = '<p class="form-ok">Photo ready — resized automatically. Save settings to publish it.</p>';
    } catch {
      aboutStatus.innerHTML = `<p class="form-error">Could not read “${esc(file.name)}” — try a JPG or PNG.</p>`;
    }
  });
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({
        store_name: f.store_name, instagram_url: f.instagram_url, whatsapp_number: f.whatsapp_number, razorpay_key_id: f.razorpay_key_id,
        razorpay_key_secret: f.razorpay_key_secret, razorpay_webhook_secret: f.razorpay_webhook_secret, resend_api_key: f.resend_api_key, email_from: f.email_from,
        free_shipping_threshold_paise: String(Math.round(Number(f.free_shipping) * 100)),
        shipping_fee_paise: String(Math.round(Number(f.shipping_fee) * 100)),
        return_policy: f.return_policy,
        about_photo: aboutPhotoDraft, about_title: f.about_title, about_story: f.about_story,
      }) });
      toast('Settings saved'); adminCache = null; await loadConfig(); renderAdmin();
    } catch (err) { $('#settingsError').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
  });
}

/* ---- Wiring + boot ---- */
/* Left-drawer hamburger menu */
const menuDrawer = $('#menuDrawer');
const menuBtn = $('#menuBtn');
let menuWasOpen = false;
function menuCategoryIcon(cat) {
  const name = cat.toLowerCase();
  const paths = [
    [/all/, '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'],
    [/amigurumi|plush|teddy|toy|doll|bunny|bear/, '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="7" r="3"/><circle cx="12" cy="13" r="6.5"/><circle cx="9.8" cy="12.2" r=".7" fill="currentColor" stroke="none"/><circle cx="14.2" cy="12.2" r=".7" fill="currentColor" stroke="none"/><path d="M10.2 15.2c.5.5 3.1.5 3.6 0"/>'],
    [/bag|tote|purse|pouch/, '<path d="M5.5 8.5h13l-1.1 11a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8l-1.1-11Z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>'],
    [/flower|bouquet|rose|sunflower|lavender|plant/, '<circle cx="12" cy="9" r="2.2"/><path d="M12 6.8c-1.8-2.2-.6-4.3 0-4.3s1.8 2.1 0 4.3ZM14.2 9c2.2-1.8 4.3-.6 4.3 0s-2.1 1.8-4.3 0ZM12 11.2c1.8 2.2.6 4.3 0 4.3s-1.8-2.1 0-4.3ZM9.8 9c-2.2 1.8-4.3.6-4.3 0s2.1-1.8 4.3 0ZM12 15.5V21M12 18c-2.2.2-3.6-.8-4-2.5 1.8-.3 3.4.6 4 2.5Z"/>'],
    [/wear|cardigan|sweater|dress|cloth|hat|top/, '<path d="M8.5 4.5 4 8l2.5 3L8 9.8V20h8V9.8l1.5 1.2L20 8l-4.5-3.5a4.2 4.2 0 0 1-7 0Z"/>'],
    [/baby|kid|bootie|blanket/, '<path d="M9 4h6l1 4.5 2.5 1.5-1.5 3L15.5 12v8h-7v-8L7 13 5.5 10 8 8.5 9 4Z"/><path d="M10 17h4"/>'],
    [/home|decor|wall|coaster|living/, '<path d="m4 11 8-7 8 7"/><path d="M6.5 9.5V20h11V9.5"/><path d="M12 17.5s-2.6-1.9-2.6-3.9a1.5 1.5 0 0 1 2.6-1 1.5 1.5 0 0 1 2.6 1c0 2-2.6 3.9-2.6 3.9Z"/>'],
    [/accessor|scrunchie|hair|jewel|keychain|bow/, '<path d="M12 12 5.5 7.5A2.8 2.8 0 1 0 5.5 16.5L12 12ZM12 12l6.5-4.5a2.8 2.8 0 1 1 0 9L12 12Z"/><circle cx="12" cy="12" r="1.8"/>'],
  ];
  const found = paths.find(([re]) => re.test(name));
  const body = found ? found[1] : '<path d="M12 20s-6-4.3-6-9a3.4 3.4 0 0 1 6-2.2A3.4 3.4 0 0 1 18 11c0 4.7-6 9-6 9Z"/>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
function renderMenuCats() {
  const count = (cat) => cat === 'All' ? state.products.length : state.products.filter((p) => p.category === cat).length;
  $('#menuCats').innerHTML = ['All', ...CATEGORIES].map((cat) => {
    const label = cat === 'All' ? 'All pieces' : cat;
    const active = state.category === cat && !state.wishlistOnly;
    return `<button class="menu-cat-tile${active ? ' active' : ''}" type="button" data-menu-cat="${esc(cat)}" aria-pressed="${active}" aria-label="${esc(label)}, ${count(cat)} pieces">
      <span class="menu-cat-tile-ico">${menuCategoryIcon(cat)}</span>
      <span class="menu-cat-tile-name">${esc(label)}</span></button>`;
  }).join('');
  $$('#menuCats [data-menu-cat]').forEach((btn) => btn.addEventListener('click', () => {
    setCategory(btn.dataset.menuCat);
    closeMenu({ returnFocus: false });
    document.querySelector('#shop').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }));
}
function openMenu() {
  if (menuWasOpen) { closeLayers(); return; }
  /* Product -> menu: claim the nav-only chrome before the product sheet
     releases it, so the search never flashes back between the two. */
  if (productChromeOpen || bagChromeOpen) setMenuChrome(true);
  closeLayers(); /* product/other sheet closes, menu layers in its place */
  syncChromeHeight();
  renderMenuCats();
  const wish = $('#menuWishCount'); wish.textContent = state.wishlist.length; wish.hidden = !state.wishlist.length;
  $('#menuAccountLabel').textContent = state.user ? `My account · ${state.user.name.split(' ')[0]}` : 'Sign in / My account';
  menuDrawer.inert = false; menuDrawer.removeAttribute('aria-hidden');
  menuDrawer.classList.add('open'); menuWasOpen = true;
  $('#scrim').hidden = false; document.body.classList.add('layer-open');
  lockScroll('menu'); /* freeze full-chrome padding before collapsing */
  /* Nav-only header while the menu is open: ticker + search collapse and
     the drawer rises to just under the nav, like the product sheet.
     Next frame so drawer slide and chrome collapse animate together. */
  if (!menuChromeOpen) {
    menuChromeRaf = requestAnimationFrame(() => {
      menuChromeRaf = null;
      if (menuWasOpen) setMenuChrome(true);
    });
  }
  menuBtn.setAttribute('aria-expanded', 'true');
  $('#menuClose').focus();
}
function closeMenu({ returnFocus = true } = {}) {
  closeMenuCats({ returnFocus: false });
  if (!menuWasOpen) return;
  menuWasOpen = false;
  setMenuChrome(false); /* ticker + search expand back (unless product holds them) */
  menuDrawer.classList.remove('open');
  menuDrawer.setAttribute('aria-hidden', 'true'); menuDrawer.inert = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  /* Only clear scrim/layer-open if no sheet is taking the menu's place. */
  if (!scrollLockOwners.has('layer')) {
    $('#scrim').hidden = true; document.body.classList.remove('layer-open');
  }
  unlockScroll('menu');
  if (returnFocus) menuBtn.focus();
}
menuBtn.addEventListener('click', openMenu);
$$('.site-header a[href^="#"]').forEach((a) => a.addEventListener('click', () => closeLayers()));
$('#menuClose').addEventListener('click', () => closeLayers());
$$('#menuDrawer [data-menu-close]').forEach((a) => a.addEventListener('click', () => closeMenu({ returnFocus: false })));
let menuCatsWasOpen = false;
function openMenuCats() {
  renderMenuCats();
  const panel = $('#menuCatsPanel');
  panel.inert = false; panel.removeAttribute('aria-hidden');
  document.body.classList.add('menu-cats-open');
  requestAnimationFrame(() => panel.classList.add('open'));
  menuCatsWasOpen = true;
  $('#menuCatsToggle').setAttribute('aria-expanded', 'true');
  $('#menuCatsToggle').classList.add('cats-open');
}
function closeMenuCats({ returnFocus = true } = {}) {
  if (!menuCatsWasOpen) return;
  menuCatsWasOpen = false;
  const panel = $('#menuCatsPanel');
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden', 'true'); panel.inert = true;
  document.body.classList.remove('menu-cats-open');
  $('#menuCatsToggle').setAttribute('aria-expanded', 'false');
  $('#menuCatsToggle').classList.remove('cats-open');
  if (returnFocus && menuWasOpen) $('#menuCatsToggle').focus();
}
$('#menuCatsToggle').addEventListener('click', () => {
  if (menuCatsWasOpen) closeMenuCats(); else openMenuCats();
});
$('#menuCatsClose').addEventListener('click', () => closeMenuCats());
/* Tap panel background (outside tiles) closes panel, menu stays open */
$('#menuCatsPanel').addEventListener('click', (e) => {
  if (e.target === e.currentTarget || e.target.id === 'menuCats') closeMenuCats();
});
function showWishlist() {
  /* Empty wishlist: show the empty state (with Show all products escape)
     instead of silently trapping the collection on an empty filter. */
  state.wishlistOnly = true; renderProducts(); renderMenuCats();
  closeMenu({ returnFocus: false });
  document.querySelector('#shop').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  toast(state.wishlist.length ? 'Showing your wishlist' : 'Your wishlist is empty — tap a heart to save a piece');
}
$('#menuWishlist').addEventListener('click', showWishlist);
$('#wishlistBtn').addEventListener('click', showWishlist);
$('#menuAccount').addEventListener('click', () => { closeMenu({ returnFocus: false }); renderAuth(); openLayer($('#authModal')); });
$('#menuOwner').addEventListener('click', () => { closeMenu({ returnFocus: false }); showAdmin(); });
$('#menuAbout').addEventListener('click', () => { closeMenu({ returnFocus: false }); openAbout(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !menuWasOpen) return;
  const trapRoot = menuCatsWasOpen ? document : menuDrawer;
  const focusables = $$('#menuDrawer a[href], #menuDrawer button:not([disabled]), #menuCatsPanel button:not([disabled])', trapRoot).filter((el) => el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0]; const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
let menuTouchX = null;
menuDrawer.addEventListener('touchstart', (e) => { menuTouchX = e.changedTouches[0].clientX; }, { passive: true });
menuDrawer.addEventListener('touchend', (e) => {
  if (menuTouchX !== null && e.changedTouches[0].clientX - menuTouchX < -55) closeLayers();
  menuTouchX = null;
}, { passive: true });

$('#cartBtn').addEventListener('click', () => { renderCart(); openLayer($('#cartDrawer')); });
$('#checkoutBtn').addEventListener('click', openCheckout);
$('#accountBtn').addEventListener('click', () => { renderAuth(); openLayer($('#authModal')); });
$('#ownerLink').addEventListener('click', showAdmin);
renderFooterContact(); renderFooterCategories();
renderCounts();
{ const y = $('#footerYear'); if (y) y.textContent = new Date().getFullYear(); }
/* Mobile bottom nav */
(function mobileNav() {
  const nav = $('#mobileNav'); if (!nav) return;
  const items = [...nav.querySelectorAll('[data-mnav]')];
  const setActive = (key) => items.forEach((i) => i.classList.toggle('active', i.dataset.mnav === key));
  nav.addEventListener('click', (e) => {
    const item = e.target.closest('[data-mnav]'); if (!item) return;
    const key = item.dataset.mnav; setActive(key);
    if (key === 'bag') { renderCart(); openLayer($('#cartDrawer')); }
    if (key === 'account') { renderAuth(); openLayer($('#authModal')); }
  });
  const shop = $('#shop');
  if (shop && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (document.body.classList.contains('layer-open')) return;
      setActive(entry.isIntersecting ? 'shop' : 'home');
    }, { rootMargin: '-35% 0px -55% 0px' }).observe(shop);
  }
})();
(function headerSearch() {
  const input = $('#searchInput');
  const form = $('#headerSearch');
  if (!input) return;
  const scrollToShop = () => document.querySelector('#shop')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  input.addEventListener('input', (e) => {
    if (e.target.value.trim() && document.body.classList.contains('layer-open')) closeLayers();
    const wasEmpty = !state.query;
    state.query = e.target.value.trim();
    renderProducts();
    // First character typed: bring the (live-filtered) collection into view.
    // Clearing just restores the full list in place — no scroll jump.
    if (wasEmpty && state.query) scrollToShop();
  });
  form?.addEventListener('submit', (e) => { e.preventDefault(); closeLayers(); scrollToShop(); input.blur(); });
})();
$('#sortSelect').addEventListener('change', (e) => { state.sort = e.target.value; renderProducts(); });
initFilters();
$('#trackForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  $('#trackResult').innerHTML = '<p>Looking up your order…</p>';
  try {
    const { order } = await api('/api/orders/track', { method: 'POST', body: JSON.stringify(payload) });
    $('#trackResult').innerHTML = orderCard(order);
  } catch (err) { $('#trackResult').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
});

async function loadConfig() {
  try {
    state.config = await api('/api/config');
    $('#topFree').textContent = money(state.config.free_shipping_threshold_paise);
    renderWhatsAppLinks(); renderFooterContact();
  } catch { /* keep defaults; checkout will show setup state */ }
  try {
    const data = await api('/api/shipping');
    if (Array.isArray(data.rates)) state.shippingRates = data.rates;
    renderCart();
  } catch { /* default flat fee still works */ }
}
async function loadCategories() {
  try {
    const { categories } = await api('/api/categories');
    const list = (categories || []).filter((c) => c && c.name);
    if (list.length) {
      state.categories = list;
      CATEGORIES = list.map((c) => c.name);
    }
  } catch { /* keep fallback list */ }
  // Never orphan a category that products actually use.
  for (const prod of state.products) {
    if (prod.category && !CATEGORIES.includes(prod.category)) CATEGORIES.push(prod.category);
  }
  if (state.category !== 'All' && !CATEGORIES.includes(state.category)) state.category = 'All';
}
function cacheProductsForHero(products) {
  try {
    const featured = products.filter((p) => p.featured);
    const heroItems = [...featured, ...products.filter((p) => !p.featured)].slice(0, 5)
      .map((p) => ({ id: p.id, name: p.name, category: p.category, description: p.description || '',
        price_paise: p.price_paise, compare_at_paise: p.compare_at_paise || null, stock: p.stock,
        featured: !!p.featured, colors: p.colors || [], colors_enabled: p.colors_enabled !== false, make_days: p.make_days || 0,
        images: (p.images || []).slice(0, 1) }));
    localStorage.setItem('mwl_hero_cache_v1', JSON.stringify(heroItems));
    const full = JSON.stringify(products);
    if (full.length < 1500000) localStorage.setItem('mwl_products_cache_v1', full);
    else localStorage.removeItem('mwl_products_cache_v1');
  } catch { /* cache is best-effort */ }
}
function hydrateFromCache() {
  try {
    const full = JSON.parse(localStorage.getItem('mwl_products_cache_v1') || 'null');
    if (Array.isArray(full) && full.length) {
      state.products = full;
      renderHero(); renderCategories(); renderProducts(); renderCart();
      return true;
    }
    const heroItems = JSON.parse(localStorage.getItem('mwl_hero_cache_v1') || 'null');
    if (Array.isArray(heroItems) && heroItems.length) {
      state.products = heroItems;
      renderHero();
      return true;
    }
  } catch { /* skeleton stays until fresh data arrives */ }
  return false;
}
async function loadProducts() {
  const { products } = await api('/api/products');
  state.products = products;
  cacheProductsForHero(products);
  await loadCategories();
  renderHero(); renderCategories(); renderProducts(); renderCart(); observeReveals();
}
(async function boot() {
  const hadCache = hydrateFromCache();
  await loadConfig();
  try { await loadProducts(); }
  catch (e) {
    if (!hadCache) {
      $('#productGrid').innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
    }
  }
  if (state.token) {
    try { state.user = (await api('/api/auth/me')).user; }
    catch { state.token = ''; state.user = null; localStorage.removeItem('mwl_token'); }
  }
  syncOwnerLinks();
  renderCart();
  const deepSlug = new URLSearchParams(location.search).get('product');
  if (deepSlug) {
    const deep = state.products.find((x) => productSlug(x) === deepSlug);
    if (deep) openProduct(deep.id); else resetSeo();
  }
})();
