# SYSTEM_LITERACY

For engineers and AI assistants working on Vyra Herbals.

Read `docs/00_OBJECTIVE.md` for *why* this exists, then this file for *how not to
break it*.

## 1. The three systems

| System | Where | Owns | Never put here |
|---|---|---|---|
| **Storefront** | `Kbs-sol/vyraa` (this repo) -> Cloudflare Pages `www.vyraherbals.com` | Pages, SEO, feeds, catalogue display, cart, variant picking, the checkout session, order finalisation, the order webhook | The admin panel, the WhatsApp bot, a buyer money |
| **Admin + WABA** | `Kbs-sol/vyra-herbal` (the Vercel codebase) -> Vercel `admin.vyraherbals.com` | Admin UI, Shiprocket connection, WhatsApp bot, message queue, cron workers, coupons admin, stock admin | Shopper-facing pages, anything in the checkout path |
| **Database** | Supabase | Single source of truth: `products`, `orders`, `order_sessions`, `order_events`, `stock_movements`, `coupons`, `reviews`, `message_queue`, `site_settings` | - |

The boundary that matters: **a shopper never needs the admin host.** The
storefront and Supabase do the whole sale. Vercel is the back office.

## 2. Golden rules

1. **Never push to `main`.** Storefront work goes to `prod-ready-storefront`.
   Deploy happens only through the owner Cloudflare Git integration.
2. **Never take real payments, send real WhatsApp messages, change prod DNS or
   prod env, or write a secret into this repo.** Only public anon keys and
   public ids belong in Pages *variables*; everything sensitive belongs in
   Pages *secrets*, per environment.
3. **Staging is `noindex` by design.** Indexing needs `APP_ENV=production`
   **and** the production host (`src/env.ts`).
4. **Never invent a number.** Ratings come from `reviews` rows, weekly orders
   from the aggregate RPC. The only fixed number is the base of **47** for
   "ordered this week".
5. **The timeline claim is 12 weeks / 90 days**, everywhere. No "8 weeks", no
   "60 days", no "3-4 months".
6. **The browser never sends a price.** It sends `{id, quantity}`. The server
   re-prices from the database before anything is charged.
7. **Never trust a webhook body.** Shiprocket webhook carries an order id and
   nothing else; re-fetch the order from Shiprocket Order Details API and
   build the order from that. Idempotency comes from the unique
   `orders.txn_id = SR-<order_id>`.
8. **Never write a secret to a file in this repo**, not even a test one.
9. **Do not add `kv_namespaces` or cron `triggers` to `wrangler.jsonc`** if a
   hosted deploy might also be used, and pick **one** runner for the sub-daily
   jobs (see `docs/01_ARCHITECTURE.md` section 8).

## 3. Where to change things

| Want to change | Edit |
|---|---|
| Product price, name, images, stock | The admin panel on Vercel (writes Supabase). Then update the snapshot `src/data/products.json` and run the drift check |
| Variants, families, categories, concerns | `src/lib/catalog.ts` (`familyDefs`, `categories`, `concerns`) |
| Ingredient images and one-line benefits | `src/data/ingredients.json` (keyed by product slug) |
| Routine copy (kit PDPs and `/routine`) | `src/data/routine.ts` only |
| Product card markup | `ProductCard` / `VariantSelect` / `optLabel` in `src/components.tsx`; behaviour in `public/static/app.js` (`applyVariant`, the `change` handler for `select[data-vselect]`) |
| Cart behaviour, coupon UI, search | `public/static/app.js` |
| Checkout hand-off, return page, order page | `public/static/checkout.js` and `src/pages/checkout.tsx` |
| Ratings source | `src/lib/ratings.ts` (live) + `src/data/reviews.json` (fallback) |
| Weekly orders | `src/lib/social.ts` (`FLOOR = 47`), SQL `docs/sql/weekly_units_by_sku.sql` |
| Edge API | `src/api.ts` |
| SEO (robots, sitemap, feed) | `src/seo.ts`, `src/env.ts` |
| Routing, redirects, cache headers | `src/index.tsx` |
| Site details, WhatsApp number, address | `src/data/site.json` |
| Analytics | `public/static/analytics.js` (GA4, Meta Pixel, Clarity) |

