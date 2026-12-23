# Issue / decision log (interim; paste into the GitHub Issue once its number is known)

## New requirements recorded
- R1 Add dynamic "47+ ordered this week" (base 47; was 50) to product cards and PDP (below gallery). Floor is 50+, never lower; from aggregated/cached server-side data; env-aware (live data only when `APP_ENV=production` or `SOCIAL_PROOF_LIVE=1`).
- R2 Add average rating /5, star visual, review count and review link on cards and PDP; empty state; accessible labels; verified data only; JSON-LD AggregateRating only when real.
- R3 Show product variant on every product card.
- R4 Include all of the above in desktop + mobile browser QA.

## Decisions
- D1 Storefront branch: `Kbs-sol/vyraa` -> `prod-ready-storefront` (never main). Deploy only via the user's Cloudflare Git integration. DONE, preview build success.
- D2 `/testimonials` is the canonical reviews URL (live site already uses it); `/reviews` 301s to it. DONE.
- D3 DECIDED AND IMPLEMENTED as Option A+ (owner asked to build it): read/validate API on Cloudflare (`src/api.ts`: health, catalog, ratings, cart/validate, no secrets); order/payment/shipping writes stay on Vercel. Option B (service-role key on the edge) is intentionally not done. Previously: where commerce API lives. Option A (recommended now): keep checkout/orders in the Vercel backend (already hardened: stock ledger, idempotent shipment claim), and add only light read endpoints on Cloudflare. Option B: build full Worker API (`/api/cart/validate`, `/api/orders`, ...) - larger change, needs Supabase service-role secret as a Pages secret. Needs owner decision.

- D4 Timeline claim is 12 weeks / 90 days everywhere (home, products, blogs, PDP, routine). DONE.
- D5 Ratings/review counts read from Supabase `reviews` (status=1) with static fallback. DONE in code; needs `SUPABASE_URL` + `SUPABASE_ANON_KEY` on Pages to go live.
- D6 "Ordered this week" hidden on products with no reviews; shown value = 47 + real 7-day units. DONE.
- D7 Marketing copy says "Telangana, India"; the registered address in `site.json` stays Mandamarri (legal). CONFIRMED by owner in Round 7: keep `32-75, CSP Road, Mandamarri, Mancherial (Dist.), Telangana - 504231, India`.

## Progress (this branch)
- Commits on `prod-ready-storefront`: content pages, order result pages, social proof, cart/coupon UI.
- Confirmed / partial / unverified / blocked: see `docs/05_STATUS_LISTS.md`.

## Questions for owner
- Q0 GitHub Issue number/URL for this log (still unknown)?
- Q-routine Replace the placeholder routine copy in `src/data/routine.ts` when ready (you said you will update it).
- Which GitHub Issue is the coordination log?
- Q2 ANSWERED (Round 7): admin order statuses are Placed, Confirmed, Shipped, Delivered, Cancelled; payment filter is Cash on Delivery / Online. SQL whitelist updated (see D21).
- Should staging show real weekly counts (`SOCIAL_PROOF_LIVE=1`) or always the floor?

## Round 5 (owner feedback, 10 items)
- Done: dropdown variants on cards; Healthy Hair Kit hero; shop filter state; hero gap; equal card sizes; SEO/meta review; journey audit; header flashing (root cause: scroll-driven search-row collapse); docs synced to `docs/00_OBJECTIVE.md`.
- D8 The basket is "cart" in all UI copy (was a mix of bag/cart).
- D9 The cart drawer offers a WhatsApp order link as a visible fallback (objective: WhatsApp when checkout cannot start). It never marks an order paid.
- Q0 still open: which GitHub Issue number is the coordination log?

## Round 6 (owner feedback: UI, SEO/AEO/GEO, Meta, boundary)
- D10 Card pill rule: BEST SELLER only on hero singles (top 1-2 by recent orders), XX% OFF on kits/bundles, never both. Ratings/weekly proof stay on PDP only.
- D11 Slug alias layer (`hVYRA-OIL-500` -> `VYRA-OIL-500`) lives in `src/lib/catalog.ts`; carts, reviews, URLs and redirects use it.
- D12 Product JSON-LD (priceValidUntil, shippingDetails, hasMerchantReturnPolicy, ProductGroup + AggregateOffer) is generated from `site.json.policy` and the catalog, not hard-coded.
- D13 `/llms.txt` is generated (`src/lib/llms.ts`); legal location Mandamarri. `ai.txt` v1.1 static.
- D14 Meta: browser Pixel + server relay `/api/capi` share `event_id`; Purchase id `pur_<orderId>` guarded in localStorage; `META_FASTRR_EVENTS=1` suppresses ours if Fastrr already fires them.
- D15 Boundary documented in `docs/08_ARCH_BOUNDARY.md`.
- Bug fixed: Hono catch-all `api.all('*')` was registered before `/capi`, so the relay returned 404. Catch-all now last.
- Owner actions: set `META_CAPI_TOKEN` as a Pages secret; rotate the Clarity API token and revoke the GitHub PAT that were pasted in chat; answer Q0/Q2; confirm legal address and routine copy.

