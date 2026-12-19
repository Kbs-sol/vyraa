# Staging test report (sandbox, 2026-12-14)

> **Historical record - 2026-12-14, sandbox only.** It records what was
> tested then, against a build that predates the target architecture. It is
> kept for the manual test script and the catalogue-drift result. The plan
> actually being executed is `docs/04_READINESS_ROLLBACK.md`, and the
> backend it describes is the Vercel repo `Kbs-sol/vyra-herbal`.

Environment: `wrangler pages dev` (workerd) on the sandbox, built from this repo. No real orders, payments or WhatsApp messages were made.

## Storefront (this repo)
| Test | Result |
|---|---|
| `npm run build` | Pass (worker 168.8 kB) |
| `/ /shop /product/VYRA-OIL-200 /track-order /order-placed/123 /shiprocket/return` | 200 |
| `/product/hair-oil-200ml` | 301 -> `/product/VYRA-OIL-200` |
| Staging: `robots` meta, `X-Robots-Tag`, `robots.txt` | noindex / noindex / `Disallow: /` |
| Staging: `/sitemap.xml`, `/feed.xml` | 404 (excluded) |
| Production-mode simulation: robots meta, canonical, og:url | index,follow / canonical present / present |
| Production-mode: sitemap 51 URLs, feed 29 items, XML validity | Pass |
| Browser console on `/` (Playwright) | 0 errors/warnings |
| Fastrr hand-off against real Shiprocket | **Unverified** (needs backend + Shiprocket keys) |
| Catalogue drift vs test Supabase | snapshot 29 / DB 6 -> 23 missing: **seed required** (`scripts/seed-test-catalog.sql`) |

## Backend (`Kbs-sol/vyra-herbal`, branch `prod-ready`)
`tsc --noEmit` clean; `vitest` 13/13; `next build` success; SQL migration 0001 + behaviour tests passed on local Postgres (migration 0002 pg_cron/vault parts **not** executable locally).

## Not tested (need your accounts)
Easebuzz live/test payment, Easebuzz webhook delivery, iCarry booking/AWB, Meta WABA send/receive, Shiprocket webhook, Vercel/Cloudflare runtime, Lighthouse on a public URL.

## Suggested manual staging script
1. Run backend migrations 0001, 0002 and `scripts/seed-test-catalog.sql` in the test Supabase.
2. Vercel (staging project): `APP_ENV=staging`, `WHATSAPP_TEST_ALLOWLIST=<your number>`, test Easebuzz keys (`EASEBUZZ_ENV=test`).
3. Cloudflare Pages preview: leave `APP_ENV=staging`; set `BACKEND_ORIGIN` to the Vercel staging URL; add that origin to backend `STOREFRONT_ORIGINS`.
4. Website: add item -> Checkout -> (Fastrr or WhatsApp fallback) -> verify order row, one `stock_movements` row, `order_events` trail.
5. WhatsApp: message the bot -> product -> qty -> address -> choose Online and COD in turn -> pay with Easebuzz test card -> verify pending -> placed, single stock decrement, WABA `payment_confirmed`.
6. Replay the Easebuzz success callback twice: confirm no second order/stock movement.

## Round 4 additions
Full results: `docs/06_QA_REPORT.md`. Build: worker ~340 kB, passes. Edge API tested with curl: health, catalog, ratings, cart validate (unknown SKU, zero quantity, merged duplicates, bad JSON -> 400, unknown route -> 404). Live-ratings fallback tested with a mock Supabase up and down.
