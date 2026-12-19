# 01 - Architecture

Verified against the live systems on **2026-12-19**. Labels used throughout:

| Label | Meaning |
|---|---|
| **Live** | Checked today against the running system or the running code |
| **Target** | Decided and documented, not built yet |
| **Blocked** | Cannot proceed without a credential, a dashboard or a decision |
| **Broken** | Known to be wrong |

Read `docs/00_OBJECTIVE.md` first. This document describes how that objective is
mechanically achieved.

---

## 1. Where we are today (Live)

Checked 2026-12-19. This is not what the earlier documents described.

| Host | What actually serves it | Status |
|---|---|---|
| `www.vyraherbals.com` | The **Next.js app** from the prod fork `Kbs-sol/vyra-herbals`. Banners, content pages, Shiprocket Fastrr checkout, WhatsApp ordering, its own `/api/*` routes on the same host. | **Live.** Checkout is on: `GET /api/shiprocket/status` returns `{"enabled":true,"environment":"production"}` |
| `admin.vyraherbals.com` | **Nothing.** No A, AAAA or CNAME record exists. | **Not deployed.** Every document in this repo used to describe it as if it were running |
| `prod-ready-storefront.vyraa.pages.dev` | **This repo**, deployed, `APP_ENV=staging`. `GET /api/health` returns `{"ok":true,"env":"staging","ratings":"static","weekly":"floor","products":29}`. `robots.txt` is `Disallow: /`; `sitemap.xml` is 404. | **Live as a preview.** Staging safety confirmed working |
| `vyraherbals.com` (apex) | Redirects to `www`. | Live |

### The repositories

| Repo | Visibility | What it is |
|---|---|---|
| `Kbs-sol/vyraa` | public | **This repo.** The Cloudflare Pages storefront, and the target for `www.vyraherbals.com`. `prod-ready-storefront` is the deploy branch |
| `Kbs-sol/vyra-herbal` | private | **The Vercel codebase.** The Next.js admin panel, the WABA bot and the commerce API, under `admin/`. Branch `prod-ready` is the one the earlier audits covered. This is where Shiprocket, order and WhatsApp code changes go |
| `Kbs-sol/vyra-herbals` | private | **The fork of the actual prod website**, upstream `vyraherbals-ux/vyra-herbals`. The Next.js storefront that `www.vyraherbals.com` runs today |

Only `vyraa` is public, so the other two answer 404 to anonymous callers - GitHub hides private repositories that way.

> **One repo per job.** The storefront lives in `Kbs-sol/vyra-herbals`; the admin panel, the WABA and the commerce API live in `Kbs-sol/vyra-herbal`.

**Consequence:** the cutover has not happened. The site customers use is the
Next.js app. This repo is a finished, hardened *replacement* for the front of
house, waiting for the commerce path to move onto Cloudflare.

### What the Next.js app already does that must not be lost

These are working today and are the reference implementation for the port:

- Shiprocket Fastrr checkout, fully wired (session, redirect, webhook, order
  finalisation, catalogue sync).
- Catalogue pull endpoints that Shiprocket itself fetches from our domain.
- WhatsApp Business API bot, message queue, automation engine, admin panel.
- Coupon validation, order history, tracking, order status machine.

The port target is the Next.js application in `Kbs-sol/vyra-herbal` (branch
`prod-ready`, where the app lives under `admin/`). That repo is where the Shiprocket,
order and WhatsApp code lives, and where it changes.

---

## 2. Where we are going (Target)

```
                        Customers
              +-------------+--------------+
              |                            |
       ads / Google / link            WhatsApp replies
              v                            |
   +------------------------------------+   |
   |   CLOUDFLARE PAGES  www.vyraherbals.com   |
   |   Hono storefront + Pages Functions |   |
   |                                    |   |
   |  pages: / /shop /product/:slug ... |   |
   |  /api/*      read + checkout       |   |
   |  /webhooks/* order confirmation     |   |
   +--------+----------------+-----------+   |
            |                |               |
   Supabase anon (read)   Supabase service |   |
   prices, reviews        role (write)     |   |
            |                |               |
            v                v               |
   +------------------------------------------------+
   |  SUPABASE - single source of truth               |
   |  products, orders, coupons, reviews,             |
   |  stock_movements, order_events, message_queue    |
   +------------------+-----------------+--------------+
                      |                 |
        Shiprocket    |                 |  read the queue
        checkout API  |                 v
        (HMAC-signed) |        +-------------------+
              |       |        | VERCEL            |
              v       |        | admin.vyraherbals.com
   +--------------------+      | WABA + admin panel |
   | SHIPROCKET          |     | cron workers       |
   | hosted checkout     |     +-------------------+
   | (Fastrr)            |
   +--------+-----------+
            |
            | order paid
            v
   redirect -> /order-placed/:id  (buyer sees success)

   WABA messages: Cloudflare writes "what happened" to Supabase.
   Vercel reads the queue and sends the WhatsApp message.
```