## Round 7 (owner feedback: header/menu, cards, PDP, cart, search, Meta/Fastrr)
- D16 Top banner shows only `Free shipping · COD available`. Header search icon removed (search lives in the page search bar and the menu). On mobile a hamburger beside the logo opens a left drawer: Shop, Categories, 12-Week Routine, Best Sellers, Reviews, Journal, About, Contact, Track Order.
- D17 Category sheet: Quick links removed; "Or by concern" renamed "Order by concern"; X close button; swipe/drag down from the top grabber closes it.
- D18 Home: Growth Gallery (before/after) sits directly below Best Sellers; Customer testimonials sit before the Founder story. Cards show a minimal `star rating - N reviews` line (only when the product has real reviews; links to the PDP `#reviews`). This reverses the Round 6 rule D10 "no ratings on cards" at the owner's request; pills rule unchanged.
- D19 PDP: "What is in it" (ingredient images) is a closed-by-default accordion item before "How to use it". Reviews block matches the vyraherbals.com design: summary card (average, stars, based on N, 5 bars), black "Write a review" -> `/contact?topic=review&product=<name>` (contact form prefills the topic/message), sort select (Newest / Highest / Lowest), review cards with avatar, stars, name, date. No invented reviews.
- D20 Cart drawer footer holds only Subtotal, You save and Checkout (about 16% of the drawer height). Coupon, free-shipping note, trust line and WhatsApp fallback scroll with the items. Search box has an X clear button; search understands typos and maps words to concerns/categories ("hair fail" -> Hair Fall concern page and a related-chips row on `/search`).
- D21 SQL: `weekly_units_by_sku` counts statuses placed, confirmed, shipped, delivered (cancelled excluded). COD and Online both count. Run `select status, count(*) from orders group by 1` once to confirm the stored spelling.
- D22 Meta + Fastrr policy (owner confirmed Fastrr fires the Meta Pixel inside its checkout panel):
  - Fastrr owns **InitiateCheckout**: we do not send ours to Meta (GA4 `begin_checkout` still sent). Default ON; `META_FASTRR_EVENTS=0` turns our InitiateCheckout back on.
  - We own the funnel Fastrr cannot see: PageView, ViewContent, AddToCart, Search, and **Purchase** (`pur_<orderId>`, browser + CAPI, once per order). If Test events shows Fastrr ALSO sending Purchase, set `META_FASTRR_PURCHASE=1` so only one Purchase reaches Meta.
  - Why: Meta de-duplicates only when browser + server events share an event_id. Fastrr's events carry Fastrr's ids, so ours could never dedupe against them.
- Owner actions still open: set the REAL `META_CAPI_TOKEN` Pages secret (never given to me, so only tested with a fake token + mock Graph); Q0 GitHub Issue number; routine placeholder copy.
- PAT / Clarity token: owner says rotated/revoked. Nothing is stored in the repo; if the old PAT in the sandbox credential store is dead, pushes need a new token via the GitHub connection.

## Round 8 (owner feedback: standalone checkout, Preview verification, wishlist)
- D23 Root cause of the WhatsApp fallback: `checkout.js` called `BACKEND_ORIGIN` (`admin.vyraherbals.com`), which does not resolve yet. Fix: the storefront now owns the whole checkout API (same origin). Admin/Vercel is no longer on the purchase path.
- D24 Native Shiprocket Fastrr on Cloudflare: HMAC-signed token (`access-token/checkout`), webhook + redirect finalize that re-fetches the order from Shiprocket's authenticated Order Details API (a forged call cannot create an order), idempotent on `txn_id = SR-<id>`, server-side Purchase with `pur_<order>` event id, coupons re-priced from the database, guest order lookup requires the shipping email.
- D25 Product identity guard. Preview data check (`/api/shiprocket/catalog/check`) showed the Supabase `products` table holds 6 **synthetic staging rows** (ids 1-6, other handles and prices, e.g. id 1 = hair-oil-100ml at 349 vs 249 on the storefront) and none of ids 7-28/38. Shiprocket charges what the catalogue says, so a database row is trusted for an id only when its handle matches the storefront product (alias-aware); otherwise the storefront snapshot is served and used. Production must have real rows (owner action: load the live catalogue into Supabase, or confirm production already has it).
- D26 Pages ignores dashboard plain-text vars when `wrangler.jsonc` exists (observed: analytics off, `supabaseUrl:false` on Preview until vars were declared in `env.preview.vars`). Production block left untouched.
- D27 Supabase `sb_publishable_/sb_secret_` keys are not JWTs: sent as `apikey` only. Ratings/weekly-proof fetches switched to the same helper.
- D28 Wishlist: `localStorage` (`vyra_wish_v1`), hearts on cards and PDP, header count, `/wishlist` (noindex, robots-disallowed), `AddToWishlist` to Pixel + CAPI with one shared event_id, nothing sent on removal.
- Verified on Preview (commit b3f64cb): real Fastrr checkout opens (Shiprocket page: mobile number step, iframe `fastrr-boost-ui.pickrr.com`), no WhatsApp window; Pixel and CAPI share event ids for PageView / AddToCart / AddToWishlist; CAPI answers 200 from Graph with `events_received:1`.
- NOT verified (needs a real order, which I must not place): finalize against a live Shiprocket order, the webhook, order save into the real `orders` table (column names assumed from the Next.js implementation), server Purchase in Events Manager.
