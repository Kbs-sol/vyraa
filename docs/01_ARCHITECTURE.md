# Vyra Herbals - Architecture, Deployment Map, Flows

Status labels: **Confirmed** (verified in code/tests here) / **Partial** / **Unverified** (needs your accounts) / **Broken** / **Action** (needs you).

## 1. Architecture

```
                      Customers
          +--------------+-------------------+
          | Browser      | WhatsApp (Meta)   |
          v              v                   |
 +-------------------+   +----------------+  |
 | CLOUDFLARE PAGES  |   | META WABA      |  |
 | vyraherbals.com   |   | webhook + API  |  |
 | Hono storefront   |   +-------+--------+  |
 | (static data,     |           | HMAC webhook
 |  edge cached)     |           v
 +---------+---------+   +-----------------------------------------------+
           | fetch (CORS) | VERCEL HOBBY  admin.vyraherbals.com           |
           +------------> | Next.js 15 backend / admin / WABA bot         |
                          |  /api/shiprocket/*  /api/payment/*            |
                          |  /api/webhooks/whatsapp  /api/cron/*          |
                          +----+------------+-------------+----------+----+
                               |            |             |          |
                               v            v             v          v
                         SUPABASE       EASEBUZZ     SHIPROCKET    iCARRY
                         Postgres       (pay +        FASTRR       (shipment,
                         (single        webhook)      (checkout)    tracking)
                          source of truth)
```

One commerce model lives in Supabase. The storefront holds **no secrets and no business logic**: it renders a static catalogue snapshot and sends `{id, quantity}` to the backend, which re-prices from the database.

## 2. Deployment map

| Component | Host | Domain | Plan constraint | Deployed by |
|---|---|---|---|---|
| Storefront (`/home/user/webapp`) | Cloudflare Pages | `www.vyraherbals.com` (+ apex redirect) | Free: 10 ms CPU/request -> pages are static data, cached `s-maxage` | **You** |
| Backend/admin/WABA (`backend repo /admin`) | Vercel Hobby | `admin.vyraherbals.com` | Hobby: crons at most daily -> frequent jobs via Supabase pg_cron or GitHub Actions | **You** |
| Database | Supabase | `*.supabase.co` | service-role key only on Vercel | **You** |
| Frequent jobs | Supabase `pg_cron`+`pg_net` **or** `.github/workflows/cron.yml` | - | pick one, not both | **You** |

DNS: `www`/apex -> Cloudflare Pages custom domain. `admin` -> CNAME to Vercel (DNS-only/grey cloud). No Cloudflare Worker route may match `admin.*` or `/api/*` on the storefront host.

## 3. Responsibility map

| Concern | Storefront (CF) | Backend (Vercel) | Supabase |
|---|---|---|---|
| Catalogue display, SEO, feeds | owns (static snapshot) | - | prices of record |
| Cart | browser localStorage `vyra_cart_v2` | - | - |
| Pricing, coupon, COD fee | display only | **owns** (re-prices every order) | stores |
| Payment verification | - | **owns** (reverse hash + retrieve API + webhook) | stores txn |
| Order state, inventory | - | **owns** | ledger `stock_movements`, `order_events` |
| Courier booking/tracking | track page calls backend | **owns** (iCarry) | stores AWB |
| WhatsApp messages | - | **owns** (queue + retry) | `message_queue` |
| Admin UI | - | **owns** | - |

If WABA/Admin is down: orders already verified stay valid; notifications stay in `message_queue` and retry.

## 4. Order state machine (single, all channels)

```
pending --(payment verified: reverse-hash OR Easebuzz retrieve OR webhook)--> placed
pending --(gateway failure / abandoned)--------------------------------------> failed | payment_failed | cancelled_payment
placed  --(admin/auto confirm)--> confirmed --(AWB assigned)--> shipped --(courier)--> delivered
placed|confirmed --(admin cancel)--> cancelled   (stock restored once)
```
* "Successful" = placed / confirmed / shipped / delivered. WhatsApp drafts are `pending` + `source='whatsapp'` and are **never** promoted without verified payment.
* Idempotency: stock decrements once via `stock_movements` unique key; shipment booking uses `claim_shipment_booking` lock; inbound WhatsApp messages de-duplicated in `processed_inbound_messages`; outbound via `message_queue.dedupe_key`.
* Every transition is written to `order_events` by trigger (audit).
* Partial COD (website **and** WhatsApp): customer pays Rs 100 advance online; `orders.total_amount = items + 50`; courier collects `items + 50 - 100`.

