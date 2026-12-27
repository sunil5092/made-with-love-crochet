/* Made With Love Crochet — shared-backend storefront (Cloudflare Pages + D1 + Razorpay) */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const CATEGORIES = ['Amigurumi & Plushies','Bags & Totes','Flowers & Bouquets','Wearables','Baby & Kids','Home Decor','Accessories'];
const state = {
  products: [], config: { payments_configured: false, free_shipping_threshold_paise: 99900, shipping_fee_paise: 7900 },
  category: 'All', query: '', sort: 'featured', wishlistOnly: false,
  cart: JSON.parse(localStorage.getItem('mwl_cart') || '[]'),
  wishlist: JSON.parse(localStorage.getItem('mwl_wishlist') || '[]'),
  token: localStorage.getItem('mwl_token') || '', user: null, adminTab: 'products',
};
const money = (paise) => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: paise % 100 ? 2 : 0 });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
function saveCart() { localStorage.setItem('mwl_cart', JSON.stringify(state.cart)); renderCart(); }
function saveWishlist() { localStorage.setItem('mwl_wishlist', JSON.stringify(state.wishlist)); renderCounts(); }
function productById(id) { return state.products.find((p) => p.id === Number(id)); }
function cartLines() {
  return state.cart.map((line) => ({ ...line, product: productById(line.product_id) })).filter((l) => l.product);
}
function cartTotals() {
  const lines = cartLines();
  const subtotal = lines.reduce((sum, l) => sum + l.product.price_paise * l.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= state.config.free_shipping_threshold_paise ? 0 : state.config.shipping_fee_paise;
  return { lines, subtotal, shipping, total: subtotal + shipping, count: lines.reduce((s, l) => s + l.quantity, 0) };
}
function renderCounts() {
  $('#cartCount').textContent = cartTotals().count;
  const wish = $('#wishCount'); wish.textContent = state.wishlist.length; wish.hidden = !state.wishlist.length;
}

function openLayer(el) { el.hidden = false; $('#scrim').hidden = false; document.body.style.overflow = 'hidden'; }
function closeLayers() {
  ['#cartDrawer', '#productModal', '#authModal', '#checkoutModal'].forEach((s) => { $(s).hidden = true; });
  $('#scrim').hidden = true; document.body.style.overflow = '';
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeLayers(); });
$('#scrim').addEventListener('click', closeLayers);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLayers(); });


const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealObserver = ('IntersectionObserver' in window && !reducedMotion)
  ? new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
    }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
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

function renderHero() {
  const picks = state.products.filter((p) => p.featured).slice(0, 3);
  const fallback = state.products.slice(0, 3);
  const items = picks.length ? picks : fallback;
  $('#heroArt').innerHTML = items.map((p, i) => `
    <figure class="float-card" style="--fd:${i * 0.9}s"><img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.images[0]?.alt || p.name)}" loading="lazy">
    <figcaption>${esc(p.name)}<span>${money(p.price_paise)}</span></figcaption></figure>`).join('');
}
function renderCategories() {
  const tiles = CATEGORIES.map((cat, ci) => {
    const items = state.products.filter((p) => p.category === cat);
    const img = items[0]?.images[0]?.url || '';
    return `<button class="category-tile reveal" style="--d:${ci * 70}ms" data-category="${esc(cat)}">
      <img src="${esc(img)}" alt="${esc(cat)}" loading="lazy">
      <span class="cat-body"><span><strong>${esc(cat)}</strong><small>${items.length} piece${items.length === 1 ? '' : 's'}</small></span>
      <span class="cat-arrow" aria-hidden="true">→</span></span></button>`;
  }).join('');
  $('#categoryGrid').innerHTML = tiles +
    `<button class="category-tile all reveal" style="--d:490ms" data-category="All"><span><strong>View all pieces</strong><br><small>${state.products.length} handmade pieces</small></span></button>`;
  observeReveals();
  $$('#categoryGrid [data-category]').forEach((btn) => btn.addEventListener('click', () => {
    setCategory(btn.dataset.category);
    document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' });
  }));
  $('#categoryChips').innerHTML = ['All', ...CATEGORIES].map((cat) =>
    `<button class="chip ${state.category === cat ? 'active' : ''}" data-chip="${esc(cat)}">${esc(cat)}</button>`).join('');
  $$('#categoryChips [data-chip]').forEach((btn) => btn.addEventListener('click', () => setCategory(btn.dataset.chip)));
}
function setCategory(cat) { state.category = cat; state.wishlistOnly = false; renderCategories(); renderProducts(); }