## 4. Conventions that are not obvious

- **Card variants are a dropdown.** Every card renders one server-side
  `<select class="vdrop" data-vselect>` (a static label when a product has a
  single SKU). Each `<option value=SKU>` is a real catalogue SKU, so the client
  cannot invent a price. `applyVariant` updates `[data-role=price|mrp|off|img|link|add]`.
  Keep option labels short (`optLabel`): they must fit a 2-column phone card.
- **Shop filters** are client-side show/hide by `data-cat`, with
  `history.replaceState('?cat=')`. The server also honours `?cat=` so reload and
  shared links keep the filter; the active chip is scrolled into view (`centerChip`).
- **The header has no scroll JavaScript.** It is plain `position: sticky` with a
  solid background. A scroll-driven collapse once caused a layout-shift feedback
  loop (flashing); do not reintroduce it. The mobile search row sits below the
  header. Since Round 7 the header has **no search icon**; on mobile a hamburger (`data-open="menu"`, left drawer `#menu`, list `MENU` in `src/components.tsx`) sits beside the logo. The category sheet closes via the X or by dragging the top grabber down (`initSheetDrag` in `app.js`).
- **Cart drawer footer** is only Subtotal / You save / Checkout. Coupon, notes and the WhatsApp fallback live in `.cextras` inside the scrolling body (rendered by `render()` in `app.js`). Keep the footer small: it is a conversion surface.
- **Wording:** the basket is called the **cart** everywhere (button, drawer, nav).
- **The cart** stores `{sku, qty}` in `localStorage` under `vyra_cart_v2`.
  Prices are looked up from the catalogue and re-priced by the server at
  checkout.
- **`products.status` is a Postgres column of type `unknown` and every live row
  holds `NULL`.** Any PostgREST comparison on it (`.eq`, `.neq`, `.not`, `.or`)
  fails with `invalid input syntax for type bigint: "active"` and the query
  silently returns **zero rows**. Always `.select("*")` and filter in JS with
  `isInactiveStatus()`. The real column names are `description`,
  `regular_price` and `stock_quantity`.
- **Shiprocket variant ids** are `product_id + 9_000_000_000`. Shiprocket
  requires long unique ids; the offset keeps the two id spaces disjoint and
  lets a variant map straight back to a product row.
- **The Shiprocket catalogue is pulled from our domain.**
  `/api/shiprocket/catalog/products`, `/collections`, `/collection-products` must
  exist on the host registered in the Shiprocket dashboard. When the storefront
  moves to Cloudflare, that URL has to change with it.
- **The legal address** in `src/data/site.json` is the registered one
  (Mandamarri). Marketing copy says Telangana, India.
- **Bump `?v=`** on `style.css` / `app.js` / `checkout.js` in `components.tsx`
  after editing them, or browsers keep the old file.

## 5. The port checklist (Next.js app -> Cloudflare)

The reference implementation is the Next.js application in `Kbs-sol/vyra-herbal`
(branch `prod-ready`), where the app lives under `admin/`. That is where the
Shiprocket, order and WhatsApp code changes go.

