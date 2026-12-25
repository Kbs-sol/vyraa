# Production setup - Cloudflare Pages storefront (`Kbs-sol/vyraa`)

Step-by-step, from "preview works" to "www.vyraherbals.com is live on this repo".
Companion guide for the Vercel side: `docs/handoff/05_PRODUCTION_SETUP_VERCEL.md` in `Kbs-sol/vyra-herbal`
(branch `round9-event-driven`).

**Never paste a real secret into a file, a chat or a GitHub comment.** Every `<...>` below is a placeholder you
fill in the Cloudflare / Vercel / Supabase dashboards. Items marked **[OWNER]** need your decision or your hands.

Status legend used in this file: **Code confirmed** = written + tested locally against mocks. **Not yet exercised live** =
needs your real credentials; nothing here has taken a real payment, booked a real parcel or sent a real WhatsApp.

---

## 0. The picture in one minute

```
 shopper (mobile)                                                          admin team
      |                                                                        |
      v                                                                        v
 www.vyraherbals.com  (Cloudflare Pages: this repo)            admin.vyraherbals.com (Vercel: vyra-herbal)
  - pages, cart, SEO, feeds                                     - admin dashboard
  - /api/shiprocket/token, finalize                             - bulk WhatsApp campaigns
  - /api/shiprocket/webhook/order   <---- Shiprocket Fastrr     - /api/webhooks/whatsapp  <---- Meta WABA
  - /api/shiprocket/catalog/*       <---- Shiprocket pulls      - /api/cron/*  (safety net, every 10 min)
  - /api/icarry/webhook             <---- iCarry status         - /api/otp/send|verify (immediate)
  - Meta Pixel + CAPI                                                  ^
      |   on a NEW order, inside ctx.waitUntil (same invocation):      |  pg_cron + pg_net  (or GitHub Actions)
      |    1 stock  2 coupon  3 iCarry booking  4 WhatsApp order_placed  5 CAPI Purchase
      v                                                                |
 Supabase  (obbohecegyagnqufelpx)  <-----------------------------------+   both runtimes read/write the same tables
```

* **Instant path (Cloudflare):** the order is saved with `delivery_status='Pending Sync'`; seconds later, in the same
  invocation, iCarry is booked and WhatsApp `order_placed` is sent; the row becomes `Booked` / `Unassigned`.
* **Safety net (Vercel):** every 10 min `/api/cron/scheduled-communications` finishes any order still `Pending Sync`
  (aged 3 min - 7 days) and sends the delayed marketing messages. It cannot double-book or double-send (shared
  `claim_shipment_booking` lock, `shipment_id` guard, `message_queue.dedupe_key`).
* **Vercel down:** browsing, cart, checkout, order saving, courier booking and the order WhatsApp all still work from
  Cloudflare. Only admin screens, bulk campaigns and delayed marketing messages pause (queued, not lost).
* **Cloudflare is the only thing the shopper touches.** The shopper is never sent to the admin host.
* **Website <-> Vercel does not go through Supabase for requests.** They do not call each other in the order path. They
  share state through the database (orders, `message_queue`, locks). That is deliberate: no HTTP hop to fail.
* **Supabase free-tier load:** page renders use a Cache-API cache (30 min) and `s-maxage` edge cache; catalogue pulls
  by Shiprocket are cached 5 min at the edge; the 10-min cron does ~5 small reads when idle (144 runs/day). If you
  later outgrow the free tier, the first upgrade is Supabase Pro, not an architecture change.

---

## 1. Accounts and what you need in hand

| Need | Where | Used for |
|---|---|---|
| Cloudflare account with Pages project `vyraa` (Git-connected to `Kbs-sol/vyraa`) | dash.cloudflare.com | storefront |
| DNS for `vyraherbals.com` (Cloudflare DNS recommended) | registrar / CF | www + admin records |
| Supabase **prod** project `obbohecegyagnqufelpx` | supabase.com | source of truth |
| Shiprocket Checkout (Fastrr) API key + secret (prod) | Shiprocket -> Settings -> API | checkout token + order details |
| iCarry username + API key, pickup address id | icarry.in -> Settings -> API | courier |
| Meta WABA: permanent access token, phone number id, approved templates | Meta Business | WhatsApp |
| Meta Pixel `2570242623347832` + CAPI access token | Events Manager | tracking |
| GA4 `G-K0F7N513MS`, Clarity `y3av3vsjqk` | already in `wrangler.jsonc` | analytics |