### Ownership, final form

| Concern | Cloudflare Pages | Supabase | Vercel |
|---|---|---|---|
| Pages, SEO, feeds, JSON-LD | **owns** | - | - |
| Catalogue display, cart, variant picking | **owns** | prices of record | - |
| Live price read + cart validation | **owns** (`/api/catalog`, `/api/cart/validate`) | **owns the data** | - |
| Shiprocket session, order finalisation, webhook | **owns** (`/api/checkout/*`, `/api/webhooks/shiprocket`) | writes the order | - |
| Stock ledger, order state | - | **owns** | - |
| Coupons, pricing rules, re-pricing | display only | **owns** | - |
| Courier booking, AWB, tracking | shows tracking data | stores AWB | **owns** |
| Admin UI | - | - | **owns** |
| WhatsApp bot, queue, templates | writes to `message_queue` only | **owns the queue** | **owns the sending** |

**Vercel is not in the shopper's path.** It never serves a product page, a cart
or a payment. Its only jobs are the admin console and talking to Meta.

---

## 3. The customer path, end to end

### Step 1-2: arrive and understand

`GET /` and every other page are server-rendered by the Hono app in
`src/index.tsx` and served from the Cloudflare CDN cache
(`Cache-Control: public, max-age=60, s-maxage=600, stale-while-revalidate=86400`).
The renderer reads the catalogue from Supabase (see section 4).

### Step 3: choose

- Variants are chosen from a `<select data-vselect>` dropdown on every card;
  each option is a real catalogue SKU. The client (`public/static/app.js`) can
  only switch between those SKUs, so it cannot invent a price.
- The cart is `{sku, qty}` in `localStorage` under `vyra_cart_v2`. The browser
  never stores a price as truth.
- `POST /api/cart/validate` re-reads every line from Supabase and returns
  server-priced lines, subtotal, savings and rejected lines.

### Step 4: pay (Shiprocket Fastrr)

```
browser                Cloudflare Function            Shiprocket         Supabase
   |                          |                           |                |
   |-- GET /api/checkout/status -->|                    |                |
   |   (cached 20s; never returns keys)                   |                |
   |<-- {enabled, scriptUrl} --|                          |                |
   |                          |                           |                |
   |-- POST /api/checkout/token {items:[{id,quantity}], couponCode} -->|
   |                          | 1. clamp + dedupe cart (max 30 lines, qty 10)
   |                          | 2. read prices FROM SUPABASE, reject inactive rows
   |                          | 3. validate coupon against DB prices
   |                          | 4. sign body: X-Api-HMAC-SHA256 = b64(HMAC-SHA256(secret, body))
   |                          | 5. POST {base}/api/v1/access-token/checkout ---->|
   |                          |<-- {token, order_id} ----------------------------|
   |<-- {token} -------------|                           |                |
   |  window.HeadlessCheckout.addToCart(event, token, {fallbackUrl})        |
   |                          |                           |                |
   |                     (buyer pays in the hosted Fastrr UI: address, UPI/card/COD)
   |                          |                           |                |
   |                          |<== POST /api/webhooks/shiprocket (order_id only) |
   |                          |  re-fetch order from Shiprocket's authenticated
   |                          |  Order Details API - the webhook body is never trusted
   |                          |---- write orders row (txn_id = SR-<order_id>) -->|
   |                          |---- write order_events, stock_movements ------->|
   |                          |---- enqueue message_queue (order placed) ------->|
   |                          |                           |                |
   |<-- redirect /shiprocket/return?oid=..&ost=SUCCESS    |                |
   |-- POST /api/checkout/finalize {oid} ----------------->|                |
   |   (idempotent; races the webhook; either one wins)   |                |
   |<-- {order_id, email} --|                           |                |
   |  -> GET /order-placed/:id                             |                |
```

