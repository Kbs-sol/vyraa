# Status lists (as of this branch: prod-ready-storefront)

Labels: CONFIRMED (verified by running it) / PARTIAL / UNVERIFIED / BROKEN / USER ACTION.

## Confirmed
- Cloudflare Pages Git build of branch `prod-ready-storefront` succeeds; preview `https://prod-ready-storefront.vyraa.pages.dev` serves all routes (curl-verified).
- Staging safety: preview is `noindex, nofollow` (meta + X-Robots-Tag), `robots.txt` = `Disallow: /`, sitemap/feed 404 unless `APP_ENV=production` on the production host.
- Content/legal pages (Privacy, Terms, Shipping, Refund, FAQ, About, Contact, Journal + 9 articles) render in the new design; `/reviews` 301 -> `/testimonials`.
- Order-placed / payment-failed / Fastrr-return pages render and handle states (browser QA, desktop + mobile, no overflow).
- Product cards (Round 6): minimal borderless card, at most one pill (BEST SELLER on top hero singles, XX% OFF on kits/bundles), eyebrow, title, price + MRP, compact variant select, Add to cart. No star line, no "ordered this week" on cards (PDP still shows it). Playwright 390x844: 21 cards on home, 0 with >1 pill, 0 with proof text.
- PDP: BreadcrumbList + Product JSON-LD; AggregateRating only when reviews exist; weekly-orders box below gallery.
- Cart: coupon field, human error messages (expired / used / min-order / not-applicable / invalid / network), discount + total in summary, trust signals, empty-cart suggestions. Tested with MOCKED backend responses that use the real response shape of `/api/coupon/validate`.

- Round 6 QA (local, Playwright, Pixel 7 + desktop): All Products rail, slow auto-scrolling growth gallery (scrollLeft 15 -> 92 in 3.5 s), journal section, `/routine` in mobile category sheet, single sort chevron, uncropped blog hero, buy bar does not hide footer, Hair Fall concern page with FAQ, no page errors, also under an Instagram in-app UA and with blocked localStorage. Regression suites qa6/hdr/p4/p5/seo pass. Screenshots in `docs/qa/r6-*.png`.
- SEO (local `APP_ENV=production`): canonical `/shop?cat=kits` -> `/category/kits`; sitemap has `VYRA-OIL-500` and no `hVYRA`; feed `g:id` = `VYRA-OIL-500`; robots/sitemap/feed/llms/ai all 200. 301s: `/journal`, `/product/hVYRA-OIL-500`, `/product/hair-oil-500ml`, `/signup` (query string kept).
- Meta Pixel (forced on locally with a stubbed `fbq`): PageView, ViewContent, AddToCart, InitiateCheckout, Search carry `content_ids` (SKU), `content_type`, `contents`, `value`, `currency=INR`, `num_items`, unique `eventID`; each is mirrored to `/api/capi` with the same event id; no raw email in relay payloads.
- `/api/capi`: 202 `capi_disabled` without token; 400 on bad JSON; with a fake token it reaches Meta and Meta rejects the token (proves wiring, not delivery); token never appears in logs. Route-order bug (catch-all swallowing `/capi`) found and fixed.
- Round 7 QA (local, Playwright Pixel 7 390x844 + desktop): banner text, no header search icon, hamburger menu drawer (9 links in order), category sheet (no quick links, "Order by concern", X, swipe-down close), card review lines (17/21 cards; the rest have no reviews), gallery below Best Sellers, testimonials before founder, PDP "What is in it" accordion closed by default, Vyra-style reviews + sort, cart footer = Subtotal / You save / Checkout (16% of height), search X + typo/concern/category suggestions. Screenshots `docs/qa/r7-*.png`.
- Meta CAPI local test with mock Graph + test event code (see `docs/07_INTEGRATIONS_OPS.md` section 7): dedup ids match, test code attached, hashing, token never exposed, Fastrr policy matrix.
- Architecture boundary (docs/08_ARCH_BOUNDARY.md): grep for service-role / WABA / cron triggers in `src`, `public`, `wrangler.jsonc` returns no hits.

