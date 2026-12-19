# Vyra Herbals: Phase 1 Audit and Integration Report

> **Historical record - 2026-12-14, read-only audit.** Its findings were still
> true when it was written and several are still true (stock is never
> decremented; the sub-daily crons are not scheduled). It audits the
> first-generation prod codebase, which has since been rebuilt - the Next.js
> app that runs today lives in the prod fork `Kbs-sol/vyra-herbals`. For
> the current plan read `docs/00_OBJECTIVE.md` and `docs/01_ARCHITECTURE.md`.

Date: 2026-12-14. Method: read-only. Source review of 3 repos, plus public GET/HEAD requests to
production, `vyraa.pages.dev` and the sandbox. **No orders, payments, WhatsApp messages, shipments
or database writes were made. Nothing was pushed to any of your repos.**

Status labels: **Confirmed** (seen in code or live) / **Partial** / **Unverified** (needs a credential,
dashboard or DB I cannot see) / **Broken** / **Action** (needs you).

## 0. What I could and could not inspect

| Area | Access | Result |
|---|---|---|
| Source: `vyraherbals-ux/vyra-herbals` (prod), `Kbs-sol/vyra-herbals` (fork), `Kbs-sol/vyraa` (pages.dev) | cloned read-only | Confirmed |
| Live www.vyraherbals.com (public pages, feed, sitemap, robots) | HTTP GET/HEAD | Confirmed |
| Live vyraa.pages.dev (HTML, CSS, JS, images) | HTTP GET | Confirmed |
| Supabase (schema, RLS policies, row data), Vercel env/plan, Cloudflare dashboard | none | **Unverified** |
| Meta WABA (template approval status, webhook subscription), Easebuzz, iCarry, Shiprocket dashboards | no credentials (correct) | **Unverified** |
| Google Merchant Center / Meta Catalog account settings | none | **Unverified** |

Anything below about runtime behavior of those third parties is inferred from code only.

## 1. Headline findings (most important first)

1. **Inventory is never decremented. (Broken vs requirement.)** `stock_quantity` is only read (cart validation, feed,
   bot). No update, RPC or decrement exists in `app/`, `src/` or `admin/`. The feed treats NULL stock as in-stock.
2. **Payment reconciliation crons are not scheduled. (Broken vs docs.)** Deployed `vercel.json` has only two daily crons
   (`scheduled-communications`, `clean-old-logs`). `reconcile-payments`, `shiprocket-pending`, `process-message-queue`
   and `retry-failed-messages` are not scheduled anywhere. `docs/WHATSAPP_GO_LIVE.md` says the project is on Vercel Hobby
   (once-a-day limit). `SYSTEM_LITERACY.md` mentions `icarry-sync` and `whatsapp-retention` crons that do not exist.
   Effect: a customer who pays in a UPI app and never returns to the site depends on a client-side `localStorage`
   reconciler. The server-side safety net is documented but not running.
3. **No Easebuzz server-to-server webhook. (Partial.)** Only the browser redirects `surl`/`furl` exist
   (`/api/payment/success|failure`). Hash verification plus a fallback call to Easebuzz's retrieve API is good, but there is no
   independent webhook, no expiry handling, and no refund API use.
4. **WhatsApp success/tracking message does not match your spec. (Broken vs requirement.)**
   - The `order_placed` template sends `tracking_id` as a URL-button parameter, and falls back to the literal string `"Pending"`
     when no AWB exists. That produces a dead or fabricated link.
   - `SHIPMENT_CREATED` fires only inside the create-shipment call and only if an AWB is returned then. iCarry often parks the order
     (`save_only`, "Unassigned"). When an AWB is assigned later, nothing sends the separate tracking message.
   - iCarry does not push status. The only sync is a manual admin button (`/api/admin/orders/sync-status`).
5. **WhatsApp COD button bypasses fulfilment. (Broken vs requirement.)** `handleCodCheckout` sets `status='placed'` and clears the
   cart. It does not call `syncOrderShipment`, send notifications, or record stock. Your chat export ends on this button
   ("Pay on Delivery"). Your spec says WhatsApp = Easebuzz only.
