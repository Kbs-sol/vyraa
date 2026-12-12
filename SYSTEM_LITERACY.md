# Vyra Herbals storefront system literacy

This file documents the current staging branch `feat/hair-oil-discovery` in the `Kbs-sol/vyraa` repository. The storefront runs on Hono, Vite, TypeScript, and Cloudflare Pages. It uses static catalogue and journal snapshots and relies on a separate commerce service for checkout, orders, and shipment tracking.

The implementation is suitable for preview testing with mocked API responses. It is not ready to replace the production storefront or to run a real checkout. The commerce proxy now fails closed unless an operator explicitly configures an upstream origin. No production order, payment, API finalization, or production-data mutation was performed during this task.

## What runs where

- `src/index.tsx` declares Hono routes, host-aware SEO directives, security headers, robots and sitemap responses, API proxy routes, customer routes, content routes, and permanent redirects.
- `src/components.tsx` contains the shared layout, navigation, cart drawer, consent banner, and product-card components.
- `src/pages/` contains the homepage, product/listing pages, and commerce/content templates.
- `src/lib/catalog.ts` groups static product records into families, categories, concerns, and variants. Product identifiers originate in the bundled product snapshot.
- `src/lib/commerce-api.ts` validates and forwards a narrow set of requests to a configured commerce API origin. It also restricts response fields and sanitizes order and tracking data.
- `src/data/products.json` and `src/data/blogs.json` are static snapshots. The nine journal posts and 29 product rows do not refresh automatically.
- `public/static/app.js` controls browser cart state, product interactions, Shiprocket checkout initiation and return, tracking lookups, receipt display, analytics consent, and events.
- `public/static/style.css` provides the responsive storefront styles.
- `vite.config.ts`, `wrangler.jsonc`, and `package.json` configure the build and Pages development commands. `dist/` is generated output, not source.
- `../production-web-reference/` is a read-only reference to the separate production Next.js commerce application. It does not prove that production configuration, APIs, or a future deployment work with this Hono storefront.

The Pages preview hostname is currently reachable on the `feat-hair-oil-discovery` preview URL, and the project root hostname is also reachable. A successful HTTP response only shows that some deployment serves the host; it does not prove this branch's latest commit has deployed. Verify the deployment commit and run route checks after every push.

## Route inventory

| Route family | Staging behavior |
|---|---|
| `/`, `/shop`, `/categories`, `/concerns`, `/category/:slug`, `/concern/:slug`, `/product/:slug`, `/search`, `/best-sellers`, `/reviews` | Server-rendered storefront pages backed by static data. Unknown product/category/concern slugs return 404. |
| `/hair-oil`, `/new-launches`, `/testimonials`, `/product.html`, `/store`, `/shop-all`, `/new-arrivals` | Permanent redirects to current canonical routes. |
| `/collections/:slug`, `/blog/:slug` | Permanent redirects to `/category/:slug` and `/blogs/:slug`; category alias redirects may add a second hop. |
| `/product/vyra-100-natural-handmade-hair-oil-100ml`, `/product/vyra-chemical-free-herbal-shampoo-200ml`, `/product/vyra-pure-neem-wood-wide-tooth-comb` | Permanent redirects to current oil, shampoo, and neem-comb product slugs. These preserve obsolete links in the legacy article snapshot. |
| `/cart`, `/checkout` | Render a cart page using the local cart. Checkout intent starts the Shiprocket flow when the configured commerce service reports it is enabled. |
| `/shiprocket/return` | Scrubs query values immediately. It calls finalization only for `ost=SUCCESS`; other return states do not finalize. |
| `/order-placed/:id` | Shows a minimal order reference and a privacy-oriented email lookup. Receipt details are fetched by POST through the same-origin proxy. |
| `/payment-failed`, `/transaction/:status` | Informational payment-result pages. They do not create orders or assert that payment succeeded. |
| `/login`, `/signup`, `/profile`, `/orders`, `/wishlist` | Preview account handoff pages link to the current live account host. On the canonical host, the page reports that a separate account origin is not configured. Account/auth continuity remains a cutover blocker. |
| `/about`, `/faqs`, `/contact`, `/privacy-policy`, `/terms-conditions`, `/blogs`, `/blogs/:slug` | Native content pages. The static blog snapshot includes product links, and a CTA to the hair-oil category appears on each post. |
| `/api/shiprocket/status`, `/api/shiprocket/token`, `/api/shiprocket/finalize`, `/api/shipping/track`, `/api/orders/info`, `/api/blogs` | Same-origin server proxy routes. They are not production APIs hosted by this Pages app. |
| `/robots.txt`, `/sitemap.xml` | Host-sensitive crawl rules and sitemap URLs. |
| Other paths | Hono 404 response, marked noindex. |

