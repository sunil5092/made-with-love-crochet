/* Made With Love Crochet — static GitHub Pages store. All data in localStorage. No backend, no real payments. */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const INSTA='https://www.instagram.com/made_withlove_crochet/';
const U=(id,w=900)=>`https://images.unsplash.com/${id}?q=80&w=${w}&auto=format&fit=crop`;
const FALLBACK=n=>`https://picsum.photos/seed/crochet${n}/900/700`;
const CATS=['All','Amigurumi & Plushies','Bags & Totes','Flowers & Bouquets','Wearables','Baby & Kids','Home Decor','Accessories'];
const SEED=[
{id:'p1',name:'Amigurumi Bunny',cat:'Amigurumi & Plushies',price:799,mrp:999,stock:12,badge:'Bestseller',img:U('photo-1584992236310-6edddc08acff'),desc:'The softest handmade bunny, ~25cm tall, in cream with a blush bow. Baby-safe eyes, washable, and ready to cuddle.'},
{id:'p2',name:'Crochet Teddy Bear',cat:'Amigurumi & Plushies',price:899,mrp:1199,stock:8,badge:'Handmade',img:U('photo-1615486364134-9b8b1e2e2f2e',900),desc:'Classic teddy in warm caramel, jointed arms, and a tiny hand-stitched heart. A forever gift.'},
{id:'p3',name:'Baby Octopus Plush',cat:'Amigurumi & Plushies',price:649,mrp:799,stock:15,badge:'New',img:U('photo-1605518216938-7c31b7b14ad0'),desc:'Squishy eight-legged friend in pastel rainbow. Perfect for newborn photos and nursery shelves.'},
{id:'p4',name:'Chunky Tote Bag',cat:'Bags & Totes',price:1199,mrp:1599,stock:6,badge:'Bestseller',img:U('photo-1590874103328-eac38a683ce7'),desc:'Roomy everyday tote in chunky cotton yarn, reinforced handles, fits a book, bottle and wallet.'},
{id:'p5',name:'Granny Square Shoulder Bag',cat:'Bags & Totes',price:999,mrp:1299,stock:9,badge:'Handmade',img:U('photo-1544441893-675973e31985'),desc:'Retro granny squares in sunset colours, lined inside, with a magnetic clasp. One of a kind.'},
{id:'p6',name:'Sunflower Bouquet',cat:'Flowers & Bouquets',price:749,mrp:999,stock:10,badge:'Bestseller',img:U('photo-1597848212624-a19eb35e2651'),desc:'Three big sunflowers that never wilt. Wrapped in kraft paper with a handwritten note.'},
{id:'p7',name:'Rose Bouquet — 5 Stems',cat:'Flowers & Bouquets',price:899,mrp:1199,stock:7,badge:'Bestseller',img:U('photo-1518895949257-7621c3c786d7'),desc:'Five velvety roses in blush pink. The forever alternative to fresh flowers.'},
{id:'p8',name:'Lavender Bunch',cat:'Flowers & Bouquets',price:549,mrp:699,stock:14,badge:'New',img:U('photo-1490750967868-88aa4486c946'),desc:'A calming bunch of lavender sprigs — lovely on a desk, bedside or gift hamper.'},
{id:'p9',name:'Cozy Cloud Cardigan',cat:'Wearables',price:2499,mrp:3299,stock:4,badge:'Handmade',img:U('photo-1576871337622-98d48d1cf531'),desc:'Oversized, cloud-soft cardigan in cream. Made to measure — tell us your size at checkout.'},
{id:'p10',name:'Baby Booties Set',cat:'Baby & Kids',price:499,mrp:649,stock:20,badge:'New',img:U('photo-1519689680058-324335c77eba'),desc:'Tiny booties for 0–6 months, in soft cotton. Gift-boxed with a matching headband.'},
{id:'p11',name:'Baby Blanket — Cloud',cat:'Baby & Kids',price:1499,mrp:1899,stock:5,badge:'Handmade',img:U('photo-1522771739844-6a9f6d5f14af'),desc:'Feather-light 75×90cm blanket in a gentle ripple stitch. Machine-washable, baby-safe yarn.'},
{id:'p12',name:'Crochet Bucket Hat',cat:'Wearables',price:599,mrp:799,stock:11,badge:'',img:U('photo-1521369909029-2afed882baee'),desc:'Sunny-day bucket hat in sage green. One size, stretchy fit, packs flat for travel.'},
{id:'p13',name:'Scrunchie Set (Pack of 3)',cat:'Accessories',price:299,mrp:449,stock:30,badge:'',img:U('photo-1595476108010-b4d1f102b1b1'),desc:'Three velvet-soft scrunchies — blush, cream and terracotta. Gentle on hair, zero crease.'},
{id:'p14',name:'Mandala Wall Hanging',cat:'Home Decor',price:1099,mrp:1399,stock:6,badge:'Handmade',img:U('photo-1513519245088-0e12902e5a38'),desc:'40cm mandala in natural cotton on a wooden ring. Instant warmth for any wall.'},
{id:'p15',name:'Coaster Set (Pack of 4)',cat:'Home Decor',price:399,mrp:549,stock:18,badge:'',img:U('photo-1607453998774-d533f65dac99'),desc:'Four boho coasters in terracotta tones. Protects tables, sparks compliments.'}];
/* Multiple images per product (max 5). Old products with only `img` migrate to images[0]. */
const MAX_IMAGES=5;
/* Extra gallery shots per seed product — different angles / yarn / detail views. */
const SEED_EXTRA={
p1:[U('photo-1615486363813-1f5b1a5d1b1e'),U('photo-1605518216938-7c31b7b14ad0'),U('photo-1519689680058-324335c77eba')],
p2:[U('photo-1615486363813-1f5b1a5d1b1e'),U('photo-1584992236310-6edddc08acff')],
p3:[U('photo-1584992236310-6edddc08acff'),U('photo-1490750967868-88aa4486c946'),U('photo-1519689680058-324335c77eba')],
p4:[U('photo-1544441893-675973e31985'),U('photo-1584992236310-6edddc08acff'),U('photo-1590874103328-eac38a683ce7')],
p5:[U('photo-1590874103328-eac38a683ce7'),U('photo-1584992236310-6edddc08acff')],
p6:[U('photo-1490750967868-88aa4486c946'),U('photo-1518895949257-7621c3c786d7'),U('photo-1584992236310-6edddc08acff')],
p7:[U('photo-1490750967868-88aa4486c946'),U('photo-1597848212624-a19eb35e2651')],
p8:[U('photo-1518895949257-7621c3c786d7'),U('photo-1597848212624-a19eb35e2651'),U('photo-1584992236310-6edddc08acff')],
p9:[U('photo-1544441893-675973e31985'),U('photo-1445205170230-053b83016050'),U('photo-1584992236310-6edddc08acff')],
p10:[U('photo-1522771739844-6a9f6d5f14af'),U('photo-1519689680058-324335c77eba'),U('photo-1584992236310-6edddc08acff')],
p11:[U('photo-1519689680058-324335c77eba'),U('photo-1584992236310-6edddc08acff'),U('photo-1522771739844-6a9f6d5f14af')],
p12:[U('photo-1544441893-675973e31985'),U('photo-1584992236310-6edddc08acff')],
p13:[U('photo-1584992236310-6edddc08acff'),U('photo-1595476108010-b4d1f102b1b1')],
p14:[U('photo-1513519245088-0e12902e5a38'),U('photo-1584992236310-6edddc08acff'),U('photo-1607453998774-d533f65dac99')],
p15:[U('photo-1513519245088-0e12902e5a38'),U('photo-1584992236310-6edddc08acff')]};
SEED.forEach(p=>{p.images=[p.img,...(SEED_EXTRA[p.id]||[])].slice(0,MAX_IMAGES-1).filter(Boolean);});
function getImages(p){if(!p)return[];if(Array.isArray(p.images)&&p.images.filter(Boolean).length)return p.images.filter(Boolean).slice(0,MAX_IMAGES);if(p.img)return[p.img];return[];}
function coverImg(p){const im=getImages(p);return im.length?im[0]:FALLBACK((p&&p.id?p.id.slice(1):1)||1);}
function normalizeProducts(list){return (list||[]).map(p=>{const images=getImages(p);return {...p,images,img:images[0]||p.img||''};});}
const load=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?f:v}catch(e){return f}};
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
let products=load('mwl_products',null); if(!products||!products.length){products=SEED;save('mwl_products',products);} else {products=normalizeProducts(products);}
let settings=load('mwl_settings',{storeName:'Made With Love Crochet',instagram:INSTA,upiId:'',razorpayKeyId:'',freeShip:999,shipping:79});
let cart=load('mwl_cart',[]), wishlist=load('mwl_wishlist',[]), users=load('mwl_users',[{name:'Demo Customer',email:'demo@madewithlove.in',pass:'demo123'}]), session=load('mwl_session',null), orders=load('mwl_orders',[]);
let cat='All', q='', sort='featured', wishOnly=false;
const inr=n=>'₹'+Number(n).toLocaleString('en-IN');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;$('#toastRoot').appendChild(t);setTimeout(()=>t.remove(),2600);}
function imgTag(p,cls){return `<img class="${cls||''}" src="${esc(coverImg(p))}" alt="${esc(p.name)}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK(p.id.slice(1)||1)}'">`;}
function imgTagUrl(url,alt,cls,seed){return `<img class="${cls||''}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK(seed||1)}'">`;}
function renderCats(){$('#catChips').innerHTML=CATS.map(c=>`<button class="chip ${c===cat?'active':''}" onclick="setCat('${c}')">${c}</button>`).join('');}
function setCat(c){cat=c;renderCats();renderProducts();}
function getFiltered(){let l=products.filter(p=>(cat==='All'||p.cat===cat)&&(p.name+' '+p.desc+' '+p.cat).toLowerCase().includes(q.toLowerCase()));if(wishOnly)l=l.filter(p=>wishlist.includes(p.id));if(sort==='low')l=[...l].sort((a,b)=>a.price-b.price);if(sort==='high')l=[...l].sort((a,b)=>b.price-a.price);if(sort==='name')l=[...l].sort((a,b)=>a.name.localeCompare(b.name));return l;}
function renderProducts(){const l=getFiltered();$('#resultCount').textContent=l.length+' piece(s)';$('#productGrid').innerHTML=l.length?l.map(p=>{const imgs=getImages(p);return `
<article class="card reveal in">${p.badge?`<span class="tag">✦ ${esc(p.badge)}</span>`:''}<button class="heart ${wishlist.includes(p.id)?'on':''}" onclick="toggleWish('${p.id}')" title="Wishlist">${wishlist.includes(p.id)?'♥':'♡'}</button>
<div onclick="quickView('${p.id}')" style="cursor:pointer"><div class="card-media">${imgTag(p)}${imgs[1]?imgTagUrl(imgs[1],p.name+' — second view','card-img-alt',p.id.slice(1)||1):''}${imgs.length>1?`<span class="img-count">📷 ${imgs.length} photos</span>`:''}</div><div class="card-body"><div class="cat">${esc(p.cat)}</div><h3>${esc(p.name)}</h3><p style="color:var(--muted);font-size:14px;margin:0 0 8px">${esc(p.desc.slice(0,90))}…</p><span class="price">${inr(p.price)}</span><span class="mrp">${inr(p.mrp)}</span> <span class="stock">• ${p.stock>0?p.stock+' in stock':'Sold out'}</span>
<div class="card-actions"><button class="btn small" onclick="event.stopPropagation();addToCart('${p.id}')" ${p.stock<=0?'disabled':''}>Add to basket</button><button class="btn ghost small" onclick="event.stopPropagation();quickView('${p.id}')">Quick view</button></div></div></div></article>`;}).join(''):`<div class="empty">No pieces match that search yet. Try another word, or DM us on Instagram for a custom order — <a href="${INSTA}" target="_blank" rel="noopener">@made_withlove_crochet</a>.</div>`;}
function toggleWish(id){wishlist=wishlist.includes(id)?wishlist.filter(x=>x!==id):[...wishlist,id];save('mwl_wishlist',wishlist);renderProducts();updateCounts();toast(wishlist.includes(id)?'Saved to wishlist ♡':'Removed from wishlist');}
function addToCart(id,qty=1){const p=products.find(x=>x.id===id);if(!p||p.stock<=0)return toast('Sorry, that piece is sold out.');const it=cart.find(x=>x.id===id);if(it)it.qty=Math.min(it.qty+qty,p.stock);else cart.push({id,qty});save('mwl_cart',cart);updateCounts();renderCart();toast(p.name+' added to basket 🧺');}
function updateCounts(){const n=cart.reduce((a,c)=>a+c.qty,0);$('#cartCount').textContent=n;const w=$('#wishCount');w.style.display=wishlist.length?'grid':'none';w.textContent=wishlist.length;$('#accountBtn').textContent=session?'👤 '+(session.name||'').split(' ')[0]:'👤';}
function cartTotal(){return cart.reduce((a,c)=>{const p=products.find(x=>x.id===c.id);return a+(p?p.price*c.qty:0)},0);}
function renderCart(){const t=cartTotal(),free=settings.freeShip,ship=t===0?0:(t>=free?0:settings.shipping);
$('#shipBar').innerHTML=t>=free?`<p>🎉 You've unlocked <b>FREE shipping</b>!</p>`:`<p>Add <b>${inr(free-t)}</b> more for free shipping</p><div class="progress"><i style="width:${Math.min(100,t/free*100)}%"></i></div>`;
$('#cartItems').innerHTML=cart.length?cart.map(c=>{const p=products.find(x=>x.id===c.id);if(!p)return'';return `<div class="cart-item">${imgTag(p)}<div style="flex:1"><b>${esc(p.name)}</b><br><span style="color:var(--muted)">${inr(p.price)} each</span><div class="qty"><button onclick="chgQty('${p.id}',-1)">−</button>${c.qty}<button onclick="chgQty('${p.id}',1)">+</button></div></div><div><b>${inr(p.price*c.qty)}</b><br><button class="btn ghost small" onclick="removeItem('${p.id}')">Remove</button></div></div>`;}).join(''):'<div class="empty">Your basket is empty — go find something soft. 🧶</div>';
$('#cartTotals').innerHTML=`<p>Subtotal: <b>${inr(t)}</b><br>Shipping: <b>${t===0?'—':ship===0?'FREE':inr(ship)}</b><br>Total: <b style="font-size:20px">${inr(t+ship)}</b></p>`;
$('#checkoutBtn').style.display=cart.length?'block':'none';}
function chgQty(id,d){const it=cart.find(x=>x.id===id);if(!it)return;const p=products.find(x=>x.id===id);it.qty+=d;if(it.qty<=0)cart=cart.filter(x=>x.id!==id);if(p&&it.qty>p.stock)it.qty=p.stock;save('mwl_cart',cart);updateCounts();renderCart();}
function removeItem(id){cart=cart.filter(x=>x.id!==id);save('mwl_cart',cart);updateCounts();renderCart();}
function openCart(){renderCart();$('#cartDrawer').classList.add('open');} function closeCart(){$('#cartDrawer').classList.remove('open');}
function openModal(id){$('#'+id).classList.add('open');} function closeModal(id){$('#'+id).classList.remove('open');}
/* Quick-view gallery — multiple images, arrows / thumbnails / dots / keyboard / swipe */
let qvId=null, qvIdx=0, qvTouchX=null;
function quickView(id){const p=products.find(x=>x.id===id);if(!p)return;qvId=id;qvIdx=0;renderQv();openModal('quickModal');}
function renderQv(){const p=products.find(x=>x.id===qvId);if(!p)return;const imgs=getImages(p);qvIdx=Math.max(0,Math.min(qvIdx,imgs.length-1));
$('#quickBody').innerHTML=`<div class="qv"><div class="qv-gallery"><div class="qv-main" id="qvMainWrap">${imgTagUrl(imgs[qvIdx],p.name+' — photo '+(qvIdx+1)+' of '+imgs.length,'qv-main-img',p.id.slice(1)||1)}${imgs.length>1?`<button class="qv-arrow left" onclick="qvPrev()" aria-label="Previous photo">‹</button><button class="qv-arrow right" onclick="qvNext()" aria-label="Next photo">›</button><span class="qv-counter">${qvIdx+1} / ${imgs.length}</span>`:''}</div>${imgs.length>1?`<div class="qv-thumbs">${imgs.map((u,i)=>`<button class="qv-thumb ${i===qvIdx?'active':''}" onclick="qvGo(${i})" aria-label="Photo ${i+1}">${imgTagUrl(u,p.name+' thumbnail '+(i+1),'',p.id.slice(1)+i)}</button>`).join('')}</div><div class="qv-dots">${imgs.map((_,i)=>`<button class="qv-dot ${i===qvIdx?'active':''}" onclick="qvGo(${i})" aria-label="Go to photo ${i+1}"></button>`).join('')}</div>`:''}</div><div><div class="cat">${esc(p.cat)}</div><h2>${esc(p.name)}</h2><p>${esc(p.desc)}</p><p><span class="price" style="font-size:26px">${inr(p.price)}</span> <span class="mrp">${inr(p.mrp)}</span></p><p class="stock">${p.stock>0?p.stock+' in stock • Made to order in 2–5 days':'Sold out — DM us for a remake'}</p><button class="btn block" onclick="addToCart('${p.id}');closeModal('quickModal');openCart()">Add to basket 🧺</button><a class="btn ghost block" style="margin-top:8px;text-align:center" href="${INSTA}" target="_blank" rel="noopener">Ask about this on Instagram →</a></div></div>`;
const wrap=$('#qvMainWrap');if(wrap){wrap.addEventListener('touchstart',e=>{qvTouchX=e.changedTouches[0].clientX;},{passive:true});wrap.addEventListener('touchend',e=>{if(qvTouchX==null)return;const dx=e.changedTouches[0].clientX-qvTouchX;qvTouchX=null;if(Math.abs(dx)>40){dx<0?qvNext():qvPrev();}},{passive:true});}}
function qvGo(i){qvIdx=i;renderQv();}
function qvNext(){const p=products.find(x=>x.id===qvId);if(!p)return;qvIdx=(qvIdx+1)%getImages(p).length;renderQv();}
function qvPrev(){const p=products.find(x=>x.id===qvId);if(!p)return;const n=getImages(p).length;qvIdx=(qvIdx-1+n)%n;renderQv();}
/* Gram */
function renderGram(){const tiles=[['photo-1584992236310-6edddc08acff','Yarn day'],['photo-1597848212624-a19eb35e2651','Sunflowers'],['photo-1518895949257-7621c3c786d7','Roses'],['photo-1544441893-675973e31985','Tote drop']];$('#gramGrid').innerHTML=tiles.map(([id,l],i)=>`<a href="${INSTA}" target="_blank" rel="noopener"><img src="${U(id,700)}" alt="${l} — Made With Love Crochet on Instagram" onerror="this.onerror=null;this.src='${FALLBACK(i+20)}'"><span>📸 ${l} • @made_withlove_crochet</span></a>`).join('');}
/* Auth */
function openAuth(){const s=session;$('#authBody').innerHTML=s?`<h2>Hello, ${esc(s.name)} 👋</h2><p>${esc(s.email)}</p><h3>Your orders</h3>${myOrdersHtml()}<button class="btn ghost block" onclick="logout()">Log out</button>`:`<h2>Create an account / Log in</h2><p style="color:var(--muted)">Save your basket, track orders and check out faster. Demo: demo@madewithlove.in / demo123</p>
<label>Name (for register)</label><input id="auName" placeholder="Your name"><label>Email</label><input id="auEmail" placeholder="you@example.com"><label>Password</label><input id="auPass" type="password" placeholder="••••••••">
<button class="btn block" style="margin-top:14px" onclick="doLogin()">Log in</button><button class="btn ghost block" style="margin-top:8px" onclick="doRegister()">Create account</button><p id="auMsg"></p>`;openModal('authModal');}
function myOrdersHtml(){const mine=orders.filter(o=>session&&o.email===session.email);return mine.length?mine.map(o=>`<p><b>${o.code}</b> — ${inr(o.total)} — ${o.status} — ${o.date}</p>`).join(''):'<p style="color:var(--muted)">No orders yet.</p>';}
function doRegister(){const name=$('#auName').value.trim(),email=$('#auEmail').value.trim().toLowerCase(),pass=$('#auPass').value;if(!name||!email||pass.length<4)return $('#auMsg').textContent='Please add your name, a valid email and a password (4+ characters).';if(users.find(u=>u.email===email))return $('#auMsg').textContent='That email already has an account — try logging in.';users.push({name,email,pass});save('mwl_users',users);session={name,email};save('mwl_session',session);updateCounts();closeModal('authModal');toast('Welcome, '+name+'! Account created 💛');}
function doLogin(){const email=$('#auEmail').value.trim().toLowerCase(),pass=$('#auPass').value;const u=users.find(x=>x.email===email&&x.pass===pass);if(!u)return $('#auMsg').textContent='Email or password did not match. Try the demo account, or register.';session={name:u.name,email};save('mwl_session',session);updateCounts();closeModal('authModal');toast('Welcome back, '+u.name+'!');}
function logout(){session=null;save('mwl_session',null);updateCounts();closeModal('authModal');toast('Logged out.');}