---

## 2. Supabase (prod `obbohecegyagnqufelpx`)  [OWNER]

1. **Never point prod CF at the test project.** `wrangler.jsonc env.production.vars.SUPABASE_URL` is already
   `https://obbohecegyagnqufelpx.supabase.co`; the Preview env uses `https://pqveoplkrcxnpexwafgv.supabase.co`.
2. Apply the migrations from `Kbs-sol/vyra-herbal` (branch `round9-event-driven`) in the SQL editor, in order:
   `supabase/migrations/20261214000001_commerce_foundation.sql` then `...0002_cron_schedules.sql` (the second one only
   creates a helper and schedules nothing). Both are idempotent (`create ... if not exists` / `create or replace`).
   Back up first (Dashboard -> Database -> Backups). **Not yet run against prod from this repo.**
3. The **test** project `products` table holds 6 synthetic rows (ids 1-6). They must never be copied to prod. Prod must
   hold your real catalogue (29 SKUs) - confirm with
   `curl -s https://www.vyraherbals.com/api/shiprocket/catalog/products?page=1` after the cutover.
4. Keys (Dashboard -> Settings -> API Keys): copy the **publishable/anon** key and the **secret/service-role** key.
   New-style keys (`sb_publishable_...`, `sb_secret_...`) work; the code sends them in the `apikey` header only.
5. RLS: the anon key must only be able to read catalogue rows. The service-role key is used only by server code
   (CF Worker, Vercel). It must never reach a browser.
6. `notify_user_registered` trigger/webhook: **no file in either repo defines it.** The new design does not need it:
   the 3-hour welcome promo is found by the safety-net cron by scanning `users.created_at`. If your prod project
   already has a Database Webhook with that name, tell me its target URL on PR #3; otherwise do not create one.

---

## 3. Cloudflare Pages project

### 3.1 Build settings (already working on the preview)
* Framework preset: none. Build command: `npm run build`. Output dir: `dist`. Node 20+.
* Production branch: **`main`**. Preview branches: everything else (incl. `prod-ready-storefront`).

### 3.2 Non-secret variables = `wrangler.jsonc`
Pages **ignores plain-text variables typed in the dashboard when a wrangler config exists**; only Secrets come from the
dashboard. So non-secret values live in `wrangler.jsonc`:
* `env.production.vars` (branch `main` -> www.vyraherbals.com) - already filled in (see the file).
* `env.preview.vars` (every other branch) - test Supabase, test pixel `1569572978553879` + `META_TEST_EVENT_CODE`.