6. **Race windows on duplicates. (Partial.)** Shiprocket orders are protected by a unique index on `txn_id` (`SR-...`) and
   catch the unique violation. Easebuzz/WhatsApp orders have no unique constraint. `surl`, `reconcile` and the cron can run
   concurrently. `syncOrderShipment` does read-then-write with no lock, so a duplicate iCarry shipment or double coupon-usage row
   is possible. WhatsApp message dedupe (`dedupe_key`) does protect against duplicate messages. Order IDs are `Date.now()` ms.
7. **Unauthenticated order read. (Security, medium/high.)** `GET /api/payment/whatsapp?order_id=` returns items and
   `shipping_address` with no auth, keyed only by a millisecond-timestamp id. Rate limiting is an in-memory `Map`, which does not
   work across serverless instances. I probed only a nonexistent id (404). Recommend a signed, unguessable pay-token.
8. **`order_sessions` RLS needs a live check. (Unverified.)** `DATABASE_FIX_PRODUCTION.sql` creates "Anyone can read/create order
   sessions". The later RLS migration drops only a policy named "Public order_sessions access". If both ran, the permissive
   policies may still exist. The table holds shipping PII. Check:
   `select policyname, cmd from pg_policies where tablename='order_sessions';`
9. **Admin and backend are one codebase, not two deployments. (Partial.)** Root Next.js app = storefront + payments + WABA webhook
   + crons. `/admin` is a second Next app (port 3001, own `package.json`, copied `src/`, no `vercel.json`). Both hit the same
   Supabase. There is no evidence in the repos of a separate deployed "WABA/Admin" service. The copied `src/` will drift.
10. **The pages.dev storefront has no working backend or checkout. (Confirmed.)** It is a static Hono prototype (`noindex`,
    JSON catalog, cart in `localStorage`). Its `checkoutUrl` is empty, so checkout falls back to a WhatsApp hand-off. The Fastrr
    hook in `app.js` calls `window.Fastrr.openCheckout`, which is not the API production uses
    (`HeadlessCheckout` / `shiprocketCheckoutCustomHandler`).
11. **Live pages.dev is branch `review-version`, not `main`. (Confirmed.)** Byte-identical CSS and JS to `origin/review-version`
    (`db81d16`). `main` (`39ad8d0`) has a different hero and uses Fraunces/Inter. Use `review-version` as the UI source of truth.
12. **No catalog push exists. (Confirmed.)** There is no Google Merchant API or Meta Catalog batch call in the repo. Merchant
    Center and Meta presumably *pull* `/feed.xml` (29 items, all `https://www.vyraherbals.com`). The only push is to Shiprocket's
    catalogue (`shiprocketCatalogSync.ts`).
13. **Hygiene. (Low.)** No live secrets found by pattern scan (examples are placeholders). Two debug scripts hold a Supabase
    **anon** JWT (role `anon`, harmless but should be removed). The prod repo is 2 commits ahead of the fork.

## 2. As-is application and deployment map

```
Customer browser
  |-- www.vyraherbals.com --> Cloudflare (proxy, server: cloudflare) --> Vercel (bom1) Next.js 15 app  [Confirmed from headers]
  |       apex vyraherbals.com --307--> www                                  |
  |                                                                          |-- Supabase (Postgres + Storage)  [shared by everything]
  |-- vyraa.pages.dev  (Hono prototype, static JSON, noindex)  -- no backend --|
Vercel app routes: storefront pages, /api/cart|coupon|products, /api/payment/* (Easebuzz + COD),
   /api/shiprocket/* (token, webhook, finalize, catalog), /api/webhooks/whatsapp (Meta),
   /api/cron/*, feed.xml, sitemap.ts, robots.ts, llms.txt
/admin app (separate Next app, port 3001): orders, products, coupons, WhatsApp inbox, Shiprocket settings, test-lab
External: Shiprocket Fastrr (checkout) | Easebuzz (WhatsApp + fallback web payments) | iCarry (shipping, direct API)
          Meta Cloud API (WhatsApp) | Meta CAPI + GA4 MP (analytics) | Message Central (OTP)
```