**Failure path.** If `/api/checkout/status` fails, says disabled, or the
Shiprocket token cannot be minted, `public/static/checkout.js` falls back to
WhatsApp ordering with the cart contents pre-filled. The buyer is never shown a
dead checkout button.

### Step 5: confirm

`/order-placed/:id` shows the order id, a delivery window (7-12 working days,
Mon-Sat), a track link and a WhatsApp support link. Order details come from
`GET /api/orders/info`, which returns the essentials only unless the buyer also
supplies the email on the order.

The WhatsApp "order placed" message is produced by the **queue**, not by the
request that created the order: the Cloudflare function inserts a row into
`message_queue`, and the Vercel worker sends it (section 8).

---

## 4. Where prices come from

The price authority chain, in order. Each step is allowed to overrule the one
before it, and only in the direction of truth.

```
 1. SUPABASE  products.price / products.regular_price   <- the source of truth
        |
        +--> displayed on cards, PDP, cart summary       (edge-cached, 5-30 min)
        |
        +--> re-read at checkout before a session is minted
        |
        +--> pushed to Shiprocket's catalogue (Shiprocket pulls it from us)
        |
        +--> the price Shiprocket charges
        |
        +--> the price written onto the order row
```

**Rules**

- The browser never sends a price. It sends `{id, quantity}` only.
- The Cloudflare function re-reads prices from Supabase and rejects lines whose
  product is missing or inactive before it talks to Shiprocket.
- A coupon is validated against **database** prices, and becomes Shiprocket's
  fixed cart discount. The client never supplies an amount.
- Shiprocket's order, fetched back from its Order Details API, is the
  authoritative record of what was charged. If it disagrees with Supabase, the
  discrepancy is logged - never silently absorbed.
- The build-time snapshot (`src/data/products.json`) stays as a **fallback and
  as the deploy-time drift baseline**, not as the source of displayed prices.
  `node scripts/catalog-drift.mjs` compares the snapshot with Supabase and must
  report zero drift before a deploy.

---

## 5. Supabase: the data this site depends on

| Table | Used for | Who writes it |
|---|---|---|
| `products` | catalogue, prices (`price`, `regular_price`), stock (`stock_quantity`), `sku`, `handle`, `images` | Admin panel (Vercel) |
| `orders` | the order of record. `txn_id = 'SR-<shiprocket_order_id>'` is the **unique idempotency key**. Items are stored as a JSONB array on the row | Cloudflare Function |
| `order_sessions` | links a Shiprocket session to a user, a coupon and a scope (`cart` / `direct`) | Cloudflare Function |
| `order_events` | audit trail of every state change | Cloudflare Function |
| `stock_movements` | stock ledger | Cloudflare Function (see the warning below) |
| `coupons` | coupon rules and usage limits | Admin panel |
| `reviews` | ratings and review counts. Public read is `status = 1` | Admin panel / customers |
| `message_queue` | outbound WhatsApp messages, with retry state | Cloudflare Function (enqueue) / Vercel (send) |
| `site_settings` | admin kill switches (for example "Shiprocket off") | Admin panel |

### Two gotchas that will bite anyone who writes a new query

1. **`products.status` is a Postgres column of type `unknown` and every live row
   holds `NULL`.** Any PostgREST comparison on it (`.eq`, `.neq`, `.not`, `.or`)
   fails with `invalid input syntax for type bigint: "active"` and the query
   silently returns **zero rows**. Always `.select('*')` and filter in JS with
   `isInactiveStatus()`. This is not a style preference - it is the difference
   between a working page and an empty one.
2. **The real column names are `description`, `regular_price` and
   `stock_quantity`** - not `short_description`, `compare_at_price` or `stock`.

### Known gap

**Stock is never decremented.** `stock_quantity` is read (by the catalogue
mapper, the feed and the bot) but no code path updates it; the catalogue push
advertises `quantity: 100` whenever stock is `NULL`. This has been true in the
Next.js app and is inherited, not introduced. It is listed as a **Broken** item
in `docs/05_STATUS_LISTS.md` and is a launch blocker for the target
architecture, because a store that sells what it does not have will be
refunded.