Production values currently committed (confirm the two **[OWNER]** ones on PR #3):

| Var | Prod value | Note |
|---|---|---|
| `APP_ENV` | `production` | anything else = staging = noindex + no courier + no WhatsApp |
| `SITE_ORIGIN` / `BACKEND_ORIGIN` | `https://www.vyraherbals.com` / `https://admin.vyraherbals.com` | |
| `SUPABASE_URL` | `https://obbohecegyagnqufelpx.supabase.co` | |
| `META_PIXEL_ID` | `2570242623347832` **[OWNER]** | the Shiprocket Fastrr dashboard pixel (see section 8) |
| `META_FASTRR_EVENTS` / `META_FASTRR_PURCHASE` | `1` / `1` **[OWNER]** | Fastrr already fires InitiateCheckout/Purchase to that pixel, so the storefront does not duplicate them |
| `GA4_ID`, `CLARITY_ID` | `G-K0F7N513MS`, `y3av3vsjqk` | |
| `SHIPROCKET_CHECKOUT_API_BASE` | `https://checkout-api.shiprocket.com` | staging is `https://fastrr-api-dev.pickrr.com` |
| `SHIPROCKET_CHECKOUT_ENABLED` | `true` | `false` = WhatsApp-ordering fallback |
| `WHATSAPP_ENABLED` | `true` | kill switch |
| `WHATSAPP_TEMPLATE_ORDER_PLACED` / `_LANGUAGE` | `order_placed` / `en` | must match the approved template |
| `ICARRY_PICKUP_ADDRESS_ID` | `1` **[OWNER: confirm]** | iCarry -> Settings -> Pickup addresses |
| `ICARRY_ORIGIN_PINCODE` | `504231` | Mandamarri |
| `ICARRY_BOOK_ON_CREATE` | `true` | `false` = save-only in iCarry (you assign courier there) |
| `META_TEST_EVENT_CODE` | **absent on purpose** | if set in prod, CAPI events are test traffic and never optimise ads |

Optional (add to `env.production.vars` only if you need them): `ICARRY_SELECT_CHEAPEST` (default cheapest-first),
`ICARRY_COURIER_PRIORITY` (comma list of courier ids), `ICARRY_MAX_COURIER_ATTEMPTS` (default 5),
`WHATSAPP_TRACK_BUTTON_FALLBACK`, `WHATSAPP_SEND_ORDER_PLACED=false` (turn off only the order message).

### 3.3 Secrets (dashboard -> Pages -> vyraa -> Settings -> Variables and Secrets -> **Production** -> Add -> *Encrypt*)

Do it for **Production** and (with test/staging values) **Preview**. Names only:

```
SUPABASE_ANON_KEY            publishable/anon key of the project of that environment
SUPABASE_SERVICE_ROLE_KEY    secret/service-role key of the project of that environment
SHIPROCKET_API_KEY           Shiprocket Checkout API key        (also accepted as SHIPROCKET_CHECKOUT_API_KEY)
SHIPROCKET_API_SECRET        Shiprocket Checkout API secret     (also accepted as SHIPROCKET_CHECKOUT_API_SECRET)
SHIPROCKET_WEBHOOK_TOKEN     random string you invent (section 6.3)  - optional but recommended
META_CAPI_TOKEN              Events Manager -> Pixel -> Settings -> Conversions API -> Generate access token
ICARRY_USERNAME              iCarry login
ICARRY_KEY                   iCarry API key (iCarry also sends it back as `token` on webhooks)
WHATSAPP_ACCESS_TOKEN        permanent system-user token
WHATSAPP_PHONE_NUMBER_ID     numeric id (not a secret, but keep it with the token)
```

Bulk alternative (a local file you delete afterwards, never committed):
`npx wrangler pages secret bulk secrets.json --project-name vyraa` with `{"NAME":"value",...}`.

Staging-only escape hatches (Preview env, leave unset in Production):
`STAGING_ALLOW_FULFILMENT=true` (lets preview book iCarry), `WHATSAPP_TEST_ALLOWLIST=9876543210,...` (the only numbers a
non-production deployment may message), `STAGING_ALLOW_MARKETING_EVENTS=true`.

### 3.4 Paste-ready local file for a fresh clone (`.dev.vars`, never committed)

```ini
APP_ENV=staging
SITE_ORIGIN=http://localhost:3000
BACKEND_ORIGIN=https://admin.vyraherbals.com
SUPABASE_URL=https://pqveoplkrcxnpexwafgv.supabase.co
SUPABASE_ANON_KEY=<test anon key>
SUPABASE_SERVICE_ROLE_KEY=<test service key>
SHIPROCKET_API_KEY=<key>
SHIPROCKET_API_SECRET=<secret>
SHIPROCKET_CHECKOUT_API_BASE=https://checkout-api.shiprocket.com
SHIPROCKET_CHECKOUT_ENABLED=true
SHIPROCKET_WEBHOOK_TOKEN=<random>
META_PIXEL_ID=1569572978553879
META_TEST_EVENT_CODE=TEST15420
META_CAPI_TOKEN=<token>
ANALYTICS_FORCE=1
ICARRY_USERNAME=<u>
ICARRY_KEY=<k>
ICARRY_PICKUP_ADDRESS_ID=1
ICARRY_ORIGIN_PINCODE=504231
WHATSAPP_ENABLED=false
```
(`.dev.vars.example` in the repo has the full list with comments.)

---

## 4. DNS and domains  [OWNER]

| Record | Type | Value | Proxy | Notes |
|---|---|---|---|---|
| `www` | CNAME | `vyraa.pages.dev` | proxied | add `www.vyraherbals.com` as a Pages **custom domain** (Pages -> Custom domains) so CF issues the cert |
| `@` (apex) | CNAME (flattened) | `vyraa.pages.dev` | proxied | the app does **not** redirect apex to www. Add a Cloudflare **Redirect Rule** (Rules -> Redirect Rules): host `vyraherbals.com` -> `https://www.vyraherbals.com${uri}` 301, preserve query string (keeps `fbclid`/`utm_*`). Do not also add `vyraherbals.com` as a Pages custom domain |
| `admin` | CNAME | `cname.vercel-dns.com` (or the value Vercel shows) | **DNS only (grey cloud)** | add `admin.vyraherbals.com` in Vercel -> Project -> Domains. Do **not** proxy it through Cloudflare unless you know why |
| MX / TXT (mail, SPF, DKIM, Meta domain verification) | unchanged | | | do not touch |

Cutover order (nothing changes for shoppers until step 4):
1. Merge/prepare the Pages `main` branch (section 9) - the deploy builds but `www` still points to the old Next.js app.
2. Test on `https://prod-ready-storefront.vyraa.pages.dev` (section 10).
3. Lower the TTL of the current `www` record to 300 s a day before.
4. Pages -> Custom domains -> add `www.vyraherbals.com` and `vyraherbals.com`; switch the DNS records above.
5. Re-run the post-cutover checks (section 11). **Rollback:** point `www` back to the old target (TTL 300 s) - 5 minutes.

---

## 5. Webhooks and connector URLs on the storefront (all public HTTPS, prod host)

| Who calls | URL | Auth | Registered where |
|---|---|---|---|
| Shiprocket (product pull) | `https://www.vyraherbals.com/api/shiprocket/catalog/products` | public by design | Shiprocket dashboard **(done by you)** |
| Shiprocket (collection pull) | `.../api/shiprocket/catalog/collections` | public | done |
| Shiprocket (collection products pull) | `.../api/shiprocket/catalog/collection-products` | public | done |
| Shiprocket order webhook | `.../api/shiprocket/webhook/order` | optional header token (6.3); order is re-fetched from Shiprocket and verified anyway | done (Real Time on, Shop Domain `vyraherbals.com`) |
| Browser | `/api/shiprocket/token`, `/api/shiprocket/finalize` | origin check + rate limit | n/a |
| iCarry status | `https://www.vyraherbals.com/api/icarry/webhook` | `token` field == your iCarry API key | iCarry -> Settings -> Webhooks (section 7) |
| Customer tracking | `/track-order` page -> `POST /api/shipping/track` | order id/AWB + delivery phone | n/a |
| Health | `GET /api/health` | public, booleans only | n/a |

---

## 6. Shiprocket Fastrr

### 6.1 Keys and base
* Prod: base `https://checkout-api.shiprocket.com`, your live key + secret. The code signs each request with
  `X-Api-Key` + `X-Api-HMAC-SHA256` (HMAC of the body with the secret) and never logs either.
* There are no Fastrr test keys. Test with the **real keys** and a coupon that makes the order total 0 / 100% off
  (a coupon you create for this, limited to one use, deleted afterwards). Do not do this on production traffic hours.
* Do I have to add the preview domain in the Fastrr dashboard? Fastrr loads its checkout UI from a script served by
  Shiprocket and authenticates the **server-side token request**, not the page origin, so `*.pages.dev` normally works
  without registration. **Not yet verified against a live Fastrr account** - if the checkout popup refuses to open on the
  preview, the dashboard's "Allowed domains / Shop Domain" setting is the first place to add
  `prod-ready-storefront.vyraa.pages.dev`; tell me what it says and I will adapt.

### 6.2 Catalogue pulls
The three catalogue endpoints return the same data as the storefront and feeds (variant id = product id + 9,000,000,000 so
variants never collide with product ids). They are cache-friendly: `s-maxage=300` (products) / `900` (collections).

### 6.3 `SHIPROCKET_WEBHOOK_TOKEN` - what it is, why, how
* **What:** a shared secret that Shiprocket sends as an HTTP header on every webhook call.
* **Why:** anyone can POST to a public URL. Without the token an attacker could make the Worker fetch order details for
  arbitrary ids (wasting subrequests / rate limit). The order itself is **always** re-read from Shiprocket with your
  signed API credentials, so a forged call can never create a fake paid order - the token is defence-in-depth, which is
  why it is optional.
* **How:**
  1. Invent a long random string (e.g. `openssl rand -hex 24`).
  2. Cloudflare -> Pages -> Settings -> Secrets -> Production: `SHIPROCKET_WEBHOOK_TOKEN = <string>`.
  3. Shiprocket dashboard -> Settings -> Webhooks -> your order webhook -> **Headers** -> add
     `x-webhook-token: <same string>` (`x-api-key` is also accepted).
  4. Wrong or missing header -> HTTP 401; correct -> 200. Verify with `/api/health` (`shiprocketWebhookToken: true`).
  5. Rotate by changing both sides within one minute (Shiprocket retries failed deliveries; finalize also races the
     webhook from the browser, so a short gap loses nothing).
* If Shiprocket's UI offers no custom header, leave the secret **unset**: the endpoint then accepts calls and relies on
  the re-verification above.

---

## 7. iCarry

1. iCarry dashboard -> Settings -> API: note username and API key -> CF secrets `ICARRY_USERNAME`, `ICARRY_KEY`.
2. Pickup address: Settings -> Pickup/Warehouse addresses -> the numeric id -> `ICARRY_PICKUP_ADDRESS_ID`
   (currently `1`; **[OWNER] confirm**). Origin pincode `504231`.
3. Webhook: iCarry -> Settings -> Webhooks -> "Order status sync" (`callback_type=sync_status`) -> URL
   `https://www.vyraherbals.com/api/icarry/webhook`. iCarry sends your API key as the `token` form field, which the Worker
   compares to `ICARRY_KEY` (constant time). Press **Test Webhook**: it answers `{"ok":true,"test":true}` and changes
   nothing. NDR/weight events are acknowledged and ignored (handled in iCarry).
4. What happens on a new order (all inside `ctx.waitUntil`): rate estimate -> cheapest serviceable courier (up to
   `ICARRY_MAX_COURIER_ATTEMPTS`, then `save_only=1` so the parcel exists in iCarry for you to assign) -> store
   `shipment_id`, `awb_code`, `courier_name`, `label_url` -> `delivery_status` `Booked` or `Unassigned`.
5. Failure states you will see in the admin: `Pending Sync` (waiting / retrying by cron), `Sync Failed: ... timed out
   (check iCarry before retrying)` (never auto-retried: iCarry may already hold the parcel), `Sync Failed: gave up after 5
   attempts`, `Staging: shipment skipped` (non-production, by design).
6. Customer tracking without login: `/track-order` asks for the order id (`ORD-...`) or AWB **and** the delivery phone;
   a wrong phone gives the same "not found" as an unknown order (no enumeration). It shows live iCarry status and a link to
   `https://www.icarry.in/track-shipment?...`.

---

## 8. Meta Pixel, CAPI, analytics

* **Two pixels exist.** Production pixel `2570242623347832` is the one Shiprocket Fastrr's dashboard fires (Checkout
  Initiated, Add Payment Info, Purchase, Prepaid Purchase, COD Purchase; content id = SKU). The test pixel
  `1569572978553879` (code `TEST15420`) is what the preview uses. **[OWNER] decision:** prod should use one pixel for
  both storefront events and Fastrr events, otherwise Meta cannot deduplicate. The config assumes `2570242623347832`.
