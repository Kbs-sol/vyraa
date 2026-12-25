# Vyra Herbals - storefront (Cloudflare Pages + Hono)

The storefront for `www.vyraherbals.com`: the pages, the catalogue display, the
cart, the SEO surfaces, and the checkout hand-off.

**It is not the whole system.** Orders, prices, stock and payments live in
Supabase; the admin panel and the WhatsApp Business API live on Vercel; the
payment itself happens inside Shiprocket's hosted checkout.

## Production setup (start here to go live)

* Cloudflare storefront guide (env, secrets, DNS, Shiprocket, iCarry, Meta, cutover, rollback): [`docs/PRODUCTION_SETUP_CLOUDFLARE.md`](docs/PRODUCTION_SETUP_CLOUDFLARE.md)
* Vercel / Supabase / WABA / cron guide: `docs/handoff/05_PRODUCTION_SETUP_VERCEL.md` in `Kbs-sol/vyra-herbal` (branch `round9-event-driven`)
* Order flow (Round 9): on a new order the Worker saves it as `Pending Sync`, then inside `ctx.waitUntil` applies stock, books iCarry, sends the WhatsApp `order_placed` and the Meta Purchase, and marks it `Booked`. Vercel's 10-minute cron only finishes what that invocation could not.

## What this website is for

Read [`docs/00_OBJECTIVE.md`](docs/00_OBJECTIVE.md) first - it is the shortest
explanation of the goal and it outranks every other document.

Architecture boundary (what runs on Cloudflare vs Vercel): [`docs/08_ARCH_BOUNDARY.md`](docs/08_ARCH_BOUNDARY.md).

In one line: **turn a visitor who arrives from an ad, a search or a shared link
into a paid, trackable order, and never show a number we cannot prove.**

The customer path is five steps, and the site only has to make these work:

```
ad / Google  ->  browse 29 SKUs  ->  pick a variant, add to cart
              ->  Shiprocket Fastrr checkout  ->  order-success page
```

WhatsApp ordering is the fallback when checkout cannot start, so a buyer is
never stranded.

## Where the system stands (verified 2026-12-21)

| Piece | Status |
|---|---|
| This repo, deployed as a Pages preview | **Live** at `prod-ready-storefront.vyraa.pages.dev`, staging mode (`noindex`, no sitemap, no feed) |
| `www.vyraherbals.com` | Still served by the **Next.js app** from the prod fork `Kbs-sol/vyra-herbals`. Shiprocket checkout is working |
| `admin.vyraherbals.com` | **No DNS record.** The Vercel admin/WABA host has not been deployed |
| Commerce on Cloudflare (Shiprocket session, order writes) | **Target**, not built yet - see `docs/01_ARCHITECTURE.md` section 13 |

The cutover has not happened. This repo is a finished replacement for the front
of house, waiting for the commerce path to move onto Cloudflare.

## How it works

### The rules

- **Supabase decides.** Prices, ratings, stock, orders. The storefront reads
  them and never invents them.
- **The browser never sends a price.** It sends `{id, quantity}`. The server
  re-prices from the database before anything is charged.
- **Shiprocket collects.** The browser gets a short-lived checkout token from a
  Cloudflare Function and pays inside Shiprocket's hosted Fastrr UI.
- **Vercel is not in the shopper's path.** It never serves a page, a cart or a
  payment. It runs the admin panel and the WhatsApp bot.
- **The website never talks to Meta.** When something happens it writes a row
  into `message_queue`; the Vercel worker reads the queue and sends the
  WhatsApp message.

### The pages

`/` `/shop` `/categories` `/category/:slug` `/concerns` `/concern/:slug`
`/best-sellers` `/product/:slug` `/search` `/routine` `/testimonials`
`/track-order` `/blogs` `/blogs/:slug` `/about` `/contact` `/faqs`
`/privacy-policy` `/terms-conditions` `/shipping-policy` `/refund-policy`
plus the checkout return pages `/shiprocket/return` `/order-placed/:id`
`/payment-failed`.

### Machine endpoints

`/robots.txt` `/sitemap.xml` `/feed.xml` `/llms.txt` `/ai.txt`.
The sitemap and the Merchant feed are published **only** in production mode.

### The read API (Cloudflare, no secrets)

`GET /api/health` `GET /api/catalog` `GET /api/catalog/:slug`
`GET /api/ratings` `POST /api/cart/validate` - in `src/api.ts`.

## Run it locally

```bash
npm install
npm run build
pm2 start ecosystem.config.cjs      # wrangler pages dev on :3000, staging mode
```

Staging mode means `noindex`, no sitemap, no feed - by design.

To simulate production mode (not committed):

```bash
npx wrangler pages dev dist --port 3100 \
  -b APP_ENV=production -b SITE_ORIGIN=http://localhost:3100
```

## Configuration

Cloudflare Pages environment variables, per environment. **Names only - no
values in this repo.** See `docs/01_ARCHITECTURE.md` section 10 for the full
table and for which ones are secrets.