Cloudflare: Confirmed in front of Vercel. I found **no Cloudflare Worker or Page serving XML**. `feed.xml`, `sitemap.xml`,
`sitemap-video.xml`, `llms.txt`, `ai.txt` are all Next routes on Vercel. Whether any Cloudflare Worker routes exist is
**Unverified / Action** (dashboard check).

## 3. Flows as implemented

### 3a. Website (Shiprocket FastR), Confirmed in code
`CheckoutEntry` -> `/api/shiprocket/status` -> load Fastrr script -> `POST /api/shiprocket/token`
(re-prices from DB, re-validates coupon, stores `order_sessions SR-<id>` with user/coupon/scope) -> Fastrr modal ->
(a) Shiprocket webhook `/api/shiprocket/webhook/order` and (b) buyer redirect `/shiprocket/return` -> `/api/shiprocket/finalize`.
Both call `finalizeShiprocketOrder`:
- **Trust model is sound:** the order id is a hint only; the order is re-fetched from Shiprocket's authenticated API. Prices come
  from our `products` table. Idempotent on `txn_id = SR-<id>` with a unique index.
- Side effects: coupon usage, cart clear, WhatsApp `ORDER_PLACED` / `PAYMENT_CONFIRMED`, iCarry shipment (25 s ceiling), Meta CAPI.
- Failsafe `shiprocket-pending` cron exists but is **not scheduled** (finding 2).
- **Relationship to iCarry:** Shiprocket does *not* forward to iCarry. Our backend calls iCarry itself after finalize. Confirmed.
- Not found: stock decrement (finding 1).

### 3b. WhatsApp (reconstructed from your chat export and code)
1. `hello` -> list of categories -> "Hair Oil" -> product list -> product card, cart (1 unit).
2. `Checkout` -> `handleCheckout` creates a **draft order** (`status=pending`, `source=whatsapp`) from `whatsapp_cart_items`.
3. Address prompt. The first attempt was rejected for lacking a pincode and street. The second was confirmed.
   Optional alternate phone (Skip).
4. Bot sends the link `https://www.vyraherbals.com/checkout/pay?order_id=<ms-timestamp>&source=whatsapp`.
   The Easebuzz session is **not** created at that time. It is created when the customer opens the page and taps Pay
   (`POST /api/payment/whatsapp`), which re-prices from DB, creates `transactions` + `order_sessions`, and calls
   Easebuzz `initiateLink`.
5. `I've Paid` -> `handlePaymentCheck` reads `orders.status`. It correctly never trusts the tap ("We haven't received your payment").
   In the export the tester had not paid, so this is expected.
6. After payment: Easebuzz `surl` -> hash verify (or retrieve-API fallback) -> `finalizeOrderFromSession` flips the same draft
   order to `placed` -> iCarry -> `ORDER_PLACED` + `PAYMENT_CONFIRMED` templates.
7. **Verified server-side, not by redirect:** Confirmed.

Gaps vs your spec: findings 1, 3, 4, 5, 6, 7.
Note: the export shows the "paid" confirmation text from the bot only when status is placed. The *template* success message is
queued from finalize, not from the bot.

## 4. Integration reports

### Shiprocket FastR: Mostly confirmed
Good: server-side verification, idempotency, admin kill-switch (`/admin/shiprocket`), encrypted credential store, fallback
to native checkout. Gaps: cron not scheduled; no stock decrement; the webhook has only an *optional* shared-secret header.
Storefront-independence work needed (see section 7): CORS, redirect-URL allow-list, domain whitelisting in Shiprocket.

