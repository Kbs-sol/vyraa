## Round 8: standalone Cloudflare checkout, Fastrr verified on Preview, wishlist

Branch `prod-ready-storefront` (latest commit builds green on Cloudflare Pages). **Please do not merge to `main` until you have tested Preview yourself.**

### What changed
- **Checkout no longer touches `admin.vyraherbals.com`.** The WhatsApp fallback was caused by `checkout.js` calling that unresolvable host. The storefront now serves `/api/shiprocket/{status,token,finalize,webhook/order,catalog/*,catalog/check}`, `/api/coupon/validate`, `/api/orders/info` and `/api/shipping/track` itself.
- Orders are saved to Supabase only after the order is re-fetched from Shiprocket's authenticated Order Details API, so a forged webhook or redirect cannot create an order. Saves are idempotent on `txn_id = SR-<id>`.
- **Wishlist**: `localStorage` hearts on cards and the PDP, a header count, a `/wishlist` page (noindex), and `AddToWishlist` sent to the Pixel and CAPI with one shared event id.
- `wrangler.jsonc` now declares the non-secret preview vars under `env.preview.vars`. Cloudflare Pages ignored the dashboard plain-text vars once a wrangler config existed.
- `/api/health` now reports which bindings are present (booleans only, never values).

### Verified on Preview (staging, no real order placed)
- `/api/shiprocket/status` is `enabled:true`. `/api/shiprocket/token` returns a real Shiprocket token.
- Clicking **Checkout securely** opens the real Fastrr checkout (Shiprocket "Enter mobile number" screen, iframe `fastrr-boost-ui.pickrr.com`) and does not open WhatsApp.
- Meta Pixel `1569572978553879` and `/api/capi` carry the same event ids for PageView, AddToCart and AddToWishlist. CAPI returned 200 from Graph with `events_received:1`.
- Wishlist works on cards, the PDP and the `/wishlist` page, persists across reload, and removing sends nothing to Meta.

### NOT verified, because it needs a real paid order
Finalize against a live Shiprocket order, the webhook, the insert into the real `orders` table, and the server-side Purchase in Events Manager. Column names come from the Next.js implementation, so a first real or test order should be watched.

### Questions / needed from you
1. **`products` table is not the live catalogue.** `/api/shiprocket/catalog/check` shows 6 synthetic rows (ids 1-6, e.g. id 1 `hair-oil-100ml` at 349 vs 249 on the storefront) and none of ids 7-28/38. Shiprocket charges what the catalogue says, so I only trust a DB row when its handle matches the storefront product; otherwise the storefront snapshot is used. Is production Supabase the same project? If so, please load the real catalogue, or confirm which database holds it.
2. **Shiprocket dashboard registration.** Please register the catalogue URLs `https://<host>/api/shiprocket/catalog/{products,collections,collection-products}` and the order webhook `https://<host>/api/shiprocket/webhook/order` for the host you will use. Do you want an `x-webhook-token`? If yes, add `SHIPROCKET_WEBHOOK_TOKEN` as a secret and the same header in Shiprocket.
3. **API base.** Preview talks to the live `checkout-api.shiprocket.com` (default). Should staging use `https://fastrr-api-dev.pickrr.com` (`SHIPROCKET_CHECKOUT_API_BASE`) with dev keys, so a test order cannot be a real charge?
4. **Courier booking and WhatsApp.** Cloudflare saves the order with `delivery_status = 'Pending Sync'` and does not book the courier or write `message_queue`. Until the Vercel project is live, nobody books shipments. Is that acceptable, or should the Vercel sync job be live before production?
5. **Meta Purchase.** Our Purchase (`pur_<orderId>`) is sent by the server and the browser. After a test order, check Events Manager > Test events (`TEST15420`). If Fastrr also sends Purchase, set `META_FASTRR_PURCHASE=1`.
6. **Production vars.** I left the production block in `wrangler.jsonc` unchanged. Pages ignores dashboard plain-text vars when a wrangler config exists, so production will need the same treatment (an `env.production.vars` block, or removing the config). Do you prefer I add it?
7. **Test event code.** `TEST15420` currently returns "does not match an active Test Events session" until the Test Events tab is open in Events Manager. Open it while testing.
8. **Other open PRs (#1, #2)** are from others. I have not touched them.
