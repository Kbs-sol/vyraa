/**
 * Cloudflare-native commerce API (Decision D3, edge read/validate layer).
 *
 * Runs inside the same Pages Functions worker as the storefront, so it keeps working when Vercel / WABA is down.
 * It holds NO secrets and NO service-role key. It is authoritative for catalog facts (price, MRP, variants, stock-free data)
 * because those ship with the build. Order creation / payment / shipping writes stay on the hardened Vercel backend
 * (stock ledger, idempotent shipment claim, Shiprocket/Easebuzz secrets) - see docs/01_ARCHITECTURE.md.
 *
 *   GET  /api/health                 liveness + data sources in use (no secrets)
 *   GET  /api/catalog                families + variants (price, mrp, off%, image, url)
 *   GET  /api/catalog/:slug          one variant with its family
 *   GET  /api/ratings                live-or-static rating + review count per family, plus totals
 *   POST /api/cart/validate          {items:[{sku,qty}]} -> server-priced lines, subtotal, savings, unknown/invalid lines
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { families, familyOfSlug, productBySlug, off, ratingTotals, variantLabel } from './lib/catalog'
import { ratingsState } from './lib/ratings'
import { socialState } from './lib/social'
import { runtime } from './env'

export const api = new Hono()

const MAX_LINES = 30, MAX_QTY = 20, MAX_BODY = 8 * 1024

api.use('*', async (c, next) => {
  const origin = runtime().siteOrigin
  return cors({ origin: [origin, origin.replace('://www.', '://')], allowMethods: ['GET', 'POST', 'OPTIONS'], maxAge: 600 })(c, next)
})
api.use('*', async (c, next) => { await next(); c.header('X-Content-Type-Options', 'nosniff'); if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store') })

const line = (slug: string) => {
  const p = productBySlug(slug); if (!p) return null
  const f = familyOfSlug(slug)!, v = f.variants.find((x) => x.slug.toLowerCase() === slug.toLowerCase())!
  return { sku: v.slug, id: p.id, name: p.name, family: f.id, variant: variantLabel(f, v), price: p.price, mrp: p.mrp || p.price, off: off(p), image: p.images[0], url: '/product/' + v.slug }
}

api.get('/health', (c) => c.json({ ok: true, env: runtime().env, ratings: ratingsState().source, weekly: socialState().source, products: families.reduce((a, f) => a + f.variants.length, 0), time: new Date().toISOString() }))

api.get('/catalog', (c) => {
  c.header('Cache-Control', 'public, max-age=300, s-maxage=900')
  return c.json({ families: families.map((f) => ({ id: f.id, title: f.title, category: f.category, tagline: f.tagline, rating: f.rating, reviewCount: f.reviewCount, variants: f.variants.map((v) => line(v.slug)) })) })
})

api.get('/catalog/:slug', (c) => {
  const l = line(c.req.param('slug'))
  if (!l) return c.json({ ok: false, reason: 'not_found' }, 404)
  c.header('Cache-Control', 'public, max-age=300, s-maxage=900')
  return c.json({ ok: true, item: l })
})

api.get('/ratings', (c) => {
  c.header('Cache-Control', 'public, max-age=120, s-maxage=600')
  const t = ratingTotals()
  return c.json({ source: t.source, average: t.avg, count: t.count, families: Object.fromEntries(families.map((f) => [f.id, { rating: f.rating, count: f.reviewCount }])) })
})

api.post('/cart/validate', async (c) => {
  const len = Number(c.req.header('content-length') || 0)
  if (len > MAX_BODY) return c.json({ ok: false, reason: 'too_large' }, 413)
  let body: any
  try { body = await c.req.json() } catch { return c.json({ ok: false, reason: 'bad_json' }, 400) }
  const items = Array.isArray(body?.items) ? body.items : null
  if (!items || !items.length) return c.json({ ok: false, reason: 'empty' }, 400)
  if (items.length > MAX_LINES) return c.json({ ok: false, reason: 'too_many_lines' }, 400)
  const lines: any[] = [], rejected: { sku: string; reason: string }[] = []
  const seen = new Map<string, number>()
  for (const it of items) {
    const sku = String(it?.sku ?? it?.id ?? '').slice(0, 80), qty = Math.floor(Number(it?.qty ?? it?.quantity))
    const l = line(sku)
    if (!l) { rejected.push({ sku, reason: 'unknown_sku' }); continue }
    if (!(qty >= 1)) { rejected.push({ sku, reason: 'bad_quantity' }); continue }
    seen.set(l.sku, Math.min(MAX_QTY, (seen.get(l.sku) || 0) + qty))
  }
  let subtotal = 0, mrpTotal = 0
  for (const [sku, qty] of seen) { const l = line(sku)!; lines.push({ ...l, qty, lineTotal: l.price * qty }); subtotal += l.price * qty; mrpTotal += l.mrp * qty }
  return c.json({ ok: lines.length > 0, lines, rejected, subtotal, mrpTotal, savings: Math.max(0, mrpTotal - subtotal), currency: 'INR', priceSource: 'catalog@build' })
})

api.all('*', (c) => c.json({ ok: false, reason: 'not_found' }, 404))
