/**
 * Standalone commerce routes (mounted under /api by ./api.ts). They run on the Cloudflare edge and need nothing from the
 * Vercel admin host:
 *
 *   GET  /api/shiprocket/status             is Fastrr usable? (never returns keys)
 *   POST /api/shiprocket/token              HMAC-signed session for the visitor's cart -> token for HeadlessCheckout
 *   POST /api/shiprocket/finalize           buyer redirect {oid}  -> verify with Shiprocket, save order in Supabase (idempotent)
 *   POST /api/shiprocket/webhook/order      Shiprocket webhook    -> same finalize (the body is only a hint)
 *   GET  /api/shiprocket/catalog/*          catalogue Shiprocket pulls (products, collections, collection-products)
 *   POST /api/coupon/validate               coupon preview, priced from the database
 *   GET  /api/orders/info                   order confirmation data (guest: shipping email must match)
 *   POST /api/shipping/track                minimal tracking lookup
 *
 * Money rules: prices never come from the browser; the order is only ever built from Shiprocket's authenticated
 * Order Details API + our product table. Order side effects that belong to the Vercel/WABA worker (WhatsApp, courier
 * booking) are NOT done here: the saved order carries delivery_status 'Pending Sync' for that worker to pick up.
 */
import { mediaUrl } from './lib/media'
import type { Context, Hono } from 'hono'
import { runtime, truthy, type Bindings } from './env'
import { adminDb, anonDb, inList, insert, patch, rest, select, type Db } from './lib/supa'
import { createSession, explain, fetchOrderDetails, mapOrder, sanitizeLines, srConfig, uiFor, variantIdForProduct, verifyWebhookToken, type CartLine, type SrConfig } from './lib/shiprocket'
import { normEmail, normPhone, sendCapi, sha256 } from './lib/capi'
import { canonicalSlug, categories, products as buildProducts } from './lib/catalog'
import { postOrder } from './lib/postorder'
import { sendOrderPlaced } from './lib/waba'
import { ICARRY_STATUS, icarryConfigured, trackShipment, trackingPage } from './lib/icarry'

type App = Hono<{ Bindings: Bindings }>
type Ctx = Context<{ Bindings: Bindings }>
type Row = Record<string, any>

const tail10 = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10)
const rpc = (db: Db, fn: string, args: Record<string, unknown>) => rest(db, 'POST', 'rpc/' + fn, args)
const SUCCESS = ['placed', 'confirmed', 'shipped', 'delivered']
const INACTIVE = new Set(['0', 'false', 'archived', 'draft', 'inactive', 'deleted', 'hidden', 'unpublished'])
/** products.status has no reliable type: null = live; known "off" words = inactive. Filtered in JS, never in PostgREST. */
export const isInactiveStatus = (s: unknown) => s !== null && s !== undefined && INACTIVE.has(String(s).trim().toLowerCase())

/* ---------------- tiny in-memory rate limiter (per isolate; a speed bump, not a security boundary) ---------------- */
const hits = new Map<string, { n: number; t: number }>()
function limited(c: Ctx, bucket: string, max: number, windowMs: number): boolean {
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'anon'
  const k = bucket + ':' + ip, now = Date.now(), h = hits.get(k)
  if (!h || now - h.t > windowMs) { hits.set(k, { n: 1, t: now }); if (hits.size > 5000) for (const [kk, v] of hits) if (now - v.t > windowMs) hits.delete(kk); return false }
  return ++h.n > max
}
/** Runs p after the response inside the same invocation (ctx.waitUntil). Returns false when there is no execution context. */
const later = (c: Ctx, p: Promise<unknown>): boolean => { try { c.executionCtx.waitUntil(p.catch(() => {})); return true } catch { return false } }
const origin = (c: Ctx) => (runtime().env === 'production' ? runtime().siteOrigin : new URL(c.req.url).origin)

/* ---------------- products: Supabase first, the build snapshot as the fallback ---------------- */
const fromBuild = (): Row[] => buildProducts.filter((p) => p.id).map((p) => ({
  id: p.id, title: p.name, handle: p.slug, sku: p.sku, category: p.category, price: p.price, regular_price: p.mrp || p.price,
  description: p.desc, image_url: p.images[0] || '', stock_quantity: null, status: null,
}))
/** A DB row is only trusted for an id when it is the SAME product as the storefront's (handle matches, case-insensitive).
 *  A different product on the same id (synthetic/staging rows, a re-used id) would make Shiprocket charge something other than
 *  what the shopper saw, so the storefront snapshot wins for that id and /api/shiprocket/catalog/check reports it. */