---

## 6. The Cloudflare boundary

The old rule in this repo was "the storefront holds no secrets". That rule was
correct for a storefront that only rendered pages. **It changes** for the target
architecture, and the new rule is precise:

| May be stored in Cloudflare Pages **secrets** (server-side, never sent to the browser) | May be stored in Cloudflare Pages **vars** (public, safe) | Must **never** be in this repo |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `APP_ENV` | Any secret value |
| `SHIPROCKET_CHECKOUT_API_KEY` | `SITE_ORIGIN` | |
| `SHIPROCKET_CHECKOUT_API_SECRET` | `BACKEND_ORIGIN` (Vercel, for admin/WABA calls) | |
| `SHIPROCKET_WEBHOOK_TOKEN` (optional) | `SUPABASE_URL` | |
| | `SUPABASE_ANON_KEY` | |

- Secrets live in the Cloudflare Pages dashboard (or `wrangler pages secret put`),
  per environment. They are injected into the Functions runtime and are not part
  of the build.
- The `SUPABASE_SERVICE_ROLE_KEY` bypasses Row Level Security. **Every query
  written with it must filter explicitly.** The alternative - shipping the
  service role to a Vercel middle layer - is exactly what this architecture
  removes.
- `SUPABASE_ANON_KEY` is public by design and is only ever used for reads that
  RLS already permits.
- The Next.js app's kill switch (an admin flag in `site_settings`) is kept:
  it can turn Shiprocket off without a redeploy.

---

## 7. The Shiprocket contract

Taken from the working implementation in `Kbs-sol/vyra-herbal`
(`src/utils/shiprocketCheckout.ts`). Port it exactly; do not re-derive it.

| Item | Value |
|---|---|
| Production API base | `https://checkout-api.shiprocket.com` |
| Staging API base | `https://fastrr-api-dev.pickrr.com` |
| Checkout UI script | `https://checkout-ui.shiprocket.com/assets/js/channels/custom.js` |
| Checkout UI stylesheet | `https://checkout-ui.shiprocket.com/assets/styles/shopify.css` |
| Staging UI | `https://customcheckoutfastrr.netlify.app/assets/js/channels/custom.js` (+ `styles/shopify.css`) |
| Create session | `POST {base}/api/v1/access-token/checkout` |
| Order details (authoritative) | `POST {base}/api/v1/custom-platform-order/details` - body `{order_id, timestamp}` |
| Order list (failsafe job) | `POST {base}/api/v1/custom-platform-order/details/list` |
| Catalogue push (after a price change) | `POST {base}/wh/v1/custom/product`, `POST {base}/wh/v1/custom/collection` |
| Auth headers | `X-Api-Key: <key>`, `X-Api-HMAC-SHA256: base64(HMAC-SHA256(secret, exact_body))` |
| Variant id | `product_id + 9_000_000_000` (Shiprocket wants long unique ids) |
| Request timeout | 8s (10s for the order-details calls) |

**Shipping the catalogue.** Shiprocket *pulls* the catalogue from our domain:
`GET /api/shiprocket/catalog/products`, `/collections`, `/collection-products`.
Those three routes must exist on whichever host is registered with Shiprocket.
**When the storefront moves to Cloudflare, the catalogue URL registered in the
Shiprocket dashboard has to change to the new host**, or checkout will show an
empty cart. This is a cutover step, not a code change.

**The webhook has no documented signature.** Shiprocket states that webhooks may
be delivered more than once and describes no signature. So the rule is:

> The webhook body is a hint, never a fact. Read the order id from it, then
> re-fetch the order from Shiprocket's authenticated Order Details API and
> build the order from *that*.

A forged webhook can therefore never create or alter an order - at worst it
costs one lookup. An optional shared secret in the `x-webhook-token` header
stops strangers from spending those lookups. Idempotency comes from the unique
`orders.txn_id = 'SR-<order_id>'`.

---

## 8. WABA and admin on Vercel

Vercel keeps two jobs, and only these two:

1. **Admin panel** - products, coupons, orders, stock, Shiprocket connection
   test, WhatsApp templates.
2. **WABA** - the WhatsApp bot, the message queue and the automation engine.

### The notification pattern (as requested)