| From `Kbs-sol/vyra-herbal` (app under `admin/`) | To (this repo) | Notes |
|---|---|---|
| `admin/src/utils/shiprocketCheckout.ts` | `src/checkout/shiprocket.ts` | Port as-is. HMAC signing, `sanitizeCartLines`, `createCheckoutSession`, `fetchOrderDetails`, `fetchOrderList`, `pushProductWebhook`, `pushCollectionWebhook` |
| `admin/app/api/shiprocket/status` | `GET /api/checkout/status` | Never returns keys |
| `admin/app/api/shiprocket/token` | `POST /api/checkout/token` | Re-prices from Supabase before minting a session |
| `admin/app/api/shiprocket/finalize` | `POST /api/checkout/finalize` | Idempotent; races the webhook |
| `admin/app/api/shiprocket/webhook/order` | `POST /api/webhooks/shiprocket` | Re-fetch the order, never trust the body |
| `admin/app/api/shiprocket/catalog/*` | `GET /api/shiprocket/catalog/*` | **Shiprocket pulls these - the registered URL must move too** |
| `admin/src/utils/shiprocketOrder.ts` (`finalizeShiprocketOrder`) | `src/checkout/orders.ts` | The order write path: `orders`, `order_events`, `stock_movements`, `message_queue` |
| `admin/src/utils/shiprocketRuntime.ts` | `src/checkout/runtime.ts` | The `site_settings` kill switch |
| `admin/src/utils/shiprocketSettings.ts` | `src/checkout/settings.ts` | Config from env, falling back to the admin flag |
| `admin/src/utils/coupons.ts` (`validateCoupon`) | `src/checkout/coupons.ts` | Validate against database prices |
| `admin/src/utils/shiprocketCrypto.ts` | `src/checkout/crypto.ts` | HMAC helper |
| `admin/app/api/orders/info` | `GET /api/orders/info` | Essentials without the email, details with it |
| `admin/app/api/shipping/track` | `GET /api/orders/track` | Proxies the Vercel tracking call, or Vercel exposes it directly |

Things that **stay** on Vercel: the admin panel, `message_queue` sending, the
WhatsApp bot, coupon *management*, stock *management*, courier booking, and the
scheduled jobs.

## 6. Failure behaviour (designed)

| Failure | Result |
|---|---|
| Supabase slow/down (page render) | Ratings fall back to `reviews.json`; weekly count falls back to 47+; pages still 200 (700 ms timeout) |
| Supabase down (checkout) | Checkout refuses cleanly. It never sells at a stale price |
| Shiprocket unreachable | Browsing and cart work; checkout status fails -> WhatsApp ordering fallback with the cart pre-filled |
| Vercel / WABA down | Orders unaffected; notifications wait in `message_queue` and send when Vercel returns |
| Meta API down | Same - the queue retries. No order is lost |
| Cloudflare Function down | Already-paid orders are safe; the order is already in Supabase |

## 7. Historical evidence

`docs/02_SEO_FEED_REPORT.md`, `docs/03_STAGING_TEST_REPORT.md` and
`docs/06_QA_REPORT.md` are dated records of the **pre-cutover** build
(2026-12-14 to 2026-12-17). They describe what was tested then. They are kept
because the QA screenshots and the SEO/behaviour checks are still the evidence
that the *pages* are sound - but they are not a description of the target
architecture, and they must not be read as one.


## 8. Round 6 additions
- Slug aliases: `SLUG_ALIASES` in `src/lib/catalog.ts` (never link to an alias; `canonicalSlug()` first).
- Structured data helpers: `src/lib/schema.ts`; policy numbers in `src/data/site.json` -> `policy`.
- `/llms.txt` is generated by `src/lib/llms.ts`; edit data, not the output.
- Meta: `public/static/analytics.js` (Pixel + relay) and `src/api.ts` `POST /api/capi`. Secret `META_CAPI_TOKEN`; flags `META_TEST_EVENT_CODE`, `META_FASTRR_EVENTS` (default ON: we never send our own InitiateCheckout to Meta because Fastrr does), `META_FASTRR_PURCHASE` (set 1 only if Fastrr also sends Purchase), `META_GRAPH_BASE` (local mock only, needs `ANALYTICS_FORCE=1`). Details: `docs/07_INTEGRATIONS_OPS.md` section 7. Hono route order matters: keep the `api.all('*')` 404 last.
- Boundary: `docs/08_ARCH_BOUNDARY.md`.
