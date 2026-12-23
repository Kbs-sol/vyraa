/**
 * Shiprocket Checkout (Fastrr) for the Cloudflare edge. Ported from the working Next.js implementation
 * (Kbs-sol/vyra-herbals src/utils/shiprocketCheckout.ts) with Web Crypto instead of node:crypto.
 *
 * Flow: we call POST {base}/api/v1/access-token/checkout (HMAC signed) -> token -> the browser opens Fastrr with it.
 * Shiprocket pulls our catalogue (/api/shiprocket/catalog/*) and later tells us about the order (webhook + redirect).
 * SECURITY: the webhook / redirect only supply an order id. The order itself is always re-fetched from Shiprocket's
 * authenticated Order Details API, so a forged request can never create or alter an order.
 */
import { falsy, type Bindings } from '../env'

export const DEFAULT_API_BASE = 'https://checkout-api.shiprocket.com'
export const STAGING_API_BASE = 'https://fastrr-api-dev.pickrr.com'
const UI = {
  production: { scriptUrl: 'https://checkout-ui.shiprocket.com/assets/js/channels/custom.js', styleUrl: 'https://checkout-ui.shiprocket.com/assets/styles/shopify.css' },
  staging: { scriptUrl: 'https://customcheckoutfastrr.netlify.app/assets/js/channels/custom.js', styleUrl: 'https://customcheckoutfastrr.netlify.app/assets/styles/shopify.css' },
}
export const VARIANT_ID_OFFSET = 9_000_000_000
export const variantIdForProduct = (id: number | string) => Number(id) + VARIANT_ID_OFFSET
export const productIdForVariant = (v: number | string) => {
  const n = Number(v); if (!Number.isFinite(n)) return null
  const pid = n >= VARIANT_ID_OFFSET ? n - VARIANT_ID_OFFSET : n
  return Number.isInteger(pid) && pid > 0 ? pid : null
}

export type SrConfig = { configured: boolean; killed: boolean; enabled: boolean; apiKey: string; apiSecret: string; apiBase: string; env: 'production' | 'staging'; webhookToken: string }
/** Accepts SHIPROCKET_API_KEY / _SECRET (short names) or SHIPROCKET_CHECKOUT_API_KEY / _SECRET (long names). */
export function srConfig(b?: Bindings): SrConfig {
  const apiKey = (b?.SHIPROCKET_API_KEY || b?.SHIPROCKET_CHECKOUT_API_KEY || '').trim()
  const apiSecret = (b?.SHIPROCKET_API_SECRET || b?.SHIPROCKET_CHECKOUT_API_SECRET || '').trim()
  const apiBase = (b?.SHIPROCKET_CHECKOUT_API_BASE || DEFAULT_API_BASE).trim().replace(/\/+$/, '')
  const killed = falsy(b?.SHIPROCKET_CHECKOUT_ENABLED)
  const configured = !!apiKey && !!apiSecret
  return { configured, killed, enabled: configured && !killed, apiKey, apiSecret, apiBase, env: apiBase === STAGING_API_BASE ? 'staging' : 'production', webhookToken: (b?.SHIPROCKET_WEBHOOK_TOKEN || '').trim() }
}
export const uiFor = (cfg: Pick<SrConfig, 'env'>) => ({ environment: cfg.env, ...UI[cfg.env] })

/** base64(HMAC-SHA256(secret, exactBody)) */
export async function sign(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))
  let s = ''; for (const b of sig) s += String.fromCharCode(b)
  return btoa(s)
}

