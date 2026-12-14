# Vyra Herbals storefront (Cloudflare Pages, Hono)

Independent storefront for `www.vyraherbals.com`. Holds no secrets and no business logic: it renders a static catalogue snapshot and talks to the backend (`Kbs-sol/vyra-herbal`, deployed on Vercel at `admin.<domain>`) for checkout, tracking and orders.

## Run locally
```
npm install
npm run build
cp .dev.vars.example .dev.vars   # optional; default is staging (noindex)
pm2 start ecosystem.config.cjs   # wrangler pages dev on :3000
```

## Configuration (Cloudflare Pages variables, non-secret)
`APP_ENV` (`production` only on the Production environment; anything else = staging/noindex), `SITE_ORIGIN`, `BACKEND_ORIGIN`, optional `LEGACY_ORIGIN`.

## Routes
`/ /shop /categories /concerns /category/:slug /concern/:slug /product/:slug /search /best-sellers /reviews /track-order`, checkout: `/shiprocket/return /order-placed/:id /payment-failed`, machine: `/robots.txt /sitemap.xml /feed.xml` (last two production only). Legacy content pages redirect to `LEGACY_ORIGIN`.

## Catalogue
`src/data/products.json` is the build-time snapshot. Check against Supabase: `SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/catalog-drift.mjs` (add `--write` to update prices). Seed a test DB: `scripts/seed-test-catalog.sql`.

## Docs
`docs/01_ARCHITECTURE.md`, `02_SEO_FEED_REPORT.md`, `03_STAGING_TEST_REPORT.md`, `04_READINESS_ROLLBACK.md`, `PHASE1_AUDIT_REPORT.md`.

## Deployment
Deployed by the owner (Cloudflare Pages). Not deployed from this sandbox. Status: staging-ready, pending the items marked "Requires user action" in `docs/04_READINESS_ROLLBACK.md`.
