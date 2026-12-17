# Integrations and operations report

Sources: backend repo `Kbs-sol/vyra-herbal` branch `prod-ready` (read-only audit, `admin/app/api/*`, `admin/vercel.json`) and this storefront. Nothing here was exercised against live third-party accounts, so every third-party row is **Unverified** unless it says otherwise.
Env lists are **names only**. No values are in this repo.

## 1. Responsibility map
| Concern | Storefront (Cloudflare) | Backend (Vercel) | Supabase |
|---|---|---|---|
| Pages, SEO, feeds | owns | - | - |
| Catalogue display, cart UI | owns | - | prices of record |
| Read-only API (`/api/catalog`, `/api/ratings`, `/api/cart/validate`) | owns | - | reviews source |
| Re-pricing, coupons, COD fee | display only | owns | stores |
| Checkout session (Shiprocket Fastrr) | client hand-off | owns (token, finalize, webhook) | stores |
| Online payment (Easebuzz, WhatsApp orders) | - | owns (session, success/failure, webhook, reconcile) | stores |
| Shipping + tracking (iCarry) | tracking page calls backend | owns (booking, sync, tracking) | AWB, status |
| WhatsApp (WABA) | - | owns (bot, queue, retry, templates) | `message_queue` |
| Admin | - | owns | - |

## 2. Integration reports
| Integration | How it connects | Failure behaviour | Status |
|---|---|---|---|
| **Shiprocket Fastrr** (primary website checkout) | `checkout.js` -> `BACKEND_ORIGIN` `/api/shiprocket/status`, `/token`, `/finalize`; return page `/shiprocket/return?oid=&ost=`; webhook `/api/shiprocket/webhook/order`; catalog sync `/api/shiprocket/catalog/*` | status call fails or disabled -> WhatsApp ordering fallback; finalize is idempotent and races the webhook safely | Code **Confirmed**; end to end **Unverified** (needs credentials + test payment). **Action:** register the webhook in Shiprocket |
| **Easebuzz** (WhatsApp online/COD-advance payments) | `/api/payment/whatsapp` creates the link; browser returns to `/api/payment/success|failure`; server webhook `/api/payment/webhook`; `/api/cron/reconcile-payments` | reverse-hash + retrieve API verification; replayed callbacks do not create a second order or stock move | Code + tests **Confirmed** (backend `vitest`); live **Unverified**. **Action:** webhook URL in the Easebuzz dashboard |
| **iCarry** (shipping/tracking) | save-only booking after a verified order; `/api/cron/sync-shipments`; `/api/shipping/track` for `/track-order` | booking uses `claim_shipment_booking` lock (once); tracking message sent once when an AWB appears | Code **Confirmed**; live **Unverified** |
| **WABA / Meta** | `/api/webhooks/whatsapp` (HMAC `X-Hub-Signature-256` + verify token), send APIs, queue | queue + retry; kill switch `WHATSAPP_ENABLED=false`; orders unaffected | Code **Confirmed**; live **Unverified**. **Action:** subscribe the webhook, approve templates. No real messages were sent |
| **Supabase** | storefront reads public anon data only (`reviews` status=1, RPC `weekly_units_by_sku`); backend uses the service role | 700 ms timeout, then static fallback | Mock-tested; real project **Unverified** |

## 3. Webhook inventory (backend)
| Endpoint | Caller | Auth | Idempotent |
|---|---|---|---|
| `POST /api/payment/webhook` | Easebuzz server | reverse hash | yes |
| `POST /api/payment/success`, `/failure` | Easebuzz browser redirect | reverse hash | yes |
| `POST /api/shiprocket/webhook/order` | Shiprocket Fastrr | provider verification | yes |
| `GET/POST /api/webhooks/whatsapp` | Meta | HMAC + verify token | yes (message-id dedupe) |
| `GET /api/shiprocket/catalog/*` | Shiprocket | - | read-only |