* **Dedupe rule:** the browser pixel and the CAPI call share one `event_id`. Fastrr purchase events carry Fastrr's own
  ids, which we cannot match, hence `META_FASTRR_PURCHASE=1` makes the storefront **not** send its own Purchase (Fastrr's
  stays the single one). CAPI still sends PageView / ViewContent / AddToCart.
* **What the test numbers mean:** PageView browser 10 / server 14 and AddToCart browser 4(8) / server 4 with EMQ 0.0 means
  server events lacked matching keys. The browser sends `_fbp` / `_fbc` / user agent; CAPI forwards `client_ip_address`,
  `client_user_agent`, `event_source_url`, and hashed (SHA-256, normalised) email/phone/name when known. Anonymous AddToCart
  has no email/phone, so its EMQ is only improvable through `_fbp` + IP + UA + `external_id`. **Not yet re-measured**
  after this round: re-run Events Manager -> Test Events with `TEST15420` on the preview and send me the new columns.
* **Going live:** remove `META_TEST_EVENT_CODE` (already absent in prod vars), set `META_CAPI_TOKEN` for the prod pixel,
  confirm `GET /api/health` on prod shows `testCode:false`, `capiLive:true`.
* GA4 `G-K0F7N513MS`, Clarity `y3av3vsjqk`: only loaded when `APP_ENV=production` **and** the host is www/apex of
  `SITE_ORIGIN` (or `ANALYTICS_FORCE=1`, preview only), so previews never pollute prod data.