/* Checkout — COD works end-to-end. UPI & Razorpay are placeholders only. No real payment is taken. */
let payMethod='cod';
function openCheckout(){if(!cart.length)return toast('Your basket is empty.');closeCart();const t=cartTotal(),ship=t>=settings.freeShip?0:settings.shipping;
$('#checkoutBody').innerHTML=`<h2>Checkout</h2><p>Order total: <b>${inr(t+ship)}</b> (incl. ${ship===0?'free':inr(ship)} shipping)</p>
<label>Full name</label><input id="coName" value="${session?esc(session.name):''}">
<label>Email</label><input id="coEmail" value="${session?esc(session.email):''}" placeholder="you@example.com">
<label>Phone</label><input id="coPhone" placeholder="98765 43210">
<label>Delivery address</label><textarea id="coAddr" rows="3" placeholder="House no, street, city, PIN"></textarea>
<h3>Payment method</h3>
<label class="pay"><input type="radio" name="pay" value="cod" checked onchange="payMethod='cod'"><span><b>Cash on Delivery (COD) — live now</b><small>Pay when your order arrives. No payment needed today.</small></span></label>
<label class="pay"><input type="radio" name="pay" value="upi" onchange="payMethod='upi'"><span><b>UPI — coming soon</b><small>UPI ID will appear here once the owner adds it in Store Settings.</small></span></label>
<label class="pay"><input type="radio" name="pay" value="razorpay" onchange="payMethod='razorpay'"><span><b>Razorpay — coming soon</b><small>Online card / UPI payment via Razorpay. The owner adds their Razorpay Key ID in Store Settings later — no key is stored in this demo.</small></span></label>
<p id="coMsg" style="color:#A94F2E;font-weight:700"></p>
<button class="btn block" onclick="placeOrder(${t},${ship})">Place order • ${inr(t+ship)}</button>
<p style="color:var(--muted);font-size:13px">By placing an order you agree to handmade dispatch in 2–5 days. Custom colours? Add a note in your address field.</p>`;
openModal('checkoutModal');}
function placeOrder(t,ship){const name=$('#coName').value.trim(),email=$('#coEmail').value.trim().toLowerCase(),phone=$('#coPhone').value.trim(),addr=$('#coAddr').value.trim();
if(!name||!email||!addr)return $('#coMsg').textContent='Please fill name, email and delivery address.';
if(payMethod!=='cod'){ $('#coMsg').textContent=payMethod==='upi'?'UPI is not live yet — please choose Cash on Delivery for now.':'Razorpay is not connected yet (no Key ID added) — please choose Cash on Delivery for now.'; return;}
const code='MWL-'+Math.floor(100000+Math.random()*900000);
const order={code,email,name,phone,addr,items:cart.map(c=>{const p=products.find(x=>x.id===c.id);return {id:c.id,name:p?p.name:'',price:p?p.price:0,qty:c.qty}}),total:t+ship,status:'Confirmed — being handmade',date:new Date().toLocaleDateString('en-IN'),pay:'COD'};
orders.unshift(order);save('mwl_orders',orders);
cart.forEach(c=>{const p=products.find(x=>x.id===c.id);if(p)p.stock=Math.max(0,p.stock-c.qty);});save('mwl_products',products);
cart=[];save('mwl_cart',cart);updateCounts();renderProducts();
$('#checkoutBody').innerHTML=`<div style="text-align:center;padding:10px"><div style="font-size:56px">🎉</div><h2>Order placed!</h2><p>Thank you, ${esc(name)}. Your handmade pieces are being made with love.</p><p style="font-size:22px"><b>Order code: ${code}</b></p><p>Payment: <b>Cash on Delivery — ${inr(order.total)}</b><br>Keep this code to track your order below, or in My Account.</p><button class="btn" onclick="closeModal('checkoutModal')">Continue shopping</button></div>`;toast('Order '+code+' placed!');}
/* Track */
function trackOrder(){const code=$('#trackCode').value.trim().toUpperCase(),email=$('#trackEmail').value.trim().toLowerCase();const o=orders.find(x=>x.code===code&&x.email===email);$('#trackResult').innerHTML=o?`✅ <b>${o.code}</b> — <b>${o.status}</b><br>${o.items.map(i=>i.qty+' × '+esc(i.name)).join('<br>')}<br>Total ${inr(o.total)} • ${o.date}`:'No order found with that code + email. Check the code from your confirmation (e.g. MWL-123456).';}
/* Admin */
const hashPass=s=>{let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return 'h'+h;};
let adminAuthed=false, adminTab='products';
function showAdmin(){ $('#shopView').style.display='none'; $('#adminView').style.display='block'; window.scrollTo(0,0); renderAdminGate(); }
function showShop(){ $('#adminView').style.display='none'; $('#shopView').style.display='block'; }
function renderAdminGate(){const stored=load('mwl_owner_pass',null);const g=$('#adminGate'),b=$('#adminBody');
if(adminAuthed){g.innerHTML='';b.style.display='block';renderAdmin();return;}
b.style.display='none';
g.innerHTML=stored?`<div class="modal-card narrow" style="margin:20px auto"><h2>Owner sign-in 🔐</h2><p style="color:var(--muted)">Enter the passcode you set for this dashboard.</p><label>Passcode</label><input id="adPass" type="password"><p id="adMsg"></p><button class="btn block" onclick="adminLogin()">Unlock dashboard</button><p style="font-size:13px;color:var(--muted)">Forgot it? Clear this browser's site data for this page, or use “Reset passcode” in your browser console — the passcode lives only in this browser's localStorage, so it is not recoverable from GitHub.</p></div>`
:`<div class="modal-card narrow" style="margin:20px auto"><h2>Set your owner passcode 🔐</h2><p style="color:var(--muted)">First time here — choose a passcode for the Owner Dashboard. <b>Write it down.</b> It is stored only in this browser (localStorage), not on GitHub, and anyone with this browser can reset it by clearing site data — so this demo dashboard is for a single-owner device, not for shared computers.</p><label>Choose a passcode (4+ characters)</label><input id="adPass" type="password"><label>Repeat passcode</label><input id="adPass2" type="password"><p id="adMsg"></p><button class="btn block" onclick="adminSetup()">Set passcode &amp; open dashboard</button></div>`;}
function adminSetup(){const a=$('#adPass').value,b=$('#adPass2').value;if(a.length<4)return $('#adMsg').textContent='Passcode needs 4+ characters.';if(a!==b)return $('#adMsg').textContent='Passcodes do not match.';save('mwl_owner_pass',hashPass(a));adminAuthed=true;renderAdminGate();toast('Owner passcode set — dashboard unlocked.');}
function adminLogin(){const a=$('#adPass').value;if(hashPass(a)===load('mwl_owner_pass',null)){adminAuthed=true;renderAdminGate();}else $('#adMsg').textContent='Wrong passcode — try again.';}
function renderAdmin(){$$('#adminBody .tabs .btn').forEach(b=>b.className='btn ghost small'+(b.dataset.tab===adminTab?'':'')+(b.dataset.tab===adminTab?'':''));
const c=$('#adminContent');
if(adminTab==='products'){c.innerHTML=`<button class="btn" onclick="editProduct('')">+ Add new product</button><div id="pf"></div><table><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr>${products.map(p=>`<tr><td><b>${esc(p.name)}</b><br><small>${esc(p.desc.slice(0,60))}…</small></td><td>${esc(p.cat)}</td><td>${inr(p.price)} <s>${inr(p.mrp)}</s></td><td>${p.stock}</td><td><button class="btn ghost small" onclick="editProduct('${p.id}')">Edit</button> <button class="btn ghost small" onclick="delProduct('${p.id}')">Delete</button></td></tr>`).join('')}</table>`;}
if(adminTab==='orders'){c.innerHTML=orders.length?`<table><tr><th>Code</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th></tr>${orders.map((o,i)=>`<tr><td><b>${o.code}</b><br>${o.date}</td><td>${esc(o.name)}<br>${esc(o.email)}</td><td>${o.items.map(x=>x.qty+' × '+esc(x.name)).join('<br>')}</td><td>${inr(o.total)}<br>${o.pay}</td><td><select onchange="setStatus(${i},this.value)">${['Confirmed — being handmade','Packed','Shipped','Delivered','Cancelled'].map(s=>`<option ${o.status===s?'selected':''}>${s}</option>`).join('')}</select></td></tr>`).join('')}</table>`:'<div class="empty">No orders yet. Place a test COD order from the shop to see it here.</div>';}
if(adminTab==='customers'){c.innerHTML=users.length?`<table><tr><th>Name</th><th>Email</th></tr>${users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td></tr>`).join('')}</table>`:'<div class="empty">No customers yet.</div>';}
if(adminTab==='settings'){c.innerHTML=`<h3>Store settings</h3><label>Store name</label><input id="sName" value="${esc(settings.storeName)}"><label>Instagram URL</label><input id="sInsta" value="${esc(settings.instagram)}"><label>UPI ID (for UPI payment later)</label><input id="sUpi" value="${esc(settings.upiId)}" placeholder="yourname@okhdfcbank"><label>Razorpay Key ID — add later, leave blank for now</label><input id="sRzp" value="${esc(settings.razorpayKeyId)}" placeholder="rzp_test_… — paste your Key ID here when ready. Never paste the Key Secret here."><p style="color:var(--muted);font-size:13px">Razorpay checkout code is a placeholder until a Key ID is saved. No real payments are taken by this static site — Razorpay needs its JS checkout, which the owner wires in after adding the Key ID (see README.md).</p><label>Free shipping over (₹)</label><input id="sFree" type="number" value="${settings.freeShip}"><label>Shipping fee (₹)</label><input id="sShip" type="number" value="${settings.shipping}"><button class="btn" style="margin-top:12px" onclick="saveSettings()">Save settings</button><p id="sMsg"></p>`;}}
function setStatus(i,v){orders[i].status=v;save('mwl_orders',orders);toast('Order '+orders[i].code+' → '+v);}
function saveSettings(){settings={...settings,storeName:$('#sName').value.trim()||settings.storeName,instagram:$('#sInsta').value.trim()||INSTA,upiId:$('#sUpi').value.trim(),razorpayKeyId:$('#sRzp').value.trim(),freeShip:Number($('#sFree').value)||999,shipping:Number($('#sShip').value)||79};save('mwl_settings',settings);$('#topFree').textContent=inr(settings.freeShip);$('#sMsg').textContent='Settings saved — the shop updated instantly.';toast('Settings saved.');}
/* Multiple-images editor for the Owner Dashboard (max 5, first = cover) */
let formImages=[];
function renderImgEditor(){const el=$('#imgEditor');if(!el)return;
el.innerHTML=`<p style="color:var(--muted);font-size:13px;margin:4px 0 10px"><b>${formImages.length} / ${MAX_IMAGES} images</b> — the first image is the cover (shown on the product card &amp; in the cart). Add up to ${MAX_IMAGES} photos per product.</p>
${formImages.length?formImages.map((u,i)=>`<div class="img-slot"><img src="${esc(u)}" alt="Photo ${i+1}" onerror="this.onerror=null;this.src='${FALLBACK(i+1)}'"><div style="flex:1"><input value="${esc(u)}" onchange="formImages[${i}]=this.value.trim()" placeholder="https://…"><small style="color:var(--muted)">${i===0?'★ Cover image':('Photo '+(i+1))}</small></div><div class="img-slot-btns"><button class="btn ghost small" onclick="imgMove(${i},-1)" ${i===0?'disabled':''} title="Move up">↑</button><button class="btn ghost small" onclick="imgMove(${i},1)" ${i===formImages.length-1?'disabled':''} title="Move down">↓</button>${i!==0?`<button class="btn ghost small" onclick="imgSetCover(${i})" title="Make cover">★ Cover</button>`:''}<button class="btn ghost small" onclick="imgRemove(${i})" title="Remove photo">✕</button></div></div>`).join(''):'<div class="empty" style="padding:16px">No photos yet — add at least 1 image below.</div>'}
<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><input id="newImgUrl" placeholder="Paste an image URL (Unsplash / any direct link)…" style="flex:1;min-width:220px"><button class="btn small" onclick="imgAddUrl()">+ Add by URL</button></div>
<label style="margin-top:12px">…or upload photos (you can select several at once — saved as data URLs in this browser)</label><input id="fFiles" type="file" accept="image/*" multiple onchange="imgUploadFiles(this)">`;}
function imgAddUrl(){const inp=$('#newImgUrl');const url=inp.value.trim();if(!url)return toast('Paste an image URL first.');if(formImages.length>=MAX_IMAGES)return toast('That is the maximum — '+MAX_IMAGES+' images per product. Remove one to add another.');formImages.push(url);renderImgEditor();toast('Photo added — save the product to keep it.');}
function imgRemove(i){formImages.splice(i,1);renderImgEditor();}
function imgMove(i,d){const j=i+d;if(j<0||j>=formImages.length)return;[formImages[i],formImages[j]]=[formImages[j],formImages[i]];renderImgEditor();}
function imgSetCover(i){const u=formImages.splice(i,1)[0];formImages.unshift(u);renderImgEditor();toast('Cover photo updated.');}
function imgUploadFiles(input){const files=[...input.files];if(!files.length)return;const room=MAX_IMAGES-formImages.length;if(room<=0){toast('That is the maximum — '+MAX_IMAGES+' images per product.');input.value='';return;}const take=files.slice(0,room);if(files.length>room)toast('Only '+room+' more photo(s) fit — the first '+room+' were added.');let done=0;take.forEach(f=>{const r=new FileReader();r.onload=()=>{formImages.push(r.result);done++;if(done===take.length){renderImgEditor();toast('Photo(s) ready — save the product to keep them.');}};r.readAsDataURL(f);});input.value='';}
function editProduct(id){const p=id?products.find(x=>x.id===id):{id:'p'+Date.now(),name:'',cat:CATS[1],price:499,mrp:699,stock:10,badge:'New',img:'',desc:''};
formImages=id?getImages(p).slice():[];
$('#adminContent').innerHTML=`<h3>${id?'Edit':'Add'} product</h3>
<label>Name</label><input id="fName" value="${esc(p.name)}"><label>Category</label><select id="fCat">${CATS.slice(1).map(c=>`<option ${p.cat===c?'selected':''}>${c}</option>`).join('')}</select>
<label>Price (₹)</label><input id="fPrice" type="number" value="${p.price}"><label>MRP (₹)</label><input id="fMrp" type="number" value="${p.mrp}">
<label>Stock</label><input id="fStock" type="number" value="${p.stock}"><label>Badge</label><input id="fBadge" value="${esc(p.badge)}" placeholder="Bestseller / New / Handmade">
<label>Description</label><textarea id="fDesc" rows="3">${esc(p.desc)}</textarea>
<label>Product photos (up to ${MAX_IMAGES})</label><div id="imgEditor"></div>
<button class="btn" style="margin-top:12px" onclick="saveProduct('${p.id}')">Save product</button> <button class="btn ghost" onclick="renderAdmin()">Cancel</button>`;
renderImgEditor();}
function saveProduct(id){const images=formImages.map(u=>String(u||'').trim()).filter(Boolean).slice(0,MAX_IMAGES);if(!images.length)return toast('Add at least 1 photo for the product.');const v={id,name:$('#fName').value.trim(),cat:$('#fCat').value,price:Number($('#fPrice').value)||0,mrp:Number($('#fMrp').value)||0,stock:Number($('#fStock').value)||0,badge:$('#fBadge').value.trim(),desc:$('#fDesc').value.trim(),images,img:images[0]};if(!v.name)return toast('Give the product a name.');const i=products.findIndex(x=>x.id===id);if(i>=0)products[i]=v;else products.push(v);save('mwl_products',products);renderProducts();renderAdmin();toast('Product saved with '+images.length+' photo(s) — live on the shop now.');}
function delProduct(id){if(!confirm('Delete this product from the shop?'))return;products=products.filter(x=>x.id!==id);save('mwl_products',products);renderProducts();renderAdmin();}
/* Routing & init */
function route(){if(location.hash.startsWith('#/admin'))showAdmin();else showShop();}
window.addEventListener('hashchange',route);
$('#searchInput').addEventListener('input',e=>{q=e.target.value;renderProducts();});
$('#sortSelect').addEventListener('change',e=>{sort=e.target.value;renderProducts();});
$('#wishOnly').addEventListener('change',e=>{wishOnly=e.target.checked;renderProducts();});
$('#cartBtn').onclick=openCart; $('#accountBtn').onclick=openAuth; $('#wishBtn').onclick=()=>{wishOnly=true;$('#wishOnly').checked=true;document.querySelector('#categories').scrollIntoView();renderProducts();};
$('#trackBtn').onclick=trackOrder;
$$('#adminBody .tabs .btn[data-tab]').forEach(b=>b.onclick=()=>{adminTab=b.dataset.tab;renderAdmin();});
$('#adminLogout').onclick=()=>{adminAuthed=false;renderAdminGate();toast('Dashboard locked.');};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeCart();$$('.modal').forEach(m=>m.classList.remove('open'));}if($('#quickModal').classList.contains('open')){if(e.key==='ArrowRight')qvNext();if(e.key==='ArrowLeft')qvPrev();}});
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)e.target.classList.add('in')}),{threshold:.12});
$$('.reveal').forEach(el=>io.observe(el));
$('#topFree').textContent=inr(settings.freeShip);
renderCats();renderProducts();renderGram();updateCounts();renderCart();route();
