# Issue / decision log (interim; paste into the GitHub Issue once its number is known)

## New requirements recorded
- R1 Add dynamic "50+ ordered this week" to product cards and PDP (below gallery). Floor is 50+, never lower; from aggregated/cached server-side data; env-aware (live data only when `APP_ENV=production` or `SOCIAL_PROOF_LIVE=1`).
- R2 Add average rating /5, star visual, review count and review link on cards and PDP; empty state; accessible labels; verified data only; JSON-LD AggregateRating only when real.
- R3 Show product variant on every product card.
- R4 Include all of the above in desktop + mobile browser QA.

## Decisions
- D1 Storefront branch: `Kbs-sol/vyraa` -> `prod-ready-storefront` (never main). Deploy only via the user's Cloudflare Git integration. DONE, preview build success.
- D2 `/testimonials` is the canonical reviews URL (live site already uses it); `/reviews` 301s to it. DONE.
- D3 OPEN: where commerce API lives. Option A (recommended now): keep checkout/orders in the Vercel backend (already hardened: stock ledger, idempotent shipment claim), and add only light read endpoints on Cloudflare. Option B: build full Worker API (`/api/cart/validate`, `/api/orders`, ...) - larger change, needs Supabase service-role secret as a Pages secret. Needs owner decision.

## Progress (this branch)
- Commits on `prod-ready-storefront`: content pages, order result pages, social proof, cart/coupon UI.
- Confirmed / partial / unverified / blocked: see `docs/05_STATUS_LISTS.md`.

## Questions for owner
- Which GitHub Issue is the coordination log?
- Are order `status` values for paid orders exactly: placed, confirmed, paid, processing, shipped, out_for_delivery, delivered, completed?
- Should staging show real weekly counts (`SOCIAL_PROOF_LIVE=1`) or always the floor?
