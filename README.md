# Vyra Herbals storefront staging

A mobile-first Hono storefront for continued staging and review. This branch adds native content and customer-flow pages, host-aware search metadata, consent-gated GA4, and a same-origin proxy for the existing commerce service. It does not replace the production account, payment, shipping, order, or database services.

## Stack and source layout

- Hono server-rendered JSX, Vite, TypeScript, and Cloudflare Pages.
- `src/index.tsx` defines routes, host-aware SEO and security headers, the sitemap, robots policy, and permanent redirects.
- `src/pages/` contains the storefront, content, customer-flow, and product templates.
- `src/lib/catalog.ts` groups the bundled product snapshot into product families.
- `src/lib/commerce-api.ts` implements explicit server-side API routes, request validation, and response sanitization.
- `src/data/` contains static catalogue and editorial snapshots. Nine journal entries are bundled; their content is not automatically refreshed from production.
- `public/static/app.js` implements the local cart, Shiprocket checkout initiation, tracking UI, receipt handling, and analytics consent.

## Customer-flow behavior

The cart is stored in `localStorage['vyra_cart_v2']`. Checkout requests Shiprocket availability, then asks the same-origin API proxy for a checkout token. The production API is expected to reload product data and validate prices. The browser loads only checkout assets from an explicit host allowlist.

The checkout return page finalizes only when it receives `ost=SUCCESS`. It scrubs query values from browser history before making the finalize request. Guest email is submitted to order lookup in a POST body. The proxy returns a restricted receipt without email, phone, or address fields. The finalize endpoint can create a real order, so it is never safe for ordinary QA.

The proxy requires `VYRA_COMMERCE_API_ORIGIN` to be explicitly set to a bare HTTPS origin. It does not default to the live storefront. Without this variable, checkout and tracking fail closed instead of silently reaching production. Preview browser tests use intercepted mock responses; they do not validate the production API or create orders. Do not configure a production origin for preview testing.

Sign-in, signup, profile, saved addresses, wishlists, and existing order history remain with the current account service. Preview pages link to the live host. Those flows are not migrated, and the account handoff must be redesigned before the production hostname is served by this application.

## Analytics and customer claims

Only GA4 is wired into this branch. The analytics script loads after the visitor chooses Allow. The site records product, cart, checkout, purchase, and WhatsApp handoff events without customer contact details or free-text searches. Meta Pixel and Clarity are not implemented. Analytics attribution and purchase counts have not been reconciled against real orders.

The product, FAQ, testimonial, certification, and journal snapshots include claims that require business-owner review. The first journal entry previously stated free delivery; that sentence was removed. Verify product efficacy, ingredient and “chemical-free” statements, customer quotes and permissions, certifications, COD, delivery timing, cancellation, exchange, refund, and regional-shipping statements before cutover.

## Search and URLs

Only `www.vyraherbals.com` receives indexable directives. Pages.dev, local hosts, error pages, customer/payment utility paths, and query variants are marked noindex. Canonicals and sitemap URLs use `https://www.vyraherbals.com`. The sitemap contains the homepage, storefront and content routes, categories, catalogue products, and bundled journal entries. Robots disallows private/utility paths and points to the canonical sitemap. Known collection, blog, category, and obsolete article product URLs redirect permanently.

## Local development and safe tests

```sh
npm install
npm run dev
npm run build
npx tsc --noEmit
node --check public/static/app.js
npm run preview
```

`npm run preview` serves the generated `dist` output. For proxy tests, use a local mock API origin supplied explicitly as `VYRA_COMMERCE_API_ORIGIN`. Do not test checkout against production: `/api/shiprocket/token` can create a checkout session, while `/api/shiprocket/finalize` can create an order and trigger downstream work. No real payment or order has been tested.

## Release gates

Do not replace the production application or route the production domain here until the commerce API origin, Shiprocket return host, and payment flow have been confirmed on an isolated pre-production host. Confirm account/auth continuity and catalogue freshness. Obtain owner approval for visible claims, certificates, customer stories, product details, and the legal/privacy copy. Review analytics consent and retention. Keep the production app and APIs available for rollback. This branch is not production-cutover-ready.
