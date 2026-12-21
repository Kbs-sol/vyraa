# 07 - Integrations and operations

Every third-party the storefront depends on: how it connects, how it fails, and
what it needs from the owner.

**Nothing in this document has been exercised against a live third-party
account from this repo**, so any row that says "Code confirmed" means the code
path is written and reviewed - not that a real payment has gone through.

---

## 1. Responsibility map

| Concern | Cloudflare Pages | Supabase | Vercel |
|---|---|---|---|
| Pages, SEO, feeds, JSON-LD | owns | - | - |
| Catalogue display, cart UI, variant picking | owns | prices of record | - |
| Read API (`/api/catalog`, `/api/ratings`, `/api/cart/validate`) | owns | data source | - |
| Re-pricing, coupons, COD fee | display only | owns the rules | admin manages them |
| Checkout session (Shiprocket Fastrr) | owns the hand-off and the token | - | - |
| Order creation, stock ledger, order state | owns the write | owns the data | - |
| Payment verification | - | owns the record | - |
| Courier booking, AWB, tracking | shows tracking data | stores the AWB | owns |
| WhatsApp (WABA) | writes to `message_queue` only | owns the queue | owns the sending |
| Admin UI | - | - | owns |

---

## 2. Integrations

| Integration | How it connects | Failure behaviour | Status |
|---|---|---|---|
| **Shiprocket Fastrr** (primary checkout) | `checkout.js` -> `/api/checkout/status`, `/token`, `/finalize`; return page `/shiprocket/return?oid=&ost=`; webhook `/api/webhooks/shiprocket`; catalogue `/api/shiprocket/catalog/*` | status fails or disabled -> WhatsApp ordering fallback; finalise is idempotent and races the webhook safely | Contract **documented exactly** (`docs/01_ARCHITECTURE.md` section 7); **not yet implemented on Cloudflare**. Working today on the Next.js app. **Action:** re-point the catalogue URL and register the webhook at cutover |
| **Supabase** (Postgres + REST) | Cloudflare reads with the anon key (RLS-permitted rows) and writes with the service-role key | 700 ms timeout on page render -> snapshot fallback; on checkout it refuses rather than selling a stale price | Reads confirmed against the live project (`obbohecegyagnqufelpx`); writes are the target, not built |
| **Supabase `pg_cron` + `pg_net`** (optional runner) | Schedules inside the database and calls the Vercel cron route with the bearer secret | If the database is down, nothing runs - but then the queue is safe anyway | Not installed |
| **Meta WABA** (WhatsApp) | Cloudflare enqueues into `message_queue`; the Vercel worker sends | Queue + retry; kill switch `WHATSAPP_ENABLED=false`; orders are never affected | Code confirmed in the Next.js app; **the sub-daily retry cron is not running** (see `docs/05_STATUS_LISTS.md`) |
| **Cloudflare CDN + Cache API** | HTML cached with `s-maxage=600`; Supabase responses cached 30 min in the Cache API | Cache miss falls through to a live read; a dead cache only costs latency | Confirmed |
| **Cloudflare Pages Git integration** | Builds `prod-ready-storefront` on push | A bad commit is one rollback away in the Pages dashboard | Confirmed |
| **Vercel (admin + WABA)** | `BACKEND_ORIGIN` calls from the storefront, plus its own crons | Down -> messages queue; the shopper path is unaffected | **Not deployed** - no DNS record |

---

## 3. Webhook inventory

| Endpoint | Caller | Auth | Idempotent | Status |
|---|---|---|---|---|
| `POST /api/webhooks/shiprocket` (target) | Shiprocket | Optional `x-webhook-token`; the order is re-verified with Shiprocket either way | Yes - unique `orders.txn_id = SR-<id>` | Target |
| `GET /api/shiprocket/catalog/products` | Shiprocket (pull) | none | n/a | **Must exist on the host registered in the Shiprocket dashboard** |
| `GET /api/shiprocket/catalog/collections` | Shiprocket (pull) | none | n/a | same |
| `GET /api/shiprocket/catalog/collection-products` | Shiprocket (pull) | none | n/a | same |
| `POST /api/payment/webhook` (legacy) | Easebuzz | reverse-hash | yes | Lives on Vercel |
| `POST /api/webhooks/whatsapp` (legacy) | Meta | `X-Hub-Signature-256` HMAC + verify token | yes (message-id dedupe) | Lives on Vercel |

---

## 4. Cron inventory (target state)

| Job | Route | Frequency | Runner | Notes |
|---|---|---|---|---|
| scheduled-communications | `/api/cron/scheduled-communications` | daily 10:00 | Vercel | running today |
| clean-old-logs | `/api/cron/clean-old-logs` | daily 02:00 | Vercel | running today |
| process-message-queue | `/api/cron/process-message-queue` | every minute | pg_cron **or** Cloudflare Cron | **not scheduled** - the retry safety net |
| retry-failed-messages | `/api/cron/retry-failed-messages` | every 5 min | same | **not scheduled** |
| reconcile-payments | `/api/cron/reconcile-payments` | every 10-15 min | same | **not scheduled** |
| shiprocket-pending | `/api/cron/shiprocket-pending` | every 10-15 min | same | **not scheduled** |
| housekeeping | `/api/cron/housekeeping` | daily 02:30 | Vercel | expire stale pending orders, release stock |