The catalogue includes legacy category aliases such as `combo-s`, `rosemary-leaves`, `herbal-hair-mask-powder`, `neem-combs`, and `scalp-massager`. These resolve through `/category/:slug` and redirect to the canonical category slug.

## Cart and Shiprocket flow

The browser cart is stored at `localStorage['vyra_cart_v2']` as SKU and quantity rows. It is not tied to a customer account, does not merge with the production account cart, and is not an order record. Cart quantities are limited in the client. The checkout request sends product IDs and quantities, not browser-supplied prices; the production token endpoint is expected to reload and validate the catalogue.

Checkout proceeds through these steps:

1. The browser requests `GET /api/shiprocket/status`.
2. When enabled, it loads the returned checkout script/style only if the URL host is in the client allowlist.
3. It sends `POST /api/shiprocket/token` with `{items:[{id,quantity}], scope:'cart'|'direct'}`.
4. The browser invokes the Shiprocket/Fastrr custom checkout handler with the token.
5. Shiprocket returns the visitor to `/shiprocket/return` with `ost` and an opaque checkout ID (`oid`).
6. The return page removes query parameters before sending `POST /api/shiprocket/finalize` with the checkout ID, and only does so when `ost=SUCCESS`.
7. The server proxy can fetch guest order information server-side using the email returned by the finalize service. It returns a restricted receipt without guest email, phone, or address fields.
8. The browser stores any safe receipt in `sessionStorage` and redirects to `/order-placed/:id` without putting email into the URL. Cart checkout clears the cart; direct/buy-now checkout does not.

**`/api/shiprocket/finalize` is side-effecting.** The upstream production handler may create a durable order and trigger downstream work. Never call it with production or guessed IDs during normal QA. Browser tests in this task intercept the API route and use a mock-only response; they did not reach the production endpoint.

### API origin configuration and allowlists

The Cloudflare Pages binding `VYRA_COMMERCE_API_ORIGIN` must be explicitly set to a bare HTTPS origin. The code does not default to `https://www.vyraherbals.com`. Missing configuration makes status/token/finalization/tracking/order lookup fail closed instead of silently sending preview traffic to the production host. Localhost is permitted only to support an explicit local mock in tests. URLs containing credentials, a path, query, or fragment are rejected.

The proxy exposes only exact paths and methods. It forwards a narrowly validated bearer token when present. Request JSON sizes, IDs, quantities, email format, and tracking identifiers are validated. Checkout status responses are restricted to public fields; checkout token responses expose only the token and expiry. Order responses are reduced to a safe list of fields and omit contact/address data. Tracking returns bounded scan fields. Proxy responses use `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`.

Tracking UI accepts a tracking or order identifier and posts it to `/api/shipping/track`. The browser uses the field `{tracking_id}`; the proxy validates it and forwards `{shipment_id}` to the production tracking API. Tracking authorization/privacy behavior belongs to the upstream service and has not been independently tested against real data.

The production API origin, credentials, return-host configuration, rate limits, deployment bindings, and account/session continuity have not been verified. Do not set a production API origin for preview testing. Use an isolated pre-production service before testing a real payment/return cycle.

## Account and content dependencies

Authentication, account creation, profile updates, address management, wishlist storage, and saved order history are not duplicated here. Preview routes link to the current production host. If the canonical hostname is moved to this Pages app, the handoff would point back to the new app or fail. A separate, verified account-service origin and an end-to-end session strategy are required before cutover.

The bundled blog snapshot is static and includes older editorial content. The implementation preserves the journal routes and corrects the three obsolete product links. The unverified “Free Delivery Across India” sentence in the first article was removed. Other content still contains strong product-effect, safety, ingredient, “chemical-free”, comparison, certification, and testimonial statements. Examples include claims about reversing hair fall, DHT, follicle effects, a 70% reduction in shedding, “verified buyer” quotes, and ISO/GMP certification. The business owner must validate evidence, product labels, image/testimonial consent, and applicable advertising rules before publication or production cutover.

FAQ, terms, and product copy also state operational details drawn from the production reference. They include delivery timing, India-only shipping, partial COD and its upfront charge, cancellation, exchange, and refund terms. Confirm all such policies against current business operations. Legal/privacy text is a draft and requires owner review.

