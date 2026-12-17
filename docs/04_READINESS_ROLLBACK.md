# Production-readiness checklist, status matrix, rollback

## Status matrix
| Area | Status |
|---|---|
| UI port of vyraa review-version, sans typography, hero images | Confirmed |
| Staging noindex / feed+sitemap exclusion / env-aware canonical | Confirmed |
| Self-hosted fonts, hero AVIF/WebP + preload, CLS dimensions | Confirmed (markup); Lighthouse **Unverified** |
| Fastrr checkout hand-off (status->script->token->handler, payment iframe hook, failure guard) | Confirmed in code (ported from prod flow); end-to-end **Unverified** |
| Native Easebuzz/COD checkout on the new storefront | **Not implemented** (needs login/OTP). Fallback is WhatsApp ordering. Decision needed |
| Return page `/shiprocket/return`, `/order-placed/:id`, `/payment-failed`, `/track-order` (real iCarry tracking via backend) | Confirmed in code; needs backend running |
| Coupon entry in cart | Confirmed UI (mocked backend responses); real coupon table **Unverified** |
| Live price/stock sync | **Partial**: static snapshot + `scripts/catalog-drift.mjs`; no runtime fetch |
| Backend: single order model, exactly-once stock, shipment lock, WhatsApp COD advance, Easebuzz webhook, crons, CORS | Confirmed (tests/build) |
| Backend on Vercel / Supabase migration applied | **Requires user action** |
| Third-party dashboards (Easebuzz webhook URL, Meta webhook, Shiprocket webhook, iCarry, templates) | **Requires user action** |
| Blog/about/FAQ/policy pages | **Requires user decision** (see SEO report cutover note) |

## Go-live checklist (in order)
1. Apply SQL migrations 0001 and 0002 to Supabase (test first). 2. Seed test catalogue. 3. Deploy backend to Vercel on `admin.` subdomain with env names from `.env.example`. 4. Enable ONE scheduler (pg_cron **or** GitHub Actions). 5. Register Easebuzz webhook `https://admin.<domain>/api/payment/webhook`; Meta webhook `/api/webhooks/whatsapp`; Shiprocket webhook. 6. Run the staging script in `03_STAGING_TEST_REPORT.md`. 7. Deploy storefront to a Pages preview/staging domain; confirm noindex. 8. Resolve the content-page cutover note. 9. Run `catalog-drift.mjs` against production Supabase. 10. Switch `APP_ENV=production` on Pages Production env and on Vercel; move DNS. 11. Watch `order_events`, `message_queue` and Vercel logs for 24h.

## Rollback
* **Storefront:** Pages -> Deployments -> "Rollback" to the previous deployment (instant), or point `www` DNS back to the old Vercel site (TTL 300 recommended during cutover).
* **Backend:** Vercel -> Deployments -> Promote previous. Migrations are additive/idempotent (no destructive DDL), so no schema rollback is needed for app rollback.
* **Schedulers:** `select cron.unschedule(jobname) from cron.job where jobname like 'vyra_%';` or disable the GitHub workflow. Existing Vercel crons were never removed.
* **WhatsApp:** set `WHATSAPP_ENABLED=false` (kill switch) - customers' orders continue, messages queue.
* **Checkout:** disable Shiprocket in admin (`/admin/shiprocket`) - storefront falls back to WhatsApp ordering automatically.

## Security notes
* The GitHub PAT used for pushing is stored only in the sandbox credential store: **revoke it now**.
* Production debug scripts in the prod repo embed an anon JWT: remove/rotate.
* The test Supabase publishable key appears in this chat; it is public-by-design but treat the project as test-only.

## Round 4 rollback notes
- Roll back the storefront to commit `d34cb75` (previous verified preview) in Pages -> Deployments if the new cards/routine cause trouble.
- Live ratings kill switch: unset `SUPABASE_ANON_KEY` (or `SOCIAL_PROOF_LIVE`, on staging) and the site returns to static ratings and 47+.
- The edge API is read-only; removing `app.route('/api', api)` from `src/index.tsx` disables it without touching checkout (checkout talks to `BACKEND_ORIGIN`).