All cron routes require `Authorization: Bearer $CRON_SECRET`.

**Why not Vercel crons?** The account is on Vercel Hobby, where crons run
**once per day** with no timing precision. The minute-level jobs above are
impossible there. Pick **one** external runner and do not run both, or every
message goes out twice.

---

## 5. Environment variables by system

**Names only. No values in this repo.**

**Cloudflare Pages (storefront + commerce)**

| Name | Kind |
|---|---|
| `APP_ENV`, `SITE_ORIGIN`, `BACKEND_ORIGIN` | public |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | public |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** |
| `SHIPROCKET_CHECKOUT_API_KEY`, `SHIPROCKET_CHECKOUT_API_SECRET` | **secret** |
| `SHIPROCKET_WEBHOOK_TOKEN` | **secret** (optional) |
| `SHIPROCKET_CHECKOUT_API_BASE`, `SHIPROCKET_CHECKOUT_ENABLED` | public |
| `SOCIAL_PROOF_LIVE` | public |
| `GA4_ID`, `META_PIXEL_ID`, `CLARITY_ID`, `ANALYTICS_FORCE` | public |

**Vercel (admin + WABA)** - kept in the Vercel project, never in this repo:
`APP_ENV`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_BACKEND_ORIGIN`,
`STOREFRONT_ORIGINS` (add the Cloudflare origin), `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `CRON_SECRET`, `EASEBUZZ_*`,
`ICARRY_*`, `WHATSAPP_*`, `SHIPROCKET_CHECKOUT_API_KEY`,
`SHIPROCKET_CHECKOUT_API_SECRET`, `SHIPROCKET_CHECKOUT_API_BASE`,
`SHIPROCKET_CHECKOUT_ENABLED`, `SHIPROCKET_ENCRYPTION_KEY`,
`WHATSAPP_ENABLED`, `WHATSAPP_TEST_ALLOWLIST`.

---

## 6. Operational checklist

**After every deploy**

- `node scripts/catalog-drift.mjs` against production Supabase: zero drift.
- Preview health: `env` is `staging`, `ratings` and `weekly` say `live`.
- A product page, a category page and the cart still render.
- `/api/cart/validate` returns server prices.

**Before the cutover**

- A real test order on the preview, with stock checked down and the WhatsApp
  message received.
- The webhook fired twice: still one order.
- The production sitemap and feed compared with the live ones.
- DNS TTL lowered to 300.

**Daily, after the cutover**

- `orders` rows with a `txn_id` that has no matching `order_events` entry.
- `message_queue` rows stuck in `pending` for more than 15 minutes.
- Cloudflare Pages function error rate and the Workers daily request count
  (the limit is 100,000).
- `stock_movements` totals versus `stock_quantity`.


## 7. Meta Conversions API (storefront relay) and the Fastrr policy
- Pages secret `META_CAPI_TOKEN` (never in the repo/client); optional vars `META_TEST_EVENT_CODE`, `META_FASTRR_EVENTS`, `META_FASTRR_PURCHASE`. Pixel id `META_PIXEL_ID` (2570242623347832). `META_GRAPH_BASE` is for local mock testing only and is ignored unless `ANALYTICS_FORCE=1`.
- **Who sends what to Meta**

  | Event | Sender | Notes |
  |---|---|---|
  | PageView, ViewContent, AddToCart, Search | Storefront (browser + CAPI, same `event_id`) | Fastrr cannot see these |
  | InitiateCheckout | **Fastrr** (inside its checkout panel) | Ours suppressed by default (`META_FASTRR_EVENTS` unset/1). GA4 `begin_checkout` still sent |
  | Purchase | Storefront (`pur_<orderId>`, browser + CAPI, once per order) | Set `META_FASTRR_PURCHASE=1` only if Fastrr also sends Purchase |
- **Local test (done, Round 7)**: mock Graph server + wrangler with `ANALYTICS_FORCE=1`, fake token, `META_TEST_EVENT_CODE=TEST123`. Verified: browser `eventID` == server `event_id` for PageView/ViewContent/AddToCart; `test_event_code` on every call; payload hashed (em/ph/external_id/country SHA-256), IP + UA added server-side; token absent from page HTML, JS, relay responses and logs; policy matrix (default / `FASTRR_PURCHASE=1` / `FASTRR_EVENTS=0`) behaves as above. Not verified: real delivery to Meta (needs the real token).
- **Go-live steps (owner)**: 1) Pages > Settings > Variables and Secrets: add secret `META_CAPI_TOKEN` (Events Manager > Data sources > Pixel > Settings > Conversions API > Generate access token), variable `META_TEST_EVENT_CODE` (Events Manager > Test events). 2) On the preview add `ANALYTICS_FORCE=1`, browse, add to cart, open Events Manager > Test events: each event should show Browser + Server with "Deduplicated". 3) Run one Fastrr test checkout: confirm one InitiateCheckout (Fastrr) and check whether Fastrr also sends Purchase; if yes set `META_FASTRR_PURCHASE=1`. 4) Remove `META_TEST_EVENT_CODE` and `ANALYTICS_FORCE` (production host needs neither).