---

## 9. Git and deploy

* Work branch: `prod-ready-storefront` (CF Pages builds it as a Preview; check-run "Cloudflare Pages" must be green).
* **Owner-only step:** open a PR `prod-ready-storefront -> main` is not possible (unrelated histories: local root
  `02ed5b1` vs remote `main` root `822719f`). Options: (a) in GitHub Settings -> Branches set
  `prod-ready-storefront` as the Pages production branch (Pages -> Settings -> Builds -> Production branch), or (b) have
  me replace `main` with a merge commit that keeps both histories (`git merge --allow-unrelated-histories`). I did not
  touch `main`. Choose on PR #3.
* Rollback: Pages -> Deployments -> a previous green deployment -> *Rollback to this deployment* (instant, no rebuild).

---

## 10. Test checklist on the preview (before DNS)

1. `GET /api/health` -> `ok:true`, bindings true for supabase*/shiprocket*/capi/pixel; `icarry`/`waba` true only if you set those secrets on Preview.
2. Browse -> product -> add to cart -> checkout opens Fastrr (needs live Shiprocket keys on Preview).
3. 100% coupon order -> `orders` row with `txn_id=SR-<id>`; second webhook/finalize call -> `duplicate:true`.
4. Preview never books a courier or sends WhatsApp unless `STAGING_ALLOW_FULFILMENT` / `WHATSAPP_TEST_ALLOWLIST` are set - expect `Staging: shipment skipped`.
5. `/track-order` with the order id + phone.
6. View-source: `<meta name="robots" content="noindex,nofollow">` on preview; **index** only on `www.vyraherbals.com`.

## 11. Post-cutover checks (first hour)

* `curl -s https://www.vyraherbals.com/api/health` -> `"env":"production"`, `testCode:false`, `liveFulfilment:true`.
* `https://www.vyraherbals.com/robots.txt`, `/sitemap.xml`, `/feeds/google-merchant.xml` return content (they are empty/noindex on staging).
* One real low-value order by you: Fastrr pays -> within ~20 s `orders.delivery_status='Booked'`, AWB visible, WhatsApp
  `order_placed` received, Events Manager shows one Purchase.
* Shiprocket dashboard -> webhook log shows 200s; iCarry -> Test Webhook returns OK.
* Admin dashboard (Vercel) shows the order; `/api/cron/scheduled-communications` last run OK (guide 05).

## 12. Known gaps / owner actions

* Real order, real iCarry booking, real WABA send, live Fastrr: **not yet exercised** (no live credentials used by me).
* Rotate the GitHub token that was pasted in chat (it is a full-access PAT).
* Easebuzz (legacy prepaid) is a Vercel-side fallback, not used by this storefront.
