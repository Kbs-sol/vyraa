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
import { runtime, type Bindings } from './env'

export const api = new Hono<{ Bindings: Bindings }>()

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


/* ------------------------------------------------------------------ */
/* Meta Conversions API relay (stateless, no storage, no PII logged)    */
/*   POST /api/capi  {events:[{event_name,event_id,event_time?,event_source_url,custom_data,user_data}]}
 *   - browser Pixel + this relay send the SAME event_id, so Meta de-duplicates them
 *   - adds client IP / user agent server-side, hashes em/ph/external_id with SHA-256 (Web Crypto)
 *   - the access token is a Cloudflare secret (META_CAPI_TOKEN); without it the route is a harmless no-op
 *   - only runs where analytics is live (production host or ANALYTICS_FORCE), so staging never pollutes Meta data */
/* ------------------------------------------------------------------ */
const CAPI_EVENTS = new Set(['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'Search', 'Purchase', 'Lead'])
const GRAPH = 'https://graph.facebook.com/v21.0'
/* local testing only: a mock Graph endpoint is honoured ONLY when ANALYTICS_FORCE=1 (never on the production host) */
const graphBase = (env?: Bindings) => (env?.ANALYTICS_FORCE === '1' && env?.META_GRAPH_BASE && /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(env.META_GRAPH_BASE) ? env.META_GRAPH_BASE.replace(/\/$/, '') : GRAPH)
const sha256 = async (v: string) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const normEmail = (v: unknown) => (typeof v === 'string' && /^[^@\s]{1,64}@[^@\s]{1,190}$/.test(v.trim()) ? v.trim().toLowerCase() : '')
const normPhone = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '')
  if (d.length === 10) return '91' + d
  return d.length >= 11 && d.length <= 15 ? d : ''
}
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 && v < 1e7 ? v : undefined)
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : undefined)

api.post('/capi', async (c) => {
  const rt = runtime()
  const token = c.env?.META_CAPI_TOKEN, pixel = rt.analytics?.meta
  c.header('Cache-Control', 'no-store')
  if (!rt.analytics || !pixel || !token) return c.json({ ok: false, reason: 'capi_disabled' }, 202)
  const origin = c.req.header('origin') || ''
  const site = new URL(rt.siteOrigin).host
  let oh = ''; try { oh = new URL(origin).host } catch { /* missing origin */ }
  if (!(oh === site || oh === (site.startsWith('www.') ? site.slice(4) : 'www.' + site) || c.env?.ANALYTICS_FORCE === '1')) return c.json({ ok: false, reason: 'bad_origin' }, 403)
  const raw = await c.req.text()
  if (raw.length > 16 * 1024) return c.json({ ok: false, reason: 'too_large' }, 413)
  let body: any; try { body = JSON.parse(raw) } catch { return c.json({ ok: false, reason: 'bad_json' }, 400) }
  const list: any[] = Array.isArray(body?.events) ? body.events.slice(0, 10) : []
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || undefined
  const ua = c.req.header('user-agent') || undefined
  const now = Math.floor(Date.now() / 1000)
  const data: any[] = []
  for (const e of list) {
    if (!e || !CAPI_EVENTS.has(e.event_name) || typeof e.event_id !== 'string' || e.event_id.length > 80) continue
    const cd = e.custom_data || {}, ud = e.user_data || {}
    const t = Number(e.event_time); const event_time = t && t <= now + 60 && t > now - 7 * 86400 ? Math.floor(t) : now
    const user: Record<string, unknown> = { client_ip_address: ip, client_user_agent: ua, country: [await sha256('in')] }
    const fbp = str(ud.fbp, 120), fbc = str(ud.fbc, 200)
    if (fbp && /^fb\.\d\.\d+\.\d+$/.test(fbp)) user.fbp = fbp
    if (fbc && /^fb\.\d\.\d+\..+$/.test(fbc)) user.fbc = fbc
    const em = normEmail(ud.em), ph = normPhone(ud.ph), xid = str(ud.external_id, 80)
    if (em) user.em = [await sha256(em)]
    if (ph) user.ph = [await sha256(ph)]
    if (xid) user.external_id = [await sha256(xid)]
    let src = str(e.event_source_url, 500) || rt.siteOrigin + '/'
    try { const u = new URL(src); src = rt.siteOrigin + u.pathname } catch { src = rt.siteOrigin + '/' }
    const custom: Record<string, unknown> = { currency: 'INR' }
    if (num(cd.value) !== undefined) custom.value = cd.value
    if (Array.isArray(cd.content_ids)) custom.content_ids = cd.content_ids.slice(0, 50).map((x: unknown) => String(x).slice(0, 80))
    if (cd.content_type === 'product') custom.content_type = 'product'
    if (Array.isArray(cd.contents)) custom.contents = cd.contents.slice(0, 50).map((x: any) => ({ id: String(x?.id ?? '').slice(0, 80), quantity: Math.max(1, Math.min(99, Number(x?.quantity) || 1)), ...(num(x?.item_price) !== undefined ? { item_price: x.item_price } : {}) }))
    if (num(cd.num_items) !== undefined) custom.num_items = cd.num_items
    if (str(cd.content_name)) custom.content_name = str(cd.content_name)
    if (str(cd.search_string, 100)) custom.search_string = str(cd.search_string, 100)
    if (str(cd.order_id, 60)) custom.order_id = str(cd.order_id, 60)
    data.push({ event_name: e.event_name, event_time, event_id: e.event_id, event_source_url: src, action_source: 'website', user_data: user, custom_data: custom })
  }
  if (!data.length) return c.json({ ok: false, reason: 'no_valid_events' }, 400)
  const test = c.env?.META_TEST_EVENT_CODE?.trim()
  const payload = JSON.stringify({ data, ...(test ? { test_event_code: test } : {}) })
  const send = async () => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000)
    try {
      const r = await fetch(`${graphBase(c.env)}/${pixel}/events?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: ctl.signal })
      return { status: r.status, body: test ? await r.text() : undefined }
    } catch { return { status: 0, body: undefined } } finally { clearTimeout(t) }
  }
  if (test) { const r = await send(); return c.json({ ok: r.status === 200, status: r.status, meta: r.body ? JSON.parse(r.body) : null, sent: data.length }) }
  try { c.executionCtx.waitUntil(send()) } catch { await send() }
  return c.json({ ok: true, sent: data.length }, 202)
})

/* keep last: anything not matched above */
api.all('*', (c) => c.json({ ok: false, reason: 'not_found' }, 404))