const handleKey = (h: unknown) => canonicalSlug(String(h ?? '').trim()).toLowerCase() /* alias-aware: hVYRA-OIL-500 == VYRA-OIL-500 */
const sameProduct = (db: Row, b?: Row) => !b || handleKey(db.handle) === handleKey(b.handle)
async function liveProducts(env: Bindings | undefined, ids?: number[]): Promise<{ rows: Row[]; source: 'db' | 'build' | 'merged' }> {
  const build = fromBuild(), bById = new Map(build.map((p) => [Number(p.id), p])), want = (r: Row[]) => (ids?.length ? r.filter((p) => ids.includes(Number(p.id))) : r)
  const db = adminDb(env) || anonDb(env)
  if (db) {
    const r = await select<Row>(db, 'products', 'select=*&order=id.asc&limit=500' + (ids?.length ? `&id=${inList(ids)}` : ''))
    if (r.ok && Array.isArray(r.data) && r.data.length) {
      const trusted = r.data.filter((p) => sameProduct(p, bById.get(Number(p.id))))
      const live = trusted.filter((p) => !isInactiveStatus(p.status)).map((p) => ({ ...p, image_url: mediaUrl(env?.MEDIA_BASE_URL, p.image_url) }))
      const have = new Set(trusted.map((p) => Number(p.id)))
      const extra = want(build).filter((p) => !have.has(Number(p.id)))
      return { rows: [...live, ...extra].sort((a, b) => Number(a.id) - Number(b.id)), source: extra.length ? 'merged' : 'db' }
    }
  }
  return { rows: want(build), source: 'build' }
}

/* ---------------- coupons ---------------- */
type Coupon = { id: number; code: string; description: string | null; discount_type: 'percent' | 'flat'; discount_value: number; min_order_amount: number | null; max_discount_amount: number | null; usage_limit: number | null; used_count: number | null; starts_at: string | null; expires_at: string | null; is_active: boolean }
async function validateCoupon(env: Bindings | undefined, rawCode: unknown, lines: CartLine[]): Promise<{ ok: true; coupon: Coupon; discount: number; itemsTotal: number } | { ok: false; reason: string }> {
  const code = String(rawCode ?? '').trim().slice(0, 40)
  if (!code || !/^[A-Za-z0-9_-]+$/.test(code)) return { ok: false, reason: code ? 'Invalid coupon code' : 'No coupon code provided' }
  const db = adminDb(env) || anonDb(env)
  if (!db) return { ok: false, reason: 'Coupons are unavailable right now' }
  const r = await select<Coupon>(db, 'coupons', `select=*&code=ilike.${encodeURIComponent(code)}&limit=1`)
  if (!r.ok) return { ok: false, reason: r.code === '42P01' ? 'Coupon feature not configured' : 'Coupon lookup failed' }
  const c = r.data?.[0]
  if (!c) return { ok: false, reason: 'Invalid coupon code' }
  if (!c.is_active) return { ok: false, reason: 'Coupon is not active' }
  const now = Date.now()
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { ok: false, reason: 'Coupon is not active yet' }
  if (c.expires_at && new Date(c.expires_at).getTime() < now) return { ok: false, reason: 'Coupon has expired' }
  const { rows } = await liveProducts(env, lines.map((l) => l.id))
  const price = new Map(rows.map((p) => [Number(p.id), Number(p.price) || 0]))
  const itemsTotal = lines.reduce((s, l) => s + (price.get(l.id) ?? 0) * l.quantity, 0)
  if (itemsTotal <= 0) return { ok: false, reason: 'Cart is empty' }
  if (c.min_order_amount && itemsTotal < Number(c.min_order_amount)) return { ok: false, reason: `Minimum order amount of ₹${c.min_order_amount} required` }
  if (c.usage_limit != null && Number(c.used_count || 0) >= Number(c.usage_limit)) return { ok: false, reason: 'Coupon usage limit reached' }
  let d = c.discount_type === 'percent' ? Math.round((itemsTotal * Number(c.discount_value)) / 100) : Math.round(Number(c.discount_value))
  if (c.discount_type === 'percent' && c.max_discount_amount && d > Number(c.max_discount_amount)) d = Number(c.max_discount_amount)
  d = Math.max(0, Math.min(d, itemsTotal))
  if (d <= 0) return { ok: false, reason: 'Coupon does not apply to this cart' }
  return { ok: true, coupon: c, discount: d, itemsTotal }
}
async function recordCouponUsage(db: Db, couponId: number, orderId: number, amount: number) {
  await insert(db, 'coupon_usages', [{ coupon_id: couponId, user_id: null, order_id: orderId, discount_amount: amount }])
  const cur = await select<Row>(db, 'coupons', `select=used_count&id=eq.${couponId}&limit=1`)
  await patch(db, 'coupons', `id=eq.${couponId}`, { used_count: Number(cur.data?.[0]?.used_count || 0) + 1, updated_at: new Date().toISOString() })
}

