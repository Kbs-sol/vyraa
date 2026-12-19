# 00 - What this website is for

> Status: **Decided.** Everything else in `docs/` is subordinate to this file.
> If a change to the code or to another document contradicts this page, this page
> wins and the other document is wrong.

## 1. The objective, in one sentence

**Vyra Herbals' website exists to turn an Indian consumer who arrives from an ad,
a search result or a shared link into a paid, trackable order - using Shiprocket's
checkout - while keeping the catalogue, its prices and its social proof accurate
at all times.**

Two halves, and both are required:

- **Sell.** A visitor who is ready must be able to pay without friction, on a
  phone, on mobile data, in under two minutes.
- **Be trusted.** Every number on a page - price, rating, review count, "47+
  ordered this week" - must be true and must come from a system of record, never
  from a human typing a number into a file.

A fast, beautiful site that does not take an order fails the objective. A site
that takes orders but shows a stale price also fails it.

## 2. Who it is for

| Audience | What they need | How the site serves it |
|---|---|---|
| Indian consumer, mobile-first | Know which product fits their hair problem, trust the price, pay by UPI/card/COD | Concern pages, kits, variant pickers, Shiprocket Fastrr |
| Google / Bing / AI crawlers | Correct, complete, machine-readable catalogue | `sitemap.xml`, `feed.xml`, `robots.txt`, `llms.txt`, `ai.txt`, JSON-LD |
| The owner / support | See orders, talk to buyers, ship on time | Admin panel + WABA on Vercel (this repo is not that) |
| The team's engineers | Know what owns what before they change it | `SYSTEM_LITERACY.md`, `docs/01_ARCHITECTURE.md` |

## 3. The five steps

This is the whole product. Anything that does not serve one of these five steps
is out of scope until the five steps work end to end.

```
 1. ARRIVE      ad | Google | WhatsApp | shared link
       v
 2. UNDERSTAND   29 SKUs in 13 families, grouped by category and by concern
                 (hair fall / hair growth / dandruff / dry & damaged)
                 PDP: what's in it, how to use it, reviews, "47+ ordered this week"
       v
 3. CHOOSE       pick a variant (size / pack), see price, MRP and % off,
                 add to cart (cart lives in the browser, localStorage)
       v
 4. PAY          cart -> Shiprocket Fastrr checkout: address, UPI / card / COD
                 fallback: WhatsApp ordering (never leave the buyer stuck)
       v
 5. CONFIRM      Shiprocket redirects back to the order-success page.
                 The order is written to Supabase; the buyer gets a WhatsApp
                 message; tracking updates flow from Supabase -> Vercel WABA.
```

**Step 4 is the only step that takes money.** Everything before it is free and
must never fail because a paid service is down. Everything after it must never
lose an order that was already paid for.

## 4. Who owns what

The site's job is split across three systems, and the split is a *decision*, not
an accident.

| Concern | Owner | Why |
|---|---|---|
| Pages, SEO, feeds, catalogue display, cart, variant picking | **This repo** (Cloudflare Pages) | It is the front door. It must be fast and it must never be the reason a visitor cannot buy |
| Prices, orders, stock, payments, shipments, coupons | **Supabase** (single source of truth) | One place decides what a thing costs and what a buyer owes. Everything else reads from it |
| Checkout session, Shiprocket calls, order finalisation, webhooks | **This repo** (Cloudflare Pages Functions) | The browser cannot hold a Shiprocket key, and the buyer should never touch the admin host |
| Admin panel, WhatsApp Business API, message queue, cron workers | **Vercel** (`admin.vyraherbals.com`) | Long-running integrations and a human-facing console. Nothing a shopper needs |
| Buyer notifications ("order placed", "shipped", tracking) | **Supabase -> Vercel WABA** | The website writes *what happened*; the WABA decides *when to say it* and sends it |

**The storefront never invents a number and never holds a buyer's money.**
Supabase decides. Shiprocket collects. The storefront shows.

## 5. What this site is not

- Not a marketplace and not multi-vendor. One brand, one warehouse.
- Not a content management system. Blogs are build-time markdown; the admin is
  for commerce, not publishing.
- Not the admin panel, and not the WABA. Those stay on Vercel.
- Not a customer-account system. Guest checkout with Shiprocket's OTP is the
  happy path; accounts are a convenience, never a gate.
- Not a place where stock is edited by hand. Stock is a fact in Supabase.

## 6. How we know it works

These are the acceptance statements. If any of them is false, the site is not
ready, regardless of how it looks.

1. A visitor on a phone, on mobile data, can go from an ad to a paid order
   without a page failing, a layout breaking, or a field not accepting input.
2. The price shown on a card, the price charged by Shiprocket and the price
   stored on the order in Supabase are the same number.
3. A paid order appears in Supabase within 60 seconds, and the buyer receives a
   WhatsApp message saying so.
4. If Vercel is down, browsing, pricing and the cart still work, and messages
   queue in Supabase and go out when Vercel returns.
5. If Supabase is down, pages still render from the build snapshot, and checkout
   refuses cleanly rather than selling at a stale price.
6. The site is the only place a shopper ever needs to be. They should never be
   sent to the admin host.

## 7. How the objective is measured

| Measure | Where it is seen | Target |
|---|---|---|
| Ad/Google click -> product page | Analytics (GA4) | Tracked, not judged yet |
| Product page -> add to cart | GA4 `add_to_cart` | Tracked |
| Cart -> checkout started | GA4 `begin_checkout` | Tracked |
| Checkout -> paid order | `purchase` event + `orders` table | The number that matters |
| Paid -> WhatsApp delivered | `message_queue` | Every paid order |
| Price accuracy | `scripts/catalog-drift.mjs` | Zero drift at deploy time |
| Broken pages | Cloudflare logs + `X-Robots-Tag` staging rule | Zero |

## 8. Read next

- `docs/01_ARCHITECTURE.md` - how the target system is put together, and what
  is live today versus what still has to be built.
- `SYSTEM_LITERACY.md` - the rules for changing any of it safely.
- `docs/04_READINESS_ROLLBACK.md` - the ordered path from today to launch, and
  how to undo it.