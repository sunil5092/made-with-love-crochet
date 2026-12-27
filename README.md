# Made With Love Crochet

Professional handmade crochet store. **Free hosting:** Cloudflare Pages (frontend + Pages Functions API) + Cloudflare D1 (shared database). Code lives in GitHub: `sunil5092/made-with-love-crochet`. Instagram: [@made_withlove_crochet](https://www.instagram.com/made_withlove_crochet/).

Payments: **Razorpay only (UPI + card). No COD.** Order emails via **Resend** (ready to connect — see step 7). Sample products/photos/prices are placeholders — replace them in the Owner Dashboard.

## Architecture

- `index.html`, `style.css`, `app.js` — vanilla storefront (light pinkish gradient design)
- `functions/api/[[path]].js` — Pages Functions API: auth, products, orders, admin, Razorpay
- `migrations/0001_init.sql` — D1 schema + 15 sample products across 7 categories
- `wrangler.toml` — D1 binding `DB` → database `made-with-love-crochet`

## Exact free setup steps

### 1. D1 database (already created)
Database `made-with-love-crochet` exists and its ID is already in `wrangler.toml`.
Run the migration once (creates tables + seeds sample products):

```bash
npx wrangler d1 migrations apply made-with-love-crochet --remote
```

No local install? In the Cloudflare dashboard: **Storage & Databases → D1 → made-with-love-crochet → Console**, paste the contents of `migrations/0001_init.sql`, and run it.

### 2. Deploy on Cloudflare Pages (free)
1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
2. Select GitHub repo `sunil5092/made-with-love-crochet`, branch `main`.
3. Build settings: framework preset **None**, build command **(leave empty)**, build output directory **`.`** (root).
4. Deploy. Every push to `main` auto-deploys.

### 3. Bind the database to Pages
Pages project → **Settings → Bindings → Add → D1 database**:
- Variable name: `DB`
- Database: `made-with-love-crochet`

(`wrangler.toml` already declares this binding; confirm it appears after the first deploy, then redeploy.)

### 4. Set environment secrets
Pages project → **Settings → Variables and Secrets** (Production). Add as **Secret** type:

| Name | Value |
|---|---|
| `AUTH_SECRET` | A long random string (e.g. generate 48+ random characters). Signs login tokens. |
| `ADMIN_EMAILS` | The owner's email. Registering with this email gives owner dashboard access. |
| `RAZORPAY_KEY_ID` | From Razorpay Dashboard → Settings → API Keys (`rzp_test_…` first, then `rzp_live_…`). |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret. **Server-only — never put this in code or GitHub.** |
| `RAZORPAY_WEBHOOK_SECRET` | The secret you set when creating the Razorpay webhook (step 5). |
| `RESEND_API_KEY` | Resend API key for order emails (step 7). Optional until emails are switched on. |
| `EMAIL_FROM` | Sender, e.g. `Made With Love Crochet <orders@yourdomain.com>` (step 7). |

Redeploy after adding secrets. Alternatively, the owner can paste the Razorpay Key ID, Key Secret and optional Webhook Secret in Owner Dashboard → Settings (write-only password fields; blank keeps the saved secret; secrets are never returned by any API). Environment secrets take precedence over dashboard-saved values. Until Razorpay keys are set, checkout clearly shows “payments being set up” — it never fakes a successful payment.

### 5. Razorpay webhook
Razorpay Dashboard → **Settings → Webhooks → Add webhook**:
- URL: `https://<your-pages-domain>/api/payments/razorpay/webhook`
- Secret: create one and save the same value as `RAZORPAY_WEBHOOK_SECRET` in Cloudflare, or paste it in Owner Dashboard → Settings → Razorpay Webhook Secret.
- Events: `payment.captured`, `payment.failed`, `order.paid`.

Test with Razorpay **test keys** and test UPI/card first. Go live only after a full test order is verified in the Owner Dashboard. Complete Razorpay KYC to accept real payments.

### 6. Owner access
1. Open the live site → account icon → **Create account** using the exact `ADMIN_EMAILS` address.
2. That account gets the **owner** role → footer **Owner dashboard**.
3. Replace sample products: edit name, category, price, stock, description and image URLs (up to 8 photos per product). Razorpay Key ID, Key Secret and optional Webhook Secret can also be set in Dashboard → Settings (secrets are write-only and never shown again).

### 7. Order emails (Resend, free tier)
When connected, customers automatically get an **order confirmation email**
(order code, items, totals, address, tracking link), both owner emails get a
**new-order alert**, and customers get an email when the owner changes the
order status to confirmed / shipped / delivered / cancelled.

Free setup:
1. Create a free account at [resend.com](https://resend.com).
2. **Domains → Add domain** with your own domain (e.g. the GoDaddy domain).
   Add the DNS records Resend shows (DKIM/SPF) at your DNS host and wait
   until the domain shows **Verified**. This needs your custom domain —
   Resend's test sender (`onboarding@resend.dev`) can only email your own
   Resend account address, not customers.
3. **API Keys → Create API key** (sending access). Copy it once.
4. Paste the key in Owner Dashboard → **Settings → Resend API Key**
   (write-only password field; blank keeps the saved key; it is never
   returned by any API) and set **From email**
   (default `orders@madewithlovecrochet.com`; the domain must match the
   verified domain from step 2). Alternatively add `RESEND_API_KEY` /
   `EMAIL_FROM` as Cloudflare secrets — environment values take precedence
   over dashboard-saved values.
5. Save settings — it should show “✓ Order emails connected”. Place a
   Razorpay test order to confirm the customer + owner emails arrive.

Until a key is set, **no emails are sent** and nothing breaks: checkout
still works, and customers see the on-screen confirmation with their order
code for tracking. Never put the API key in code or GitHub.


## Local development (optional)

```bash
cp .dev.vars.example .dev.vars   # fill local-only values; .dev.vars is gitignored
npx wrangler d1 migrations apply made-with-love-crochet --local
npx wrangler pages dev .
```

## Security notes

- Passwords: PBKDF2 (100k iterations, WebCrypto). Sessions: HS256 JWT signed with `AUTH_SECRET`.
- Razorpay orders are created server-side; payment signature and webhook signature are verified server-side before any order is marked paid.
- Key Secret / webhook secret exist only as Cloudflare secrets or write-only owner settings in D1 (never returned by any API); `AUTH_SECRET` is Cloudflare-only. Never commit them, never paste them in chat.
- All D1 queries are parameterized; admin APIs require owner role or `ADMIN_EMAILS` match.