## Partial
- Weekly orders: UI + cached loader + SQL function written (`docs/sql/weekly_units_by_sku.sql`). Shows the 50+ floor everywhere today because the function is not yet installed in a Supabase project and `SUPABASE_URL` / `SUPABASE_ANON_KEY` are not set on Pages. Whitelist now = placed, confirmed, shipped, delivered (owner-confirmed admin statuses; cancelled excluded). Run `select status,count(*) from orders group by 1` once to confirm the stored spelling.
- Ratings: code now reads Supabase `reviews` (status=1) with a static fallback (`src/lib/ratings.ts`). Tested with a mock Supabase only; **Unverified** against the real project, and it stays on the static snapshot until `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set on Pages.
- Coupon preview calls `BACKEND_ORIGIN/api/coupon/validate`; real behaviour depends on that backend being reachable (CORS) from the Pages domain.
- Free-shipping progress bar: all orders ship free, so the bar says "Free shipping unlocked" (no threshold to progress towards).

## Unverified
- Real delivery of CAPI events to Meta and the dedup badge in Events Manager > Test events (needs the real `META_CAPI_TOKEN` Pages secret; only a fake token + mock Graph was used). Whether Fastrr also sends Purchase.
- Real Shiprocket Fastrr session/payment/return end-to-end (needs staging credentials and a test payment; not done: no real orders).
- iCarry shipment + tracking, Easebuzz WhatsApp payments, WABA templates/sends (backend repo audited, not exercised).
- Coupon behaviour against the live coupon table.
- Merchant Center / Meta Catalog sync (backend side).

## Unverified (Round 6)
- CAPI delivery to Meta with a real token (needs `META_CAPI_TOKEN`; use `META_TEST_EVENT_CODE` first). Purchase event end-to-end (needs a real paid order; none placed).
- Whether Shiprocket Fastrr already fires Meta InitiateCheckout/Purchase. If it does, set `META_FASTRR_EVENTS=1` to avoid double counting.
- Legal address vs live site (live crawl failed): storefront uses Mandamarri (Mancherial Dist., Telangana 504231) from `site.json`; owner to confirm.
- Rich Results Test / Search Console validation of Product, ProductGroup, FAQPage, HowTo (run after production deploy).
- Real Instagram in-app browser on a phone (emulated UA and blocked storage show no errors; Clarity's ~31% mobile script errors not reproduced locally).

## Not done yet (storefront)
- Phase 3 items below that are still open. (Analytics loaders, llms.txt and ai.txt are now done.)
- Phase 3 home/mobile polish: compress mobile hero, sticky search collapse, social proof higher, de-dupe product sections, "View full results" on desktop, 8-weeks badge, badge overlap, marquee speed, concern-card contrast, rail fade, bottom-nav priority, gallery swipe hint, PDP sticky-bar tuning, search empty/popular states, reviews filter.

## Broken
- None known in what was exercised.

## User action required
1. Cloudflare Pages env vars (names only): `APP_ENV` (`production` only on the real prod project), `SITE_ORIGIN`, `BACKEND_ORIGIN`, `LEGACY_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SOCIAL_PROOF_LIVE` (optional, `1` to show real weekly counts on staging).
2. Run `docs/sql/weekly_units_by_sku.sql` in Supabase after confirming the status values.
3. Give the GitHub Issue number/URL for coordination (none was identified to me; `docs/ISSUE_LOG.md` is the interim log).
4. Revoke the GitHub PAT used for pushing once finished.
5. Decide commerce-API scope (see ISSUE_LOG, decision D3).

## Phase 3 UX polish (this round)
Confirmed in browser (Playwright, 390px mobile + 1366px desktop, 0 overflow, no page errors):
- Mobile hero compressed: category rail, title, before/after, price and Add to bag / Buy now are all above the fold at 390x844. Desktop stays side-by-side.
- "8 weeks" badge on the AFTER photo. Hero hint reads "View full results" on desktop and "Tap to zoom results" on touch.
- Verified-only trust strip under the hero: 4.7/5 from 78 reviews (computed from reviews.json), "3000+ happy customers", ISO/GMP, free shipping. The reviewer's "10,000+ customers / 95% satisfaction" is NOT used (not substantiated).
- Duplicate "Explore all products" section removed. Best Sellers now ends with a "Browse all N products" button.
- Card badges no longer overlap: rank badge top-left, discount pill bottom-left.
- Marquee slowed (70s) and static for reduced-motion users. Concern cards have stronger contrast and hover/focus states. Category rail fades at the right edge until scrolled to the end.
- Mobile header: the search row collapses on scroll down and returns on scroll up or when the search is focused.
- Bottom nav: Shop / Categories / Bag (with count badge) / Track / Support. Reviews, Best Sellers, Concerns and Journal moved into the Categories sheet.
- Search: popular and recent searches on focus, an empty-result message with suggestions, recents saved in localStorage.
- /testimonials: canonical + title + description, new "Product reviews" tab with rating and product filters (52 five-star, 26 four-star; 3-and-below shows the empty message).
- Swipe affordances: gallery "Swipe" hint on touch (multi-image products only), arrow on the before/after note.
Not changed / open: add-to-cart toast already existed ("Added to your bag" + View bag) and was verified. The PDP sticky buy bar already existed and was verified to appear after the CTA scrolls away.

## Round 4 (this branch): Part 1 UX + Part 2 completion
Confirmed (browser + curl): PDP 2-column ingredient grid (production Supabase storage images, one-line benefits); "12 weeks / 90 days" everywhere; hero without Before/After pills or 8-weeks badge, per-image zoom, eager images, hair-oil-first link; `/routine` page + kit PDP routine block + nav/footer links; option buttons on every card grid (price, MRP, % OFF, image, link, cart SKU); one `% OFF` badge; bold border on top-4 best sellers; Shop by Concern fixed; Best Sellers arrows (desktop); mobile hero clearance, category fade, short search placeholder; Categories page redesign without "Or shop by concern"; weekly base 47, hidden without reviews; Cloudflare edge API (health, catalog, ratings, cart/validate); live ratings with fallback (mock); JSON-LD for list pages; `docs/06_QA_REPORT.md`, `docs/07_INTEGRATIONS_OPS.md`.
Partial: live ratings and weekly counts against the real Supabase project; mobile "12-Week Routine" is in the hero badge, footer and the mobile hamburger menu (Round 7 removed the Categories sheet quick links) but not a 6th bottom-nav tab.
Unverified: Shiprocket / Easebuzz / iCarry / WABA end to end; Lighthouse.
User action: set Pages variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_ENV` on Production only), run `docs/sql/weekly_units_by_sku.sql`, confirm order statuses (Q2), replace placeholder routine copy, give the Issue number, revoke the PAT.