### Easebuzz: Partial
Confirmed: SHA-512 request hash, callback reverse-hash verification with constant-time compare, retrieve API v2.1 fallback,
test/prod switch via `EASEBUZZ_ENV` (defaults to **test** if unset). Missing: server webhook, expiry/cancel state beyond
`failed`, refunds, unique constraint for idempotency. Test vs live key separation is documented only by env.

### iCarry: Partial
Direct API (`api_login`, `api_get_estimate`, `api_add_shipment_surface`, `api_track_shipment`). Auto-picks the cheapest courier
(`ICARRY_BOOK_ON_CREATE != "false"`), else `save_only` (Unassigned). Tracking link in code is built from the AWB:
`https://www.icarry.in/track-shipment?awb=<awb>`. Whether that URL resolves for real AWBs is **Unverified**. Duplicate guard is
`shipment_id` check without a lock. No status push, no cron (finding 4).

### Meta WABA: Partial / Unverified
HMAC (`x-hub-signature-256`) verification and GET handshake are implemented. `WHATSAPP_ENABLED` is a master kill-switch.
Inbound **logging** is idempotent by message id, but **bot processing is not**, so a Meta retry re-runs handlers
(e.g. add-to-cart twice). Phone-number ID, WABA ID, token validity, webhook subscription and test/live number: Unverified.

### Templates (names from `config/templates.ts`; approval status all **Unverified / Action**)
`order_placed` (3 body params + URL button), `payment_confirmed`, `shipment_created`, `in_transit`, `shipment_picked`,
`out_for_delivery`, `delivered`, `delivery_failed`, `refund_initiated`, `welcome_promo_2hr` + feedback/reorder templates in
the daily cron. Only `delivered` is sent by default; the intermediate ones need their env vars set.
A **new** template is needed for "tracking available" that carries a real URL, and `order_placed` should lose its tracking button.

### Webhook inventory
| Endpoint | From | Auth | Idempotent |
|---|---|---|---|
| `/api/webhooks/whatsapp` GET/POST | Meta | verify token / HMAC | logging yes, bot no |
| `/api/shiprocket/webhook/order` | Shiprocket | optional `x-webhook-token`, plus re-fetch | yes (`SR-` unique) |
| `/api/payment/success`, `/failure` | Easebuzz (browser POST) | reverse hash, else retrieve API | partial |
| `/api/shiprocket/finalize` | buyer browser | order id, re-fetch | yes |
| Easebuzz server webhook, iCarry webhook | n/a | **do not exist** | n/a |

### Cron inventory
| Job | Documented | Actually scheduled (`vercel.json`) | Notes |
|---|---|---|---|
| `scheduled-communications` | daily | `0 10 * * *` (Vercel cron = UTC, 15:30 IST) | sends marketing/feedback WhatsApp templates to real users; needs staging guard |
| `clean-old-logs` | daily | `0 2 * * *` UTC | |
| `reconcile-payments` | every 10/15 min | **no** | `CRON_SECRET` Bearer auth |
| `shiprocket-pending` | "see vercel.cron.json" | **no** (absent from both files) | |
| `process-message-queue`, `retry-failed-messages` | every 1 / 5 min | **no** (only in the `vercel.cron.json` note) | failed sends stay unsent |
| `icarry-sync`, `whatsapp-retention` | in docs | **route does not exist** | |

Per-job retry/lock/alert/timeout details are not implemented beyond `maxDuration=60` and the `CRON_SECRET` check.
No alerting exists anywhere.

### Catalog / Merchant / Meta
Pull feed only (finding 12). `/feed.xml` returns 29 items, `x-robots-tag: index, follow`, all `www` URLs,
Supabase-hosted image URLs. Product handles match the pages.dev catalog 29/29, so URLs map 1:1.
Meta CAPI/Pixel `content_ids` use `product.handle`, matching feed `g:id`. Good.

### SEO / Cloudflare
- Live `robots.txt` is the custom one from `app/robots.ts` (so Cloudflare Managed robots appears off). Confirmed.
- Live `sitemap.xml`: 57 URLs, all `https://www.vyraherbals.com`, header `x-robots-tag: noindex`
  (harmless for a sitemap, but deliberate and odd).