/* ---------------- order finalize (shared by redirect + webhook) ---------------- */
type Fin = { ok: true; order: Row; existed: boolean; scope: 'cart' | 'direct'; effects: () => Promise<void> } | { ok: false; reason: string; retryable: boolean }
const isUnique = (code?: string, msg?: string) => code === '23505' || /duplicate key|unique constraint/i.test(String(msg || ''))

async function loadSession(db: Db, txn: string): Promise<{ couponCode: string | null; scope: 'cart' | 'direct' }> {
  const r = await select<Row>(db, 'order_sessions', `select=payload&txn_id=eq.${encodeURIComponent(txn)}&order=created_at.desc&limit=1`)
  const p = r.data?.[0]?.payload || {}
  return { couponCode: p.couponCode ? String(p.couponCode) : null, scope: p.scope === 'direct' ? 'direct' : 'cart' }
}

async function purchaseCapi(env: Bindings | undefined, order: Row, items: Row[], ship: Row) {
  const rt = runtime(), pixel = rt.analytics?.meta, token = env?.META_CAPI_TOKEN
  if (!rt.analytics || !pixel || !token || rt.analytics.fastrrPurchase) return
  const total = Number(order.total_amount) || 0; if (total <= 0) return
  const parts = String(ship.fullName || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  const user: Record<string, unknown> = { country: [await sha256('in')] }
  const em = normEmail(ship.email), ph = normPhone(ship.phone)
  if (em) user.em = [await sha256(em)]
  if (ph) user.ph = [await sha256(ph)]
  if (parts[0]) user.fn = [await sha256(parts[0])]
  if (parts.length > 1) user.ln = [await sha256(parts.slice(1).join(' '))]
  if (ship.city) user.ct = [await sha256(String(ship.city).toLowerCase().replace(/[^a-z]/g, ''))]
  if (ship.pincode) user.zp = [await sha256(String(ship.pincode))]
  const ids = items.map((i) => String(i.handle || i.sku || i.id))
  await sendCapi(env, pixel, token, [{
    event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000),
    event_id: 'pur_' + String(order.order_id).replace(/[^A-Za-z0-9_-]/g, ''),
    event_source_url: `${rt.siteOrigin}/order-placed/${order.id}`, action_source: 'website', user_data: user,
    custom_data: { currency: 'INR', value: Number(total.toFixed(2)), content_type: 'product', content_ids: ids, num_items: items.reduce((a, i) => a + Number(i.quantity || 0), 0), order_id: String(order.order_id), contents: items.map((i, k) => ({ id: ids[k], quantity: Number(i.quantity) || 1, item_price: Number(i.price) || 0 })) },
  }])
}