/** constant-time comparison of the optional webhook shared secret (empty expected = open, order is re-verified anyway) */
export async function verifyWebhookToken(provided: string | null | undefined, expected: string): Promise<boolean> {
  if (!expected) return true
  const got = String(provided ?? ''); if (!got) return false
  const a = await sign('wh', got), b = await sign('wh', expected)
  let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export type SrResult<T = any> = { ok: boolean; status?: number; data?: T; error?: string }
export async function srPost<T = any>(cfg: Pick<SrConfig, 'apiKey' | 'apiSecret' | 'apiBase'>, path: string, payload: Record<string, unknown>, ms = 8000, timestamp = true): Promise<SrResult<T>> {
  const body = JSON.stringify(timestamp ? { ...payload, timestamp: new Date().toISOString() } : payload)
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(cfg.apiBase + path, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'X-Api-Key': cfg.apiKey, 'X-Api-HMAC-SHA256': await sign(cfg.apiSecret, body) }, body })
    const j: any = await r.json().catch(() => ({}))
    if (r.ok && j?.ok !== false) return { ok: true, status: r.status, data: j }
    const m = j?.error?.message || j?.error || j?.message || j?.result?.message || `Shiprocket returned ${r.status}`
    return { ok: false, status: r.status, error: String(typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 300) }
  } catch (e) {
    return { ok: false, error: (e as Error).name === 'AbortError' ? 'Shiprocket timed out' : (e as Error).message }
  } finally { clearTimeout(t) }
}

/** Human-readable reason for a Shiprocket failure (never includes secrets). */
export function explain(status: number | undefined, msg: string | undefined): string {
  const m = String(msg || '')
  if (status === 401 || status === 403 || status === 511 || /not authori[sz]ed|unauthori[sz]ed|invalid.*(key|token|signature|hmac)|hmac/i.test(m)) return 'Shiprocket rejected the API key/secret pair (check both values, and that live keys use the live base URL).'
  if (status === 404) return 'Shiprocket answered 404 (wrong API base URL for this environment?).'
  if (status === 429) return 'Shiprocket is rate limiting this server.'
  if (status && status >= 500) return 'Shiprocket reported a server error; retry later.'
  if (!status) return /timed out/i.test(m) ? 'Shiprocket did not answer in time.' : 'Could not reach Shiprocket from the edge.'
  return m ? 'Shiprocket said: ' + m : 'Unexpected Shiprocket response.'
}

export type CartLine = { id: number; quantity: number }
/** clamp + dedupe a client cart. Prices are never read from the client. */
export function sanitizeLines(input: unknown, maxQty = 10, maxLines = 30): CartLine[] {
  if (!Array.isArray(input)) return []
  const merged = new Map<number, number>()
  for (const raw of input.slice(0, maxLines)) {
    const id = Number((raw as any)?.id ?? (raw as any)?.product_id), q = Math.floor(Number((raw as any)?.quantity))
    if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(q) || q <= 0) continue
    merged.set(id, Math.min(maxQty, (merged.get(id) || 0) + q))
  }
  return [...merged].map(([id, quantity]) => ({ id, quantity }))
}

export async function createSession(cfg: SrConfig, a: { lines: CartLine[]; redirectUrl: string; discount?: { code: string; amount: number } | null }): Promise<SrResult<{ token: string; expiresAt?: string; srOrderId?: string }>> {
  const cart_data: Record<string, unknown> = { items: a.lines.map((l) => ({ variant_id: String(variantIdForProduct(l.id)), quantity: l.quantity })), mobile_app: false }
  if (a.discount && a.discount.amount > 0) cart_data.cart_discount = { coupon_code: a.discount.code, amount: Number(a.discount.amount.toFixed(2)) }
  const r = await srPost(cfg, '/api/v1/access-token/checkout', { cart_data, redirect_url: a.redirectUrl })
  if (!r.ok) return { ok: false, status: r.status, error: r.error }
  const res = r.data?.result, token = res?.token
  if (!token) return { ok: false, status: r.status, error: 'Shiprocket returned no token' }
  return { ok: true, status: r.status, data: { token: String(token), expiresAt: res?.expires_at, srOrderId: res?.data?.order_id } }
}

export async function fetchOrderDetails(cfg: SrConfig, srOrderId: string): Promise<SrResult<any>> {
  const r = await srPost(cfg, '/api/v1/custom-platform-order/details', { order_id: srOrderId }, 10000)
  return r.ok ? { ok: true, status: r.status, data: r.data?.result ?? null } : r
}