```
something happens on the website
   -> Cloudflare writes a row into message_queue (status 'pending')
   -> Vercel's worker reads the queue and sends the WhatsApp message
   -> the row is marked sent / failed_retry with next_retry_at
```

The website **never calls the Meta API and never holds a Meta token.** It only
records what happened. Vercel decides when to speak and speaks. This keeps the
shopper's path free of Meta outages, and it means WhatsApp send failures can
never lose an order - only delay a message.

### The cron problem, stated honestly

`vercel.json` in the legacy repo schedules exactly two crons:

| Cron | Schedule | Runs today |
|---|---|---|
| `scheduled-communications` | `0 10 * * *` | Yes |
| `clean-old-logs` | `0 2 * * *` | Yes |
| `process-message-queue` | `* * * * *` | **No** - not in `vercel.json` |
| `retry-failed-messages` | `*/5 * * * *` | **No** - not in `vercel.json` |
| `reconcile-payments` | every 10-15 min | **No** |
| `shiprocket-pending` | every 10-15 min | **No** |

`vercel.cron.json` in that repo is a **proposal**, not a merge - its own comment
says "merge this crons array into your existing vercel.json". It was never
merged.

**And it cannot be merged as-is.** The account is on Vercel **Hobby**, where
crons run **once per day** with no timing precision. The minute-level and
five-minute jobs above are impossible on Hobby through Vercel crons.

The dispatcher does attempt an immediate best-effort send when a message is
enqueued, so the happy path usually works. The cron is the **retry safety
net**, and today that net is not in place. Any message that fails to send on
the first attempt stays queued.

**Two workable runners, pick exactly one:**

| Runner | How | Cost | Notes |
|---|---|---|---|
| Supabase `pg_cron` + `pg_net` | Schedule in Postgres, `pg_net` calls the Vercel cron route with the bearer secret | Free | Runs inside the database; survives Vercel being down |
| Cloudflare Cron Trigger | `crons` in `wrangler.jsonc` calling the Vercel route | Free (5 triggers per account) | Must **not** be added to `wrangler.jsonc` if a hosted deploy might also run, to avoid double-triggering |

Either way, the *logic* stays on Vercel; only the *trigger* moves.

---

## 9. What happens when something breaks

| Failure | Customer sees | System behaviour |
|---|---|---|
| Supabase slow or down (page render) | Pages still load, from the build snapshot | 700 ms timeout, snapshot fallback |
| Supabase down (checkout) | Checkout refuses cleanly, with a message | Never sells at a stale price |
| Shiprocket unreachable | WhatsApp ordering opens with the cart pre-filled | No order is created, nothing is charged |
| Shiprocket webhook duplicated | One order | `orders.txn_id` unique key; the second attempt finds the order |
| Cloudflare Function down | Pages may fail; **already-paid orders are safe** | The order is already in Supabase |
| Vercel / WABA down | Checkout and browsing unaffected | Messages queue in `message_queue` and go out when Vercel returns |
| Meta / WhatsApp API down | No WhatsApp message | Row stays `pending` and retries |
| Cloudflare free-tier limit hit | Functions stop serving | Static assets still serve; see section 12 |

---

## 10. Environment variables

**Names only. No values in this repo.** Cloudflare Pages environment variables
are set per environment (Preview / Production).

| Name | Type | Meaning |
|---|---|---|
| `APP_ENV` | public | `production` only on the real Production environment. Anything else is `noindex` |
| `SITE_ORIGIN` | public | Canonical origin, used for canonicals, sitemap, feed |
| `BACKEND_ORIGIN` | public | Vercel origin (`admin.vyraherbals.com`), used only for admin/WABA calls |
| `SUPABASE_URL` | public | Supabase project URL |
| `SUPABASE_ANON_KEY` | public | Public anon key, read-only use |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** | Order writes. Bypasses RLS - every query must filter |
| `SHIPROCKET_CHECKOUT_API_KEY` | **secret** | Shiprocket custom-platform key |
| `SHIPROCKET_CHECKOUT_API_SECRET` | **secret** | Shiprocket HMAC secret |
| `SHIPROCKET_CHECKOUT_API_BASE` | public | Defaults to the production base |
| `SHIPROCKET_CHECKOUT_ENABLED` | public | `false` = force WhatsApp ordering |
| `SHIPROCKET_WEBHOOK_TOKEN` | **secret** | Optional shared secret in `x-webhook-token` |
| `SOCIAL_PROOF_LIVE` | public | `1` = show real weekly counts on staging |
| `GA4_ID`, `META_PIXEL_ID`, `CLARITY_ID` | public | Analytics ids, production host only |
| `ANALYTICS_FORCE` | public | `1` = load analytics on a non-production host |
| `LEGACY_ORIGIN` | **removed** | Was declared but never used by any code path. `/about`, `/blogs`, `/faqs` are served natively by this storefront, so there is nothing to redirect. |