## 4. Cron inventory
The table below lists the cron jobs read from the backend repo's admin `vercel.json` and API routes. Daily jobs can run on Vercel Hobby; frequent jobs (every few minutes) need pg_cron, GitHub Actions or a paid Vercel plan (Hobby allows daily only). Verify the live `vercel.json` before cutover.
| Job | Route | Frequency | Runner |
|---|---|---|---|
| scheduled-communications | `/api/cron/scheduled-communications` | daily 10:00 | Vercel |
| clean-old-logs | `/api/cron/clean-old-logs` | daily 02:00 | Vercel |
| housekeeping | `/api/cron/housekeeping` | daily 02:30 | Vercel |
| sync-shipments | `/api/cron/sync-shipments` | daily 04:00 (+ frequent) | Vercel + pg_cron/GH |
| reconcile-payments | `/api/cron/reconcile-payments` | 10-15 min | pg_cron or GH |
| shiprocket-pending | `/api/cron/shiprocket-pending` | 10-15 min | pg_cron or GH |
| process-message-queue | `/api/cron/process-message-queue` | 5 min | pg_cron or GH |
| retry-failed-messages | `/api/cron/retry-failed-messages` | 15 min | pg_cron or GH |
All require `Authorization: Bearer $CRON_SECRET`. Run exactly one scheduler for the frequent jobs.
The storefront has **no** crons (cron triggers are not supported by hosted deploy either); its periodic work is lazy and cached on request.

## 5. Environment checklist (names only)
**Cloudflare Pages (storefront, none are secrets):** `APP_ENV`, `SITE_ORIGIN`, `BACKEND_ORIGIN`, `LEGACY_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SOCIAL_PROOF_LIVE`, `GA4_ID`, `META_PIXEL_ID`, `CLARITY_ID`, `ANALYTICS_FORCE`.
**Vercel (backend, secrets):** `APP_ENV`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_BACKEND_ORIGIN`, `STOREFRONT_ORIGINS`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` (legacy `ADMIN_PASSWORD`), `CRON_SECRET`, `EASEBUZZ_KEY`, `EASEBUZZ_SALT`, `EASEBUZZ_ENV`, `ICARRY_USERNAME`, `ICARRY_KEY`, `SHIPROCKET_ENCRYPTION_KEY`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ENABLED`, `WHATSAPP_TEST_ALLOWLIST`, `WHATSAPP_TEMPLATE_WELCOME_PROMO`, `WHATSAPP_TEMPLATE_REORDER_REMINDER`, `WHATSAPP_TEMPLATE_FEEDBACK_REQUEST`.
Rule: the service-role key and every payment/shipping/WABA token live on Vercel only.

## 6. Order state machine
```
pending --payment verified (reverse-hash | Easebuzz retrieve | webhook)--> placed
pending --gateway failure / abandoned--> failed | payment_failed | cancelled_payment
partial COD: cod_pending --Rs 100 advance verified--> placed   (orders.total = items + 50; courier collects items + 50 - 100)
placed --> confirmed --AWB--> shipped --> delivered
placed | confirmed --admin cancel--> cancelled   (stock restored once)
```
Guarantees: stock decrements once (`stock_movements` unique key); shipment booked once (`claim_shipment_booking`); inbound WhatsApp deduped (`processed_inbound_messages`); outbound deduped (`message_queue.dedupe_key`); every transition audited in `order_events`.
**Unverified:** the exact live `orders.status` strings used by the weekly-orders SQL whitelist.

## 7. Outage matrix
| Down | Customer impact |
|---|---|
| Vercel / admin | browse + cart OK; Fastrr checkout unavailable -> WhatsApp ordering link; verified orders stay valid |
| WABA / Meta | no impact on orders; messages wait in the queue and retry |
| Supabase | storefront pages still render (static catalogue + fallback ratings); checkout depends on it via the backend |
| Cloudflare | whole storefront; roll back the deployment or repoint DNS |

## 8. SEO, feed and content-migration summary
See `02_SEO_FEED_REPORT.md`. Content pages (about, blogs with 9 articles, FAQ, contact, 4 policies, testimonials) are now served by this storefront, so the old "content 302 to legacy origin" cutover risk is closed; `/reviews` -> `/testimonials` is 301. Legacy product URLs keep their slugs; 9 redirects ported. **Action before cutover:** run `node scripts/catalog-drift.mjs` against production Supabase and compare the live sitemap with `/sitemap.xml`.