- Apex -> www is a **307** (temporary). `SYSTEM_LITERACY.md` still says apex is canonical. Docs are stale vs your decision of www.
- `SITE_URL` comes from `NEXT_PUBLIC_SITE_ORIGIN`, else `NEXT_PUBLIC_APP_URL`, else `www`. A Preview deployment with those vars copied
  from production would emit production URLs and an indexable robots file. There is no `VERCEL_ENV` guard. Vercel adds its own
  noindex on preview URLs, but that should not be the only protection.
  The "sandbox sitemap lists production URLs" behavior is explained by this same default.
- pages.dev is `noindex` and has no sitemap or feed (404). It must not be treated as a catalog source.

## 5. Storefront UI audit (pages.dev `review-version`)

| Requirement | Finding |
|---|---|
| Category rail with images + names | **Already present live**: 6 round 52 px avatars (product images) + names, horizontal rail. The `main` branch differs. |
| Two actual hero images | `/static/img/ba/hero-ba-1.jpeg` ("Before") and `hero-ba-2.jpeg` ("After (8 weeks)"), 203 KB + 203 KB, both `loading=eager`, 460x460, no `srcset`/WebP, no preload. Both exist only on the `review-version` branch. |
| Before/after in hero | **Already integrated** (`proof-combo-unit`: B/A pair + combo kit offer + Add to bag). A separate B/A gallery section remains lower on the page. Nothing to delete. |
| Font | Headings use `--serif: Newsreader` (22 rules: titles, prices, card titles). Body is Archivo. The decorative feel comes from the serif on **prices and headings**. |
| Perf opportunities | Convert hero JPEGs to responsive WebP/AVIF with `srcset`, preload only the LCP image, explicit sizes, `fetchpriority`, font `display=swap` + preload, drop italic Newsreader axis. |

No redesign is needed. The work is: a font token swap, hero image optimization, and wiring the backend.

## 6. Environment variable checklist (names only; values never read)

