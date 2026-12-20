# SEO and feed report (storefront)

> **Historical record - 2026-12-17, pre-cutover build.** It stays as the
> evidence that the **pages** are right: SEO tags, JSON-LD, feeds, cache
> headers and the legacy 301s. It is **not** a description of the target
> architecture - that is `docs/01_ARCHITECTURE.md`. The cutover note at the
> bottom still describes the live site as the one being replaced; read it as
> a pre-cutover statement.

| Item | Behaviour | Status |
|---|---|---|
| Robots meta | `index, follow, max-image-preview:large` only when `APP_ENV=production` **and** host = `SITE_ORIGIN` host (or www/apex twin). Anything else, including missing vars, is `noindex, nofollow` | Confirmed (curl, both modes) |
| `X-Robots-Tag` | `noindex, nofollow` header on every non-indexable response | Confirmed |
| Canonical / `og:url` | Emitted only on indexable pages; always `SITE_ORIGIN` + path. Utility pages (track, return, order-placed) have none | Confirmed |
| JSON-LD | Home: Organization + WebSite(SearchAction). PDP: Product + Offer (+ AggregateRating when reviews exist) | Confirmed. Availability is always `InStock` (static snapshot) -> **Partial** until live stock sync exists |
| `/robots.txt` | Production mirrors live site disallow list (+ `/shiprocket/`) and welcomes the 18 AI crawlers; staging = `Disallow: /` | Confirmed |
| `/sitemap.xml` | 62 URLs (static pages incl. `/routine`, categories, concerns, products, blogs). **404 on staging**. Valid XML | Confirmed (xmllint) |
| `/feed.xml` | Merchant/Meta RSS, 29 items, same `g:` fields as live feed. **404 on staging**. Valid XML | Confirmed. Prices = snapshot -> run drift checker before each deploy |
| Legacy redirects | 9 product/category 301s ported from live `next.config.ts` | Confirmed (one tested live) |
| Content pages | `/about /blogs /faqs /contact /privacy-policy /terms-conditions /testimonials /routine` are rendered by this worker (HTTP 200, own meta + JSON-LD). `/reviews` 301 to `/testimonials` | Confirmed (curl) |
| Edge caching | HTML `s-maxage=600, swr=86400`; feeds/sitemap `s-maxage=3600`; checkout pages `no-store` | Confirmed (headers) |
| Hero LCP | AVIF/WebP `srcset` (360-1040w), explicit 520x520, `fetchpriority=high` + `<link rel=preload imagesrcset>` for the "Before" image only, "After" is lazy | Confirmed in markup. **Unverified:** Lighthouse/CrUX numbers (need a public URL) |
| Fonts | Archivo self-hosted (latin + latin-ext woff2, `font-display: swap`), latin preloaded; Newsreader and Google Fonts removed | Confirmed (0 matches) |

## Cutover note (important)
Content pages (`/about`, `/blogs`, `/faqs`, `/contact`, policies, `/testimonials`, `/routine`) are now rendered by this storefront, so DNS cutover does not 404 them. `LEGACY_ORIGIN` is only a fallback for paths not served here. **Requires user action:** confirm the copy of legal pages matches what the old site said before cutover.

## Search URL continuity
Live product URLs use handles such as `/product/VYRA-OIL-200`; the storefront uses the same slugs (case-insensitive match), so product URLs are preserved. `/reviews` 301 redirects to `/testimonials` (canonical), matching the live site.

## Update (round 4)
- `/routine` added to the sitemap (62 URLs in production mode) and `llms.txt`; HowTo + BreadcrumbList JSON-LD.
- Concern, category and categories pages now emit BreadcrumbList + CollectionPage/ItemList and an explicit canonical path.
- AggregateRating now follows live review counts when Supabase is configured; absent when a product has no reviews.
- Timeline copy standardised to 12 weeks / 90 days in titles, descriptions and articles.

## Update (round 6)
- Canonicals: filtered `/shop?cat=x` canonicalises to `/category/x`. 301s: `/journal`->`/blogs`, `/product/hVYRA-OIL-500` and `/product/hair-oil-500ml`->`/product/VYRA-OIL-500`, `/signup`->`/` (query preserved for utm/fbclid).
- Meta: PDP, blog and concern descriptions are sentence-clipped (`clip()` / `blogDesc()`), never cut mid-word.
- Structured data: Organization/BlogPosting publisher logo `logo.webp`; absolute `Product.image`; Product/ProductGroup with offers (priceValidUntil, shippingDetails, hasMerchantReturnPolicy) from `site.json.policy`; FAQPage on `/faqs` and `/concern/*`; HowTo on `/routine`; BlogPosting with wordCount/articleSection.
- AEO/GEO: generated `/llms.txt` with quick answers, `ai.txt` v1.1, concern page "Hair Fall" with FAQ, inline contextual links in articles, PDP links to `/routine` and related guides.
- Headings: sr-only `<h2>` added on `/shop`, category, concern, `/blogs` so no level is skipped. Alt text added to blog thumbs, related cards, drawer/search images.
- Verified locally with `APP_ENV=production`: robots, sitemap (no `hVYRA`), feed, canonicals. Preview stays noindex by design. Live-site legal-address cross-check: Unverified.