Public: `APP_ENV`, `SITE_ORIGIN`, `BACKEND_ORIGIN`, `SUPABASE_URL`,
`SUPABASE_ANON_KEY`, `SOCIAL_PROOF_LIVE`, `GA4_ID`, `META_PIXEL_ID`,
`CLARITY_ID`, `ANALYTICS_FORCE`, `META_TEST_EVENT_CODE`, `META_FASTRR_EVENTS`,
`META_FASTRR_PURCHASE`, `SHIPROCKET_CHECKOUT_API_BASE`,
`SHIPROCKET_CHECKOUT_ENABLED`.

Secrets (Pages -> Settings -> Secrets): `META_CAPI_TOKEN` (Meta Conversions API relay;
see `docs/07_INTEGRATIONS_OPS.md` section 7 for the Fastrr / dedup policy), `SUPABASE_SERVICE_ROLE_KEY`,
`SHIPROCKET_API_KEY`, `SHIPROCKET_API_SECRET` (the long names `SHIPROCKET_CHECKOUT_API_KEY/_SECRET` also work),
`SHIPROCKET_WEBHOOK_TOKEN` (optional), `SUPABASE_ANON_KEY`.

**Pages quirk:** with a `wrangler.jsonc` present, Cloudflare Pages ignores dashboard *plain-text* variables
(secrets still apply). Non-secret preview values are therefore declared in `wrangler.jsonc` -> `env.preview.vars`.
`GET /api/health` returns presence booleans (never values) so you can see what a deployment really received.

**Standalone checkout:** `/api/shiprocket/*`, `/api/coupon/validate`, `/api/orders/info`, `/api/shipping/track` run on
Cloudflare and need nothing from the admin host. Register these in the Shiprocket dashboard: catalogue
`https://<host>/api/shiprocket/catalog/{products,collections,collection-products}` and order webhook
`https://<host>/api/shiprocket/webhook/order` (header `x-webhook-token` if `SHIPROCKET_WEBHOOK_TOKEN` is set).
`GET /api/shiprocket/catalog/check` lists products whose database row differs from the storefront.

`APP_ENV=production` **and** the production host are both required before any
page is indexable. Anything else is `noindex, nofollow` with no canonical, no
sitemap and no feed.

## Data

| What | Where | Change it in |
|---|---|---|
| Catalogue, prices, stock | Supabase `products` | the admin panel on Vercel |
| Build-time snapshot (fallback + drift baseline) | `src/data/products.json` | generated / maintained by hand, then `node scripts/catalog-drift.mjs` |
| Families, categories, concerns | `src/lib/catalog.ts` | `familyDefs`, `categories`, `concerns` |
| Ingredients and one-line benefits | `src/data/ingredients.json` | keyed by product slug |
| Routine copy (12 weeks) | `src/data/routine.ts` | the single place; kit PDPs reuse it |
| Ratings | Supabase `reviews` (`status = 1`), fallback `src/data/reviews.json` | `src/lib/ratings.ts` |
| Weekly orders ("47+ ordered this week") | Supabase RPC `weekly_units_by_sku`, base 47 | `src/lib/social.ts` |
| Site details, WhatsApp number, address | `src/data/site.json` | |

The registered address in `site.json` is the legal one; marketing copy says
Telangana, India.

## Docs

| File | What it is for |
|---|---|
| [`docs/00_OBJECTIVE.md`](docs/00_OBJECTIVE.md) | **Start here.** The objective, scope, acceptance criteria |
| [`docs/01_ARCHITECTURE.md`](docs/01_ARCHITECTURE.md) | How the system is put together; live vs target; the Shiprocket contract |
| [`SYSTEM_LITERACY.md`](SYSTEM_LITERACY.md) | Who owns what, what must never break, where to change things |
| [`docs/04_READINESS_ROLLBACK.md`](docs/04_READINESS_ROLLBACK.md) | The ordered cutover plan and how to undo it |
| [`docs/05_STATUS_LISTS.md`](docs/05_STATUS_LISTS.md) | What is confirmed, partial, unverified and broken |
| [`docs/07_INTEGRATIONS_OPS.md`](docs/07_INTEGRATIONS_OPS.md) | Every integration, its failure behaviour, what it needs from you |
| [`docs/ISSUE_LOG.md`](docs/ISSUE_LOG.md) | Decisions and open questions |
| `docs/02`, `docs/03`, `docs/06` | Dated evidence from the pre-cutover build. Historical, not a plan |

## Conventions

- Bump the `?v=` query on `style.css` / `app.js` / `checkout.js` in
  `src/components.tsx` after editing them; they are cached.
- Run `npm run build` before restarting `pm2`; `wrangler pages dev` serves
  `dist/`.
- Never push to `main`. Work goes to `prod-ready-storefront`.

## Deployment

Cloudflare Pages Git integration on the owner's account builds the
`prod-ready-storefront` branch. Deployments happen through that integration,
not from this repo or from a sandbox. `main` is not the deploy branch.