function visibleProducts() {
  let items = [...state.products];
  if (state.wishlistOnly) items = items.filter((p) => state.wishlist.includes(p.id));
  if (state.category !== 'All') items = items.filter((p) => p.category === state.category);
  if (state.query) {
    const q = state.query.toLowerCase();
    items = items.filter((p) => `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q));
  }
  if (state.sort === 'price-low') items.sort((a, b) => a.price_paise - b.price_paise);
  if (state.sort === 'price-high') items.sort((a, b) => b.price_paise - a.price_paise);
  if (state.sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
  return items;
}
function renderProducts() {
  const items = visibleProducts();
  $('#shopMeta').textContent = state.wishlistOnly
    ? `${items.length} wishlist piece${items.length === 1 ? '' : 's'}`
    : `${items.length} handmade piece${items.length === 1 ? '' : 's'}${state.category !== 'All' ? ' in ' + state.category : ''} · sample photos/prices until the real collection is added`;
  $('#emptyState').hidden = items.length > 0;
  $('#productGrid').innerHTML = items.map((p, pi) => {
    const discount = p.compare_at_paise && p.compare_at_paise > p.price_paise
      ? Math.round((1 - p.price_paise / p.compare_at_paise) * 100) : 0;
    return `<article class="product-card reveal" style="--d:${Math.min(pi, 9) * 60}ms">
      <div class="product-media-wrap" style="position:relative">
        <button class="product-media" data-view="${p.id}" aria-label="View ${esc(p.name)}" style="width:100%">
          <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.images[0]?.alt || p.name)}" loading="lazy">
          ${discount ? `<span class="badge">${discount}% off</span>` : ''}
          ${p.images.length > 1 ? `<span class="photo-count">${p.images.length} photos</span>` : ''}
        </button>
        <button class="wish ${state.wishlist.includes(p.id) ? 'active' : ''}" data-wish="${p.id}" aria-label="Toggle wishlist for ${esc(p.name)}">${heartSvg}</button>
      </div>
      <div class="product-body">
        <span class="product-cat">${esc(p.category)}</span>
        <span class="product-name">${esc(p.name)}</span>
        <span class="price-row"><span class="price">${money(p.price_paise)}</span>
        ${p.compare_at_paise ? `<span class="compare">${money(p.compare_at_paise)}</span>` : ''}</span>
        <span class="stock-note">${p.stock > 0 ? (p.stock <= 5 ? `Only ${p.stock} ready` : 'Made to order') : 'Sold out'}</span>
        <button class="add-btn" data-add="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>${p.stock > 0 ? 'Add to bag' : 'Sold out'}</button>
      </div></article>`;
  }).join('');
  observeReveals();
  $$('#productGrid [data-view]').forEach((b) => b.addEventListener('click', () => openProduct(Number(b.dataset.view))));
  $$('#productGrid [data-add]').forEach((b) => b.addEventListener('click', () => addToCart(Number(b.dataset.add), 1, b)));
  $$('#productGrid [data-wish]').forEach((b) => b.addEventListener('click', () => toggleWishlist(Number(b.dataset.wish), b)));
}
function toggleWishlist(id, btn) {
  if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  state.wishlist = state.wishlist.includes(id) ? state.wishlist.filter((x) => x !== id) : [...state.wishlist, id];
  saveWishlist(); renderProducts();
  toast(state.wishlist.includes(id) ? 'Saved to wishlist' : 'Removed from wishlist');
}
function addToCart(id, quantity = 1, sourceBtn) {
  const line = state.cart.find((l) => l.product_id === id);
  if (line) line.quantity = Math.min(line.quantity + quantity, 20);
  else state.cart.push({ product_id: id, quantity });
  saveCart(); toast('Added to your bag');
  flyToBag(sourceBtn);
  setTimeout(() => openLayer($('#cartDrawer')), reducedMotion ? 0 : 480);
}
function renderCart() {
  renderCounts();
  const { lines, subtotal, shipping, total } = cartTotals();
  const threshold = state.config.free_shipping_threshold_paise;
  $('#shipFill').style.width = `${Math.min(100, threshold ? (subtotal / threshold) * 100 : 100)}%`;
  $('#shipText').textContent = subtotal >= threshold
    ? 'You have free shipping.' : `Add ${money(threshold - subtotal)} more for free shipping.`;
  $('#cartItems').innerHTML = lines.length ? lines.map(({ product: p, quantity }) => `
    <div class="cart-item">
      <img src="${esc(p.images[0]?.url || '')}" alt="${esc(p.name)}">
      <div><strong>${esc(p.name)}</strong><br><span class="price">${money(p.price_paise * quantity)}</span>
        <div class="qty"><button data-qty="${p.id}|-1" aria-label="Decrease quantity">−</button><span>${quantity}</span>
        <button data-qty="${p.id}|1" aria-label="Increase quantity">+</button></div></div>
      <button class="small-btn danger" data-remove="${p.id}">Remove</button>
    </div>`).join('') : '<p class="empty">Your bag is empty. Add something soft.</p>';
  $('#cartSummary').innerHTML = `
    <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
    <div><span>Shipping</span><span>${shipping ? money(shipping) : 'Free'}</span></div>
    <div class="total"><span>Total</span><span>${money(total)}</span></div>`;
  $('#checkoutBtn').disabled = !lines.length;
  $$('#cartItems [data-qty]').forEach((b) => b.addEventListener('click', () => {
    const [id, delta] = b.dataset.qty.split('|').map(Number);
    const line = state.cart.find((l) => l.product_id === id);
    if (line) { line.quantity += delta; if (line.quantity < 1) state.cart = state.cart.filter((l) => l.product_id !== id); }
    saveCart();
  }));
  $$('#cartItems [data-remove]').forEach((b) => b.addEventListener('click', () => {
    state.cart = state.cart.filter((l) => l.product_id !== Number(b.dataset.remove)); saveCart();
  }));
}

function openProduct(id) {
  const p = productById(id);
  if (!p) return;
  let index = 0;
  const draw = () => {
    $('#productDetail').innerHTML = `<div class="detail">
      <div><img class="gallery-main" src="${esc(p.images[index]?.url || '')}" alt="${esc(p.images[index]?.alt || p.name)}">
        <div class="thumbs">${p.images.map((img, i) =>
          `<button data-thumb="${i}" class="${i === index ? 'active' : ''}" aria-label="Photo ${i + 1}"><img src="${esc(img.url)}" alt=""></button>`).join('')}</div></div>
      <div><span class="product-cat">${esc(p.category)}</span><h2>${esc(p.name)}</h2>
        <p class="price-row"><span class="price" style="font-size:1.4rem">${money(p.price_paise)}</span>
        ${p.compare_at_paise ? `<span class="compare">${money(p.compare_at_paise)}</span>` : ''}</p>
        <p>${esc(p.description)}</p>
        <p class="stock-note">${p.stock > 0 ? `${p.stock} available / made to order` : 'Sold out'}</p>
        <label class="field">Quantity<input id="detailQty" type="text" inputmode="numeric" value="1"></label>
        <p><button class="btn primary wide" id="detailAdd" ${p.stock <= 0 ? 'disabled' : ''}>Add to bag</button></p>
        <button class="btn ghost wide" id="detailWish">${state.wishlist.includes(p.id) ? 'Saved in wishlist' : 'Save to wishlist'}</button>
        <p class="fine">UPI &amp; card via Razorpay · Free shipping over ${money(state.config.free_shipping_threshold_paise)}</p>
      </div></div>`;
    $$('#productDetail [data-thumb]').forEach((b) => b.addEventListener('click', () => { index = Number(b.dataset.thumb); draw(); }));
    $('#detailAdd').addEventListener('click', () => {
      const qty = Math.max(1, Math.min(20, Math.floor(Number($('#detailQty').value)) || 1));
      closeLayers(); addToCart(p.id, qty);
    });
    $('#detailWish').addEventListener('click', () => { toggleWishlist(p.id); draw(); });
  };
  draw(); openLayer($('#productModal'));
}

/* ---- Auth ---- */
function renderAuth(mode = 'login') {
  if (state.user) {
    $('#authBody').innerHTML = `<h2>Hello, ${esc(state.user.name.split(' ')[0])}</h2>
      <p class="fine">${esc(state.user.email)} · ${esc(state.user.role)}</p>
      <div id="myOrders"><p>Loading your orders…</p></div>
      ${state.user.role === 'owner' ? '<p><button class="btn primary wide" id="openAdmin">Open owner dashboard</button></p>' : ''}
      <button class="btn ghost wide" id="signOut">Sign out</button>`;
    $('#signOut').addEventListener('click', () => {
      state.token = ''; state.user = null; localStorage.removeItem('mwl_token');
      $('#admin').hidden = true; closeLayers(); toast('Signed out');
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
      <label class="field full">Password<input name="password" type="password" required minlength="8" autocomplete="${isRegister ? 'new-password' : 'current-password'}"></label>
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
      state.token = data.token; state.user = data.user; localStorage.setItem('mwl_token', data.token);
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
    <ul>${(order.items || []).map((i) => `<li>${esc(i.product_name)} × ${i.quantity} — ${money(i.unit_price_paise * i.quantity)}</li>`).join('')}</ul>
  </div>`;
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
      <label class="field">Full name<input name="name" required value="${esc(u.name || '')}" autocomplete="name"></label>
      <label class="field">Email<input name="email" type="email" required value="${esc(u.email || '')}" autocomplete="email"></label>
      <label class="field">Phone<input name="phone" type="tel" required autocomplete="tel" placeholder="10-digit mobile"></label>
      <label class="field">PIN code<input name="pincode" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="postal-code"></label>
      <label class="field full">Address<input name="address_line" required autocomplete="street-address"></label>
      <label class="field">City<input name="city" required autocomplete="address-level2"></label>
      <label class="field">State<input name="state" required autocomplete="address-level1"></label>
      <label class="field full">Notes (colour / size / gift message)<textarea name="notes"></textarea></label>
      <div class="full cart-summary">
        ${lines.map(({ product: p, quantity }) => `<div><span>${esc(p.name)} × ${quantity}</span><span>${money(p.price_paise * quantity)}</span></div>`).join('')}
        <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
        <div><span>Shipping</span><span>${shipping ? money(shipping) : 'Free'}</span></div>
        <div class="total"><span>Total</span><span>${money(total)}</span></div>
      </div>
      <div class="full" id="checkoutError"></div>
      <button class="btn primary wide full" type="submit" ${state.config.payments_configured ? '' : 'disabled'}>
        ${state.config.payments_configured ? `Pay ${money(total)} with Razorpay` : 'Payments being set up'}</button>
    </form>`;
  openLayer($('#checkoutModal'));
  $('#checkoutForm').addEventListener('submit', submitCheckout);
}
async function submitCheckout(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Starting secure payment…';
  const customer = Object.fromEntries(new FormData(e.target).entries());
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
            ${orderCard(verified.order)}
            <p class="fine">Track it anytime with your order code and email.</p>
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

/* ---- Admin ---- */
async function showAdmin() {
  if (!state.user) { renderAuth('login'); openLayer($('#authModal')); toast('Sign in as the owner first.'); return; }
  if (state.user.role !== 'owner') { toast('Owner access only.'); return; }
  $('#admin').hidden = false;
  document.querySelector('#admin').scrollIntoView({ behavior: 'smooth' });
  renderAdmin();
}
async function renderAdmin() {
  $$('[data-admin-tab]').forEach((b) => b.classList.toggle('active', b.dataset.adminTab === state.adminTab));
  const body = $('#adminBody');
  body.innerHTML = '<div class="admin-panel"><p>Loading…</p></div>';
  try {
    if (state.adminTab === 'products') {
      const { products } = await api('/api/admin/products');
      body.innerHTML = `<div class="admin-panel">
        <h3>Add / edit product</h3>
        <form id="productForm" class="form-grid">
          <input type="hidden" name="id">
          <label class="field">Name<input name="name" required></label>
          <label class="field">Category<select name="category">${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
          <label class="field">Price (₹)<input name="price" type="text" inputmode="decimal" required></label>
          <label class="field">Compare-at price (₹, optional)<input name="compare" type="text" inputmode="decimal"></label>
          <label class="field">Stock<input name="stock" type="text" inputmode="numeric" value="10"></label>
          <label class="field">Featured<select name="featured"><option value="">No</option><option value="1">Yes</option></select></label>
          <label class="field full">Description<textarea name="description"></textarea></label>
          <label class="field full">Image URLs (one per line, up to 8)<textarea name="images" required placeholder="https://…"></textarea></label>
          <div class="full" id="productFormError"></div>
          <button class="btn primary full" type="submit">Save product</button>
        </form>
        <h3>All products (${products.length})</h3>
        <div style="overflow:auto"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr></thead>
        <tbody>${products.map((p) => `<tr><td><strong>${esc(p.name)}</strong><br><small>${p.images.length} photos${p.active ? '' : ' · hidden'}</small></td>
          <td>${esc(p.category)}</td><td>${money(p.price_paise)}</td><td>${p.stock}</td>
          <td><button class="small-btn" data-edit="${p.id}">Edit</button>
          <button class="small-btn danger" data-delete="${p.id}">Delete</button></td></tr>`).join('')}</tbody></table></div></div>`;
      $('#productForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target).entries());
        const payload = {
          name: f.name, category: f.category, description: f.description,
          price_paise: Math.round(Number(f.price) * 100),
          compare_at_paise: f.compare ? Math.round(Number(f.compare) * 100) : null,
          stock: Math.floor(Number(f.stock) || 0), featured: !!f.featured, active: true,
          images: f.images.split('\n').map((s) => s.trim()).filter(Boolean),
        };
        try {
          await api(f.id ? `/api/admin/products/${f.id}` : '/api/admin/products',
            { method: f.id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
          toast('Product saved'); await loadProducts(); renderAdmin();
        } catch (err) { $('#productFormError').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
      });
      $$('#adminBody [data-edit]').forEach((b) => b.addEventListener('click', () => {
        const p = products.find((x) => x.id === Number(b.dataset.edit));
        const form = $('#productForm');
        form.id.value = p.id; form.name.value = p.name; form.category.value = p.category;
        form.price.value = p.price_paise / 100; form.compare.value = p.compare_at_paise ? p.compare_at_paise / 100 : '';
        form.stock.value = p.stock; form.featured.value = p.featured ? '1' : '';
        form.description.value = p.description; form.images.value = p.images.map((i) => i.url).join('\n');
        form.scrollIntoView({ behavior: 'smooth' });
      }));
      $$('#adminBody [data-delete]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Delete this product?')) return;
        await api(`/api/admin/products/${b.dataset.delete}`, { method: 'DELETE' });
        toast('Product deleted'); await loadProducts(); renderAdmin();
      }));
    } else if (state.adminTab === 'orders') {
      const { orders } = await api('/api/admin/orders');
      body.innerHTML = `<div class="admin-panel"><h3>Orders (${orders.length})</h3>
        ${orders.length ? orders.map((o) => `<div class="order-card">
          <strong>${esc(o.code)}</strong> · ${esc(o.customer_name)} · ${esc(o.email)} · ${esc(o.phone)}<br>
          <span class="fine">${esc(o.address_line)}, ${esc(o.city)}, ${esc(o.state)} ${esc(o.pincode)}</span>
          ${orderCard(o)}
          <label class="field">Status<select data-order-status="${o.id}">
            ${['pending_payment','confirmed','making','shipped','delivered','cancelled','payment_failed']
              .map((s) => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select></label></div>`).join('') : '<p>No orders yet.</p>'}</div>`;
      $$('#adminBody [data-order-status]').forEach((sel) => sel.addEventListener('change', async () => {
        await api(`/api/admin/orders/${sel.dataset.orderStatus}`,
          { method: 'PATCH', body: JSON.stringify({ status: sel.value }) });
        toast('Order status updated');
      }));
    } else if (state.adminTab === 'customers') {
      const { customers } = await api('/api/admin/customers');
      body.innerHTML = `<div class="admin-panel"><h3>Customers (${customers.length})</h3>
        <div style="overflow:auto"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead>
        <tbody>${customers.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.email)}</td><td>${esc(c.role)}</td>
        <td>${new Date(c.created_at + 'Z').toLocaleDateString('en-IN')}</td></tr>`).join('')}</tbody></table></div></div>`;
    } else {
      const data = await api('/api/admin/settings');
      const s = data.settings;
      body.innerHTML = `<div class="admin-panel"><h3>Settings</h3>
        <p class="${data.razorpay_configured ? 'form-ok' : 'form-error'}">
          Razorpay is ${data.razorpay_configured ? 'connected' : 'not fully connected yet'} (Key ID source: ${esc(data.razorpay_key_id_source)}).
          The Key Secret and webhook secret live only in Cloudflare environment variables — never paste them here or in GitHub.</p>
        <form id="settingsForm" class="form-grid">
          <label class="field">Store name<input name="store_name" value="${esc(s.store_name || '')}"></label>
          <label class="field">Instagram URL<input name="instagram_url" value="${esc(s.instagram_url || '')}"></label>
          <label class="field full">Razorpay Key ID (public, rzp_test_… / rzp_live_…)<input name="razorpay_key_id" value="${esc(s.razorpay_key_id || '')}" placeholder="rzp_live_…"></label>
          <label class="field">Free shipping over (₹)<input name="free_shipping" value="${Number(s.free_shipping_threshold_paise || 99900) / 100}"></label>
          <label class="field">Shipping fee (₹)<input name="shipping_fee" value="${Number(s.shipping_fee_paise || 7900) / 100}"></label>
          <div class="full" id="settingsError"></div>
          <button class="btn primary full" type="submit">Save settings</button>
        </form></div>`;
      $('#settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target).entries());
        try {
          await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({
            store_name: f.store_name, instagram_url: f.instagram_url, razorpay_key_id: f.razorpay_key_id,
            free_shipping_threshold_paise: String(Math.round(Number(f.free_shipping) * 100)),
            shipping_fee_paise: String(Math.round(Number(f.shipping_fee) * 100)),
          }) });
          toast('Settings saved'); await loadConfig(); renderAdmin();
        } catch (err) { $('#settingsError').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
      });
    }
  } catch (e) {
    body.innerHTML = `<div class="admin-panel"><p class="form-error">${esc(e.message)}</p></div>`;
  }
}

