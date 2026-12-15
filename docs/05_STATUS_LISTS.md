# Status lists (as of this branch: prod-ready-storefront)

Labels: CONFIRMED (verified by running it) / PARTIAL / UNVERIFIED / BROKEN / USER ACTION.

## Confirmed
- Cloudflare Pages Git build of branch `prod-ready-storefront` succeeds; preview `https://prod-ready-storefront.vyraa.pages.dev` serves all routes (curl-verified).
- Staging safety: preview is `noindex, nofollow` (meta + X-Robots-Tag), `robots.txt` = `Disallow: /`, sitemap/feed 404 unless `APP_ENV=production` on the production host.
- Content/legal pages (Privacy, Terms, Shipping, Refund, FAQ, About, Contact, Journal + 9 articles) render in the new design; `/reviews` 301 -> `/testimonials`.
- Order-placed / payment-failed / Fastrr-return pages render and handle states (browser QA, desktop + mobile, no overflow).
- Product cards: variant line, rating (`4.8/5 · 25 reviews`, aria-label, link to PDP reviews), "No reviews yet" empty state, "50+ ordered this week".
- PDP: BreadcrumbList + Product JSON-LD; AggregateRating only when reviews exist; weekly-orders box below gallery.
- Cart: coupon field, human error messages (expired / used / min-order / not-applicable / invalid / network), discount + total in summary, trust signals, empty-cart suggestions. Tested with MOCKED backend responses that use the real response shape of `/api/coupon/validate`.

## Partial
- Weekly orders: UI + cached loader + SQL function written (`docs/sql/weekly_units_by_sku.sql`). Shows the 50+ floor everywhere today because the function is not yet installed in a Supabase project and `SUPABASE_URL` / `SUPABASE_ANON_KEY` are not set on Pages. Status whitelist in the SQL must be checked against real `orders.status` values.
- Ratings: computed from the static `src/data/reviews.json` snapshot (78 reviews, copied from the live site). Not yet read from Supabase `reviews` (status=1). Values are real review rows, not invented, but are a build-time snapshot.
- Coupon preview calls `BACKEND_ORIGIN/api/coupon/validate`; real behaviour depends on that backend being reachable (CORS) from the Pages domain.
- Free-shipping progress bar: all orders ship free, so the bar says "Free shipping unlocked" (no threshold to progress towards).

## Unverified
- Real Shiprocket Fastrr session/payment/return end-to-end (needs staging credentials and a test payment; not done: no real orders).
- iCarry shipment + tracking, Easebuzz WhatsApp payments, WABA templates/sends (backend repo audited, not exercised).
- Coupon behaviour against the live coupon table.
- Merchant Center / Meta Catalog sync (backend side).

## Not done yet (storefront)
- Meta Pixel, GA4, Microsoft Clarity loaders + events (env-driven). Prod reference files `src/utils/analytics.ts`, `metaCapi.ts`, `Components/Common/AnalyticsLoader.tsx` not yet ported.
- `llms.txt` / `ai.txt` routes (live site serves both with 200).
- Phase 3 home/mobile polish: compress mobile hero, sticky search collapse, social proof higher, de-dupe product sections, "View full results" on desktop, 8-weeks badge, badge overlap, marquee speed, concern-card contrast, rail fade, bottom-nav priority, gallery swipe hint, PDP sticky-bar tuning, search empty/popular states, reviews filter.
- Cloudflare commerce API Worker (`/api/cart/validate`, `/api/orders`, ...): not built. Checkout/orders currently live in the Vercel backend; moving them is a scope decision (below).
- Full page-by-page QA report for home/shop/search/category/concern/PDP/track-order (screenshots exist in `docs/qa/`, report not written).

## Broken
- None known in what was exercised.

## User action required
1. Cloudflare Pages env vars (names only): `APP_ENV` (`production` only on the real prod project), `SITE_ORIGIN`, `BACKEND_ORIGIN`, `LEGACY_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SOCIAL_PROOF_LIVE` (optional, `1` to show real weekly counts on staging).
2. Run `docs/sql/weekly_units_by_sku.sql` in Supabase after confirming the status values.
3. Give the GitHub Issue number/URL for coordination (none was identified to me; `docs/ISSUE_LOG.md` is the interim log).
4. Revoke the GitHub PAT used for pushing once finished.
5. Decide commerce-API scope (see ISSUE_LOG, decision D3).
