# SYSTEM_LITERACY (for engineers and AI assistants working on Vyra Herbals)

Read this first. It says who owns what, what must never be broken, and where to change things.

## The three systems
| System | Repo / host | Owns | Never put here |
|---|---|---|---|
| Storefront | `Kbs-sol/vyraa` (this repo) -> Cloudflare Pages `www.vyraherbals.com` | Pages, SEO, feeds, cart UI, catalogue display, read-only edge API | Secrets, payment logic, order writes |
| Backend / Admin / WABA | `Kbs-sol/vyra-herbal` -> Vercel `admin.vyraherbals.com` | Pricing of record, coupons, Shiprocket Fastrr session, Easebuzz, iCarry, orders, stock ledger, WhatsApp bot, crons, webhooks | Storefront pages |
| Database | Supabase | Single source of truth (`products`, `orders`, `order_items`, `reviews`, `product_ingredients`, `message_queue`, `stock_movements`, `order_events`) | - |

Rule: a valid website order must survive a Vercel/WABA outage in the sense that already-verified orders stay valid and messages queue. The storefront never trusts browser prices: the backend re-prices every order from the database.

## Golden rules
1. Never push to `main`. Storefront work goes to `prod-ready-storefront`; deploy happens only through the owner's Cloudflare Git integration.
2. Never take real payments/orders, send real WhatsApp messages, change prod DNS/env, or expose secrets. Only public anon keys may appear in Pages variables.
3. Staging is `noindex` by design. Indexing needs `APP_ENV=production` AND the production host (`src/env.ts`).
4. Social proof must be real: ratings come from review rows, weekly orders from the aggregate RPC. Do not invent numbers. The only fixed number is the base of 47 for "ordered this week".
5. Timeline claim is **12 weeks / 90 days** everywhere. No "8 weeks", "60 days" or "3-4 months".
6. Do not add `kv_namespaces` or cron `triggers` to `wrangler.jsonc` if hosted deploy might be used.

## Where to change things
| Want to change | Edit |
|---|---|
| Product price/name/images | `src/data/products.json` then run the drift check against Supabase |
| Variants / families / categories / concerns | `src/lib/catalog.ts` (`familyDefs`, `categories`, `concerns`) |
| Ingredient images + one-line benefits | `src/data/ingredients.json` (keyed by product slug) |
| Routine copy (kit PDPs and `/routine`) | `src/data/routine.ts` only |
| Product card markup | `ProductCard` / `VariantRows` in `src/components.tsx`; behaviour in `public/static/app.js` (`pickOption`, `applyVariant`) |
| Ratings source | `src/lib/ratings.ts` (live) + `src/data/reviews.json` (fallback) |
| Weekly orders | `src/lib/social.ts` (`FLOOR = 47`), SQL `docs/sql/weekly_units_by_sku.sql` |
| Edge API | `src/api.ts` |
| SEO (robots, sitemap, feed) | `src/seo.ts`, `src/env.ts` |
| Checkout client | `public/static/checkout.js` (talks only to `BACKEND_ORIGIN`) |

## Conventions
- Bump `?v=` on `style.css` / `app.js` / `checkout.js` in `components.tsx` after editing them (they are cached).
- Card variant data is serialised on the article (`data-v`, `data-sel`); the client only switches among SKUs that exist in the catalogue, so it cannot invent a price.
- The cart stores `{sku, qty}` in `localStorage` (`vyra_cart_v2`); prices are looked up from the catalogue and re-priced by the backend at checkout.
- Run `npm run build` before `pm2 restart webapp`; `wrangler pages dev` serves `dist/`.
- Legal address in `src/data/site.json` still says Mandamarri on purpose (registered address). Marketing copy says Telangana, India.

## Failure behaviour (designed)
| Failure | Result |
|---|---|
| Supabase slow/down | Ratings fall back to `reviews.json`; weekly count falls back to 47+; pages still 200 (700 ms timeout) |
| Backend (Vercel) down | Browsing and cart work; checkout status call fails -> WhatsApp ordering fallback |
| WABA down | Orders unaffected; notifications wait in `message_queue` |