## 5. Website flow

```
Browser: Checkout --> backend /api/shiprocket/status (enabled?)
   yes --> load Fastrr script --> POST /api/shiprocket/token {items:[{id,quantity}], couponCode}
        --> backend re-prices from DB, creates Fastrr session
        --> Fastrr iframe (OTP, address, UPI/card/COD)
        --> redirect  {SITE}/shiprocket/return?oid=..&ost=SUCCESS
        --> POST /api/shiprocket/finalize {oid}  (races Fastrr webhook; idempotent)
        --> order created, stock decremented once, iCarry save-only booking, WABA order_placed queued
        --> /order-placed/:id  (GET /api/orders/info?order_id=&email=)
   no/failed --> WhatsApp ordering fallback (wa.me with cart text)
```

## 6. WhatsApp flow

```
Customer: category -> product -> qty -> address
Bot: draft order (pending, source=whatsapp, pay_token) -> buttons [Pay Rs X online] [COD (Rs 100 advance)]
Customer taps -> link {BACKEND}/pay/{pay_token} -> POST /api/payment/whatsapp (re-price, Easebuzz initiateLink)
Easebuzz -> surl/furl on BACKEND (/api/payment/success|failure) + server webhook (/api/payment/webhook)
Backend verifies (hash + retrieve API) -> order placed -> stock once -> iCarry -> WABA payment_confirmed / order_placed
Cron sync-shipments: when AWB appears -> send tracking-link message ONCE (shipment_created) -> later status templates
```

## 7. Webhook inventory

| Endpoint (backend) | Caller | Auth | Idempotent | Status |
|---|---|---|---|---|
| `POST /api/payment/success`, `/failure` | Easebuzz browser redirect | reverse-hash | yes | Confirmed (code+tests) |
| `POST /api/payment/webhook` | Easebuzz server | reverse-hash | yes | Confirmed in code; **Action:** register URL in Easebuzz dashboard |
| `POST /api/shiprocket/webhook/order` | Shiprocket Fastrr | signature/verify with Shiprocket | yes | Partial (needs Shiprocket creds) |
| `GET/POST /api/webhooks/whatsapp` | Meta | `X-Hub-Signature-256` HMAC + verify token | yes (message-id dedupe) | Confirmed in code; **Action:** subscribe in Meta |
| `GET /api/shiprocket/catalog/*` | Shiprocket | - | n/a | Partial |

## 8. Cron inventory

| Job | Route | Frequency | Runner | Notes |
|---|---|---|---|---|
| scheduled-communications | `/api/cron/scheduled-communications` | daily 10:00 | Vercel | existing, kept |
| clean-old-logs | `/api/cron/clean-old-logs` | daily 02:00 | Vercel | existing, kept |
| housekeeping | `/api/cron/housekeeping` | daily 02:30 | Vercel | new: expire stale pending, release stock |
| sync-shipments | `/api/cron/sync-shipments` | daily 04:00 (+ frequent via pg_cron/GH) | Vercel + pg_cron/GH | AWB detect -> tracking message once |
| reconcile-payments | `/api/cron/reconcile-payments` | every 10-15 min | **pg_cron or GitHub Actions** | Hobby cannot run this |
| shiprocket-pending | `/api/cron/shiprocket-pending` | every 10-15 min | pg_cron/GH | |
| process-message-queue | `/api/cron/process-message-queue` | every 5 min | pg_cron/GH | |
| retry-failed-messages | `/api/cron/retry-failed-messages` | every 15 min | pg_cron/GH | |

All cron routes require `Authorization: Bearer $CRON_SECRET`. Do **not** disable the existing crons until the replacements are verified.

## 9. Environment checklist (names only)

Storefront (Cloudflare Pages -> Settings -> Environment variables; non-secret): `APP_ENV` (`production` only on Production env), `SITE_ORIGIN`, `BACKEND_ORIGIN`, optional `LEGACY_ORIGIN`.

Backend (Vercel): see `admin/.env.example` in the backend repo. Critical: `APP_ENV`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_BACKEND_ORIGIN`, `STOREFRONT_ORIGINS`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `CRON_SECRET`, `EASEBUZZ_KEY/SALT/ENV`, `ICARRY_*`, `WHATSAPP_*`, `SHIPROCKET_ENCRYPTION_KEY`, `WHATSAPP_ENABLED`, `WHATSAPP_TEST_ALLOWLIST`.
