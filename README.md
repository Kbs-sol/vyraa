# Vyra Herbals storefront (Cloudflare Pages + Hono)

Storefront for `www.vyraherbals.com`. Server-rendered Hono app on Cloudflare Pages Functions. It holds **no secrets**.
Checkout, payments, orders, shipping and WhatsApp live in the Vercel backend (`Kbs-sol/vyra-herbal`, `admin.vyraherbals.com`); Supabase is the shared source of truth.

## What is here
- Pages: `/ /shop /categories /category/:slug /concerns /concern/:slug /best-sellers /product/:slug /search /routine /testimonials /track-order /blogs /blogs/:slug /about /contact /faqs`, legal pages, checkout return pages (`/shiprocket/return /order-placed/:id /payment-failed`).
- Machine endpoints: `/robots.txt /sitemap.xml /feed.xml /llms.txt /ai.txt` (sitemap/feed are production-only).
- **Edge API** (`/api/*`, `src/api.ts`, no secrets): `GET /api/health`, `GET /api/catalog`, `GET /api/catalog/:slug`, `GET /api/ratings`, `POST /api/cart/validate`.
- Product cards: size/pack option buttons (price, MRP, `% OFF`, image, link and add-to-cart SKU update together), one `% OFF` badge, bold border on the top-4 best sellers.
- PDP: 2-column ingredient grid with benefits (`src/data/ingredients.json`), kit routine block, reviews, "Alongside it".
- `/routine`: 12-week plan (`src/data/routine.ts` is the single place to edit the copy; the kit PDPs reuse it).
- Social proof: ratings/review counts from Supabase `reviews` (status=1) with static fallback (`src/lib/ratings.ts`); "N+ ordered this week" = base 47 + real 7-day units, shown only when the product has reviews (`src/lib/social.ts`).

## Run locally
```
npm install
npm run build
pm2 start ecosystem.config.cjs      # wrangler pages dev on :3000 (staging mode: noindex)
```
Production-mode simulation (not committed): `npx wrangler pages dev dist --port 3100 -b APP_ENV=production -b SITE_ORIGIN=http://localhost:3100`.

## Configuration (Cloudflare Pages variables; none are secrets)
`APP_ENV` (`production` only on the real Production environment), `SITE_ORIGIN`, `BACKEND_ORIGIN`, `LEGACY_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` (public anon key only), `SOCIAL_PROOF_LIVE` (`1` = live counts on staging), `GA4_ID`, `META_PIXEL_ID`, `CLARITY_ID`, `ANALYTICS_FORCE`.
Anything other than `APP_ENV=production` on the production host is `noindex`, with no canonical, sitemap or feed.

## Data
- Catalogue: `src/data/products.json` (build-time snapshot, 29 SKUs in 13 families). Drift check: `node scripts/catalog-drift.mjs`.
- Ratings: live from Supabase when configured, else `src/data/reviews.json` (78 reviews, 4.7/5).
- SQL to run once in Supabase: `docs/sql/weekly_units_by_sku.sql` (the `reviews` read policy already exists).

## Docs
`docs/01_ARCHITECTURE.md` (maps, webhooks, crons, env) - `02_SEO_FEED_REPORT.md` - `03_STAGING_TEST_REPORT.md` - `04_READINESS_ROLLBACK.md` - `05_STATUS_LISTS.md` - `06_QA_REPORT.md` - `07_INTEGRATIONS_OPS.md` - `ISSUE_LOG.md` - `SYSTEM_LITERACY.md`.

## Deployment
Cloudflare Pages Git integration on the owner's account builds branch `prod-ready-storefront`. Not deployed from the sandbox, never pushed to `main`.