export async function finalizeShiprocketOrder(env: Bindings | undefined, cfg: SrConfig, srOrderId: string): Promise<Fin> {
  const id = String(srOrderId || '').trim()
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return { ok: false, reason: 'invalid_order_id', retryable: false }
  const db = adminDb(env); if (!db) return { ok: false, reason: 'orders_store_not_configured', retryable: true }
  const txn = `SR-${id}`
  const ex = await select<Row>(db, 'orders', `select=*&txn_id=eq.${txn}&status=${inList(SUCCESS)}&order=created_at.desc&limit=1`)
  if (ex.ok && ex.data?.[0]) return { ok: true, order: ex.data[0], existed: true, scope: (await loadSession(db, txn)).scope, effects: async () => {} }
  if (!ex.ok) return { ok: false, reason: 'orders_lookup_failed: ' + ex.error, retryable: true }

  const det = await fetchOrderDetails(cfg, id)
  if (!det.ok || !det.data) return { ok: false, reason: 'details_unavailable: ' + explain(det.status, det.error), retryable: !det.status || det.status >= 500 || det.status === 429 }
  const m = mapOrder({ result: det.data })
  if (!m) return { ok: false, reason: 'unmappable_order', retryable: false }
  if (m.srOrderId !== id) return { ok: false, reason: 'order_id_mismatch', retryable: false }
  if (!m.isComplete) return { ok: false, reason: 'not_complete: ' + m.skipReason, retryable: false }

  const pr = await select<Row>(db, 'products', `select=*&id=${inList(m.lines.map((l) => l.id))}`)
  if (!pr.ok) return { ok: false, reason: 'product_lookup_failed: ' + pr.error, retryable: true }
  const byId = new Map((pr.data || []).map((p) => [Number(p.id), p]))
  const snap = new Map(fromBuild().map((p) => [Number(p.id), p]))
  for (const [pid, row] of [...byId]) if (!sameProduct(row, snap.get(pid))) byId.set(pid, snap.get(pid)!) /* id collision: storefront product wins */
  for (const [pid, row] of snap) if (!byId.has(pid)) byId.set(pid, row) /* never lose a paid order to a catalogue gap */
  const items: Row[] = []; let itemsTotal = 0
  for (const l of m.lines) {
    const p = byId.get(l.id); if (!p) return { ok: false, reason: `unknown_product_${l.id}`, retryable: false }
    const price = Number(p.price) || 0; itemsTotal += price * l.quantity
    items.push({ id: p.id, quantity: l.quantity, price, regular_price: Number(p.regular_price) || price, title: p.title, handle: p.handle, sku: p.sku || '', category: p.category || undefined, image_url: p.image_url })
  }
  if (m.subtotal > 0 && Math.abs(m.subtotal - itemsTotal) > 1) console.warn(`[shiprocket] order ${id}: subtotal drift (Shiprocket ${m.subtotal} vs catalogue ${itemsTotal})`)

  const session = await loadSession(db, txn)
  const now = new Date(), gid = now.getTime() * 1000 + Math.floor(Math.random() * 1000)
  const couponCode = session.couponCode || m.couponCodes[0] || null
  const productTitle = items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.sku || i.handle || i.title}`).join(', ')
  const payload = {
    id: gid, order_id: `ORD-${gid}`, items, total_amount: m.totalPayable, transaction_price: m.amountPaid,
    shipping_data: { ...m.shipping, productTitle }, payment_method: m.paymentMethod, status: 'placed', user_id: null, txn_id: txn,
    created_at: now.toISOString(), order_date: now.toISOString(), welcome_coupon_applied: false, welcome_coupon_discount: 0,
    coupon_code: couponCode, coupon_discount: m.couponDiscount, delivery_status: 'Pending Sync',
  }
  const ins = await insert<Row>(db, 'orders', [payload])
  if (!ins.ok) {
    if (isUnique(ins.code, ins.error)) {
      const w = await select<Row>(db, 'orders', `select=*&txn_id=eq.${txn}&limit=1`)
      if (w.data?.[0]) return { ok: true, order: w.data[0], existed: true, scope: session.scope, effects: async () => {} }
    }
    console.error('[shiprocket] order insert failed', ins.status, ins.error)
    return { ok: false, reason: 'order_creation_failed: ' + ins.error, retryable: true }
  }
  const order = ins.data?.[0]; if (!order) return { ok: false, reason: 'order_creation_failed: no row returned', retryable: true }
  /* one pipeline, one Worker invocation: stock -> (WhatsApp || CAPI || iCarry). Order stays 'Pending Sync' until iCarry answers. */
  const effects = async () => {
    await postOrder(env, db, order, {
      coupon: async () => {
        if (couponCode && m.couponDiscount > 0) {
          const cp = await select<Row>(db, 'coupons', `select=id&code=ilike.${encodeURIComponent(couponCode)}&limit=1`)
          if (cp.data?.[0]) await recordCouponUsage(db, cp.data[0].id, order.id, m.couponDiscount)
        }
      },
      capi: () => purchaseCapi(env, order, items, payload.shipping_data),
    })
  }
  return { ok: true, order, existed: false, scope: session.scope, effects }
}

/* ---------------- Shiprocket catalogue shape ---------------- */
const abs = (u: string, o: string) => (!u ? '' : /^https?:\/\//i.test(u) ? u : o + (u.startsWith('/') ? '' : '/') + u)
const mapProduct = (p: Row, o: string) => {
  const price = Number(p.price) || 0, mrp = Number(p.regular_price) || 0, img = abs(String(p.image_url || ''), o)
  const created = p.created_at || '2024-01-01T00:00:00Z', updated = p.updated_at || created, grams = Number(p.weight_grams) > 0 ? Number(p.weight_grams) : 499
  const desc = String(p.description || '')
  return {
    id: Number(p.id), title: String(p.title || ''), body_html: desc ? `<p>${desc.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>` : '', vendor: String(p.brand || 'Vyra Herbals'),
    product_type: String(p.category || ''), created_at: created, handle: String(p.handle || ''), updated_at: updated, tags: String(p.category || ''), status: 'active',
    variants: [{ id: variantIdForProduct(p.id), title: 'Default Title', price: price.toFixed(2), compare_at_price: mrp > price ? mrp.toFixed(2) : null, sku: String(p.sku || p.handle || p.id), quantity: typeof p.stock_quantity === 'number' && p.stock_quantity >= 0 ? p.stock_quantity : 100, created_at: created, updated_at: updated, taxable: true, grams, weight: grams / 1000, weight_unit: 'kg', image: { src: img } }],
    image: { src: img },
  }
}
const paging = (u: URL) => { const page = Math.max(1, Math.floor(Number(u.searchParams.get('page'))) || 1), limit = Math.min(250, Math.max(1, Math.floor(Number(u.searchParams.get('limit'))) || 100)); return { from: (page - 1) * limit, to: page * limit } }
const collections = (o: string) => categories.map((c, i) => ({ id: i + 1, handle: c.slug, title: c.name, body_html: `<p>${c.blurb}</p>`, updated_at: '2024-01-01T00:00:00Z', image: { src: abs(c.image, o) }, _key: c.slug, _cats: [c.slug, ...(c.legacy || [])] }))

/* ---------------- routes ---------------- */
export function mountCommerce(api: App) {
  api.get('/shiprocket/status', (c) => {
    const cfg = srConfig(c.env), orders = !!adminDb(c.env)
    c.header('Cache-Control', 'public, max-age=30')
    if (!cfg.enabled || !orders) return c.json({ enabled: false, reason: !cfg.configured ? 'not_configured' : cfg.killed ? 'disabled' : 'orders_store_missing' })
    return c.json({ enabled: true, cart: true, buyNow: true, ...uiFor(cfg) })
  })

  api.post('/shiprocket/token', async (c) => {
    if (limited(c, 'sr-token', 20, 10 * 60_000)) return c.json({ error: 'Too many attempts. Please wait a few minutes.' }, 429)
    const cfg = srConfig(c.env)
    if (!cfg.enabled) return c.json({ error: 'Shiprocket Checkout is not enabled.' }, 503)
    if (!adminDb(c.env)) return c.json({ error: 'Orders store is not configured.', reason: 'orders_store_missing' }, 503)
    let body: any; try { body = await c.req.json() } catch { body = {} }
    const lines = sanitizeLines(body?.items)
    if (!lines.length) return c.json({ error: 'Your cart is empty.' }, 400)
    const { rows } = await liveProducts(c.env, lines.map((l) => l.id))
    const have = new Set(rows.map((p) => Number(p.id)))
    if (lines.some((l) => !have.has(l.id))) return c.json({ error: 'An item in your cart is no longer available.' }, 400)

    let discount: { code: string; amount: number } | null = null
    if (body?.couponCode) { const v = await validateCoupon(c.env, body.couponCode, lines); if (v.ok) discount = { code: v.coupon.code, amount: v.discount } }
    const scope = body?.scope === 'direct' ? 'direct' : 'cart'
    const s = await createSession(cfg, { lines, redirectUrl: origin(c) + '/shiprocket/return', discount })
    if (!s.ok || !s.data) { console.error('[shiprocket/token] session failed', s.status, s.error); return c.json({ error: explain(s.status, s.error), srStatus: s.status ?? 0 }, 502) }
    const db = adminDb(c.env)
    if (db && s.data.srOrderId && (discount || scope === 'direct')) later(c, insert(db, 'order_sessions', [{ txn_id: `SR-${s.data.srOrderId}`, payload: { source: 'shiprocket', userId: null, couponCode: discount?.code || null, scope } }]))
    return c.json({ token: s.data.token, expires_at: s.data.expiresAt || null })
  })

  api.post('/shiprocket/finalize', async (c) => {
    if (limited(c, 'sr-fin', 30, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429)
    const cfg = srConfig(c.env); if (!cfg.configured) return c.json({ error: 'not configured' }, 503)
    let body: any; try { body = await c.req.json() } catch { body = {} }
    const oid = String(body?.oid || '').trim(); if (!oid) return c.json({ error: 'oid required' }, 400)
    const r = await finalizeShiprocketOrder(c.env, cfg, oid)
    if (!r.ok) return c.json({ error: r.reason, retryable: r.retryable }, r.retryable ? 503 : 404)
    if (!r.existed && !later(c, r.effects())) await r.effects() /* no execution context (tests): run inline */
    return c.json({ order_id: r.order.id, email: r.order.shipping_data?.email || null, signed_in_order: false, scope: r.scope })
  })

  api.post('/shiprocket/webhook/order', async (c) => {
    if (limited(c, 'sr-hook', 120, 60_000)) return c.json({ ok: false, error: 'rate_limited' }, 429)
    const cfg = srConfig(c.env); if (!cfg.configured) return c.json({ ok: false, error: 'not configured' }, 503)
    if (!(await verifyWebhookToken(c.req.header('x-webhook-token') || c.req.header('x-api-key'), cfg.webhookToken))) return c.json({ ok: false, error: 'bad token' }, 401)
    let body: any; try { body = await c.req.json() } catch { body = null }
    const oid = String(body?.order_id ?? body?.result?.order_id ?? '').trim(); if (!oid) return c.json({ ok: false, error: 'order_id missing' }, 400)
    const hint = String(body?.status ?? '').toUpperCase(); if (hint && hint !== 'SUCCESS') return c.json({ ok: true, ignored: 'status=' + hint })
    const r = await finalizeShiprocketOrder(c.env, cfg, oid)
    if (!r.ok) return c.json({ ok: !r.retryable, reason: r.reason }, r.retryable ? 503 : 200)
    if (!r.existed && !later(c, r.effects())) await r.effects()
    return c.json({ ok: true, order_id: r.order.id, duplicate: r.existed })
  })

  /* catalogue Shiprocket pulls: public by design (same data as the storefront and feeds) */
  api.get('/shiprocket/catalog/products', async (c) => {
    c.header('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
    const u = new URL(c.req.url), { from, to } = paging(u), { rows } = await liveProducts(c.env)
    return c.json({ data: { total: rows.length, products: rows.slice(from, to).map((p) => mapProduct(p, u.origin)) } })
  })
  api.get('/shiprocket/catalog/collections', (c) => {
    c.header('Cache-Control', 'public, max-age=300, s-maxage=900')
    const u = new URL(c.req.url), { from, to } = paging(u), all = collections(u.origin)
    return c.json({ data: { total: all.length, collections: all.slice(from, to).map(({ _key, _cats, ...x }) => x) } })
  })
  api.get('/shiprocket/catalog/collection-products', async (c) => {
    c.header('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
    const u = new URL(c.req.url), { from, to } = paging(u), col = collections(u.origin).find((x) => x.id === Number(u.searchParams.get('collection_id')))
    if (!col) return c.json({ data: { total: 0, products: [] } })
    const { rows } = await liveProducts(c.env), inside = rows.filter((p) => col._cats.includes(String(p.category || '').trim().toLowerCase()))
    return c.json({ data: { total: inside.length, products: inside.slice(from, to).map((p) => mapProduct(p, u.origin)) } })
  })

  /* public, no secrets: where the database and the storefront build disagree (what Shiprocket would charge vs what the shopper saw) */
  api.get('/shiprocket/catalog/check', async (c) => {
    const db = adminDb(c.env) || anonDb(c.env); if (!db) return c.json({ ok: false, reason: 'no_database' })
    const r = await select<Row>(db, 'products', 'select=id,handle,price&order=id.asc&limit=500'); if (!r.ok) return c.json({ ok: false, reason: 'db_error', status: r.status })
    const dbm = new Map((r.data || []).map((p) => [Number(p.id), p])), build = fromBuild()
    const missing = build.filter((p) => !dbm.has(Number(p.id))).map((p) => ({ id: p.id, handle: p.handle, price: p.price }))
    const mismatch = build.filter((p) => dbm.has(Number(p.id)) && (handleKey(dbm.get(Number(p.id))!.handle) !== handleKey(p.handle) || Number(dbm.get(Number(p.id))!.price) !== Number(p.price)))
      .map((p) => ({ id: p.id, build: { handle: p.handle, price: p.price }, db: { handle: dbm.get(Number(p.id))!.handle, price: Number(dbm.get(Number(p.id))!.price) } }))
    return c.json({ ok: !missing.length && !mismatch.length, dbCount: dbm.size, buildCount: build.length, missingInDb: missing, mismatched: mismatch })
  })

  api.post('/coupon/validate', async (c) => {
    if (limited(c, 'coupon', 30, 10 * 60_000)) return c.json({ ok: false, reason: 'Too many attempts. Please wait a few minutes.' }, 429)
    let body: any; try { body = await c.req.json() } catch { body = {} }
    const lines = sanitizeLines(body?.items, 99)
    if (!lines.length) return c.json({ ok: false, reason: 'Cart is empty' }, 400)
    const v = await validateCoupon(c.env, body?.code, lines)
    if (!v.ok) return c.json({ ok: false, reason: v.reason })
    const k = v.coupon
    return c.json({ ok: true, discount: v.discount, itemsTotal: v.itemsTotal, coupon: { code: k.code, description: k.description, discount_type: k.discount_type, discount_value: k.discount_value } })
  })

  api.get('/orders/info', async (c) => {
    if (limited(c, 'order-info', 30, 60_000)) return c.json({ status: 'error', message: 'Too many requests' }, 429)
    const q = (c.req.query('order_id') || '').trim(); if (!/^(ORD-)?\d{6,20}$/.test(q)) return c.json({ status: 'error', message: 'order_id required' }, 400)
    const db = adminDb(c.env); if (!db) return c.json({ status: 'error', message: 'Orders are unavailable' }, 503)
    const r = await select<Row>(db, 'orders', `select=*&${/^\d+$/.test(q) ? 'id' : 'order_id'}=eq.${encodeURIComponent(q)}&limit=1`)
    if (!r.ok) return c.json({ status: 'error', message: 'Could not load order' }, 500)
    const o = r.data?.[0]; if (!o) return c.json({ status: 'error', message: 'Order not found' }, 404)
    const ship = (typeof o.shipping_data === 'string' ? (() => { try { return JSON.parse(o.shipping_data) } catch { return {} } })() : o.shipping_data) || {}
    const mail = (v: unknown) => String(v ?? '').trim().toLowerCase()
    // orders have no browser login on this host: knowing the order's email is the shared secret (the redirect link carries it)
    if (!mail(c.req.query('email')) || mail(c.req.query('email')) !== mail(ship.email)) return c.json({ status: 'error', message: 'Unauthorized' }, 403)
    return c.json({ status: 'success', data: {
      id: o.id, order_id: o.order_id, status: o.status, payment_method: o.payment_method, total_amount: o.total_amount, created_at: o.created_at,
      items: (Array.isArray(o.items) ? o.items : []).map((i: Row) => ({ id: i.id, title: i.title, handle: i.handle, sku: i.sku, quantity: i.quantity, price: i.price })),
      shipping: { name: ship.fullName, city: ship.city, state: ship.state, pincode: ship.pincode }, edd: ship.srEdd || null,
      delivery_status: o.delivery_status, tracking_id: o.tracking_id || null,
    } })
  })

  /* Tracking without a login: the order id (or courier AWB) AND the delivery phone number must both match. */
  api.post('/shipping/track', async (c) => {
    if (limited(c, 'track', 20, 60_000)) return c.json({ status: 'error', message: 'Too many requests. Please wait a minute.' }, 429)
    let body: any; try { body = await c.req.json() } catch { body = {} }
    const q = String(body?.order_id ?? '').trim().replace(/^#/, ''), ph = tail10(body?.phone)
    if (!/^(ORD-)?\d{6,20}$/.test(q) && !/^[A-Za-z0-9-]{6,30}$/.test(q)) return c.json({ status: 'error', message: 'Enter the order id from your confirmation (for example ORD-1700000000000000) or your courier AWB.' }, 400)
    if (ph.length !== 10) return c.json({ status: 'error', message: 'Enter the 10-digit mobile number you used for delivery.' }, 400)
    const db = adminDb(c.env); if (!db) return c.json({ status: 'error', message: 'Tracking is unavailable' }, 503)
    const cols = 'select=id,order_id,status,delivery_status,tracking_id,awb_code,shipment_id,courier_name,created_at,shipping_data'
    const eq = encodeURIComponent(q)
    // all digits = internal order id OR a courier AWB (AWBs are numeric too); ORD-... = order id; anything else = AWB
    const col = /^\d+$/.test(q) ? `or=(id.eq.${eq},awb_code.eq.${eq},tracking_id.eq.${eq})` : /^ORD-\d+$/i.test(q) ? `order_id=eq.${encodeURIComponent(q.toUpperCase())}` : `or=(awb_code.eq.${eq},tracking_id.eq.${eq})`
    const r = await select<Row>(db, 'orders', `${cols}&${col}&limit=1`)
    const o = r.data?.[0]
    const ship = o ? (typeof o.shipping_data === 'string' ? (() => { try { return JSON.parse(o.shipping_data) } catch { return {} } })() : o.shipping_data) || {} : {}
    // same message for "no such order" and "wrong phone": the endpoint must not reveal which order ids exist
    if (!o || tail10(ship.phone) !== ph) return c.json({ status: 'error', message: 'We could not match that order id and phone number. Please check both and try again.' }, 404)
    const placed = o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN') : ''
    const pending = !o.delivery_status || /pending sync|staging|sync failed/i.test(o.delivery_status)
    const live = o.shipment_id && icarryConfigured(c.env) ? await trackShipment(c.env, String(o.shipment_id), o.awb_code || o.tracking_id) : null
    const label = live?.status || (!pending && o.delivery_status !== 'Unassigned' ? o.delivery_status : o.status === 'placed' ? 'Order placed - preparing for dispatch' : String(o.status || 'placed'))
    const details = live?.details?.length ? live.details : [{ status: 'Order placed', location: '', time: placed }]
    const awb = o.awb_code || (o.tracking_id && o.tracking_id !== String(o.shipment_id) ? o.tracking_id : null)
    return c.json({ status: label, order_id: o.order_id, courier: live?.courier || o.courier_name || null, awb, tracking_url: live?.trackingUrl || (o.shipment_id && awb ? trackingPage(o.shipment_id, awb) : null),
      tracking: { status: label, location: live?.location || '', edd: live?.edd || ship.srEdd || null, details }, tracking_id: awb })
  })

  /* iCarry status webhook (Account > Integrations > API Credentials). Auth: iCarry sends your API key as `token`. */
  api.post('/icarry/webhook', async (c) => {
    if (limited(c, 'ic-hook', 300, 60_000)) return c.json({ ok: false }, 429)
    const key = (c.env?.ICARRY_KEY || '').trim(); if (!key) return c.json({ ok: false, error: 'not configured' }, 503)
    const ct = c.req.header('content-type') || '', d: Row = /json/i.test(ct) ? await c.req.json().catch(() => ({})) : Object.fromEntries((await c.req.formData().catch(() => new FormData())).entries())
    if (!(await verifyWebhookToken(String(d.token ?? ''), key))) return c.json({ ok: false, error: 'bad token' }, 403)
    if (d.is_test) return c.json({ ok: true, test: true }) /* "Test Webhook" button: acknowledge, change nothing */
    if (d.callback_type !== 'sync_status') return c.json({ ok: true, ignored: d.callback_type || 'unknown' }) /* ndr / weight events: not handled here */
    const db = adminDb(c.env); if (!db) return c.json({ ok: false, error: 'no store' }, 503)
    const code = Number(d.status), text = ICARRY_STATUS[code]; if (!text) return c.json({ ok: true, ignored: 'status=' + d.status })
    const sid = String(d.shipment_id || '').replace(/\D/g, ''), cid = String(d.client_order_id || '').replace(/\D/g, ''), awb = String(d.awb || '').trim()
    const apply = async () => {
      const f = sid && sid !== '0' ? `shipment_id=eq.${sid}` : cid ? `id=eq.${cid}` : ''; if (!f) return
      const cur = await select<Row>(db, 'orders', `select=id,status,delivery_status,awb_code,tracking_id&${f}&limit=1`), o = cur.data?.[0]; if (!o) return
      if (String(o.delivery_status) === text && (!awb || o.awb_code === awb)) return /* idempotent: iCarry may repeat the same status */
      const up: Row = { delivery_status: text }
      if (awb && !o.awb_code) { up.awb_code = awb; up.tracking_id = awb }
      if (code === 21) up.status = 'delivered'; else if (code === 3 || code === 22 || code === 26) { if (o.status === 'placed' || o.status === 'confirmed') up.status = 'shipped' }
      await patch(db, 'orders', `id=eq.${o.id}`, up)
      if (up.awb_code) { /* an AWB just appeared: send the order confirmation that was waiting for it (deduped, no-op if already sent) */
        const full = await select<Row>(db, 'orders', `select=*&id=eq.${o.id}&limit=1`)
        if (full.data?.[0]) await sendOrderPlaced(c.env, db, full.data[0]).catch(() => null)
      }
      await rpc(db, 'log_order_event', { p_order_id: Number(o.id), p_type: 'delivery_status', p_from: o.delivery_status || null, p_to: text, p_source: 'icarry', p_payload: { code, awb } }).catch(() => null)
    }
    if (!later(c, apply())) await apply() /* reply fast, work after (iCarry only needs the 200) */
    return c.json({ ok: true })
  })
}