## Round 5 (this branch): owner feedback, journey audit, SEO
Supersedes the Phase 3 notes above where they differ (the mobile search row no longer collapses on scroll; the basket is now called "cart").

Confirmed in browser (Playwright, Pixel 7 + 390px + 1366px; qa6, hdr, p4, p5 suites, 0 JS errors):
- Variant picker is a dropdown on every product card (short labels, no truncation); price, MRP, % off, image, link and add-to-cart SKU follow the selection.
- Hero product is the Healthy Hair Kit (Rs 729, MRP Rs 999) with a "what's in the kit" line; hero-to-trust-bar gap 90px -> 14px.
- Shop all: filter chips keep their place (active chip scrolled into view), `?cat=` survives reload and sort, `/category/{slug}` is the canonical for a filtered view.
- Cards are one height per grid (equal-height rows, 497px on mobile).
- Header flashing fixed: root cause was the scroll-driven collapse of the search row inside the sticky header (height 129<->59, 320 class toggles in a scroll). Removed; 0 toggles, constant 59px.
- Journey fixes from the audit: PDP "N ordered this week" line no longer overlapped by the image counter/Swipe hint; "bag/Add to bag" -> "cart/Add to cart" everywhere; cart drawer now has a "Prefer to order on WhatsApp?" link (prefilled message with items, total, coupon).
- SEO: titles <=66 chars, descriptions 104-157 chars on all indexable pages; canonical + `og:*` + `twitter:*` + `og:image:alt` + `og:locale en_IN` on every page; `/search` and `/track-order` are `noindex, follow` with no canonical; filtered shop canonicalises to the category; Product JSON-LD has url/mpn/category; Organization has contactPoint + address; sitemap 62 URLs, robots.txt valid (production-mode simulation).

Unverified: real Supabase data in the cards, Shiprocket Fastrr / Easebuzz / courier / WABA end-to-end (no live credentials used), Lighthouse / Core Web Vitals on the real Cloudflare edge, Google Rich Results validation.
Open: commerce functions on Cloudflare are still "Target" in `docs/01_ARCHITECTURE.md`.