Per environment (local / preview / prod) these must be **different or explicitly confirmed**:
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `EASEBUZZ_KEY/SALT/ENV`, `SHIPROCKET_CHECKOUT_API_KEY/SECRET`,
`SHIPROCKET_ENCRYPTION_KEY`, `SHIPROCKET_WEBHOOK_TOKEN`, `ICARRY_USERNAME/KEY/PICKUP_ADDRESS_ID/BOOK_ON_CREATE`,
`WHATSAPP_ACCESS_TOKEN/PHONE_NUMBER_ID/BUSINESS_ACCOUNT_ID/VERIFY_TOKEN/APP_SECRET/ENABLED`, `JWT_SECRET`, `ADMIN_*`,
`CRON_SECRET`, `META_CAPI_ACCESS_TOKEN`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_APP_URL`.
**There is only one Supabase project in evidence.** A "staging" that shares it can create real orders, decrement real stock
and book real iCarry shipments. A staging Supabase project is **Action**.

## 7. Target architecture and proposed plan (not started)

**Principle: one authoritative backend = the existing Next.js + Supabase app. Do not rewrite it.** Add a thin, versioned
"commerce API" surface to it and make the storefront a client.

Phase A: safe, no live side effects (can start immediately, in `/home/user/webapp`)
1. Rebuild the storefront from `review-version`. Swap the serif font tokens for a sans. Optimize the two hero images. Add `/healthz`.
2. Add staging guards: `noindex` + no feed/sitemap when `VERCEL_ENV != production`; storefront `robots`.

Phase B: backend fixes (on a branch, tests, **staging Supabase only**)
1. Atomic stock decrement in a Postgres function called once from finalize, idempotent per order (`stock_movements` ledger with unique `(order_id, product_id)`).
2. Unique constraint on `orders.txn_id` for all sources, plus an advisory lock around iCarry booking.
3. `order_events` table: every state transition logged. Add `payment_failed`, `fulfillment_failed`, `reconciliation_required`.
4. Easebuzz server webhook + `payment_expired`, schedule reconcile.
5. Tracking notification: remove the dead "Pending" button; new `tracking_available` template (real URL only); trigger when
   AWB/status first appears (poll via scheduled sync).
6. WhatsApp: remove or flag-gate the COD button; pay-token instead of raw `order_id`; dedupe bot processing by message id.
7. CORS allow-list and redirect-URL allow-list on `/api/shiprocket/token`, `/status`, `/finalize` and cart/coupon APIs, so a separate
   storefront origin works. Product IDs: the pages.dev catalog uses its own `id` field. Verify it equals DB `products.id`
   (**Unverified**) or map by handle.

Phase C: scheduling off Vercel Hobby
Free options: GitHub Actions cron (5 min min) or Supabase `pg_cron` + `pg_net`, each calling the existing `CRON_SECRET` routes.
Or upgrade Vercel to Pro. Add a failed-job table and an admin retry view.

Phase D: cutover (yours). Routing decision needed (see Q1). Rollback = keep current Vercel storefront live; revert DNS/Worker
route; all backend changes are additive and feature-flagged.

## 8. Decisions and credentials I need from you

- **Q1. Where does the standalone storefront live?** (a) `www.vyraherbals.com` with a Cloudflare Worker sending `/api`, `/checkout/pay`,
  `/order-placed`, `/shiprocket/return`, `/admin` etc. to Vercel and storefront paths to Pages; (b) a subdomain such as `shop.`;
  (c) stay on pages.dev until you cut over. Option (a) changes production routing, so I will not touch it without your go-ahead.
- **Q2. Vercel plan (Hobby vs Pro)** and whether to use GitHub Actions / Supabase pg_cron for schedules.
- **Q3. A staging Supabase project** (and ideally an Easebuzz test key, Shiprocket staging, a Meta test number) so I can run real
  end-to-end tests without touching production.
- **Q4. WhatsApp COD:** remove it, or keep it and fully wire it to fulfilment?
- **Q5. Push access:** may I push branches (never `main`) to `Kbs-sol/vyra-herbals`? Until you say yes I keep changes local.
- **Q6. In Supabase, please run** the `pg_policies` query in finding 8 and tell me the result.
- **Q7. Cloudflare:** list any Workers / routes / Page Rules on the zone (I could not see them).
- **Q8. Meta:** screenshot or export of template approval status for the template names in section 4.

## 9. Status matrix

| Item | Status |
|---|---|
| FastR token -> webhook/return -> finalize, idempotent, server-verified | Confirmed (code) |
| FastR works end to end in production | Unverified (no live order, by design) |
| Easebuzz hash verification, retrieve-API fallback | Confirmed (code) |
| Easebuzz webhook / expiry / refund | Broken (missing) |
| WhatsApp bot flow up to payment link (matches chat export) | Confirmed |
| WABA templates approved, token valid, webhook subscribed | Unverified / Action |
| iCarry booking with duplicate guard | Partial |
| Real tracking message after AWB appears | Broken (missing) |
| Inventory decrement | Broken (missing) |
| Payment/Shiprocket reconciliation crons running | Broken (not scheduled) |
| Admin auth (JWT cookie + middleware, 40/45 routes self-guard) | Confirmed |
| Admin as separately deployed service | Partial (same codebase, no evidence of a second deployment) |
| Merchant Center / Meta Catalog pull feed | Confirmed (feed live); account-side settings Unverified |
| Merchant/Meta API push | Not present |
| Cloudflare XML Workers | Not found; Unverified |
| Staging cannot index or publish production data | Partial (relies on Vercel default) |
| pages.dev UI parity, hero images, category rail, B/A in hero | Confirmed present on `review-version` |
| Font replacement, hero optimization | Not started |
| Production-ready | **No.** Findings 1 to 8 must be fixed and tested on staging first. |