/* ---------------- order mapping (Shiprocket order JSON -> what we persist) ---------------- */
const digits10 = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10)
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const money = (x: number) => Math.round(x * 100) / 100

export type MappedOrder = {
  srOrderId: string; txnId: string; status: string; isComplete: boolean; skipReason?: string
  lines: CartLine[]; paymentMethod: 'cod' | 'online'; totalPayable: number; amountPaid: number; subtotal: number
  couponCodes: string[]; couponDiscount: number; email: string; phone: string; shipping: Record<string, any>
}
export function mapOrder(raw: any): MappedOrder | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw.result && typeof raw.result === 'object' ? raw.result : raw
  const srOrderId = String(o.order_id ?? '').trim(); if (!srOrderId) return null
  const merged = new Map<number, number>()
  for (const it of Array.isArray(o.cart_data?.items) ? o.cart_data.items : []) {
    const pid = productIdForVariant(it?.variant_id), q = Math.floor(n(it?.quantity))
    if (pid && q > 0) merged.set(pid, Math.min(99, (merged.get(pid) || 0) + q))
  }
  const lines = [...merged].map(([id, quantity]) => ({ id, quantity }))
  const ship = o.shipping_address || {}
  const fullName = [ship.first_name, ship.last_name].map((s: any) => String(s ?? '').trim()).filter(Boolean).join(' ')
  const phone = digits10(o.phone) || digits10(ship.phone) // the address block carries a MASKED phone; the top-level one is real
  const email = String(o.email || ship.email || '').trim()
  const paymentMethod: 'cod' | 'online' = String(o.payment_type ?? '').toUpperCase() === 'PREPAID' ? 'online' : 'cod'
  const paid = (Array.isArray(o.payments) ? o.payments : []).filter((p: any) => /success/i.test(String(p?.payment_status ?? ''))).reduce((s: number, p: any) => s + n(p?.amount_received ?? p?.amount), 0)
  const totalPayable = money(n(o.total_amount_payable))
  const amountPaid = paymentMethod === 'online' ? money(paid > 0 ? paid : totalPayable) : money(paid)
  const status = String(o.status ?? '').toUpperCase(), paymentStatus = String(o.payment_status ?? '')
  let skipReason: string | undefined
  if (status !== 'SUCCESS') skipReason = `status=${status || 'unknown'}`
  else if (paymentMethod === 'online' && paymentStatus && !/success/i.test(paymentStatus)) skipReason = `payment_status=${paymentStatus}`
  else if (!lines.length) skipReason = 'no_recognised_items'
  return {
    srOrderId, txnId: `SR-${srOrderId}`, status, isComplete: !skipReason, skipReason, lines, paymentMethod, totalPayable, amountPaid,
    subtotal: money(n(o.subtotal_price)), couponCodes: Array.isArray(o.coupon_codes) ? o.coupon_codes.map(String) : [], couponDiscount: money(n(o.coupon_discount)), email, phone,
    shipping: {
      fullName, phone, email, houseNumber: String(ship.line1 ?? '').trim(), area: String(ship.line2 ?? '').trim(), landmark: String(ship.landmark ?? '').trim(),
      pincode: String(ship.pincode ?? '').replace(/\D/g, '').slice(0, 6), city: String(ship.city ?? '').trim(), state: String(ship.state ?? '').trim(),
      country: String(ship.country ?? 'India').trim() || 'India', checkoutSource: 'shiprocket', srOrderId,
      srFastrrOrderId: o.fastrr_order_id != null ? String(o.fastrr_order_id) : undefined, srShippingPlan: o.shipping_plan || undefined,
      srShippingCharges: money(n(o.shipping_charges)), srCodCharges: money(n(o.cod_charges)), srRtoPrediction: o.rto_prediction || undefined, srEdd: o.edd || undefined,
    },
  }
}