/* ---- Wiring + boot ---- */
$('#cartBtn').addEventListener('click', () => { renderCart(); openLayer($('#cartDrawer')); });
$('#checkoutBtn').addEventListener('click', openCheckout);
$('#accountBtn').addEventListener('click', () => { renderAuth(); openLayer($('#authModal')); });
$('#wishlistBtn').addEventListener('click', () => {
  state.wishlistOnly = !state.wishlistOnly; renderProducts();
  document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' });
  toast(state.wishlistOnly ? 'Showing your wishlist' : 'Showing all pieces');
});
$('#ownerLink').addEventListener('click', showAdmin);
$$('[data-admin-tab]').forEach((b) => b.addEventListener('click', () => { state.adminTab = b.dataset.adminTab; renderAdmin(); }));
$('#searchInput').addEventListener('input', (e) => { state.query = e.target.value.trim(); renderProducts(); });
$('#sortSelect').addEventListener('change', (e) => { state.sort = e.target.value; renderProducts(); });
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
  } catch { /* keep defaults; checkout will show setup state */ }
}
async function loadProducts() {
  const { products } = await api('/api/products');
  state.products = products;
  renderHero(); renderCategories(); renderProducts(); renderCart(); observeReveals();
}
(async function boot() {
  await loadConfig();
  try { await loadProducts(); }
  catch (e) {
    $('#shopMeta').textContent = 'The shop database is being connected. Please refresh in a minute.';
    $('#productGrid').innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
  }
  if (state.token) {
    try { state.user = (await api('/api/auth/me')).user; }
    catch { state.token = ''; localStorage.removeItem('mwl_token'); }
  }
  renderCart();
})();