Vercel keeps its own variables in the Vercel project; they are not listed here
on purpose, because the storefront never needs them.

---

## 11. Deployment map

| Component | Host | Domain | Plan constraint | Deployed by |
|---|---|---|---|---|
| Storefront + commerce functions | Cloudflare Pages | `www.vyraherbals.com` (+ apex redirect) | Workers Free: 100k requests/day, 10 ms CPU, 50 subrequests | **Owner**, via the Cloudflare Git integration on `prod-ready-storefront` |
| Admin + WABA | Vercel | `admin.vyraherbals.com` | Hobby: crons run **once per day** only | **Owner** |
| Database | Supabase | `*.supabase.co` | Service role key only in Cloudflare Pages secrets | **Owner** |
| Sub-daily triggers | Supabase `pg_cron` + `pg_net`, **or** Cloudflare Cron Trigger | - | Pick one, never both | **Owner** |

DNS: `www` and the apex point at Cloudflare Pages. `admin` is a CNAME to
Vercel (DNS only). No Cloudflare route may match `admin.*`.

Never push to `main`. Storefront work lands on `prod-ready-storefront` and ships
only through the owner's Cloudflare Pages Git integration.

---

## 12. Capacity on the free tier

Live prices were approved on the condition that they fit the free tier. They
do, and here is why:

| Question | Answer |
|---|---|
| Does live pricing add Cloudflare requests? | **No.** A page render is one Worker invocation whether the price comes from Supabase or from the snapshot. The extra work is a subrequest *inside* the same invocation. |
| Subrequest budget | 50 per invocation on Workers Free. The render uses at most 3 today (products, reviews, weekly units). Ample. |
| Does it cost CPU? | **No.** The 10 ms CPU limit measures compute, not waiting. An await on Supabase is not CPU time. Rendering is the same either way. |
| What actually protects the budget | The CDN cache. HTML is served with `s-maxage=600`, so most page views never reach the Worker at all. |
| Supabase load | Bounded by the same CDN cache plus the Cache API (30 min). One catalogue fetch per cache window, not one per visitor. |
| Static assets | Unmetered. The images, fonts and CSS are served straight from the CDN. |

**Conclusion: option A (live prices) is approved.** Option B (snapshot on pages,
live check at checkout) remains the fallback if the Supabase or Workers bill
ever becomes a problem, and it is a one-line switch in the catalogue loader, not a
rewrite.

The one place to watch is **not** the free tier but the **request rate**: 100k
Worker invocations a day is roughly 4,000 an hour. A single viral ad can reach
that. The CDN cache is what absorbs it; if traffic spikes, the cheapest lever
is a longer `s-maxage` on HTML, not a plan upgrade.

---

## 13. From live to target

The full ordered plan, with the blast radius of each step, is in
`docs/04_READINESS_ROLLBACK.md`. In summary, the gap is:

| # | Gap | Blocks |
|---|---|---|
| 1 | `admin.vyraherbals.com` has no DNS record | Nothing on Cloudflare; the Next.js app is unaffected |
| 2 | No Cloudflare implementation of the Shiprocket session / finalise / webhook | Checkout on the new storefront |
| 3 | No service-role write path on Cloudflare | Orders |
| 4 | Shiprocket's registered catalogue URL still points at the current host | Checkout shows an empty cart after cutover |
| 5 | Sub-daily crons are not scheduled anywhere | WhatsApp retries, payment reconciliation |
| 6 | Stock is never decremented | Selling what you do not have |
| 7 | `reviews` table `status` semantics unverified against the live project | Live ratings stay on the static fallback |

Gaps 1-4 are the cutover. Gaps 5-7 are launch blockers for the objective in
`docs/00_OBJECTIVE.md` section 6.