## Analytics and consent

Only GA4 is implemented in this staging branch. The configured GA4 script is not loaded until the visitor chooses Allow. Choosing No thanks stores a rejection state and leaves GA4 disabled. Events include `view_item`, `add_to_cart`, `remove_from_cart`, `view_cart`, `begin_checkout`, `purchase`, and `whatsapp_click`. Purchase uses the transaction identifier, INR value, and a browser storage deduplication key. Product and checkout events omit contact information and free-text search terms.

Meta Pixel and Clarity are not implemented in this branch. Production contains other analytics integrations, but they have not been migrated. Current GA4 configuration, consent policy, retention, and production purchase reconciliation are not verified. The supplied Clarity data export was unavailable during discovery. No conversion lift is claimed.

## Search and indexing behavior

The canonical origin is fixed to `https://www.vyraherbals.com`. Requests on the apex `vyraherbals.com` receive a 301 to `www`. Only exact canonical `www` host pages can be indexable. Pages.dev, localhost, other hosts, error responses, query variants, and customer/payment utility paths receive `noindex, nofollow` and `X-Robots-Tag` headers.

The sitemap is built from the homepage, storefront/content pages, categories, products, and the nine bundled blog entries. Only the canonical host returns populated sitemap URLs. Each sitemap URL should return 200 and indexable directives. The robots file blocks private/utility paths and points to the canonical sitemap on the canonical host; preview robots disallows crawling. Canonical tags omit query strings. The sitemap and canonical settings do not mean the production hostname is ready to serve this code.

Product JSON-LD uses static snapshot content. It intentionally omits stock availability because the bundled catalogue is not a live inventory feed. Catalogue prices, availability, product labels, ratings, images, and claims require a freshness/sign-off process. Queries and sort variants are noindex to avoid duplicate indexing.

## Build, test, and deployment

Commands in `package.json` include:

```sh
npm run dev
npm run build
npm run preview
npm run deploy
npm run cf-typegen
npx tsc --noEmit
node --check public/static/app.js
```

`npm run deploy` uploads a Pages deployment and can change a live environment. It was not run as part of this task. The GitHub PR branch may have its own Pages preview deployment; verify the deployment's commit SHA and test the deployed hostname. A 200 response from the preview hostname alone does not prove the newest branch commit is live.

Safe QA completed for this branch used local Wrangler and Playwright. Browser requests under `/api/` were intercepted by deterministic mocks; the Shiprocket script was replaced with a test handler. The tests covered mobile and desktop horizontal overflow, cart add/quantity changes, token initiation, tracking request shape, success and non-success return behavior, guest receipt privacy, key route status, canonical/preview SEO headers, all sitemap URL responses, redirects, campaign query preservation, consent-gated GA4 load, and product/cart events. A separate local proxy test used only a local mock API for request validation, response allowlists, tracking shape, and order-data sanitization. No real payment, order, production token, production finalization, or production tracking lookup was made.

The mobile and desktop screenshots were written to `/tmp/vyra-mobile.png` and `/tmp/vyra-desktop.png` in the task sandbox. They are test artifacts, not repository assets.

## Cutover blockers

Do not route the production domain or enable live checkout until all of these are resolved:

1. Configure and verify the isolated commerce API origin and its deployment binding; ensure it cannot proxy back to itself after a hostname cutover.
2. Confirm the Shiprocket token's `redirect_url` host and successful/failure return handling against the intended host.
3. Test checkout, payment, order finalization, retries, callbacks, and confirmation only in an explicitly isolated pre-production environment. No real order test has been completed.
4. Confirm account/auth, wishlist, address, and order-history continuity without a redirect loop.
5. Refresh and approve the static catalogue, price and availability behavior, claims, testimonials, product imagery, certifications, and editorial copy.
6. Obtain owner approval for delivery, COD, cancellation, returns/refunds, privacy, and legal copy.
7. Decide whether Meta Pixel and Clarity are needed; review consent basis, retention, and event reconciliation for every enabled vendor.
8. Verify the Cloudflare Pages project, production branch, build settings, secrets/bindings, custom domain, DNS/TLS, preview behavior, and rollback permissions.
9. Confirm production canonical/robots/sitemap behavior and all legacy redirects on the actual deployed host.

Admin and WhatsApp Business API systems are outside the scope of this storefront branch.
