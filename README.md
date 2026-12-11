# Made With Love Crochet 🧶

Handmade crochet store — static site for GitHub Pages. No backend, no build step. All shop data lives in the visitor's browser (`localStorage`).

**Live site (after Pages is enabled):** https://sunil5092.github.io/made-with-love-crochet/
**Instagram:** [@made_withlove_crochet](https://www.instagram.com/made_withlove_crochet/)

## What's inside

- Animated hero, marquee, scroll reveals, hover-lift product cards
- Theme matched to the Muse store: pale-pink background #fff4f6, rose accent #9d2c4a / #c94f6d, plum text #3b2430, sage #5f7f5a, butter #f2c14e, DM Serif Display headings + Nunito body. Header has no search box (search lives in The Collection toolbar) — Shop / Track order / Instagram / wishlist / account / bag only, one row on desktop, hamburger menu below 1080px.
- 15 sample products across 7 categories: Amigurumi & Plushies, Bags & Totes, Flowers & Bouquets, Wearables, Baby & Kids, Home Decor, Accessories — free Unsplash images, ₹ prices
- **Multiple photos per product (up to 5):** each sample product has 3–4 photos. On a product card, hover to crossfade to the second photo, with a "📷 N photos" badge. In Quick View, a full gallery — large photo with prev/next arrows, clickable thumbnails, dots, keyboard ← →, and touch swipe. Cart and checkout use the first (cover) photo.
- Search, category filter, sort, wishlist, product quick-view
- Cart drawer with quantity controls + free-shipping progress bar (free over ₹999 by default)
- Customer register / login (stored locally in the browser), My Orders
- Checkout: **Cash on Delivery works end-to-end** — generates an order code like `MWL-123456`, shows a confirmation screen, saves the order. Track it via **Track Order** (code + email).
- UPI and Razorpay are shown as **Coming Soon** placeholders — no real payments are taken.

## Owner Dashboard

Open the site, scroll to the footer and click **Owner Dashboard**, or go to:
`https://sunil5092.github.io/made-with-love-crochet/#/admin`

- **First open:** choose an owner passcode (4+ characters) and write it down. It is stored only in *that browser's* `localStorage` (hashed), not on GitHub. If you forget it, clear site data for this page in that browser and set a new one. This is a demo-grade lock for a single-owner device — do not rely on it on a shared computer.
- **Products tab:** add / edit / delete products — name, price, MRP, category, description, stock, badge, and **up to 5 photos per product**:
  - **Add by URL:** paste an image URL in the "Add by URL" box and click **+ Add by URL**.
  - **Upload photos:** use the file picker — you can select several images at once. They are stored as data URLs in that browser's `localStorage`.
  - **Reorder / cover:** use ↑ / ↓ to reorder, or **★ Cover** to make any photo the first (cover) photo — the cover is what shows on the product card and in the cart.
  - **Remove:** click ✕ on any photo. At least 1 photo is required — a product cannot be saved with none.
  - Editing an existing product shows its current photos, so you can add, remove, or reorder them without re-uploading the rest. Old products saved with a single `image` field are migrated automatically — that image becomes photo 1.
- **Orders tab:** see COD orders and update status (Confirmed → Packed → Shipped → Delivered).
- **Customers tab:** registered customers.
- **Store Settings:** store name, Instagram URL, UPI ID, **Razorpay Key ID field**, free-shipping threshold, shipping fee. Changes update the shop immediately.

Demo customer login: `demo@madewithlove.in` / `demo123`

## How to open it locally

Just open `index.html` in a browser, or serve it: `python3 -m http.server` in this folder, then visit `http://localhost:8000`.

## Enable GitHub Pages (2 clicks)

1. On GitHub, open this repo → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
3. Wait a minute, then open https://sunil5092.github.io/made-with-love-crochet/

## Adding Razorpay later (when you're ready)

1. Create a Razorpay account, get your **Key ID** (`rzp_test_…` for testing, `rzp_live_…` for real payments). **Never put your Key Secret in this repo or in the site.**
2. In the Owner Dashboard → **Store Settings**, paste the Key ID into the Razorpay Key ID field and save.
3. Then wire Razorpay Checkout into `app.js`: in `openCheckout()`, replace the Razorpay placeholder branch in `placeOrder()` with a real `new Razorpay({...})` call using `settings.razorpayKeyId`, amount in paise, and verify the payment on your own server before marking the order paid. Until that code is added, Razorpay stays as a clearly labelled placeholder and COD remains the working payment method.

## Notes / limits

- This is a **static demo store**: products, carts, accounts and orders are per-browser (`localStorage`). A customer on another phone won't see your browser's orders — for a real shared store you need a backend / hosted shop (e.g. the Muse fullstack version, Shopify, or Razorpay + a small server).
- Product photos are free Unsplash images with a fallback image if one fails to load. Replace them in the dashboard with your own product photos before launching for real customers.
