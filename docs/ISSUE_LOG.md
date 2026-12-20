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
- D7 Marketing copy says "Telangana, India"; the registered address in `site.json` still says Mandamarri (legal). DONE / owner to confirm.

## Progress (this branch)
- Commits on `prod-ready-storefront`: content pages, order result pages, social proof, cart/coupon UI.
- Confirmed / partial / unverified / blocked: see `docs/05_STATUS_LISTS.md`.

## Questions for owner
- Q0 GitHub Issue number/URL for this log (still unknown)?
- Q-routine Replace the placeholder routine copy in `src/data/routine.ts` when ready (you said you will update it).
- Which GitHub Issue is the coordination log?
- Q2 Are order `status` values for paid orders exactly: placed, confirmed, paid, processing, shipped, out_for_delivery, delivered, completed?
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
