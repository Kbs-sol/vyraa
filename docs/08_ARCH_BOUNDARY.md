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
| Checkout entry | opens Shiprocket Fastrr from the browser using a token minted by the Vercel backend; WhatsApp-order link is a plain `wa.me` link (no WABA API) |
| Only secret | `META_CAPI_TOKEN` (Pages secret). No service-role key, no Shiprocket/Easebuzz secrets |

## Vercel project (`Kbs-sol/vyra-herbal`, `admin.vyraherbals.com`) - everything heavy or privileged
- Admin UI and auth
- WhatsApp Business API (WABA): templates, sends, webhooks
- Cron / scheduled jobs (stock, abandoned-cart, review requests, reconciliation)
- Order, payment and shipment writes (stock ledger, idempotent shipment claim, Shiprocket/Easebuzz secrets, webhooks)
- Shiprocket Fastrr access-token minting
- Supabase service-role usage

## Not allowed on Cloudflare
Service-role key, cron `triggers`, WABA calls, order/payment writes, admin pages, long jobs. Cloudflare Pages cannot hold these safely (10-30 ms CPU, no background jobs) and the objective requires the storefront to survive Vercel downtime.

## Check (repeatable)
```
grep -rnE "SERVICE_ROLE|service_role|graph\.facebook\.com/.*/messages|whatsapp.*api|triggers|scheduled\(" src public wrangler.jsonc | grep -v "^src/data"
```
Expected: no hits (CAPI uses `graph.facebook.com/<ver>/<pixel>/events`, which is not WABA). Last run: see status list.

## Failure modes
| Failure | Storefront behaviour |
|---|---|
| Vercel down | browse, search, cart, SEO unaffected; checkout start refuses cleanly with WhatsApp fallback |
| Supabase down | snapshot catalog and ratings; checkout refuses cleanly |
| Meta CAPI down / no token | `/api/capi` returns 202/200 and is ignored by the browser; Pixel unaffected |
