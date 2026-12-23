# 08 - Architecture boundary: Cloudflare storefront vs Vercel backend

Rule (from `docs/00_OBJECTIVE.md`): Vercel down must not break browsing or the cart; the shopper is never sent to the admin host.

## Cloudflare Pages storefront (this repo, `Kbs-sol/vyraa`) - lean, customer commerce only
| Area | What lives here |
|---|---|
| Pages | SSR home, shop, category, concern, PDP, blogs, routine, FAQ, legal, testimonials |
| Data | Catalog and policy ship with the build (`src/data/*.json`); optional anon-key reads from Supabase (ratings, weekly count) with static fallback |
| Edge API (`src/api.ts`, no secrets except one) | `/api/health`, `/api/catalog`, `/api/ratings`, `/api/cart/validate` (server-priced cart), `/api/capi` (Meta Conversions API relay) |
| SEO / AEO | canonicals, robots, sitemap, feed, llms.txt (generated), ai.txt, JSON-LD (Product/ProductGroup, FAQPage, HowTo, BlogPosting) |
| Analytics | GA4, Meta Pixel, Clarity (prod host only); Pixel + CAPI share `event_id` |
| Checkout (standalone, Round 8) | `src/commerce.ts` + `src/lib/shiprocket.ts`: `/api/shiprocket/status|token|finalize|webhook/order|catalog/*|catalog/check`, `/api/coupon/validate`, `/api/orders/info`, `/api/shipping/track`. Mints the Fastrr token (HMAC), saves the paid order in Supabase (idempotent on `txn_id = SR-<id>`), sends the server-side Purchase to Meta. **No call to the admin host.** WhatsApp-order link stays a plain `wa.me` link (no WABA API) |
| Secrets held on Cloudflare (Round 8) | `META_CAPI_TOKEN`, `SHIPROCKET_API_KEY`, `SHIPROCKET_API_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` (+ anon key). The owner chose this so the storefront can complete a sale while Vercel is down. Order writes are the ONLY use of the service key; every query filters explicitly |
| Wishlist | `localStorage` key `vyra_wish_v1`, `/wishlist` (noindex). Nothing is stored server-side. `AddToWishlist` goes to Pixel + CAPI with one shared `event_id` |

## Vercel project (`Kbs-sol/vyra-herbal`, `admin.vyraherbals.com`) - everything heavy or privileged
- Admin UI and auth
- WhatsApp Business API (WABA): templates, sends, webhooks
- Cron / scheduled jobs (stock, abandoned-cart, review requests, reconciliation)
- Courier booking / shipment sync and the stock ledger. The Cloudflare finalize saves the order with `delivery_status = 'Pending Sync'`; the Vercel sync job picks those rows up. Until Vercel is live, shipments are not booked automatically
- Easebuzz / WhatsApp-cart payments and WABA notifications (Cloudflare does NOT write `message_queue`)
- Any admin-side Shiprocket settings

## Not allowed on Cloudflare
Cron `triggers`, WABA calls, courier booking, admin pages, long jobs. (The service-role key is now allowed ONLY for the order-saving routes in `src/commerce.ts`; see the table above.) Cloudflare Pages cannot hold these safely (10-30 ms CPU, no background jobs) and the objective requires the storefront to survive Vercel downtime.

## Check (repeatable)
```
grep -rnE "service_role|graph\.facebook\.com/.*/messages|whatsapp.*api|triggers|scheduled\(" src public wrangler.jsonc | grep -v "^src/data"
```
Expected: no hits (CAPI uses `graph.facebook.com/<ver>/<pixel>/events`, which is not WABA). Last run: see status list.

## Failure modes
| Failure | Storefront behaviour |
|---|---|
| Vercel down | browse, search, cart, SEO unaffected; checkout start refuses cleanly with WhatsApp fallback |
| Supabase down | snapshot catalog and ratings; checkout refuses cleanly |
| Meta CAPI down / no token | `/api/capi` returns 202/200 and is ignored by the browser; Pixel unaffected |
