# Page-by-page QA report (storefront, staging mode)

> **Historical record - 2026-12-17.** The screenshots in `docs/qa/` are the
> current evidence that the **pages** render correctly on desktop and
> mobile, and they still stand. They predate the target architecture and
> say nothing about the commerce functions, which are not built yet. For
> what is confirmed and what is not, read `docs/05_STATUS_LISTS.md`.

Method: Playwright + Chromium against `wrangler pages dev` (build of this branch). Desktop 1366x900 and mobile 390x844 (touch). Screenshots are in `docs/qa/` (`p4-*` and `p5-*` are this round). No real orders, payments or messages were made.
Labels: **Confirmed** (ran it) / **Partial** / **Unverified** / **Broken** / **Action** (needs you).

## Automated results
| Suite | Result |
|---|---|
| `p4` (hero, cards, variants, PDP, routine, categories, mobile layout) | all checks pass, 0 JS errors desktop + mobile |
| `p5` (category x2, concern x2, best-sellers, search with/without results, track-order, /routine, /categories, /testimonials, multi-image PDP; desktop + mobile) | 53 checks pass, 0 failures, 0 JS errors, 0 horizontal overflow |

## Page by page
| Page | Desktop | Mobile | Notes |
|---|---|---|---|
| `/` | Confirmed | Confirmed | Hero: no Before/After pills, no "8 weeks"; tapping panel 1 opens `hero-ba-1`, panel 2 opens `hero-ba-2`; both hero images eager + `fetchpriority=high`; "Start with Hair Oil - Rs 249" link present; Shop by Concern shows 4 cards; Best Sellers has prev/next arrows (desktop only) |
| Best Sellers rail | Confirmed | Confirmed | One `% OFF` badge; option buttons; top-4 have `2px solid #1a2e1a`; Add-to-cart buttons share one baseline (rail cards stretch to tallest) |
| `/shop`, `/best-sellers`, `/category/*`, `/concern/*`, `/search` | Confirmed | Confirmed | CTAs aligned per grid row on all five; switching a size updates price, MRP, `% OFF`, image, link and the SKU in the cart (cart stored `VYRA-OIL-200` after switching from 100 ml) |
| `/search?q=zzzz` | Confirmed | Confirmed | Empty-state message |
| `/product/VYRA-OIL-100`, `VYRA-SHAMPOO-200` | Confirmed | Confirmed | 2-column ingredient grid, 9 images each, all loaded from the production Supabase storage URLs, one-line benefit each |
| `/product/vyra-healthy-hair-kit`, `vyra-hair-growth-kit` | Confirmed | Confirmed | 15 ingredient cards; "How to use this kit" with 4 steps + tip |
| Multi-image PDP swipe hint | Confirmed (images present) | Partial | Hint element was not detected by a generic selector; the previous round verified the touch-only "Swipe" hint, re-check by eye on a phone |
| `/routine` | Confirmed | Confirmed | 12-week plan, steps, tip, links to kit and hair oil; HowTo + BreadcrumbList JSON-LD |
| `/categories` | Confirmed | Confirmed | 6 image cards with blurb, product count and "from" price; "Or shop by concern" removed |
| `/track-order` | Confirmed | Confirmed | Form renders. **Unverified:** a real tracking lookup (needs backend + iCarry) |
| `/testimonials` | Confirmed | Confirmed | Rating total now from `ratingTotals()` |
| Header / footer | Confirmed | Confirmed | "12-Week Routine" in the desktop nav and the footer. The mobile bottom nav keeps its 5 items (adding a 6th would crowd it); the hero badge also links to `/routine` |
| Mobile hero | Confirmed | Confirmed | Hero bottom padding clears the fixed nav; Add to bag / Buy now are above the nav when scrolled; search placeholder is "Search oil, shampoo, kits" (not truncated); category strip has a right-edge fade that clears at the end |

## Rendered meta tags and JSON-LD (production-mode simulation, local only, not committed)
Run with `APP_ENV=production` and a local `SITE_ORIGIN`; each page has 1 `<h1>`, title, description, canonical, `og:*`, `robots: index, follow`.
| Page | JSON-LD types |
|---|---|
| Home | Organization, WebSite (SearchAction) |
| `/product/VYRA-OIL-100` and the kit | Product (+ Offer, AggregateRating when reviews exist), BreadcrumbList |
| `/concern/hair-fall`, `/category/*`, `/categories` | **Added this round:** BreadcrumbList + CollectionPage/ItemList (these had none before) |
| `/blogs` | Blog |
| `/blogs/:slug` | BreadcrumbList, BlogPosting, `og:type=article` |
| `/routine` | BreadcrumbList, HowTo |
`/sitemap.xml`: 62 URLs including `/routine`. Staging (`APP_ENV` not production): noindex, no canonical, sitemap 404 (unchanged).

## Live ratings test (mock Supabase)
| Case | Result |
|---|---|
| Supabase reachable | `/api/health` ratings=`live`, PDP JSON-LD `4.3 / 4 reviews`, "56+ ordered this week" (47 + 9 mock units) |
| Supabase down, cold cache | ratings=`static`, JSON-LD `4.8 / 25`, "47+ ordered this week", PDP 200 in ~45 ms |
Real Supabase data was **not** read (no anon key in the sandbox). **Unverified** against the production project.

## Known gaps
- Lighthouse/CrUX: **Unverified** (needs a public URL on a real domain).
- The screenshot reviewer could not see the best-seller border; computed style confirms `2px solid rgb(26, 46, 26)` on `.pcard--best`.
- Product images for `vyra-all-in-one-hair-growth-kit-1.webp`, `rosemary-leaves-1.webp`, `massager-1.webp` flagged earlier as failed requests: files exist; failures were aborted navigations. Not reproduced in this round.
